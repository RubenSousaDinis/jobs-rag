// The app's search client in both modes, against real local servers. PR 5b.
//
// Remote mode talks to the real search service (startService on a random port, a test database with
// the fixture corpus), or to a stub server for the failures the real one can't be made to produce on
// demand (a hang, a malformed body, a redirect). No keys: Voyage is never called.

import { once } from "node:events";
import http from "node:http";
import type { AddressInfo } from "node:net";
import postgres from "postgres";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { CORPUS_DATE } from "../../../scripts/corpus/generate";
import { startService, type RunningService } from "../../service/main";
import { createSearchService } from "../../service/server";
import { testSecret } from "../../service/test-support/http";
import { createTestDatabase, type TestDatabase } from "../db/test-support/db";
import { loadFixtureCorpus } from "../rag/test-support/corpus";
import { addResidenceAds, removeResidenceAds, RESIDENCE_JOBS as ADS } from "../rag/test-support/residence-ads";
import { createSearchClient, REMOTE_TIMEOUT_MS, SearchServiceError, type SearchOutcome } from "./client";
import { SearchConfigError } from "./config";

let db: TestDatabase;
let service: RunningService;
const secret = testSecret();
const servers: http.Server[] = [];
const now = () => new Date(CORPUS_DATE);

beforeAll(async () => {
  db = await createTestDatabase("search_client");
  await loadFixtureCorpus(db.sql);
  service = await startService({ DATABASE_URL: db.url, SEARCH_SERVICE_SECRET: secret, SEARCH_SERVICE_PORT: "0" }, { log: () => {} });
}, 120_000);

afterAll(async () => {
  await service?.stop();
  await Promise.all(servers.map((s) => new Promise((r) => s.close(r))));
  await db?.drop();
});

/** A stub HTTP server on a random port. */
async function stub(handler: http.RequestListener): Promise<string> {
  const server = http.createServer(handler);
  servers.push(server);
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  return `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
}

const remote = (url: string, s = secret, timeoutMs?: number) =>
  createSearchClient({ SEARCH_SERVICE_URL: url, SEARCH_SERVICE_SECRET: s }, { timeoutMs });
const serviceUrl = () => `http://127.0.0.1:${service.port}`;

// Every console line written during these tests, to check the secret never reaches one.
const consoleLines: string[] = [];
for (const level of ["log", "info", "warn", "error", "debug"] as const) {
  vi.spyOn(console, level).mockImplementation((...args: unknown[]) => void consoleLines.push(args.map(String).join(" ")));
}
afterEach(() => {
  for (const line of consoleLines) expect(line).not.toContain(secret);
});

/** The outcome must never carry the secret, whatever happened. */
function expectNoSecret(outcome: SearchOutcome) {
  expect(JSON.stringify(outcome)).not.toContain(secret);
}

describe("remote mode", () => {
  it("200: the service's result, validated", async () => {
    const outcome = await remote(serviceUrl()).search({ query: "OCaml", mode: "text" });
    expect(outcome.ok).toBe(true);
    if (outcome.ok) expect(outcome.result.jobs.length).toBeGreaterThan(0);
  });

  it("400: an input error the caller can tell apart, with the issues", async () => {
    const outcome = await remote(serviceUrl()).search({ query: 42 as unknown as string });
    expect(outcome).toEqual({ ok: false, reason: "invalid_input", issues: [expect.objectContaining({ path: ["query"] })] });
  });

  // The six ways the service can fail: each is the same `unavailable` outcome.
  it("a timeout → unavailable", async () => {
    expect(REMOTE_TIMEOUT_MS).toBe(5_000);
    const url = await stub(() => {}); // never answers
    const t0 = Date.now();
    const outcome = await remote(url, secret, 300).search({ query: "x" });
    expect(Date.now() - t0).toBeLessThan(2_000);
    expect(outcome).toEqual({ ok: false, reason: "unavailable", cause: "search_service", detail: "timeout" });
    expectNoSecret(outcome);
  });

  it("a network error → unavailable", async () => {
    const url = await stub(() => {});
    const server = servers.pop()!;
    await new Promise((r) => server.close(r)); // nothing listens on the port any more
    const outcome = await remote(url).search({ query: "x" });
    expect(outcome).toEqual({ ok: false, reason: "unavailable", cause: "search_service", detail: "network" });
    expectNoSecret(outcome);
  });

  it("a 5xx (the real service with its database down) → unavailable", async () => {
    const dead = postgres("postgres://x:y@127.0.0.1:1/none", { connect_timeout: 1, max: 1, onnotice: () => {} });
    const down = createSearchService({ sql: dead, embedder: null, secret, log: () => {} });
    down.server.listen(0, "127.0.0.1");
    await once(down.server, "listening");
    try {
      const outcome = await remote(`http://127.0.0.1:${(down.server.address() as AddressInfo).port}`).search({ query: "x" });
      expect(outcome).toEqual({ ok: false, reason: "unavailable", cause: "search_service", detail: "server_error" });
      expectNoSecret(outcome);
    } finally {
      await down.close(1_000);
      await dead.end({ timeout: 1 });
    }
  });

  it("a 401 (the real service, a wrong secret) → unavailable", async () => {
    const wrong = testSecret();
    const outcome = await remote(serviceUrl(), wrong).search({ query: "x" });
    expect(outcome).toEqual({ ok: false, reason: "unavailable", cause: "search_service", detail: "unauthorized" });
    expect(JSON.stringify(outcome)).not.toContain(wrong);
  });

  it.each([
    ["a body that fails the result schema", (res: http.ServerResponse) => res.end(JSON.stringify({ query: "x", jobs: "nope" }))],
    ["a body that isn't JSON", (res: http.ServerResponse) => res.end("<html>a tunnel's error page</html>")],
    ["a 400 whose body isn't an input error", (res: http.ServerResponse) => ((res.statusCode = 400), res.end("{}"))],
    ["an oversized body", (res: http.ServerResponse) => res.end(Buffer.alloc(3 * 1024 * 1024, 32))],
  ])("%s → unavailable", async (_label, respond) => {
    const url = await stub((_req, res) => {
      res.setHeader("content-type", "application/json");
      respond(res);
    });
    const outcome = await remote(url).search({ query: "x" });
    expect(outcome).toEqual({ ok: false, reason: "unavailable", cause: "search_service", detail: "bad_response" });
    expectNoSecret(outcome);
  });

  it("a redirect is not followed (the bearer secret stays home) → unavailable", async () => {
    let hits = 0;
    const elsewhere = await stub((_req, res) => {
      hits++;
      res.end("{}");
    });
    const url = await stub((_req, res) => {
      res.statusCode = 307;
      res.setHeader("location", `${elsewhere}/v1/search`);
      res.end();
    });
    const outcome = await remote(url).search({ query: "x" });
    expect(outcome).toMatchObject({ ok: false, reason: "unavailable", cause: "search_service" });
    expect(hits).toBe(0);
  });

  it("sends the bearer secret and JSON, to /v1/search", async () => {
    let seen: { url?: string; method?: string; auth?: string; type?: string } = {};
    const url = await stub((req, res) => {
      seen = { url: req.url, method: req.method, auth: req.headers.authorization, type: req.headers["content-type"] };
      res.statusCode = 503;
      res.end();
    });
    await remote(url).search({ query: "x" });
    expect(seen).toEqual({ url: "/v1/search", method: "POST", auth: `Bearer ${secret}`, type: "application/json" });
  });
});

describe("in-process mode", () => {
  const local = () => createSearchClient({}, { deps: () => ({ sql: db.sql, now }) });

  it("SEARCH_SERVICE_URL unset → search() here, the same outcome shape", async () => {
    const client = local();
    expect(client.mode).toBe("in-process");
    const outcome = await client.search({ query: "OCaml", mode: "text" });
    expect(outcome.ok).toBe(true);
  });

  it("both modes return the same jobs for the same request", async () => {
    const a = await local().search({ query: "OCaml", mode: "text" });
    const b = await remote(serviceUrl()).search({ query: "OCaml", mode: "text" });
    if (!a.ok || !b.ok) throw new Error("both should succeed");
    expect(b.result.jobs.map((j) => j.jobId)).toEqual(a.result.jobs.map((j) => j.jobId));
  });

  it("an input error and a database error are told apart", async () => {
    expect(await local().search({ query: "" })).toEqual({
      ok: false,
      reason: "invalid_input",
      issues: [{ path: ["query"], message: "empty after normalising" }],
    });
    const dead = postgres("postgres://x:y@127.0.0.1:1/none", { connect_timeout: 1, max: 1, onnotice: () => {} });
    try {
      const outcome = await createSearchClient({}, { deps: () => ({ sql: dead }) }).search({ query: "x", mode: "text" });
      expect(outcome).toEqual({ ok: false, reason: "unavailable", cause: "database" });
    } finally {
      await dead.end({ timeout: 1 });
    }
  });
});

describe("corpus() (PR 5e)", () => {
  const local = () => createSearchClient({}, { deps: () => ({ sql: db.sql, now }) });
  const unavailable = (detail: string) => ({ ok: false, reason: "unavailable", cause: "search_service", detail });

  it("remote and in-process give the same corpus, validated", async () => {
    const a = await remote(serviceUrl()).corpus();
    const b = await local().corpus();
    expect(a.ok).toBe(true);
    expect(b).toEqual(a);
    if (a.ok) {
      expect(a.corpus.jobs).toBeGreaterThan(0);
      expect(a.corpus.lastCrawlAt).not.toBeNull();
    }
  });

  it("sends GET with the bearer secret and no body to /v1/corpus, under the URL's path prefix", async () => {
    let seen: { url?: string; method?: string; auth?: string; type?: string } = {};
    const url = await stub((req, res) => {
      seen = { url: req.url, method: req.method, auth: req.headers.authorization, type: req.headers["content-type"] };
      res.statusCode = 503;
      res.end();
    });
    await remote(url).corpus();
    expect(seen).toEqual({ url: "/v1/corpus", method: "GET", auth: `Bearer ${secret}`, type: undefined });
    await remote(`${url}/tunnel/route`).corpus();
    expect(seen.url).toBe("/tunnel/route/v1/corpus");
  });

  it("strips keys it doesn't know", async () => {
    const url = await stub((_req, res) => res.end(JSON.stringify({ jobs: 1, companies: 1, chunks: 9, lastCrawlAt: null, newField: "x" })));
    expect(await remote(url).corpus()).toEqual({ ok: true, corpus: { jobs: 1, companies: 1, chunks: 9, lastCrawlAt: null } });
  });

  it("a 401 (the real service, a wrong secret) → unavailable: unauthorized", async () => {
    const wrong = testSecret();
    const outcome = await remote(serviceUrl(), wrong).corpus();
    expect(outcome).toEqual(unavailable("unauthorized"));
    expect(JSON.stringify(outcome)).not.toContain(wrong);
  });

  it("the real service with its database down → unavailable: server_error", async () => {
    const dead = postgres("postgres://x:y@127.0.0.1:1/none", { connect_timeout: 1, max: 1, onnotice: () => {} });
    const down = createSearchService({ sql: dead, embedder: null, secret, log: () => {} });
    down.server.listen(0, "127.0.0.1");
    await once(down.server, "listening");
    try {
      expect(await remote(`http://127.0.0.1:${(down.server.address() as AddressInfo).port}`).corpus()).toEqual(unavailable("server_error"));
    } finally {
      await down.close(1_000);
      await dead.end({ timeout: 1 });
    }
  });

  it.each([
    ["a timeout", "timeout", () => {}],
    ["a 404 (an older service without the route)", "unexpected_status", (_req: http.IncomingMessage, res: http.ServerResponse) => ((res.statusCode = 404), res.end('{"error":"not_found"}'))],
    ["a body that fails the schema", "bad_response", (_req: http.IncomingMessage, res: http.ServerResponse) => res.end(JSON.stringify({ jobs: "many" }))],
    ["a body that isn't JSON", "bad_response", (_req: http.IncomingMessage, res: http.ServerResponse) => res.end("<html>a tunnel's error page</html>")],
    ["an oversized body", "bad_response", (_req: http.IncomingMessage, res: http.ServerResponse) => res.end(Buffer.alloc(3 * 1024 * 1024, 32))],
  ] as const)("%s → unavailable: %s, as a value", async (_label, detail, handler) => {
    const url = await stub(handler);
    const outcome = await remote(url, secret, 300).corpus();
    expect(outcome).toEqual(unavailable(detail));
    expectNoSecret(outcome as SearchOutcome);
  });

  it("in-process with the database down → unavailable: database, reported to onError", async () => {
    const dead = postgres("postgres://x:y@127.0.0.1:1/none", { connect_timeout: 1, max: 1, onnotice: () => {} });
    const calls: string[] = [];
    try {
      const outcome = await createSearchClient({}, { deps: () => ({ sql: dead }), onError: (_e, mode) => calls.push(mode) }).corpus();
      expect(outcome).toEqual({ ok: false, reason: "unavailable", cause: "database" });
      expect(calls).toEqual(["in-process"]);
    } finally {
      await dead.end({ timeout: 1 });
    }
  });
});

describe("residence() (PR 5ag)", () => {
  const local = () => createSearchClient({}, { deps: () => ({ sql: db.sql, now }) });
  const unavailable = (detail: string) => ({ ok: false, reason: "unavailable", cause: "search_service", detail });
  beforeAll(async () => addResidenceAds(db.sql));
  afterAll(async () => removeResidenceAds(db.sql));

  it("remote and in-process give the same passages", async () => {
    const ids = [ADS.tie, ADS.silent, ADS.strict, ADS.gone];
    const a = await remote(serviceUrl()).residence(ids);
    expect(a).toMatchObject({ ok: true, passages: [{ jobId: ADS.tie }, { jobId: ADS.strict }] });
    expect(await local().residence(ids)).toEqual(a);
  });

  it("an input error, both modes, with the issue's path", async () => {
    for (const client of [remote(serviceUrl()), local()]) {
      expect(await client.residence([ADS.open, "nope"])).toEqual({ ok: false, reason: "invalid_input", issues: [{ path: ["jobIds", 1], message: expect.any(String) }] });
      expect(await client.residence([])).toMatchObject({ ok: false, reason: "invalid_input" });
    }
  });

  it("posts the ids and nothing else to /v1/residence, under the URL's path prefix", async () => {
    let seen: { url?: string; method?: string; auth?: string; body?: string } = {};
    const url = await stub(async (req, res) => {
      let body = "";
      for await (const c of req) body += String(c);
      seen = { url: req.url, method: req.method, auth: req.headers.authorization, body };
      res.end('{"passages":[]}');
    });
    await remote(`${url}/tunnel/route`).residence([ADS.open]);
    expect(seen).toEqual({ url: "/tunnel/route/v1/residence", method: "POST", auth: `Bearer ${secret}`, body: JSON.stringify({ jobIds: [ADS.open] }) });
  });

  // The answer the service gave for an unknown path before PR 5ag (server.ts at fccbb1d).
  it("a service older than the route (404) → no passages, and nothing reported as an error", async () => {
    const url = await stub((_req, res) => {
      res.writeHead(404, { "content-type": "application/json; charset=utf-8", connection: "close" });
      res.end('{"error":"not_found"}');
    });
    const errors: unknown[] = [];
    const client = createSearchClient({ SEARCH_SERVICE_URL: url, SEARCH_SERVICE_SECRET: secret }, { onError: (e) => errors.push(e) });
    expect(await client.residence([ADS.open])).toEqual({ ok: true, passages: [] });
    expect(errors).toEqual([]);
  });

  it.each([
    ["a timeout", "timeout", () => {}],
    ["a 503", "server_error", (_req: http.IncomingMessage, res: http.ServerResponse) => ((res.statusCode = 503), res.end('{"error":"unavailable"}'))],
    ["a 404 page that isn't the service's", "bad_response", (_req: http.IncomingMessage, res: http.ServerResponse) => ((res.statusCode = 404), res.end("<html>no such tunnel</html>"))],
    ["a body that fails the schema", "bad_response", (_req: http.IncomingMessage, res: http.ServerResponse) => res.end('{"passages":[{"jobId":"x"}]}')],
  ] as const)("%s → unavailable: %s, as a value", async (_label, detail, handler) => {
    expect(await remote(await stub(handler), secret, 300).residence([ADS.open])).toEqual(unavailable(detail));
  });

  it("in-process with the database down → unavailable: database, never a throw", async () => {
    const dead = postgres("postgres://x:y@127.0.0.1:1/none", { connect_timeout: 1, max: 1, onnotice: () => {} });
    try {
      expect(await createSearchClient({}, { deps: () => ({ sql: dead }) }).residence([ADS.open])).toEqual({ ok: false, reason: "unavailable", cause: "database" });
    } finally {
      await dead.end({ timeout: 1 });
    }
  });
});

describe("includeUnknownLocation against an older service (PR 5ag)", () => {
  it("the older service's answer, whose filters don't name the flag, is accepted and reads as not applied", async () => {
    const real = await remote(serviceUrl()).search({ query: "OCaml", mode: "text", filters: { countries: ["PT"] } });
    if (!real.ok) throw new Error("the service should answer");
    // What the service at fccbb1d sends: today's answer without the field.
    const { includeUnknownLocation, ...filters } = real.result.filters;
    expect(includeUnknownLocation).toBe(false);
    const url = await stub((_req, res) => res.end(JSON.stringify({ ...real.result, filters })));
    const outcome = await remote(url).search({ query: "OCaml", mode: "text", filters: { countries: ["PT"], includeUnknownLocation: true } });
    expect(outcome).toEqual(real);
  });

  it("this service applies it and says so", async () => {
    const outcome = await remote(serviceUrl()).search({ query: "OCaml", mode: "text", filters: { countries: ["PT"], includeUnknownLocation: true } });
    expect(outcome).toMatchObject({ ok: true, result: { filters: { countries: ["PT"], includeUnknownLocation: true } } });
  });
});

describe("start-up", () => {
  it("a URL without a secret, or with a short one, is refused when the client is built", () => {
    expect(() => createSearchClient({ SEARCH_SERVICE_URL: "https://search.example.test" })).toThrow(SearchConfigError);
    expect(() => createSearchClient({ SEARCH_SERVICE_URL: "https://search.example.test", SEARCH_SERVICE_SECRET: "a".repeat(31) })).toThrow(
      /shorter than 32/,
    );
  });

  it("a plain-http URL to another host is refused when the client is built, not per request", () => {
    expect(() => createSearchClient({ SEARCH_SERVICE_URL: "http://search.example.test", SEARCH_SERVICE_SECRET: secret })).toThrow(/https/);
  });

  it("the error never holds the secret", () => {
    try {
      createSearchClient({ SEARCH_SERVICE_URL: "http://search.example.test", SEARCH_SERVICE_SECRET: secret });
    } catch (e) {
      expect(String(e)).not.toContain(secret);
    }
  });
});

describe("onError (review round 1)", () => {
  type Call = { error: unknown; mode: string };

  it("remote: called once per unavailable outcome with a SearchServiceError holding kind and status only", async () => {
    const calls: Call[] = [];
    const marker = "MARKER-body-a77c";
    const url = await stub((_req, res) => {
      res.statusCode = 502;
      res.end(`${marker} upstream page`);
    });
    const client = createSearchClient(
      { SEARCH_SERVICE_URL: url, SEARCH_SERVICE_SECRET: secret },
      { onError: (error, mode) => calls.push({ error, mode }) },
    );
    await client.search({ query: "x" });
    expect(calls).toHaveLength(1);
    const { error, mode } = calls[0]!;
    expect(mode).toBe("remote");
    expect(error).toBeInstanceOf(SearchServiceError);
    expect(error).toMatchObject({ detail: "server_error", status: 502 });
    const everything = `${String(error)} ${JSON.stringify(error)} ${(error as Error).stack ?? ""}`;
    expect(everything).not.toContain(secret);
    expect(everything).not.toContain(marker);
    expect((error as Error).cause).toBeUndefined();
  });

  it("remote: a 200 and a 400 call nothing", async () => {
    const calls: Call[] = [];
    const client = createSearchClient(
      { SEARCH_SERVICE_URL: serviceUrl(), SEARCH_SERVICE_SECRET: secret },
      { onError: (error, mode) => calls.push({ error, mode }) },
    );
    await client.search({ query: "OCaml", mode: "text" });
    await client.search({ query: "" });
    expect(calls).toEqual([]);
  });

  it("in-process: a bug inside search() reaches the hook with the error itself", async () => {
    const calls: Call[] = [];
    // A sql that isn't one: search() throws a TypeError, which must not pass silently as "database".
    const client = createSearchClient({}, { deps: () => ({ sql: {} as never }), onError: (error, mode) => calls.push({ error, mode }) });
    const outcome = await client.search({ query: "OCaml", mode: "text" });
    expect(outcome).toEqual({ ok: false, reason: "unavailable", cause: "database" });
    expect(calls).toHaveLength(1);
    expect(calls[0]!.mode).toBe("in-process");
    expect(calls[0]!.error).toBeInstanceOf(TypeError);
  });

  it("in-process: an input error calls nothing", async () => {
    const calls: Call[] = [];
    await createSearchClient({}, { deps: () => ({ sql: db.sql, now }), onError: (e, m) => calls.push({ error: e, mode: m }) }).search({ query: "" });
    expect(calls).toEqual([]);
  });

  it("default: one console line with the error's name or code, both modes", async () => {
    consoleLines.length = 0;
    await createSearchClient({}, { deps: () => ({ sql: {} as never }) }).search({ query: "OCaml", mode: "text" });
    const url = await stub((_req, res) => {
      res.statusCode = 503;
      res.end("MARKER-default-91 nope");
    });
    await remote(url).search({ query: "x" });
    expect(consoleLines).toEqual(["search unavailable (in-process): TypeError", "search unavailable (remote): SearchServiceError server_error 503"]);
  });

  it("a hook that throws doesn't turn the outcome into a throw", async () => {
    const client = createSearchClient(
      {},
      {
        deps: () => ({ sql: {} as never }),
        onError: () => {
          throw new Error("logger down");
        },
      },
    );
    await expect(client.search({ query: "OCaml", mode: "text" })).resolves.toMatchObject({ reason: "unavailable" });
  });
});
