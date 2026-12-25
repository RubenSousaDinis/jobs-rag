// The search service against a real server on a random port and a test database holding the
// synthetic fixture corpus. PR 5b. No keys: no VOYAGE_API_KEY in the service's environment, so
// Voyage is never called; text mode is real, hybrid degrades to text.
//
// Each bound the brief lists has a test here that fails if the bound is removed: auth, auth before
// the body, body size, Content-Type, time limit (and the SQL stopping with it), requests in flight,
// header and idle timeouts, error bodies that echo nothing, logs that hold no query.

import postgres, { type Sql } from "postgres";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { createTestDatabase, type TestDatabase } from "../lib/db/test-support/db";
import { readCorpus } from "../lib/rag/corpus";
import { corpusSchema, residenceSchema, searchResultSchema, type Corpus } from "../lib/rag/search-schema";
import { loadFixtureCorpus } from "../lib/rag/test-support/corpus";
import { addResidenceAds, OPEN_TEXT, removeResidenceAds, RESIDENCE_JOBS as ADS, STRICT_TEXT } from "../lib/rag/test-support/residence-ads";
import { APPLICATION_NAME, startService, type RunningService } from "./main";
import { createSearchService, DEFAULT_LIMITS, readLastCrawl, type ServiceLimits } from "./server";
import { postResidence, postSearch, rawConnection, request, sleep, testSecret, within } from "./test-support/http";

let db: TestDatabase;
const secret = testSecret();
const running: RunningService[] = [];

beforeAll(async () => {
  db = await createTestDatabase("service");
  await loadFixtureCorpus(db.sql);
}, 120_000);

afterAll(async () => {
  await Promise.all(running.map((s) => s.stop()));
  await db?.drop();
});

/** Starts the real service (startService, as `pnpm service` does) on a random port. */
async function start(
  limits: Partial<ServiceLimits> = {},
  applicationName = APPLICATION_NAME,
): Promise<{ service: RunningService; port: number; logs: string[] }> {
  const logs: string[] = [];
  const service = await startService(
    { DATABASE_URL: db.url, SEARCH_SERVICE_SECRET: secret, SEARCH_SERVICE_PORT: "0" },
    // No warm-up: since PR 1e it reads `jobs` too, so it would wait on lockJobs() below and log a
    // line mid-test. Its own tests are in prewarm.test.ts.
    { log: (l) => logs.push(l), limits, applicationName, prewarm: async () => ({ loaded: [], skipped: [], budgetPages: 0, toast: null }) },
  );
  running.push(service);
  return { service, port: service.port, logs };
}

/** Holds an ACCESS EXCLUSIVE lock on `jobs` until released: every search's count query waits on it. */
function lockJobs() {
  let release!: () => void;
  const released = new Promise<void>((r) => (release = r));
  let locked!: () => void;
  const ready = new Promise<void>((r) => (locked = r));
  const done = db.sql.begin(async (tx) => {
    await tx`lock table jobs in access exclusive mode`;
    locked();
    await released;
  });
  return { ready, release: async () => (release(), await done) };
}

/** Queries of the service's own connections in this database, by state. */
async function serviceQueries(name = APPLICATION_NAME): Promise<{ state: string; wait: string | null }[]> {
  return db.sql<{ state: string; wait: string | null }[]>`
    select state, wait_event_type as wait from pg_stat_activity
    where application_name = ${name} and datname = current_database() and state <> 'idle'`;
}

async function until(cond: () => Promise<boolean>, ms: number, what: string): Promise<void> {
  const t0 = Date.now();
  while (!(await cond())) {
    if (Date.now() - t0 > ms) throw new Error(`${what}: not within ${ms} ms`);
    await sleep(25);
  }
}

describe("routes", () => {
  let port: number;
  beforeAll(async () => ({ port } = await start()));

  it("GET /v1/health needs no secret and says only that the database answered (PR 11b: no crawl details)", async () => {
    const res = await request(port, { path: "/v1/health" });
    expect(res.status).toBe(200);
    expect(res.body).toBe('{"database":"ok"}');
    // No version or host detail in the headers either.
    expect(res.headers["server"]).toBeUndefined();
    expect(res.headers["x-powered-by"]).toBeUndefined();
  });

  it("anything else is 404, with nothing echoed", async () => {
    for (const path of ["/", "/v1", "/v1/search/", "/v1/searchx", "/v1/health/x", "/V1/SEARCH", "/v1/search%00"]) {
      const res = await request(port, { path });
      expect(res.status, path).toBe(404);
      expect(res.body).toBe('{"error":"not_found"}');
    }
  });

  it("a wrong method is 405 with Allow", async () => {
    const get = await request(port, { path: "/v1/search", headers: { authorization: `Bearer ${secret}` } });
    expect(get.status).toBe(405);
    expect(get.headers.allow).toBe("POST");
    const post = await request(port, { method: "POST", path: "/v1/health" });
    expect(post.status).toBe(405);
    expect(post.headers.allow).toBe("GET");
  });

  it("a query string doesn't change the route", async () => {
    expect((await request(port, { path: "/v1/health?x=1" })).status).toBe(200);
  });
});

describe("auth", () => {
  let port: number;
  beforeAll(async () => ({ port } = await start()));
  const body = { query: "OCaml", mode: "text" };

  it.each([
    ["no header", {}],
    ["wrong scheme", { authorization: `Basic ${secret}` }],
    ["no scheme", { authorization: secret }],
    ["empty bearer", { authorization: "Bearer " }],
    ["wrong secret", { authorization: `Bearer ${testSecret()}` }],
    ["a prefix of the secret", { authorization: `Bearer ${secret.slice(0, 32)}` }],
    ["all but the last character", { authorization: `Bearer ${secret.slice(0, -1)}` }],
    ["the secret plus one character", { authorization: `Bearer ${secret}0` }],
    ["the last character changed", { authorization: `Bearer ${secret.slice(0, -1)}${secret.endsWith("a") ? "b" : "a"}` }],
    ["two spaces", { authorization: `Bearer  ${secret}` }],
    ["the secret twice", { authorization: `Bearer ${secret} ${secret}` }],
  ])("%s → 401 with no detail", async (_label, headers: Record<string, string>) => {
    const res = await postSearch(port, body, null, headers);
    expect(res.status).toBe(401);
    expect(res.body).toBe('{"error":"unauthorized"}');
    expect(res.headers["www-authenticate"]).toBe("Bearer");
  });

  it("the right secret → 200; the scheme is case-insensitive", async () => {
    expect((await postSearch(port, body, secret)).status).toBe(200);
    expect((await postSearch(port, body, null, { authorization: `bearer ${secret}` })).status).toBe(200);
  });

  it("is checked before the body is read: a 401 arrives while the declared body is still unsent", async () => {
    const conn = await rawConnection(port);
    conn.socket.write(
      "POST /v1/search HTTP/1.1\r\nHost: x\r\nContent-Type: application/json\r\n" +
        `Authorization: Bearer ${testSecret()}\r\nContent-Length: 1000\r\n\r\n`,
    );
    expect(await within(conn.firstLine, 2_000, "401")).toBe("HTTP/1.1 401 Unauthorized");
    // And the server hangs up rather than wait for (and read) the 1,000 bytes.
    await within(conn.closed, 2_000, "close after 401");
  });
});

describe("bounds", () => {
  let port: number;
  beforeAll(async () => ({ port } = await start()));

  it("Content-Type must be JSON: none or text/plain → 415; with a charset → accepted", async () => {
    const body = JSON.stringify({ query: "OCaml", mode: "text" });
    const auth = { authorization: `Bearer ${secret}` };
    expect((await request(port, { method: "POST", path: "/v1/search", headers: auth, body })).status).toBe(415);
    expect((await request(port, { method: "POST", path: "/v1/search", headers: { ...auth, "content-type": "text/plain" }, body })).status).toBe(415);
    expect((await request(port, { method: "POST", path: "/v1/search", headers: { ...auth, "content-type": "application/jsonx" }, body })).status).toBe(415);
    const ok = await request(port, { method: "POST", path: "/v1/search", headers: { ...auth, "content-type": "application/json; charset=utf-8" }, body });
    expect(ok.status).toBe(200);
  });

  /** A valid request padded with spaces to exactly `size` bytes. */
  const padded = (size: number) => {
    const base = JSON.stringify({ query: "OCaml", mode: "text" });
    return base + " ".repeat(size - Buffer.byteLength(base));
  };

  it("a body of exactly 16 KB is accepted; one byte more is 413", async () => {
    expect(DEFAULT_LIMITS.maxBodyBytes).toBe(16 * 1024);
    expect((await postSearch(port, padded(16 * 1024), secret)).status).toBe(200);
    const res = await postSearch(port, padded(16 * 1024 + 1), secret);
    expect(res.status).toBe(413);
    expect(res.body).toBe('{"error":"too_large"}');
  });

  it("a declared length over the limit is refused before any body is sent", async () => {
    const conn = await rawConnection(port);
    conn.socket.write(
      "POST /v1/search HTTP/1.1\r\nHost: x\r\nContent-Type: application/json\r\n" +
        `Authorization: Bearer ${secret}\r\nContent-Length: 10000000\r\n\r\n`,
    );
    expect(await within(conn.firstLine, 2_000, "413")).toBe("HTTP/1.1 413 Payload Too Large");
    await within(conn.closed, 2_000, "close after 413");
  });

  it("a chunked body that grows past the limit: 413, and the server stops reading and hangs up", async () => {
    const conn = await rawConnection(port);
    conn.socket.write(
      "POST /v1/search HTTP/1.1\r\nHost: x\r\nContent-Type: application/json\r\n" +
        `Authorization: Bearer ${secret}\r\nTransfer-Encoding: chunked\r\n\r\n`,
    );
    const chunk = "x".repeat(8 * 1024);
    for (let i = 0; i < 3; i++) conn.socket.write(`${(chunk.length).toString(16)}\r\n${chunk}\r\n`);
    // The body is never finished: a server that kept reading would wait for the rest forever.
    expect(await within(conn.firstLine, 2_000, "413")).toBe("HTTP/1.1 413 Payload Too Large");
    await within(conn.closed, 2_000, "close after 413");
  });
});

describe("answers", () => {
  let port: number;
  let logs: string[];
  beforeAll(async () => ({ port, logs } = await start()));

  it("a search answers PR 5's SearchResult, validated by its schema", async () => {
    const res = await postSearch(port, { query: "OCaml", mode: "text" }, secret);
    expect(res.status).toBe(200);
    const result = searchResultSchema.parse(JSON.parse(res.body));
    expect(result.jobs.length).toBeGreaterThan(0);
    expect(result.mode).toEqual({ requested: "text", used: "text", degraded: null });
  });

  it("without VOYAGE_API_KEY, hybrid degrades to text and says so", async () => {
    const res = await postSearch(port, { query: "OCaml" }, secret);
    const result = searchResultSchema.parse(JSON.parse(res.body));
    expect(result.mode.used).toBe("text");
    expect(result.mode.degraded?.reason).toBe("no-embedder");
  });

  it("invalid JSON → 400 with a fixed message, never the parser's (which quotes the body)", async () => {
    const res = await postSearch(port, '{"query": MARKER-json-7f3a', secret);
    expect(res.status).toBe(400);
    expect(res.body).not.toContain("MARKER");
    expect(JSON.parse(res.body)).toEqual({ error: "invalid_request", issues: [{ path: [], message: "the body is not valid JSON" }] });
  });

  it("a wrong shape → 400 with paths and messages, and not the input", async () => {
    const res = await postSearch(port, { query: 42, mode: "MARKER-mode-7f3a", filters: { salaryMinEur: "MARKER-salary-7f3a" } }, secret);
    expect(res.status).toBe(400);
    expect(res.body).not.toContain("MARKER");
    const body = JSON.parse(res.body) as { error: string; issues: { path: unknown[]; message: string }[] };
    expect(body.error).toBe("invalid_request");
    expect(body.issues.map((i) => i.path)).toEqual(expect.arrayContaining([["query"], ["mode"], ["filters", "salaryMinEur"]]));
    for (const issue of body.issues) expect(Object.keys(issue).sort()).toEqual(["message", "path"]);
  });

  it("an empty query → 400", async () => {
    const res = await postSearch(port, { query: "  \u0000 " }, secret);
    expect(res.status).toBe(400);
    expect(JSON.parse(res.body)).toEqual({ error: "invalid_request", issues: [{ path: ["query"], message: "empty after normalising" }] });
  });

  it("logs one line for each of these requests (method, route, status, ms), and never the query, body, secret or IP", async () => {
    logs.length = 0;
    const marker = "MARKER-log-c41d";
    await postSearch(port, { query: `${marker} engineer`, mode: "text" }, secret);
    await postSearch(port, { query: 42, mode: marker }, secret);
    await postSearch(port, `{${marker}`, secret);
    await postSearch(port, { query: marker }, null, { authorization: `Bearer ${marker}` });
    await request(port, { method: "POST", path: `/v1/health?q=${marker}` });
    await request(port, { path: `/${marker}` });
    await sleep(50); // the line is written on the response's close event
    // Plus one stage line for the one search that ran (PR 5i; its own tests below).
    const requests = logs.filter((l) => !l.startsWith("search "));
    expect(logs.length - requests.length).toBe(1);
    expect(requests).toHaveLength(6);
    for (const line of logs) {
      expect(line).not.toContain(marker);
      expect(line).not.toContain(secret);
      expect(line).not.toContain("127.0.0.1");
    }
    for (const line of requests) expect(line).toMatch(/^(GET|POST) (\/v1\/search|\/v1\/health|other) \d{3} \d+ms$/);
    expect(requests.map((l) => l.split(" ").slice(0, 3).join(" "))).toEqual([
      "POST /v1/search 200",
      "POST /v1/search 400",
      "POST /v1/search 400",
      "POST /v1/search 401",
      "POST /v1/health 405",
      "GET other 404",
    ]);
  });

  it("doesn't log a health check that succeeded (PR 1h): every 30 s, they pushed the searches out of the log's tail", async () => {
    logs.length = 0;
    expect((await request(port, { path: "/v1/health" })).status).toBe(200);
    expect((await request(port, { path: "/v1/health", headers: { authorization: "Bearer wrong" } })).status).toBe(401);
    await vi.waitFor(() => expect(logs.length).toBeGreaterThan(0));
    expect(logs).toEqual([expect.stringMatching(/^GET \/v1\/health 401 \d+ms$/)]);
  });
});

describe("a database error", () => {
  it("a health 200 that hides a failed database read is still logged, with the error's kind (PR 1h)", async () => {
    const logs: string[] = [];
    const healthSecret = testSecret();
    const service = createSearchService({
      sql: db.sql,
      embedder: null,
      secret,
      healthSecret,
      log: (l) => logs.push(l),
      // The probe answered, so the reply is a 200; health's own read of the database failed.
      lastCrawl: () => Promise.reject(Object.assign(new Error("MARKER"), { code: "57P01" })),
      searchProbe: async () => ({ ms: 7, vectorMs: 3, textMs: 4, rows: 9 }),
    });
    await new Promise<void>((r) => service.server.listen(0, "127.0.0.1", r));
    const port = (service.server.address() as { port: number }).port;
    try {
      const res = await request(port, { path: "/v1/health?probe=search", headers: { authorization: `Bearer ${healthSecret}` } });
      expect(res.status).toBe(200);
      expect(JSON.parse(res.body).database).toBe("unreachable");
    } finally {
      await service.close(1_000); // every response has closed, so its line (if any) is written
    }
    expect(logs).toEqual([expect.stringMatching(/^GET \/v1\/health 200 \d+ms error=57P01$/)]);
  });

  it("→ 503 {error: unavailable} with no message, stack or SQL; health says unreachable; the process lives on", async () => {
    const dead = postgres("postgres://x:y@127.0.0.1:1/none", { connect_timeout: 1, max: 2, onnotice: () => {} });
    const logs: string[] = [];
    const service = createSearchService({ sql: dead, embedder: null, secret, log: (l) => logs.push(l) });
    await new Promise<void>((r) => service.server.listen(0, "127.0.0.1", r));
    const port = (service.server.address() as { port: number }).port;
    try {
      for (let i = 0; i < 3; i++) {
        const res = await postSearch(port, { query: "MARKER-db-91ab engineer", mode: "text" }, secret);
        expect(res.status).toBe(503);
        expect(res.body).toBe('{"error":"unavailable"}');
      }
      const health = await request(port, { path: "/v1/health" });
      expect(health.status).toBe(503);
      expect(health.body).toBe('{"database":"unreachable"}');
      await sleep(50);
      expect(logs.filter((l) => l.startsWith("GET /v1/health 503"))).toHaveLength(1); // a failed check is logged
      // The kind of error, for whoever reads the logs; not its message.
      const requests = logs.filter((l) => l.startsWith("POST "));
      expect(requests[0]).toMatch(/^POST \/v1\/search 503 \d+ms error=[A-Za-z0-9_]+$/);
      // And the stage line (PR 5i) says the search failed, after which stages.
      expect(logs.filter((l) => l.startsWith("search "))[0]).toMatch(/^search error \d+ms: terms \d+(\+ \(running\))? · count \d+(\+ \(running\))?$/);
      for (const line of logs) expect(line).not.toContain("MARKER");
    } finally {
      await service.close(1_000);
      await dead.end({ timeout: 1 });
    }
  });
});

describe("the time limit", () => {
  it("answers 503 at the deadline, and Postgres stops the SQL (statement_timeout) while the lock is still held", async () => {
    const { port } = await start({ requestTimeoutMs: 500 });
    const lock = lockJobs();
    await lock.ready;
    try {
      const t0 = Date.now();
      const res = await postSearch(port, { query: "OCaml", mode: "text" }, secret);
      const ms = Date.now() - t0;
      expect(res.status).toBe(503);
      expect(res.body).toBe('{"error":"unavailable"}');
      expect(ms).toBeGreaterThanOrEqual(450);
      expect(ms).toBeLessThan(2_000);
      // Without the statement timeout the count query would wait on the lock for as long as it's
      // held. With it, nothing of the service's is still running a moment later.
      await until(async () => (await serviceQueries()).length === 0, 2_000, "service queries stopped");
    } finally {
      await lock.release();
    }
  });
});

describe("the time limit, for work that isn't SQL", () => {
  async function listen(service: ReturnType<typeof createSearchService>) {
    await new Promise<void>((r) => service.server.listen(0, "127.0.0.1", r));
    return (service.server.address() as { port: number }).port;
  }

  // Until PR 5s the embedder never saw the deadline, so search() kept the slot for as long as the
  // embedder ran. Now the deadline reaches it (and Voyage's fetch): the work stops, and so does
  // search(), at the deadline.
  it("a slow embedder: 503 at the deadline, the embedder's signal aborted, the slot released", async () => {
    let seen: AbortSignal | undefined;
    const embedder = async (_text: string, signal?: AbortSignal) => {
      seen = signal;
      await sleep(1_000);
      return { embedding: Array.from({ length: 512 }, () => 0.01), tokens: 1 };
    };
    const service = createSearchService({ sql: db.sql, embedder, secret, log: () => {}, limits: { requestTimeoutMs: 300 } });
    const port = await listen(service);
    try {
      const t0 = Date.now();
      const res = await postSearch(port, { query: "OCaml", noCache: true }, secret);
      expect(res.status).toBe(503);
      expect(res.body).toBe('{"error":"unavailable"}');
      expect(Date.now() - t0).toBeLessThan(900);
      expect(seen?.aborted).toBe(true);
      // Released well before the embedder's 1 s would have ended.
      await until(async () => service.inFlight() === 0, 300, "slot released");
      expect(Date.now() - t0).toBeLessThan(900);
    } finally {
      await service.close(1_000);
    }
  });

  it("a body that stops arriving: 503 at the deadline", async () => {
    const service = createSearchService({ sql: db.sql, embedder: null, secret, log: () => {}, limits: { requestTimeoutMs: 300 } });
    const port = await listen(service);
    try {
      const conn = await rawConnection(port);
      conn.socket.write(
        "POST /v1/search HTTP/1.1\r\nHost: x\r\nContent-Type: application/json\r\n" +
          `Authorization: Bearer ${secret}\r\nContent-Length: 100\r\n\r\n{"query":`,
      );
      expect(await within(conn.firstLine, 1_500, "503")).toBe("HTTP/1.1 503 Service Unavailable");
      await within(conn.closed, 2_000, "close after 503");
      expect(service.inFlight()).toBe(0);
    } finally {
      await service.close(1_000);
    }
  });
});

// PR 5i (issue #68): which step of a slow search is slow, read from the service's log.
describe("the stage timings line", () => {
  const MARKER = "MARKER-stage-5i3c";
  const stageLines = (logs: string[]) => logs.filter((l) => l.startsWith("search "));

  it("a search logs one line with each stage's milliseconds, in the order they started, and no query", async () => {
    const { port, logs } = await start();
    const res = await postSearch(port, { query: `${MARKER} OCaml`, mode: "text" }, secret);
    expect(res.status).toBe(200);
    await sleep(50);
    const lines = stageLines(logs);
    expect(lines).toHaveLength(1);
    // Text mode: no embed, no vector side.
    expect(lines[0]).toMatch(/^search \d+ms: terms \d+ · count \d+ · text \d+ · fuse \d+ · details \d+$/);
    expect(lines[0]).not.toContain(MARKER);
    expect(lines[0]).not.toContain("OCaml");
  });

  it("a search that hits the deadline logs, at the deadline, the stages that finished and the one still running", async () => {
    let embedderDone!: () => void;
    const settled = new Promise<void>((r) => (embedderDone = r));
    const embedder = async () => {
      await sleep(1_000);
      embedderDone();
      return { embedding: Array.from({ length: 512 }, () => 0.01), tokens: 1 };
    };
    const logs: string[] = [];
    const service = createSearchService({ sql: db.sql, embedder, secret, log: (l) => logs.push(l), limits: { requestTimeoutMs: 300 } });
    await new Promise<void>((r) => service.server.listen(0, "127.0.0.1", r));
    const port = (service.server.address() as { port: number }).port;
    try {
      const res = await postSearch(port, { query: `${MARKER} OCaml`, noCache: true }, secret);
      expect(res.status).toBe(503);
      // Written at the deadline, before the embed step has seen the abort.
      const lines = stageLines(logs);
      expect(lines).toHaveLength(1);
      // The embedder started first and is still running; terms and count finished meanwhile.
      expect(lines[0]).toMatch(/^search deadline \d+ms: embed \d+\+ \(running\) · terms \d+ · count \d+$/);
      const [, total] = /^search deadline (\d+)ms/.exec(lines[0]!)!;
      expect(Number(total)).toBeGreaterThanOrEqual(290);
      expect(lines[0]).not.toContain(MARKER);
      expect(lines[0]).not.toContain("OCaml");
      // search() stopping later adds no second line.
      await settled;
      await until(async () => service.inFlight() === 0, 2_000, "slot released");
      expect(stageLines(logs)).toHaveLength(1);
    } finally {
      await service.close(1_000);
    }
  });
});

describe("health costs nothing per request (review round 1)", () => {
  type Probe = () => Promise<{ status: string; ageHours: number; ceilingReached: boolean } | null>;
  const healthSecret = testSecret();
  async function serve(lastCrawl: Probe, limits: Partial<ServiceLimits> = {}) {
    const service = createSearchService({ sql: db.sql, embedder: null, secret, healthSecret, log: () => {}, lastCrawl, limits });
    await new Promise<void>((r) => service.server.listen(0, "127.0.0.1", r));
    return { service, port: (service.server.address() as { port: number }).port };
  }
  // With the health secret, so the details (which the probe feeds) are in the answer.
  const health = (port: number) => request(port, { path: "/v1/health", headers: { authorization: `Bearer ${healthSecret}` } });

  it("a burst of 50 health requests makes one database query", async () => {
    let calls = 0;
    // The real query, counted.
    const { service, port } = await serve(async () => {
      calls++;
      await sleep(50);
      return readLastCrawl(db.sql);
    });
    try {
      const replies = await Promise.all(Array.from({ length: 50 }, () => health(port)));
      expect(replies.map((r) => r.status)).toEqual(Array(50).fill(200));
      expect(JSON.parse(replies[49]!.body)).toMatchObject({ database: "ok", lastCrawl: { status: "ok" } });
      expect(calls).toBe(1);
      // And the next 50, within the interval, none.
      await Promise.all(Array.from({ length: 50 }, () => health(port)));
      expect(calls).toBe(1);
    } finally {
      await service.close(1_000);
    }
  });

  it("an authorised search answers 200 while health is slow and flooded, even with the cap at 1", async () => {
    let release!: () => void;
    const held = new Promise<void>((r) => (release = r));
    const { service, port } = await serve(
      async () => {
        await held;
        return null;
      },
      { maxInFlight: 1, healthTimeoutMs: 5_000 },
    );
    try {
      const flood = Array.from({ length: 50 }, () => health(port));
      await sleep(50);
      const res = await postSearch(port, { query: "OCaml", mode: "text" }, secret);
      expect(res.status).toBe(200);
      expect(service.inFlight()).toBe(0);
      release();
      expect(new Set((await Promise.all(flood)).map((r) => r.status))).toEqual(new Set([200]));
    } finally {
      release();
      await service.close(1_000);
    }
  });

  it("a probe slower than its time limit answers 503 unreachable, and starts no second probe meanwhile", async () => {
    let calls = 0;
    let release!: () => void;
    const held = new Promise<void>((r) => (release = r));
    const { service, port } = await serve(
      async () => {
        calls++;
        await held;
        return null;
      },
      { healthTimeoutMs: 100, healthRefreshMs: 50 },
    );
    try {
      const t0 = Date.now();
      const res = await health(port);
      expect(Date.now() - t0).toBeLessThan(1_000);
      expect(res.status).toBe(503);
      expect(res.body).toBe('{"database":"unreachable"}');
      await sleep(100); // past the refresh interval, with the first probe still running
      expect((await health(port)).status).toBe(503);
      expect(calls).toBe(1);
      release();
      await sleep(20);
      // The late answer is kept.
      expect((await health(port)).status).toBe(200);
    } finally {
      release();
      await service.close(1_000);
    }
  });

  it("a stale value is refreshed after the interval", async () => {
    let calls = 0;
    const { service, port } = await serve(
      async () => {
        calls++;
        return { status: "ok", ageHours: calls, ceilingReached: false };
      },
      { healthRefreshMs: 150 },
    );
    try {
      expect(JSON.parse((await health(port)).body).lastCrawl.ageHours).toBe(1);
      expect(JSON.parse((await health(port)).body).lastCrawl.ageHours).toBe(1);
      await sleep(200);
      expect(JSON.parse((await health(port)).body).lastCrawl.ageHours).toBe(2);
      expect(calls).toBe(2);
    } finally {
      await service.close(1_000);
    }
  });

  it("a failed refresh answers 503 database: unreachable, with nothing else", async () => {
    const { service, port } = await serve(async () => {
      throw Object.assign(new Error("MARKER-health-0b2 connection refused"), { code: "ECONNREFUSED" });
    });
    try {
      const res = await health(port);
      expect(res.status).toBe(503);
      expect(res.body).toBe('{"database":"unreachable"}');
    } finally {
      await service.close(1_000);
    }
  });
});

describe("GET /v1/corpus (PR 5e)", () => {
  const corpusGet = (port: number, auth: string | null = secret, method = "GET") =>
    request(port, { method, path: "/v1/corpus", headers: auth === null ? {} : { authorization: `Bearer ${auth}` } });
  type Probe = () => Promise<Corpus>;
  async function serve(corpus: Probe, limits: Partial<ServiceLimits> = {}) {
    const service = createSearchService({ sql: db.sql, embedder: null, secret, log: () => {}, corpus, limits });
    await new Promise<void>((r) => service.server.listen(0, "127.0.0.1", r));
    return { service, port: (service.server.address() as { port: number }).port };
  }
  const FIXED: Corpus = { jobs: 3, companies: 2, chunks: 30, lastCrawlAt: "2026-12-10T06:10:00.000Z" };

  describe("on the real service", () => {
    let port: number;
    beforeAll(async () => ({ port } = await start()));

    it("with the secret: jobs, companies with a job, the df chunk count, the last ok crawl's end; nothing else", async () => {
      const res = await corpusGet(port);
      expect(res.status).toBe(200);
      const body = corpusSchema.strict().parse(JSON.parse(res.body));
      const [expected] = await db.sql<{ jobs: number; companies: number; chunks: number; last: string }[]>`
        select (select count(*)::int from jobs) as jobs,
               (select count(*)::int from companies c where exists (select 1 from jobs j where j.company_slug = c.slug)) as companies,
               (select chunk_count from corpus_stats) as chunks,
               (select finished_at from crawl_runs where status = 'ok' order by id desc limit 1) as last`;
      expect(body).toEqual({ jobs: expected!.jobs, companies: expected!.companies, chunks: expected!.chunks, lastCrawlAt: new Date(expected!.last).toISOString() });
      // Not vacuous: several companies, each with several jobs (a jobs count in the companies field fails).
      expect(body.jobs).toBeGreaterThan(body.companies);
      expect(body.companies).toBeGreaterThan(1);
      // The same population and denominator as a search's `corpus`.
      const search = searchResultSchema.parse(JSON.parse((await postSearch(port, { query: "OCaml", mode: "text" }, secret)).body));
      expect(search.corpus).toEqual({ jobs: body.jobs, chunks: body.chunks });
    });

    it.each([
      ["no header", null],
      ["a wrong secret", testSecret()],
    ])("%s → 401 with no detail", async (_label, auth) => {
      const res = await corpusGet(port, auth);
      expect(res.status).toBe(401);
      expect(res.body).toBe('{"error":"unauthorized"}');
      expect(res.headers["www-authenticate"]).toBe("Bearer");
    });

    it("a wrong method is 405 with Allow: GET, before the secret is looked at", async () => {
      for (const method of ["POST", "PUT", "DELETE"]) {
        const res = await corpusGet(port, null, method);
        expect(res.status, method).toBe(405);
        expect(res.headers.allow).toBe("GET");
      }
    });

    it("a near miss of the path is 404", async () => {
      for (const path of ["/v1/corpus/", "/v1/corpusx", "/V1/CORPUS"]) expect((await request(port, { path })).status, path).toBe(404);
    });
  });

  describe("readCorpus's crawl time", () => {
    // In a transaction rolled back at the end: the other tests read the fixture's crawl run.
    const rolledBack = async (fn: (tx: Sql) => Promise<void>) => {
      const ROLLBACK = new Error("rollback");
      await expect(
        db.sql.begin(async (tx) => {
          await fn(tx as unknown as Sql);
          throw ROLLBACK;
        }),
      ).rejects.toBe(ROLLBACK);
    };

    it("a failed, aborted or running run after the last ok one doesn't move lastCrawlAt", async () => {
      await rolledBack(async (tx) => {
        const before = (await readCorpus(tx)).lastCrawlAt;
        expect(before).not.toBeNull();
        await tx`
          insert into crawl_runs (started_at, finished_at, status) values
            (now() + interval '1 hour', now() + interval '2 hours', 'failed'),
            (now() + interval '3 hours', now() + interval '4 hours', 'aborted'),
            (now() + interval '5 hours', null, 'running')`;
        expect((await readCorpus(tx)).lastCrawlAt).toBe(before);
        // A crawl's row (PR 11b: lastCrawlAt counts crawl rows only; a kind-less row with tenants 0 is an embed run).
        await tx`insert into crawl_runs (kind, started_at, finished_at, status) values ('crawl', now(), '2030-01-02T03:04:05Z', 'ok')`;
        expect((await readCorpus(tx)).lastCrawlAt).toBe("2030-01-02T03:04:05.000Z");
      });
    });

    it("no ok run at all → null", async () => {
      await rolledBack(async (tx) => {
        await tx`delete from crawl_runs where status = 'ok'`;
        expect((await readCorpus(tx)).lastCrawlAt).toBeNull();
      });
    });
  });

  it("a burst of 50 requests makes one database query, and the next 50 within the minute none", async () => {
    let calls = 0;
    const { service, port } = await serve(async () => {
      calls++;
      await sleep(50);
      return readCorpus(db.sql);
    });
    try {
      expect(DEFAULT_LIMITS.corpusRefreshMs).toBe(60_000);
      const replies = await Promise.all(Array.from({ length: 50 }, () => corpusGet(port)));
      expect(replies.map((r) => r.status)).toEqual(Array(50).fill(200));
      expect(calls).toBe(1);
      await Promise.all(Array.from({ length: 50 }, () => corpusGet(port)));
      expect(calls).toBe(1);
      // Unauthorised requests never reach the probe either.
      await Promise.all(Array.from({ length: 10 }, () => corpusGet(port, null)));
      expect(calls).toBe(1);
    } finally {
      await service.close(1_000);
    }
  });

  it("a stale value is refreshed after the interval", async () => {
    let calls = 0;
    const { service, port } = await serve(async () => ({ ...FIXED, jobs: ++calls }), { corpusRefreshMs: 150 });
    try {
      expect(JSON.parse((await corpusGet(port)).body).jobs).toBe(1);
      expect(JSON.parse((await corpusGet(port)).body).jobs).toBe(1);
      await sleep(200);
      expect(JSON.parse((await corpusGet(port)).body).jobs).toBe(2);
    } finally {
      await service.close(1_000);
    }
  });

  it("a failed refresh answers as health does (503 database: unreachable), and searches still answer", async () => {
    const { service, port } = await serve(async () => {
      throw Object.assign(new Error("MARKER-corpus-5e1 connection refused"), { code: "ECONNREFUSED" });
    });
    try {
      const res = await corpusGet(port);
      expect(res.status).toBe(503);
      expect(res.body).toBe('{"database":"unreachable"}');
      expect((await postSearch(port, { query: "OCaml", mode: "text" }, secret)).status).toBe(200);
      expect((await request(port, { path: "/v1/health" })).status).toBe(200);
    } finally {
      await service.close(1_000);
    }
  });

  it("a slow probe answers 503 at its time limit, and never takes a search slot, even with the cap at 1", async () => {
    let calls = 0;
    let release!: () => void;
    const held = new Promise<void>((r) => (release = r));
    const { service, port } = await serve(
      async () => {
        calls++;
        await held;
        return FIXED;
      },
      { maxInFlight: 1, corpusTimeoutMs: 100, corpusRefreshMs: 50 },
    );
    try {
      const flood = Array.from({ length: 20 }, () => corpusGet(port));
      await sleep(20);
      expect((await postSearch(port, { query: "OCaml", mode: "text" }, secret)).status).toBe(200);
      expect(new Set((await Promise.all(flood)).map((r) => r.status))).toEqual(new Set([503]));
      await sleep(100); // past the refresh interval, with the first probe still running
      expect((await corpusGet(port)).status).toBe(503);
      expect(calls).toBe(1);
      release();
      await sleep(20);
      const late = await corpusGet(port);
      expect(late.status).toBe(200);
      expect(JSON.parse(late.body)).toEqual(FIXED);
    } finally {
      release();
      await service.close(1_000);
    }
  });

  it("with the database down: 503 database: unreachable, and the process lives on", async () => {
    const dead = postgres("postgres://x:y@127.0.0.1:1/none", { connect_timeout: 1, max: 2, onnotice: () => {} });
    const logs: string[] = [];
    const service = createSearchService({ sql: dead, embedder: null, secret, log: (l) => logs.push(l) });
    await new Promise<void>((r) => service.server.listen(0, "127.0.0.1", r));
    const port = (service.server.address() as { port: number }).port;
    try {
      const res = await corpusGet(port);
      expect(res.status).toBe(503);
      expect(res.body).toBe('{"database":"unreachable"}');
      expect((await corpusGet(port)).status).toBe(503);
      await sleep(50);
      expect(logs[0]).toMatch(/^GET \/v1\/corpus 503 \d+ms error=[A-Za-z0-9_]+$/);
    } finally {
      await service.close(1_000);
      await dead.end({ timeout: 1 });
    }
  });
});

describe("POST /v1/residence (PR 5ag)", () => {
  let port: number;
  let logs: string[];
  beforeAll(async () => {
    await addResidenceAds(db.sql);
    ({ port, logs } = await start());
  });
  afterAll(async () => removeResidenceAds(db.sql));

  const passages = async (jobIds: string[]) => {
    const res = await postResidence(port, { jobIds }, secret);
    expect(res.status).toBe(200);
    return residenceSchema.strict().parse(JSON.parse(res.body)).passages;
  };

  it("each job's strongest passage, word for word, in the order asked; nothing for a silent or unknown job", async () => {
    const found = await passages([ADS.open, ADS.silent, ADS.gone, ADS.strict]);
    expect(found).toEqual([
      { jobId: ADS.open, chunkId: expect.any(Number), section: "About", text: OPEN_TEXT },
      { jobId: ADS.strict, chunkId: expect.any(Number), section: "Requirements › Must have", text: STRICT_TEXT },
    ]);
    const [row] = await db.sql<{ job_id: string; text: string }[]>`select job_id, text from chunks where id = ${found[1]!.chunkId}`;
    expect(row).toEqual({ job_id: ADS.strict, text: STRICT_TEXT });
  });

  it("two equally strong passages: the first in the ad, whatever the ids", async () => {
    expect((await passages([ADS.tie])).map((p) => p.section)).toEqual(["First"]);
  });

  it("only unknown jobs → an empty list; the same id twice → one passage", async () => {
    expect(await passages([ADS.gone])).toEqual([]);
    expect(await passages([ADS.open, ADS.open.toUpperCase()])).toHaveLength(1);
  });

  it.each([
    ["no ids", { jobIds: [] }, ["jobIds"]],
    ["nine ids", { jobIds: Array(9).fill(ADS.open) }, ["jobIds"]],
    ["an id that isn't one", { jobIds: [ADS.open, "MARKER-id-1b"] }, ["jobIds", 1]],
    ["no field", { MARKER: 1 }, ["jobIds"]],
    ["not JSON", "{MARKER", []],
  ])("%s → 400 with the issue's path, echoing nothing", async (_label, body, path) => {
    const res = await postResidence(port, body, secret);
    expect(res.status).toBe(400);
    expect(res.body).not.toContain("MARKER");
    expect(JSON.parse(res.body)).toEqual({ error: "invalid_request", issues: [{ path, message: expect.any(String) }] });
  });

  it("eight ids are accepted", async () => {
    expect((await postResidence(port, { jobIds: Array(8).fill(ADS.open) }, secret)).status).toBe(200);
  });

  it("has search's bounds: the secret first, POST only, JSON only, 16 KB", async () => {
    expect((await postResidence(port, { jobIds: [ADS.open] }, null)).status).toBe(401);
    expect((await postResidence(port, "{nonsense", testSecret())).status).toBe(401);
    const get = await request(port, { path: "/v1/residence", headers: { authorization: `Bearer ${secret}` } });
    expect([get.status, get.headers.allow]).toEqual([405, "POST"]);
    const text = await request(port, { method: "POST", path: "/v1/residence", headers: { authorization: `Bearer ${secret}`, "content-type": "text/plain" }, body: "{}" });
    expect(text.status).toBe(415);
    expect((await postResidence(port, " ".repeat(DEFAULT_LIMITS.maxBodyBytes + 1), secret)).status).toBe(413);
  });

  it("logs the route, the status and the time, and no id or text", async () => {
    await sleep(50);
    logs.length = 0;
    await postResidence(port, { jobIds: [ADS.strict] }, secret);
    await postResidence(port, { jobIds: ["MARKER-id-2c"] }, secret);
    await sleep(50);
    expect(logs.map((l) => l.replace(/\d+ms$/, "Nms"))).toEqual(["POST /v1/residence 200 Nms", "POST /v1/residence 400 Nms"]);
  });

  it("takes a search slot, answers 503 at the deadline, and a stop waits for it", async () => {
    const small = await start({ maxInFlight: 1, requestTimeoutMs: 1_000 }, `${APPLICATION_NAME}-residence`);
    const lock = lockJobs();
    await lock.ready;
    try {
      const waiting = postResidence(small.port, { jobIds: [ADS.open] }, secret);
      await until(async () => (await serviceQueries(`${APPLICATION_NAME}-residence`)).some((q) => q.wait === "Lock"), 3_000, "the read waiting");
      expect(small.service.inFlight()).toBe(1);
      const refused = await postSearch(small.port, { query: "OCaml", mode: "text" }, secret);
      expect([refused.status, refused.headers["retry-after"]]).toEqual([503, "1"]);
      const late = await within(waiting, 3_000, "the deadline's answer");
      expect([late.status, late.body]).toEqual([503, '{"error":"unavailable"}']);
      // statement_timeout ends the SQL too, with the lock still held.
      await until(async () => small.service.inFlight() === 0, 3_000, "the slot freed");
    } finally {
      await lock.release();
    }
  });
});

describe("a filter this service doesn't know (PR 5ag)", () => {
  it("is ignored, not refused: an app may send a field its service is too old for", async () => {
    const { port } = await start();
    const ask = async (filters: object) => {
      const res = await postSearch(port, { query: "OCaml", mode: "text", filters }, secret);
      expect(res.status).toBe(200);
      return searchResultSchema.parse(JSON.parse(res.body));
    };
    const known = await ask({ countries: ["PT"] });
    const unknown = await ask({ countries: ["PT"], aFieldFromTheFuture: true });
    expect(unknown.jobs.map((j) => j.jobId)).toEqual(known.jobs.map((j) => j.jobId));
    expect(unknown.filters).toEqual(known.filters);
  });
});

describe("the last-resort error line (PR 1b review)", () => {
  it("a throw that escapes the handler is logged by kind, never by message, and answers 503", async () => {
    const marker = "MARKER-last-resort-91b3";
    // The corpus value can't be serialised, so `send` throws inside the handler, outside every
    // route's own error mapping: the path only the request listener's catch covers.
    const unserialisable = {
      toJSON() {
        throw Object.assign(new Error(`query text ${marker}`), { code: "E_TEST_BUG" });
      },
    } as unknown as Corpus;
    const logs: string[] = [];
    const service = createSearchService({ sql: postgres("postgres://x:y@127.0.0.1:1/none", { max: 1 }), embedder: null, secret, log: (l) => logs.push(l), corpus: async () => unserialisable });
    await new Promise<void>((r) => service.server.listen(0, "127.0.0.1", r));
    const port = (service.server.address() as { port: number }).port;
    try {
      const res = await request(port, { path: "/v1/corpus", headers: { authorization: `Bearer ${secret}` } });
      expect(res.status).toBe(503);
      expect(res.body).not.toContain(marker);
      await sleep(50);
      expect(logs).toContain("internal error: E_TEST_BUG");
      for (const line of logs) expect(line).not.toContain(marker);
    } finally {
      await service.close(1_000);
    }
  });
});

describe("requests in flight", () => {
  it("past the cap → 503 with Retry-After; the slots free up when the searches finish", async () => {
    const { port } = await start({ maxInFlight: 2, requestTimeoutMs: 5_000 });
    const lock = lockJobs();
    await lock.ready;
    let first: Promise<{ status: number }>[] = [];
    try {
      first = [postSearch(port, { query: "OCaml", mode: "text" }, secret), postSearch(port, { query: "Zig", mode: "text" }, secret)];
      // Both are inside search(), waiting on the lock.
      await until(async () => (await serviceQueries()).filter((q) => q.wait === "Lock").length >= 2, 3_000, "two searches waiting");
      const third = await postSearch(port, { query: "COBOL", mode: "text" }, secret);
      expect(third.status).toBe(503);
      expect(third.headers["retry-after"]).toBe("1");
      expect(third.body).toBe('{"error":"unavailable"}');
      // Health takes no search slot: it still answers while the cap is full.
      expect((await request(port, { path: "/v1/health" })).status).toBe(200);
    } finally {
      await lock.release();
    }
    expect((await Promise.all(first)).map((r) => r.status)).toEqual([200, 200]);
    expect((await postSearch(port, { query: "COBOL", mode: "text" }, secret)).status).toBe(200);
  });
});

describe("slow clients", () => {
  it("headers that never finish: Node answers 408 and closes after the headers timeout", async () => {
    const { port } = await start({ headersTimeoutMs: 300, receiveTimeoutMs: 600, connectionsCheckingIntervalMs: 50 });
    const conn = await rawConnection(port);
    conn.socket.write("POST /v1/search HTTP/1.1\r\nHost: x\r\n");
    const ms = await within(conn.closed, 3_000, "close of a slow-headers socket");
    expect(ms).toBeLessThan(2_000);
  });

  it("an idle kept-alive connection is closed after the keep-alive timeout", async () => {
    const { port } = await start({ keepAliveTimeoutMs: 300 });
    const conn = await rawConnection(port);
    conn.socket.write("GET /v1/health HTTP/1.1\r\nHost: x\r\nConnection: keep-alive\r\n\r\n");
    expect(await within(conn.firstLine, 2_000, "health")).toBe("HTTP/1.1 200 OK");
    const ms = await within(conn.closed, 3_000, "close of an idle socket");
    expect(ms).toBeLessThan(2_000);
  });
});

describe("graceful stop", () => {
  it("stops accepting, lets the request in flight finish, then closes the pool", async () => {
    const name = `${APPLICATION_NAME}-stop`;
    const { service, port } = await start({ requestTimeoutMs: 5_000 }, name);
    const lock = lockJobs();
    await lock.ready;
    const inFlight = postSearch(port, { query: "OCaml", mode: "text" }, secret);
    await until(async () => (await serviceQueries(name)).some((q) => q.wait === "Lock"), 3_000, "search waiting");
    const stopped = service.stop();
    await sleep(100);
    // New connections are refused while the old request still runs.
    await expect(request(port, { path: "/v1/health" })).rejects.toThrow(/ECONNREFUSED/);
    await lock.release();
    expect((await inFlight).status).toBe(200);
    await within(stopped, 5_000, "stop");
    // The pool is closed: none of its connections is left in the database.
    const left = await db.sql`select 1 from pg_stat_activity where application_name = ${name}`;
    expect(left).toHaveLength(0);
  });
});
