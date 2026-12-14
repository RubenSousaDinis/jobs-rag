// The wiring no fake covers: which client `parseClientFromEnv` returns, what the real Anthropic client
// sends, and that nothing it does logs the key, the request body or the visitor's sentence. PR 9b.
//
// The live client runs for real here, the SDK included, against a fake `fetch`: no request leaves the
// machine. The privacy tests go through parseQuery against a real Postgres, with the SDK's own log
// level set to debug in the environment, and look for a marker string in everything written to the
// console, stdout and stderr, and in the ledger.

import { inspect } from "node:util";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { createTestDatabase, type TestDatabase } from "../../db/test-support/db";
import { ReplayMissError } from "../replay";
import { readParseResponse } from "./map";
import { parseClientFromEnv } from "./client-from-env";
import { parseQuery, PARSE_TIMEOUT_MS } from "./parse-query";
import { buildParseRequest, PARSE_MODEL, type ParseRequest } from "./request";

const KEY = "sk-ant-test-KEYMARKER-0000";
const MARKER = "zqxjv-sentence-marker";
const SENTENCE = `remote ${MARKER} engineer in Portugal`;

const answer = {
  id: "msg_test",
  type: "message",
  role: "assistant",
  model: PARSE_MODEL,
  content: [
    { type: "thinking", thinking: "", signature: "sig" },
    {
      type: "text",
      text: JSON.stringify({
        semantic_query: "engineer",
        keywords: [],
        filters: { workplace: ["remote"], countries: ["PT"], regions: [], salary_min: null, seniority: [], function: ["engineering"], employment_type: [], posted_within_days: null, companies: [] },
        not_filterable: [],
      }),
    },
  ],
  stop_reason: "end_turn",
  stop_sequence: null,
  usage: { input_tokens: 2_100, output_tokens: 140 },
};

type FakeFetch = typeof fetch & { calls: { url: string; init: RequestInit }[] };

function fakeFetch(respond: (url: string, init: RequestInit) => Promise<Response> | Response): FakeFetch {
  const calls: FakeFetch["calls"] = [];
  const f = (async (input: string | URL | Request, init: RequestInit = {}) => {
    const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
    calls.push({ url, init });
    return respond(url, init);
  }) as FakeFetch;
  f.calls = calls;
  return f;
}

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });

/** A fetch that never answers until the request is aborted, as a hung connection would. */
const hang = fakeFetch(
  (_url, init) =>
    new Promise<Response>((_resolve, reject) => {
      init.signal?.addEventListener("abort", () => reject(init.signal?.reason ?? new Error("aborted")));
    }),
);

// Every client this file builds without a `fetch` option gets this one: the SDK takes
// globalThis.fetch when the client is built, so the stub is in place before any test. No test,
// and no mutation of the per-key memo, can reach the network (CTO review of PR 9b, round 1).
let pageRespond: (url: string, init: RequestInit) => Promise<Response> | Response = () => json(answer);
const pageFetch = fakeFetch((url, init) => pageRespond(url, init));
beforeAll(() => {
  vi.stubGlobal("fetch", pageFetch);
});
afterAll(() => {
  vi.unstubAllGlobals();
});

const env = { ANTHROPIC_API_KEY: KEY };
const headerOf = (init: RequestInit, name: string) => new Headers(init.headers).get(name);

describe("parseClientFromEnv: which client", () => {
  it("is null with no key, or a blank one, in live mode", () => {
    expect(parseClientFromEnv({})).toBeNull();
    expect(parseClientFromEnv({ ANTHROPIC_API_KEY: "  " })).toBeNull();
    expect(parseClientFromEnv({ ANTHROPIC_API_KEY: "", LLM_MODE: "live" })).toBeNull();
  });

  it("is the live client with a key", () => {
    expect(parseClientFromEnv(env)).not.toBeNull();
    // The same client for the same key: the page asks twice per search.
    expect(parseClientFromEnv(env)).toBe(parseClientFromEnv(env));
  });

  it("is the replay reader in replay mode, with no key, and never calls fetch even with one", async () => {
    const f = fakeFetch(() => json(answer));
    const replay = parseClientFromEnv({ LLM_MODE: "replay" }, { fetch: f });
    expect(replay).not.toBeNull();
    const withKey = parseClientFromEnv({ LLM_MODE: "replay", ANTHROPIC_API_KEY: KEY }, { fetch: f });
    await expect(withKey!.messages.create(buildParseRequest("a sentence nobody recorded"), { maxRetries: 0 })).rejects.toBeInstanceOf(ReplayMissError);
    expect(f.calls).toHaveLength(0);
  });

  it("refuses an LLM_MODE it does not know", () => {
    expect(() => parseClientFromEnv({ LLM_MODE: "record", ANTHROPIC_API_KEY: KEY })).toThrow(/LLM_MODE/);
  });
});

describe("the live client: what it sends", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("posts exactly the request parse/request.ts builds, with the key in its header, to api.anthropic.com", async () => {
    // An environment that tries to send the key elsewhere is ignored (anthropic.ts sets baseURL).
    vi.stubEnv("ANTHROPIC_BASE_URL", "http://127.0.0.1:9/elsewhere");
    const f = fakeFetch(() => json(answer));
    const client = parseClientFromEnv(env, { fetch: f })!;
    const params = buildParseRequest("remote engineer in Portugal");
    const res = await client.messages.create(params, { maxRetries: 0 });

    expect(f.calls).toHaveLength(1);
    const { url, init } = f.calls[0]!;
    expect(url).toBe("https://api.anthropic.com/v1/messages");
    expect(init.method).toBe("POST");
    // SDK 1.x sends the key as a bearer token, not as x-api-key (found by this test, PR 9b).
    expect(headerOf(init, "authorization")).toBe(`Bearer ${KEY}`);
    expect(headerOf(init, "anthropic-version")).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(JSON.parse(String(init.body))).toEqual(params);
    expect(readParseResponse(res).ok).toBe(true);
  });

  it.each([
    ["a 500", () => json({ type: "error", error: { type: "api_error", message: "boom" } }, 500), 500],
    ["a 529", () => json({ type: "error", error: { type: "overloaded_error", message: "busy" } }, 529), 529],
    ["a 429", () => json({ type: "error", error: { type: "rate_limit_error", message: "slow down" } }, 429), 429],
  ])("sends once on %s: the SDK does not retry", async (_name, respond, status) => {
    const f = fakeFetch(respond);
    const client = parseClientFromEnv(env, { fetch: f })!;
    await expect(client.messages.create(buildParseRequest("q"), { maxRetries: 0 })).rejects.toMatchObject({ status });
    expect(f.calls).toHaveLength(1);
  });

  it("sends once when the connection fails", async () => {
    const f = fakeFetch(() => Promise.reject(new TypeError("fetch failed")));
    const client = parseClientFromEnv(env, { fetch: f })!;
    await expect(client.messages.create(buildParseRequest("q"), { maxRetries: 0 })).rejects.toThrow();
    expect(f.calls).toHaveLength(1);
  });

  it(`gives up on its own after ${PARSE_TIMEOUT_MS} ms, once`, { timeout: 10_000 }, async () => {
    hang.calls.length = 0;
    const client = parseClientFromEnv(env, { fetch: hang })!;
    const t0 = performance.now();
    await expect(client.messages.create(buildParseRequest("q"), { maxRetries: 0 })).rejects.toThrow(/timed out/i);
    const ms = performance.now() - t0;
    expect(ms).toBeGreaterThanOrEqual(PARSE_TIMEOUT_MS - 50);
    expect(ms).toBeLessThan(PARSE_TIMEOUT_MS + 1_500);
    expect(hang.calls).toHaveLength(1);
  });
});

describe("the page's own client: no options, the line the search page runs", () => {
  beforeEach(() => {
    pageFetch.calls.length = 0;
    pageRespond = () => json(answer);
  });

  it(`gives up after ${PARSE_TIMEOUT_MS} ms, once, with no deadline of the caller's`, { timeout: 10_000 }, async () => {
    pageRespond = (_url, init) => hang(_url, init);
    const client = parseClientFromEnv({ ANTHROPIC_API_KEY: `${KEY}-page-timeout` })!;
    const t0 = performance.now();
    await expect(client.messages.create(buildParseRequest("q"), { maxRetries: 0 })).rejects.toThrow(/timed out/i);
    const ms = performance.now() - t0;
    expect(ms).toBeGreaterThanOrEqual(PARSE_TIMEOUT_MS - 50);
    expect(ms).toBeLessThan(PARSE_TIMEOUT_MS + 1_500);
    expect(pageFetch.calls).toHaveLength(1);
  });

  it("the same key gets the same client; another key (a rotation) gets a client that sends the other key", async () => {
    const first = { ANTHROPIC_API_KEY: `${KEY}-first` };
    const second = { ANTHROPIC_API_KEY: `${KEY}-second` };
    const a = parseClientFromEnv(first)!;
    expect(parseClientFromEnv(first)).toBe(a);
    await a.messages.create(buildParseRequest("q"), { maxRetries: 0 });
    const b = parseClientFromEnv(second)!;
    expect(b).not.toBe(a);
    await b.messages.create(buildParseRequest("q"), { maxRetries: 0 });
    expect(pageFetch.calls.map((c) => headerOf(c.init, "authorization"))).toEqual([`Bearer ${KEY}-first`, `Bearer ${KEY}-second`]);
    expect(pageFetch.calls.map((c) => c.url)).toEqual(["https://api.anthropic.com/v1/messages", "https://api.anthropic.com/v1/messages"]);
  });
});

describe("the caller's deadline", () => {
  it("a 200 ms signal ends the call well before the client's own timeout", async () => {
    hang.calls.length = 0;
    const client = parseClientFromEnv(env, { fetch: hang })!;
    const t0 = performance.now();
    await expect(client.messages.create(buildParseRequest("q"), { signal: AbortSignal.timeout(200), maxRetries: 0 })).rejects.toThrow();
    const ms = performance.now() - t0;
    expect(ms).toBeGreaterThanOrEqual(150);
    expect(ms).toBeLessThan(1_000);
    expect(hang.calls).toHaveLength(1);
  });
});

describe("nothing logs the key, the request body or the sentence", () => {
  let tdb: TestDatabase;
  const written: string[] = [];

  beforeAll(async () => {
    tdb = await createTestDatabase("parse_client");
  });
  afterAll(async () => {
    await tdb?.drop();
  });

  beforeEach(() => {
    written.length = 0;
    // The SDK reads ANTHROPIC_LOG when its log level is not set: debug would log request bodies.
    vi.stubEnv("ANTHROPIC_LOG", "debug");
    const keep = (...args: unknown[]) => {
      written.push(args.map((a) => (typeof a === "string" ? a : inspect(a, { depth: 8 }))).join(" "));
    };
    for (const m of ["log", "info", "warn", "error", "debug", "trace"] as const) vi.spyOn(console, m).mockImplementation(keep);
    const out = (chunk: unknown) => {
      written.push(String(chunk));
      return true;
    };
    vi.spyOn(process.stdout, "write").mockImplementation(out as typeof process.stdout.write);
    vi.spyOn(process.stderr, "write").mockImplementation(out as typeof process.stderr.write);
  });
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllEnvs();
  });

  async function run(fetchImpl: typeof fetch, timeoutMs?: number) {
    // No onError: the real default (console.error) is what is under test.
    const client = parseClientFromEnv(env, { fetch: fetchImpl })!;
    return parseQuery({ sql: tdb.sql, client, clock: { now: () => Date.now() } }, SENTENCE, { noCache: true, ...(timeoutMs ? { timeoutMs } : {}) });
  }

  async function expectNoMarker() {
    const ledger = await tdb.sql<{ row: string }[]>`select row_to_json(u)::text as row from llm_usage u`;
    const everything = [...written, ...ledger.map((r) => r.row)].join("\n");
    expect(everything).not.toContain(MARKER);
    expect(everything).not.toContain(KEY);
    expect(everything).not.toContain("KEYMARKER");
  }

  it.each([
    ["an answer", () => json(answer), "ok"],
    ["a 400 that quotes the request back", () => json({ type: "error", error: { type: "invalid_request_error", message: `bad: ${SENTENCE} ${KEY}` } }, 400), "api_error"],
    ["a 500", () => json({ type: "error", error: { type: "api_error", message: "boom" } }, 500), "api_error"],
    ["a connection failure", () => Promise.reject(new TypeError(`fetch failed for ${SENTENCE}`)), "api_error"],
    ["a refusal", () => json({ ...answer, stop_reason: "refusal", stop_details: { type: "refusal", category: null, explanation: null } }), "model_refused"],
    ["broken JSON", () => json({ ...answer, content: [{ type: "text", text: `{"semantic_query": "${MARKER}` }] }), "invalid_output"],
  ])("on %s", async (_name, respond, outcome) => {
    const res = await run(fakeFetch(respond as (url: string, init: RequestInit) => Promise<Response> | Response));
    expect(res.ok ? "ok" : res.failure.reason).toBe(outcome);
    await expectNoMarker();
  });

  it("on a timeout", async () => {
    const res = await run(hang, 200);
    expect(res.ok ? "ok" : res.failure.reason).toBe("timeout");
    await expectNoMarker();
  });

  it("and the check itself would see a marker that was logged", async () => {
    console.error("query parse:", { params: buildParseRequest(SENTENCE) satisfies ParseRequest });
    expect(written.join("\n")).toContain(MARKER);
  });
});
