// parseQuery against a real Postgres (the app database's tables: llm_usage, query_cache), with a fake
// Anthropic client behind callClaude. Every failure falls back; only a valid parse is cached.
// PR 9a. No request leaves the machine.

import postgres from "postgres";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { createTestDatabase, type TestDatabase } from "../../db/test-support/db";
import type { LlmClient, LlmRequestOptions } from "../budget";
import { parseCacheKey, parseQuery, PARSE_TIMEOUT_MS, type ParseDeps } from "./parse-query";
import { PARSE_MODEL, type ParseRequest, type ParseResponse } from "./request";
import type { ParseOutput } from "./schema";

let tdb: TestDatabase;
const errors: unknown[] = [];
const clock = { now: () => Date.now() };

const output: ParseOutput = {
  semantic_query: "backend engineer",
  keywords: ["Elixir"],
  filters: {
    workplace: ["remote"],
    countries: ["PT"],
    regions: [],
    salary_min: { amount: 60_000, currency: "EUR" },
    seniority: ["senior"],
    function: ["engineering"],
    employment_type: [],
    posted_within_days: null,
    companies: [],
  },
  not_filterable: ["in Porto"],
};

const ok = (body: unknown = output, over: Partial<ParseResponse> = {}): ParseResponse => ({
  model: PARSE_MODEL,
  usage: { input_tokens: 1_500, output_tokens: 200 },
  stop_reason: "end_turn",
  content: [{ type: "text", text: typeof body === "string" ? body : JSON.stringify(body) }],
  ...over,
});

type Answer = (p: ParseRequest, o: LlmRequestOptions) => Promise<ParseResponse> | ParseResponse;

function fake(answer: Answer = () => ok()) {
  const calls: { params: ParseRequest; options: LlmRequestOptions }[] = [];
  const client: LlmClient<ParseRequest, ParseResponse> = {
    messages: {
      create: async (params, options) => {
        calls.push({ params, options });
        return answer(params, options);
      },
    },
  };
  return { client, calls };
}

const deps = (client: LlmClient<ParseRequest, ParseResponse>, over: Partial<ParseDeps> = {}): ParseDeps => ({
  sql: tdb.sql,
  client,
  clock,
  onError: (e) => errors.push(e),
  ...over,
});

async function usageRows() {
  return tdb.sql<{ kind: string; model: string; outcome: string; cost_usd: string; input_tokens: number; output_tokens: number; ms: number | null }[]>`
    select kind, model, outcome, cost_usd::text, input_tokens, output_tokens, ms from llm_usage order by id`;
}
async function cacheRows() {
  return tdb.sql<{ hash: string; model: string; text: string; parsed: unknown; embedding: boolean }[]>`
    select hash, model, text, parsed, embedding is not null as embedding from query_cache order by text`;
}

beforeAll(async () => {
  tdb = await createTestDatabase("parse");
});
afterAll(async () => {
  await tdb?.drop();
});
beforeEach(async () => {
  await tdb.sql`truncate llm_usage, query_cache restart identity`;
  errors.length = 0;
});

describe("a valid parse", () => {
  it("is mapped to search filters, recorded in llm_usage as query_parse, and cached", async () => {
    const { client, calls } = fake();
    const r = await parseQuery(deps(client), "  remote senior\tElixir backend engineer in Porto, 60k  ", { ipHash: "h1" });
    expect(r).toMatchObject({
      ok: true,
      source: "model",
      model: PARSE_MODEL,
      query: "remote senior Elixir backend engineer in Porto, 60k",
      semanticQuery: "backend engineer",
      keywords: ["Elixir"],
      notFilterable: ["in Porto"],
      dropped: [],
      call: { usageId: 1, costUsd: "0.000250" },
    });
    expect(r.filters).toMatchObject({ workplace: ["remote"], countries: ["PT"], seniority: ["senior"], functions: ["engineering"], salaryMinEur: 60_000 });
    expect(calls).toHaveLength(1);
    expect(calls[0]!.params.messages[0].content).toBe("<query>remote senior Elixir backend engineer in Porto, 60k</query>");
    expect(calls[0]!.options).toMatchObject({ maxRetries: 0 });
    expect(calls[0]!.options.signal).toBeInstanceOf(AbortSignal);
    expect(await usageRows()).toEqual([
      { kind: "query_parse", model: PARSE_MODEL, outcome: "ok", cost_usd: "0.000250", input_tokens: 1_500, output_tokens: 200, ms: expect.any(Number) },
    ]);
    const cached = await cacheRows();
    expect(cached).toEqual([
      {
        hash: parseCacheKey("remote senior Elixir backend engineer in Porto, 60k"),
        model: PARSE_MODEL,
        text: "remote senior Elixir backend engineer in Porto, 60k",
        parsed: { output, dropped: [] },
        embedding: false,
      },
    ]);
    expect(errors).toEqual([]);
  });

  it("the second identical call (same after normalising) makes 0 client calls and 0 llm_usage rows", async () => {
    const { client, calls } = fake();
    const first = await parseQuery(deps(client), "remote senior Elixir engineer");
    const second = await parseQuery(deps(client), " remote  senior Elixir engineer ");
    expect(calls).toHaveLength(1);
    expect(await usageRows()).toHaveLength(1);
    expect(second).toEqual({ ...first, source: "cache", call: null });
  });

  it("the cache key includes the model: another model's entry is not served", async () => {
    const q = "remote senior Elixir engineer";
    expect(parseCacheKey(q, "claude-haiku-5-5")).not.toBe(parseCacheKey(q, "claude-sonnet-5-5"));
    expect(parseCacheKey(q, PARSE_MODEL, "v1")).not.toBe(parseCacheKey(q, PARSE_MODEL, "v2"));
    // A row under another model's key, holding a different answer.
    const other = { output: { ...output, semantic_query: "from another model" }, dropped: [] };
    await tdb.sql`insert into query_cache (hash, model, text, parsed)
                  values (${parseCacheKey(q, "claude-sonnet-5-5")}, 'claude-sonnet-5-5', ${q}, ${JSON.stringify(other)}::jsonb)`;
    const { client, calls } = fake();
    const r = await parseQuery(deps(client), q);
    expect(calls).toHaveLength(1);
    expect(r).toMatchObject({ ok: true, source: "model", semanticQuery: "backend engineer" });
  });

  it("parse rows live in their own key space: an embedding row for the same text is untouched", async () => {
    const q = "remote senior Elixir engineer";
    const { queryHash } = await import("../../rag/query-cache");
    await tdb.sql`insert into query_cache (hash, model, text) values (${queryHash(q)}, 'voyage-4@512', ${q})`;
    const { client } = fake();
    await parseQuery(deps(client), q);
    const rows = await tdb.sql<{ model: string; parsed: unknown }[]>`select model, parsed from query_cache order by model`;
    expect(rows).toEqual([
      { model: PARSE_MODEL, parsed: { output, dropped: [] } },
      { model: "voyage-4@512", parsed: null },
    ]);
  });

  it("a cached row is validated again: unknown enum values in it are dropped and reported", async () => {
    const q = "remote work";
    const stale = { output: { ...output, filters: { ...output.filters, workplace: ["remote", "metaverse"] } }, dropped: ["function: \"devops\""] };
    await tdb.sql`insert into query_cache (hash, model, text, parsed) values (${parseCacheKey(q)}, ${PARSE_MODEL}, ${q}, ${JSON.stringify(stale)}::jsonb)`;
    const { client, calls } = fake();
    const r = await parseQuery(deps(client), q);
    expect(calls).toHaveLength(0);
    expect(r).toMatchObject({ ok: true, source: "cache", dropped: ['function: "devops"', 'workplace: "metaverse"'] });
    expect(r.filters.workplace).toEqual(["remote"]);
  });

  it("a row written before a closed list changed is cleaned on read: the stale value is dropped by the cache read itself", async () => {
    // "Freelance" is not an employment type. The cache read reports it under the §8 field name;
    // if only parseSearchRequest caught it, the report would say "employmentTypes".
    const q = "freelance designer";
    const stale = { output: { ...output, filters: { ...output.filters, employment_type: ["Contract", "Freelance"] } }, dropped: [] };
    await tdb.sql`insert into query_cache (hash, model, text, parsed) values (${parseCacheKey(q)}, ${PARSE_MODEL}, ${q}, ${JSON.stringify(stale)}::jsonb)`;
    const { client, calls } = fake();
    const r = await parseQuery(deps(client), q);
    expect(calls).toHaveLength(0);
    expect(r).toMatchObject({ ok: true, source: "cache" });
    expect(r.dropped).toEqual(['employment_type: "Freelance"']);
    expect(r.filters.employmentTypes).toEqual(["Contract"]);
  });

  it("noCache does not read a cached row: the client is called and the answer comes from the model", async () => {
    const { client, calls } = fake();
    await parseQuery(deps(client), "remote rust");
    expect(await cacheRows()).toHaveLength(1);
    const r = await parseQuery(deps(client), "remote rust", { noCache: true });
    expect(calls).toHaveLength(2);
    expect(r).toMatchObject({ ok: true, source: "model" });
  });

  it("the llm_usage row carries the visitor's IP hash, and null when none is given", async () => {
    const { client } = fake();
    await parseQuery(deps(client), "remote rust", { ipHash: "hash-of-visitor" });
    await parseQuery(deps(client), "remote go");
    const rows = await tdb.sql<{ ip_hash: string | null }[]>`select ip_hash from llm_usage order by id`;
    expect(rows).toEqual([{ ip_hash: "hash-of-visitor" }, { ip_hash: null }]);
  });

  it("noCache reads nothing and writes nothing", async () => {
    const { client, calls } = fake();
    await parseQuery(deps(client), "remote rust", { noCache: true });
    await parseQuery(deps(client), "remote rust", { noCache: true });
    expect(calls).toHaveLength(2);
    expect(await cacheRows()).toEqual([]);
  });
});

/** The typed fallback every failure returns. */
function expectFallback(r: Awaited<ReturnType<typeof parseQuery>>, query: string) {
  expect(r.ok).toBe(false);
  expect(r).toMatchObject({ query, semanticQuery: query, keywords: [], notFilterable: [], dropped: [] });
  expect(r.filters).toEqual({
    workplace: [],
    includeUnknownWorkplace: false,
    countries: [],
    regions: [],
    functions: [],
    seniority: [],
    employmentTypes: [],
    companies: [],
    salaryMinEur: null,
    includeNoSalary: false,
    postedWithinDays: null,
  });
  if (!r.ok) expect(r.message.length).toBeGreaterThan(0);
}

describe("every failure falls back to an unfiltered search, and none is cached", () => {
  it("a refusal (stop_reason refusal): fallback, the call is paid and recorded, nothing cached", async () => {
    const { client, calls } = fake(() => ok(output, { stop_reason: "refusal", stop_details: { type: "refusal", category: "general_harms" } }));
    const r = await parseQuery(deps(client), "remote rust");
    expectFallback(r, "remote rust");
    expect(r).toMatchObject({ failure: { reason: "model_refused", category: "general_harms" } });
    expect(await cacheRows()).toEqual([]);
    expect(await usageRows()).toMatchObject([{ outcome: "ok", cost_usd: "0.000250" }]);
    // Not cached: the same query asks again.
    await parseQuery(deps(client), "remote rust");
    expect(calls).toHaveLength(2);
  });

  it(`a timeout at ${PARSE_TIMEOUT_MS} ms: the request is aborted, the row keeps its worst case`, async () => {
    let aborted: AbortSignal | undefined;
    const { client } = fake(
      (_p, o) =>
        new Promise<ParseResponse>((_resolve, reject) => {
          // Answers only when aborted: a timer that merely stopped waiting would hang this test.
          aborted = o.signal;
          o.signal?.addEventListener("abort", () => reject(o.signal?.reason));
        }),
    );
    const start = Date.now();
    const r = await parseQuery(deps(client), "remote rust");
    const elapsed = Date.now() - start;
    expectFallback(r, "remote rust");
    expect(r).toMatchObject({ failure: { reason: "timeout" } });
    expect(aborted?.aborted).toBe(true);
    expect((aborted?.reason as DOMException).name).toBe("TimeoutError");
    expect(elapsed).toBeGreaterThanOrEqual(PARSE_TIMEOUT_MS - 50);
    expect(elapsed).toBeLessThan(PARSE_TIMEOUT_MS + 1_500);
    expect(await cacheRows()).toEqual([]);
    // What callClaude records for an aborted call: an error row at the worst case, no tokens.
    const rows = await usageRows();
    expect(rows).toMatchObject([{ kind: "query_parse", outcome: "error", input_tokens: 0, output_tokens: 0 }]);
    console.log(`aborted parse settled at ${rows[0]!.cost_usd} USD after ${rows[0]!.ms} ms`);
    expect(Number(rows[0]!.cost_usd)).toBeGreaterThan(0.0005);
  });

  it.each([
    ["not JSON", ok("remote, senior, rust")],
    ["failing the schema", ok({ semantic_query: "x" })],
    ["cut off at max_tokens", ok(output, { stop_reason: "max_tokens" })],
  ])("invalid output (%s): fallback, nothing cached", async (_name, response) => {
    const { client, calls } = fake(() => response);
    const r = await parseQuery(deps(client), "remote rust");
    expectFallback(r, "remote rust");
    expect(r).toMatchObject({ failure: { reason: "invalid_output" } });
    expect(await cacheRows()).toEqual([]);
    await parseQuery(deps(client), "remote rust");
    expect(calls).toHaveLength(2);
  });

  it("the budget refusing: fallback with the budget's own message, no call made", async () => {
    const { client, calls } = fake();
    const r = await parseQuery(deps(client, { caps: { dayMicros: 0, monthMicros: 40_000_000 } }), "remote rust");
    expectFallback(r, "remote rust");
    expect(r).toMatchObject({ failure: { reason: "not_allowed", refusal: { reason: "call_exceeds_budget" } } });
    expect(calls).toHaveLength(0);
    expect(await usageRows()).toEqual([]);
  });

  it("the day's budget spent: fallback says automatic filters are paused", async () => {
    await tdb.sql`insert into llm_usage (at, kind, model, cost_usd, outcome) values (now(), 'cv_answer', 'claude-opus-5-5', '1.999900', 'ok')`;
    const { client, calls } = fake();
    const r = await parseQuery(deps(client), "remote rust");
    expectFallback(r, "remote rust");
    expect(r).toMatchObject({ failure: { reason: "not_allowed", refusal: { reason: "budget_exhausted", period: "day" } } });
    if (!r.ok) expect(r.message).toContain("paused");
    expect(calls).toHaveLength(0);
  });

  it("the ledger unreachable: fallback, no call made (fail closed)", async () => {
    const dead = postgres("postgres://nobody:nobody@127.0.0.1:1/none", { max: 1, connect_timeout: 2, onnotice: () => {} });
    try {
      const { client, calls } = fake();
      const r = await parseQuery(deps(client, { sql: dead }), "remote rust");
      expectFallback(r, "remote rust");
      expect(r).toMatchObject({ failure: { reason: "not_allowed", refusal: { reason: "unavailable", cause: "database" } } });
      expect(calls).toHaveLength(0);
      // Two errors reported: the cache read and the reservation.
      expect(errors).toHaveLength(2);
    } finally {
      await dead.end({ timeout: 1 });
    }
  });

  it("an API error: fallback with its status, settled at 0 by the budget's rule", async () => {
    const { client } = fake(() => {
      throw Object.assign(new Error("overloaded"), { status: 529 });
    });
    const r = await parseQuery(deps(client), "remote rust");
    expectFallback(r, "remote rust");
    expect(r).toMatchObject({ failure: { reason: "api_error", status: 529 } });
    expect(await usageRows()).toMatchObject([{ outcome: "error", cost_usd: "0.000000" }]);
  });

  it("an empty or over-long query: fallback before any call", async () => {
    const { client, calls } = fake();
    expect(await parseQuery(deps(client), " \u0000\t ")).toMatchObject({ ok: false, failure: { reason: "invalid_query" } });
    expect(await parseQuery(deps(client), "x".repeat(2_001))).toMatchObject({ ok: false, failure: { reason: "invalid_query" } });
    expect(calls).toHaveLength(0);
  });
});
