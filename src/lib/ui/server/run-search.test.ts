// The results page's search on the server: the limiter before search by meaning, and a search that
// never fails because of it; the test-states flag, which is off unless the server sets it. PR 7.

import { describe, expect, it, vi } from "vitest";
import type { Refusal } from "../../limits/refusal";
import type { SearchClient, SearchOutcome } from "../../search/client";
import type { SearchRequestInput } from "../../rag/search-schema";
import { makeResult, NOW } from "../../../test/search-fixtures";
import { EMPTY_FILTERS, parseAddress } from "../address";
import { runSearch, type RunDeps } from "./run-search";
import { checkSearchLimit, clientIp } from "./search-limit";
import { readTestState, TEST_STATES_ENV } from "./test-states";

const SECRET = "test-only-secret-0123456789abcdef0123456789";

function fakeClient(outcome: SearchOutcome = { ok: true, result: makeResult() }) {
  const calls: SearchRequestInput[] = [];
  const client: SearchClient = {
    mode: "in-process",
    search: async (input) => {
      calls.push(input);
      return outcome;
    },
    corpus: async () => ({ ok: true, corpus: { jobs: 1, companies: 1, chunks: 1, lastCrawlAt: null } }) as never,
    residence: async () => ({ ok: true, passages: [] }),
  };
  return { calls, client: () => client };
}

const address = (q: string, f?: string) => parseAddress({ q, f });

function deps(over: Partial<RunDeps> = {}): RunDeps {
  return { env: {}, ip: "203.0.113.9", now: NOW, testState: null, limit: async () => null, ...over };
}

describe("runSearch", () => {
  it("an empty query is invalid and sends nothing", async () => {
    const c = fakeClient();
    const limit = vi.fn(async () => null);
    expect(await runSearch(address("   ", "wp:remote"), deps({ client: c.client, limit }))).toEqual({ kind: "invalid", reason: "empty" });
    expect(c.calls).toHaveLength(0);
    expect(limit).not.toHaveBeenCalled();
  });

  it("a query over 2,000 characters is invalid and sends nothing", async () => {
    const c = fakeClient();
    expect(await runSearch({ q: "a".repeat(2001), filters: EMPTY_FILTERS }, deps({ client: c.client }))).toEqual({ kind: "invalid", reason: "too_long" });
    expect(c.calls).toHaveLength(0);
  });

  it("the limiter says yes: hybrid, with the address's filters", async () => {
    const c = fakeClient();
    const run = await runSearch(address("backend engineer", "wp:remote;pay:100000"), deps({ client: c.client }));
    expect(run).toMatchObject({ kind: "result", refusal: null });
    expect(c.calls[0]).toMatchObject({ query: "backend engineer", mode: "hybrid", filters: { workplace: ["remote"], salaryMinEur: 100_000 } });
  });

  it.each<[string, Refusal]>([
    ["rate limited per address", { ok: false, reason: "rate_limited", action: "search", scope: "ip", retryAt: new Date("2026-12-13T13:00:00Z") }],
    ["rate limited site-wide", { ok: false, reason: "rate_limited", action: "search", scope: "global", retryAt: new Date("2026-12-14T00:00:00Z") }],
    ["the counter not configured", { ok: false, reason: "unavailable", cause: "config" }],
    ["the counter down", { ok: false, reason: "unavailable", cause: "database" }],
  ])("the limiter refuses (%s): words only, still a result, refusal passed on", async (_name, refusal) => {
    const c = fakeClient();
    const run = await runSearch(address("backend engineer"), deps({ client: c.client, limit: async () => refusal }));
    expect(run).toMatchObject({ kind: "result", refusal });
    expect(c.calls[0]!.mode).toBe("text");
  });

  it("passes the visitor's address to the limiter", async () => {
    const limit = vi.fn(async () => null);
    await runSearch(address("x"), deps({ client: fakeClient().client, limit, ip: "198.51.100.4" }));
    expect(limit).toHaveBeenCalledWith("198.51.100.4");
  });

  it("invalid_input from the search is invalid (rejected); unavailable is unavailable", async () => {
    expect(await runSearch(address("x", "pay:abc"), deps({ client: fakeClient({ ok: false, reason: "invalid_input", issues: [] }).client }))).toEqual({ kind: "invalid", reason: "rejected" });
    expect(await runSearch(address("x"), deps({ client: fakeClient({ ok: false, reason: "unavailable", cause: "database" } as SearchOutcome).client }))).toEqual({ kind: "unavailable" });
  });

  it("a client that cannot be built is unavailable, not a crash", async () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    const run = await runSearch(address("x"), deps({ client: () => { throw new Error("bad SEARCH_SERVICE_URL"); } }));
    expect(run).toEqual({ kind: "unavailable" });
    error.mockRestore();
  });
});

describe("the test-states flag", () => {
  it("is ignored when the server variable is unset, empty or anything but 1", () => {
    for (const env of [{}, { [TEST_STATES_ENV]: "" }, { [TEST_STATES_ENV]: "0" }, { [TEST_STATES_ENV]: "true" }, { [TEST_STATES_ENV]: "yes" }]) {
      expect(readTestState(env, "meaning-timeout,paused-ip,unavailable,legacy")).toBeNull();
    }
  });

  it("an unset variable leaves a ?state= address showing the real search", async () => {
    const c = fakeClient();
    const params = { q: "backend", state: "unavailable" };
    const run = await runSearch(parseAddress(params), deps({ client: c.client, testState: readTestState({}, params.state) }));
    expect(run).toMatchObject({ kind: "result", refusal: null });
    expect(c.calls[0]!.mode).toBe("hybrid");
  });

  it("reads the states when the variable is 1", () => {
    expect(readTestState({ [TEST_STATES_ENV]: "1" }, "meaning-timeout,legacy")).toEqual({ degraded: "timeout", paused: null, outcome: null, legacy: true, parse: null });
    expect(readTestState({ [TEST_STATES_ENV]: "1" }, "meaning-bogus")).toEqual({ degraded: null, paused: null, outcome: null, legacy: false, parse: null });
    expect(readTestState({ [TEST_STATES_ENV]: "1" }, undefined)).toBeNull();
  });

  it("a degraded state asks for words only, skips the limiter and reports the detail", async () => {
    const c = fakeClient();
    const limit = vi.fn(async () => null);
    const run = await runSearch(address("x"), deps({ client: c.client, limit, testState: readTestState({ [TEST_STATES_ENV]: "1" }, "meaning-provider_error") }));
    expect(limit).not.toHaveBeenCalled();
    expect(c.calls[0]!.mode).toBe("text");
    expect(run.kind === "result" && run.result.mode).toEqual({ requested: "hybrid", used: "text", degraded: { reason: "embedder-failed", detail: "provider_error" } });
  });

  it("paused and outcome states", async () => {
    const on = { [TEST_STATES_ENV]: "1" };
    const paused = await runSearch(address("x"), deps({ client: fakeClient().client, testState: readTestState(on, "paused-ip") }));
    expect(paused.kind === "result" && paused.refusal).toEqual({ ok: false, reason: "rate_limited", action: "search", scope: "ip", retryAt: new Date("2026-12-13T13:00:00Z") });
    const c = fakeClient();
    expect(await runSearch(address("x"), deps({ client: c.client, testState: readTestState(on, "unavailable") }))).toEqual({ kind: "unavailable" });
    expect(await runSearch(address("x"), deps({ client: c.client, testState: readTestState(on, "invalid") }))).toEqual({ kind: "invalid", reason: "rejected" });
    expect(c.calls).toHaveLength(0);
  });
});

/** A stand-in for postgres.js: `begin` runs the callback with a tagged template that answers `rows`. */
function fakeSql(behaviour: "ok" | "full" | "throw" | "hang") {
  const tag = (async () => (behaviour === "full" ? [] : [{ count: 2 }])) as unknown as (...a: unknown[]) => Promise<unknown>;
  return Object.assign(tag, {
    begin: async (fn: (tx: typeof tag) => Promise<unknown>) => {
      if (behaviour === "throw") throw new Error("connection refused");
      if (behaviour === "hang") return new Promise(() => {});
      return fn(tag);
    },
  });
}

describe("checkSearchLimit never throws and never blocks", () => {
  const env = { IP_HASH_SECRET: SECRET };
  const quiet = () => {};
  const check = (behaviour: Parameters<typeof fakeSql>[0], over: { env?: Record<string, string>; timeoutMs?: number } = {}) =>
    checkSearchLimit({ env: over.env ?? env, sql: () => fakeSql(behaviour) as never, timeoutMs: over.timeoutMs, onError: quiet }, "203.0.113.9");

  it("a free slot: null (search by meaning may run)", async () => {
    expect(await check("ok")).toBeNull();
  });

  it("a full window: the rate_limited refusal", async () => {
    expect(await check("full")).toMatchObject({ ok: false, reason: "rate_limited", action: "search" });
  });

  it("no IP_HASH_SECRET: unavailable (config), so words only", async () => {
    expect(await check("ok", { env: {} })).toEqual({ ok: false, reason: "unavailable", cause: "config" });
  });

  it("a database error: unavailable (database)", async () => {
    expect(await check("throw")).toEqual({ ok: false, reason: "unavailable", cause: "database" });
  });

  it("a pool that cannot even be built: unavailable (database)", async () => {
    const run = checkSearchLimit({ env, sql: () => { throw new Error("bad url"); }, onError: quiet }, null);
    expect(await run).toEqual({ ok: false, reason: "unavailable", cause: "database" });
  });

  it("no answer in time: unavailable (database), after the time limit, not 30 s", async () => {
    const started = Date.now();
    expect(await check("hang", { timeoutMs: 50 })).toEqual({ ok: false, reason: "unavailable", cause: "database" });
    expect(Date.now() - started).toBeLessThan(1000);
  });
});

/**
 * A stand-in for postgres.js that keeps rate_limits in memory: each insert's values are
 * (key, window start, max), as takeSlot sends them.
 */
function countingSql() {
  const counts = new Map<string, number>();
  const tag = (async (_strings: TemplateStringsArray, ...values: unknown[]) => {
    if (values.length < 3) return [];
    const key = `${String(values[0])}|${String(values[1])}`;
    const max = Number(values[2]);
    const now = counts.get(key) ?? 0;
    if (now >= max) return [];
    counts.set(key, now + 1);
    return [{ count: now + 1 }];
  }) as unknown as (...a: unknown[]) => Promise<unknown>;
  return Object.assign(tag, { begin: async (fn: (tx: typeof tag) => Promise<unknown>) => fn(tag) });
}

describe("checkSearchLimit counts each visitor's address apart", () => {
  it("120 searches by meaning an hour per address; another address is not paused", async () => {
    const sql = countingSql();
    const deps = { env: { IP_HASH_SECRET: SECRET }, sql: () => sql as never, onError: () => {} };
    for (let i = 0; i < 120; i++) expect(await checkSearchLimit(deps, "203.0.113.9")).toBeNull();
    expect(await checkSearchLimit(deps, "203.0.113.9")).toMatchObject({ reason: "rate_limited", scope: "ip" });
    expect(await checkSearchLimit(deps, "198.51.100.4")).toBeNull();
  });
});

describe("clientIp", () => {
  const headers = (h: Record<string, string>) => ({ get: (n: string) => h[n] ?? null });
  it("prefers x-real-ip, then the first x-forwarded-for, else null", () => {
    expect(clientIp(headers({ "x-real-ip": " 203.0.113.9 ", "x-forwarded-for": "198.51.100.1" }))).toBe("203.0.113.9");
    expect(clientIp(headers({ "x-forwarded-for": "198.51.100.1, 10.0.0.1" }))).toBe("198.51.100.1"); // public-hygiene: allow (synthetic private IP)
    expect(clientIp(headers({}))).toBeNull();
  });
});
