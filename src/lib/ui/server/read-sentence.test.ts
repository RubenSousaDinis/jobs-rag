// Reading the sentence on the server (PR 9c): with no model client the page is PR 7's exactly; `f`
// means "by hand, read nothing"; the parse limit is passed to parseQuery; the test states never work
// on Vercel's production deployment.

import { describe, expect, it, vi } from "vitest";
import type { Refusal } from "../../limits/refusal";
import { parseClientFromEnv, type ParseClient } from "../../llm/parse/client-from-env";
import type { ParseDeps } from "../../llm/parse/parse-query";
import { NOW } from "../../../test/search-fixtures";
import { EMPTY_FILTERS, parseAddress } from "../address";
import { readSentence, readsSentences, searchFiltersFor, searchQueryFor, type ReadDeps } from "./read-sentence";
import { PARSE_STATES, readTestState, stressNotFilterable, testParse, testStatesOn, TEST_STATES_ENV } from "./test-states";

const address = (q: string, f?: string) => parseAddress({ q, f });

const fakeClient = (): ParseClient => ({
  messages: {
    create: vi.fn(async () => {
      throw new Error("no model call in this test");
    }),
  },
});

function deps(over: Partial<ReadDeps> = {}): ReadDeps {
  return { env: {}, ip: "203.0.113.9", now: NOW, testState: null, ...over };
}

describe("no model client (no key, not replay): the page is PR 7's", () => {
  it("parseClientFromEnv gives no client without a key or replay (PR 9b: a key gives the real one)", () => {
    for (const env of [{}, { ANTHROPIC_API_KEY: "" }, { NODE_ENV: "production" }, { [TEST_STATES_ENV]: "1" }]) {
      expect(parseClientFromEnv(env)).toBeNull();
    }
    expect(parseClientFromEnv({ ANTHROPIC_API_KEY: "sk-test-not-a-key" })).not.toBeNull();
  });

  it("reads nothing: no cache read, no limit, no ledger, no notice", async () => {
    const limit = vi.fn(async () => ({ ok: true as const, ipHash: "h" }));
    const parseDeps = vi.fn();
    expect(await readSentence(address("backend engineer, remote in the EU"), false, deps({ limit, parseDeps }))).toBeNull();
    expect(limit).not.toHaveBeenCalled();
    expect(parseDeps).not.toHaveBeenCalled();
  });

  it("does not switch PR 9's address rule on; a key or replay does (PR 9b)", () => {
    expect(readsSentences({})).toBe(false);
    expect(readsSentences({ ANTHROPIC_API_KEY: "sk-test-not-a-key" })).toBe(true);
    expect(readsSentences({ LLM_MODE: "replay" })).toBe(true);
  });
});

describe("with a client", () => {
  it("f present, even empty, means filters by hand: nothing is read", async () => {
    const client = fakeClient();
    expect(await readSentence(address("backend", ""), true, deps({ client: () => client }))).toBeNull();
    expect(await readSentence(address("backend", "wp:remote"), true, deps({ client: () => client }))).toBeNull();
    expect(client.messages.create).not.toHaveBeenCalled();
  });

  it("an empty or over-long sentence is PR 7's invalid state: nothing is read", async () => {
    const limit = vi.fn();
    expect(await readSentence(address("   "), false, deps({ client: fakeClient, limit }))).toBeNull();
    expect(await readSentence(address("a".repeat(2_001)), false, deps({ client: fakeClient, limit }))).toBeNull();
    expect(limit).not.toHaveBeenCalled();
  });

  it("asks the parse limit after the cache and times the step; a refusal reaches the page as 6.2's words", async () => {
    const refusal: Refusal = { ok: false, reason: "rate_limited", action: "parse", scope: "ip", retryAt: new Date("2026-12-13T13:00:00Z") };
    const order: string[] = [];
    // A cache read that fails is reported and skipped (parseQuery's rule); then the limit says no.
    const sql = (() => {
      order.push("cache");
      throw new Error("no database in this test");
    }) as unknown as ParseDeps["sql"];
    const limit = vi.fn(async () => {
      order.push("limit");
      return refusal;
    });
    const client = fakeClient();
    let t = 100;
    const run = await readSentence(
      address("backend engineer, remote"),
      false,
      deps({ client: () => client, limit, parseDeps: (c) => ({ sql, client: c, clock: { now: () => 0 }, onError: () => {} }), clock: () => (t += 7) }),
    );
    expect(order).toEqual(["cache", "limit"]);
    expect(client.messages.create).not.toHaveBeenCalled();
    expect(run?.ms).toBe(7);
    expect(run?.result).toMatchObject({ ok: false, failure: { reason: "not_allowed", refusal }, message: "This address has had 30 sentences read this hour. Automatic filters are back at 13:00 UTC." });
  });
});

describe("the string and the filters the search runs with", () => {
  it("is the visitor's whole sentence (P5), whatever the model read", () => {
    const run = testParse("model", "backend engineer, Python, remote in the EU", NOW);
    expect(run.result.ok && run.result.semanticQuery).toBe("backend engineer Python");
    expect(searchQueryFor("backend engineer, Python, remote in the EU", run)).toBe("backend engineer, Python, remote in the EU");
    expect(searchQueryFor("x", null)).toBe("x");
  });

  it("the reading's filters when it succeeded, else the address's (none)", () => {
    const a = address("backend");
    expect(searchFiltersFor(a, testParse("model", "backend", NOW)).regions).toEqual(["EU"]);
    expect(searchFiltersFor(a, testParse("timeout", "backend", NOW))).toEqual(EMPTY_FILTERS);
    expect(searchFiltersFor(a, null)).toEqual(EMPTY_FILTERS);
  });
});

describe("the test states of the reading", () => {
  const on = { [TEST_STATES_ENV]: "1" };

  it("never work on Vercel's production deployment, whatever the variable says", () => {
    const prod = { ...on, VERCEL_ENV: "production" };
    expect(testStatesOn(prod)).toBe(false);
    expect(readTestState(prod, "parse-model")).toBeNull();
    expect(readTestState(prod, "meaning-timeout")).toBeNull();
    expect(readsSentences(prod)).toBe(false);
    // A preview deployment or a local server with the variable may use them.
    expect(testStatesOn({ ...on, VERCEL_ENV: "preview" })).toBe(true);
    expect(testStatesOn({})).toBe(false);
  });

  it("reads parse-<state>, alone or with another part", () => {
    expect(readTestState(on, "parse-paused-ip,paused-ip")).toMatchObject({ parse: "paused-ip", paused: "ip" });
    expect(readTestState(on, "parse-bogus")).toMatchObject({ parse: null });
    expect(readsSentences(on)).toBe(true);
  });

  it("gives the page a reading without any client, database or limit", async () => {
    const limit = vi.fn();
    const run = await readSentence(address("backend"), false, deps({ env: on, testState: readTestState(on, "parse-cache"), limit }));
    expect(run).toMatchObject({ ms: 3.1, result: { ok: true, source: "cache", call: null } });
    expect(limit).not.toHaveBeenCalled();
    // f wins over a test state: by hand is by hand.
    expect(await readSentence(address("backend", ""), true, deps({ env: on, testState: readTestState(on, "parse-model") }))).toBeNull();
  });

  it.each(PARSE_STATES)("parse-%s builds a result of the real type", (state) => {
    const { result, ms } = testParse(state, "backend", NOW);
    expect(ms).toBeGreaterThan(0);
    expect(result.query).toBe("backend");
    if (!result.ok) expect(result.message.length).toBeGreaterThan(0);
  });

  it("parse-stress: 20 values of 200 characters, three carrying markup", () => {
    const nf = stressNotFilterable();
    expect(nf).toHaveLength(20);
    expect(nf.every((v) => v.length === 200)).toBe(true);
    expect(nf.slice(0, 3).map((v) => v.split(" ")[0])).toEqual(["<script>alert(1)</script>", "<img", "<b>bold</b>"]);
  });
});
