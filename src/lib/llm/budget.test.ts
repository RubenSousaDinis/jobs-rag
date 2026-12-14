// The spend ledger against a real Postgres, with a fake Anthropic client: reserve before sending,
// settle after, refuse when the worst case doesn't fit, fail closed, and hold under concurrency.
// PR 8. No request leaves the machine.

import postgres from "postgres";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { createTestDatabase, type TestDatabase } from "../db/test-support/db";
import { budgetAllows, callClaude, fallbackReserveMicros, planCall, type BudgetDeps, type LlmClient, type LlmParams, type LlmResponse } from "./budget";
import { BUDGET_CAPS } from "./budget-rules";
import { microsToUsd, usdToMicros } from "./prices";

const CONCURRENCY = 20;
const ROUNDS = 25;

interface Params extends LlmParams {
  messages: { role: "user"; content: string }[];
}

let tdb: TestDatabase;
let nowMs = 0;
const clock = { now: () => nowMs };
const errors: unknown[] = [];

/** A fake client that records what it was asked and answers with fixed usage. */
function fakeClient(answer: (p: Params) => Promise<LlmResponse> | LlmResponse = defaultAnswer) {
  const calls: Params[] = [];
  const client: LlmClient<Params, LlmResponse> = {
    messages: {
      create: async (params, options) => {
        expect(options.maxRetries).toBe(0);
        calls.push(params);
        return answer(params);
      },
    },
  };
  return { client, calls };
}

function defaultAnswer(p: Params): LlmResponse {
  return { model: p.model, usage: { input_tokens: 800, output_tokens: 300 } };
}

const parse = (text = "remote backend jobs in Portugal"): Params => ({
  model: "claude-haiku-5-5",
  max_tokens: 1_024,
  messages: [{ role: "user", content: text }],
});

// A CV-answer-sized request on Opus: ~31k tokens of input bound and 4k of output. Worst case ~$0.20.
const answer = (): Params => ({
  model: "claude-opus-5-5",
  max_tokens: 4_000,
  messages: [{ role: "user", content: "x".repeat(30_000) }],
});

function deps(client: LlmClient<Params, LlmResponse>): BudgetDeps<Params, LlmResponse> {
  return { sql: tdb.sql, client, clock, onError: (e) => errors.push(e) };
}

async function spend(atIso: string, usd: string, outcome = "ok") {
  await tdb.sql`
    insert into llm_usage (at, kind, model, cost_usd, outcome)
    values (${atIso}::timestamptz, 'cv_answer', 'claude-opus-5-5', ${usd}, ${outcome})`;
}

async function rows() {
  return tdb.sql<{ id: number; kind: string; model: string; cost_usd: string; outcome: string; input_tokens: number; output_tokens: number; ip_hash: string | null }[]>`
    select id::int, kind, model, cost_usd::text, outcome, input_tokens, output_tokens, ip_hash from llm_usage order by id`;
}

beforeAll(async () => {
  tdb = await createTestDatabase("budget", { max: CONCURRENCY + 1 });
});
afterAll(async () => {
  await tdb?.drop();
});
beforeEach(async () => {
  await tdb.sql`truncate llm_usage restart identity`;
  nowMs = Date.UTC(2026, 11, 12, 15, 0);
  errors.length = 0;
});

describe("a call within budget", () => {
  it("is sent once, and its row is settled to the real usage and cost", async () => {
    const { client, calls } = fakeClient();
    const r = await callClaude(deps(client), { kind: "query_parse", params: parse(), ipHash: "h1" });
    expect(r).toMatchObject({ ok: true, costUsd: "0.000230", usageId: 1 });
    expect(calls).toHaveLength(1);
    expect(await rows()).toEqual([
      { id: 1, kind: "query_parse", model: "claude-haiku-5-5", cost_usd: "0.000230", outcome: "ok", input_tokens: 800, output_tokens: 300, ip_hash: "h1" },
    ]);
  });

  it("prices by the model that answered", async () => {
    const { client } = fakeClient(() => ({ model: "claude-sonnet-5-5", usage: { input_tokens: 1_000, output_tokens: 0 } }));
    const r = await callClaude(deps(client), { kind: "cv_answer", params: answer() });
    expect(r).toMatchObject({ ok: true, costUsd: "0.002000" });
  });

  it("prices an answer under a dated snapshot ID at its real cost, with nothing reported", async () => {
    const { client } = fakeClient(() => ({ model: "claude-haiku-5-5-20261201", usage: { input_tokens: 800, output_tokens: 300 } }));
    const r = await callClaude(deps(client), { kind: "query_parse", params: parse() });
    expect(r).toMatchObject({ ok: true, costUsd: "0.000230", costIsWorstCase: false });
    expect(errors).toEqual([]);
    expect((await rows())[0]).toMatchObject({ model: "claude-haiku-5-5-20261201", cost_usd: "0.000230" });
  });

  it("keeps the worst case when the answering model has no price, and reports it", async () => {
    const { client } = fakeClient(() => ({ model: "claude-unknown", usage: { input_tokens: 1, output_tokens: 1 } }));
    const r = await callClaude(deps(client), { kind: "query_parse", params: parse() });
    expect(r).toMatchObject({ ok: true, costUsd: microsToUsd(planCall(parse()).worstCaseMicros), costIsWorstCase: true });
    expect(errors).toHaveLength(1);
    expect(String(errors[0])).toContain("claude-unknown");
  });
});

describe("server-side fallbacks (PR 10a)", () => {
  const withFallbacks = (fallbacks: unknown): Params => ({ ...answer(), fallbacks } as unknown as Params);

  it("reserves the requested model's worst case plus the dearest default target's", () => {
    const both = planCall(withFallbacks("default"));
    // Opus 5.5 at $4/$20 for the first attempt; its default targets (Opus 5, Opus 4.8) at $5/$25.
    const primary = Math.ceil((both.inputTokensBound * 4_000_000 + 4_000 * 20_000_000) / 1_000_000);
    const fallback = Math.ceil((both.inputTokensBound * 5_000_000 + 4_000 * 25_000_000) / 1_000_000);
    expect(both.worstCaseMicros).toBe(primary + fallback);
    // Without fallbacks the same request reserves only the first attempt.
    expect(planCall(answer()).worstCaseMicros).toBeLessThan(primary);
  });

  it("reserves every model of a named list, which may each run in turn", () => {
    const one = planCall(withFallbacks([{ model: "claude-opus-4-8" }]));
    const two = planCall(withFallbacks([{ model: "claude-opus-4-8" }, { model: "claude-opus-5" }]));
    const perFallback = (bound: number) => Math.ceil((bound * 5_000_000 + 4_000 * 25_000_000) / 1_000_000);
    const primary = (bound: number) => Math.ceil((bound * 4_000_000 + 4_000 * 20_000_000) / 1_000_000);
    expect(one.worstCaseMicros).toBe(primary(one.inputTokensBound) + perFallback(one.inputTokensBound));
    expect(two.worstCaseMicros).toBe(primary(two.inputTokensBound) + 2 * perFallback(two.inputTokensBound));
  });

  it("with targets at different prices, default routing reserves the dearest and a list reserves them all", () => {
    // Today's two default targets cost the same, so planCall alone can't tell max from min (review
    // round 1). The helper planCall uses can.
    expect(fallbackReserveMicros("default", [300_000, 900_000, 500_000])).toBe(900_000);
    expect(fallbackReserveMicros("list", [300_000, 900_000, 500_000])).toBe(1_700_000);
    expect(fallbackReserveMicros("default", [])).toBe(0);
  });

  it("a request may not name a fallback-only model as its own model", () => {
    expect(() => planCall({ model: "claude-opus-4-8", max_tokens: 10 })).toThrow(/no price/);
  });

  it("settles a fallback-served call at the sum of usage.iterations, each at its own model's rates", async () => {
    const { client } = fakeClient(() => ({
      model: "claude-opus-4-8",
      usage: {
        input_tokens: 10_000,
        output_tokens: 1_000,
        iterations: [
          // Opus 5.5 declined after 200 tokens of output: $0.04 + $0.004.
          { type: "message", model: "claude-opus-5-5", input_tokens: 10_000, output_tokens: 200 },
          // Opus 4.8 served the turn: $0.05 + $0.025.
          { type: "fallback_message", model: "claude-opus-4-8", input_tokens: 10_000, output_tokens: 1_000 },
        ],
      },
    }));
    const r = await callClaude(deps(client), { kind: "cv_answer", params: withFallbacks("default") });
    expect(r).toMatchObject({ ok: true, costUsd: "0.119000", costIsWorstCase: false });
    expect(errors).toEqual([]);
    expect((await rows())[0]).toMatchObject({ model: "claude-opus-4-8", cost_usd: "0.119000", outcome: "ok" });
  });

  it("prices an answer from a fallback-only model without iterations at that model's rates", async () => {
    const { client } = fakeClient(() => ({ model: "claude-opus-5", usage: { input_tokens: 1_000, output_tokens: 0 } }));
    expect(await callClaude(deps(client), { kind: "cv_answer", params: withFallbacks("default") })).toMatchObject({ ok: true, costUsd: "0.005000" });
  });

  it("keeps the worst case when an iteration's model has no price, and reports it", async () => {
    const params = withFallbacks("default");
    const { client } = fakeClient(() => ({
      model: "claude-opus-5-5",
      usage: { input_tokens: 1, output_tokens: 1, iterations: [{ type: "fallback_message", model: "claude-mystery", input_tokens: 1, output_tokens: 1 }] },
    }));
    const r = await callClaude(deps(client), { kind: "cv_answer", params });
    expect(r).toMatchObject({ ok: true, costUsd: microsToUsd(planCall(params).worstCaseMicros), costIsWorstCase: true });
    expect(String(errors[0])).toContain("claude-mystery");
  });

  it("prices a \"message\" iteration with a null model at the requested model: the shape of every real answer (PR 10b)", async () => {
    // The top-level model and the usage object exactly as the first real Opus 5.5 answer returned
    // them (scripts/match-measure.ts, 2026-12-14; the content, the CV's answer, left out): one
    // attempt, no fallback, model null. $4/M in, $20/M out: 0.038908 + 0.04712. Through callClaude,
    // so the request's model reaches the pricing by the real wiring.
    const { client } = fakeClient(() => ({
      model: "claude-opus-5-5",
      stop_reason: "end_turn",
      usage: {
        input_tokens: 9727,
        cache_creation_input_tokens: 0,
        cache_read_input_tokens: 0,
        cache_creation: { ephemeral_5m_input_tokens: 0, ephemeral_1h_input_tokens: 0 },
        iterations: [
          {
            input_tokens: 9727,
            output_tokens: 2356,
            cache_read_input_tokens: 0,
            cache_creation_input_tokens: 0,
            cache_creation: { ephemeral_5m_input_tokens: 0, ephemeral_1h_input_tokens: 0 },
            type: "message",
            model: null,
          },
        ],
        output_tokens: 2356,
        output_tokens_details: { thinking_tokens: 0 },
        service_tier: "standard",
        inference_geo: "global",
        speed: "standard",
      },
    }));
    const r = await callClaude(deps(client), { kind: "cv_answer", params: withFallbacks("default") });
    expect(r).toMatchObject({ ok: true, costUsd: "0.086028", costIsWorstCase: false });
    expect(errors).toEqual([]);
  });

  it.each([
    ["a dated snapshot of the requested model", "claude-opus-5-5-20261201"],
    ["a model this code has no price for", "claude-opus-5-5-preview"],
  ])("the null-model attempt is still the request's when the top-level model is %s", async (_name, model) => {
    const { client } = fakeClient(() => ({
      model,
      usage: { input_tokens: 9727, output_tokens: 2356, iterations: [{ type: "message", model: null, input_tokens: 9727, output_tokens: 2356 }] },
    }));
    expect(await callClaude(deps(client), { kind: "cv_answer", params: withFallbacks("default") })).toMatchObject({ ok: true, costUsd: "0.086028", costIsWorstCase: false });
  });

  it("a null-model \"message\" iteration keeps the worst case when another priced model answered (the guard)", async () => {
    const params = withFallbacks("default");
    const { client } = fakeClient(() => ({
      model: "claude-opus-4-8",
      usage: {
        input_tokens: 10_000,
        output_tokens: 1_000,
        iterations: [
          { type: "message", model: null, input_tokens: 10_000, output_tokens: 200 },
          { type: "fallback_message", model: "claude-opus-4-8", input_tokens: 10_000, output_tokens: 1_000 },
        ],
      },
    }));
    // The served model is Opus 4.8, so the null one can't be assumed to be the request's.
    const r = await callClaude(deps(client), { kind: "cv_answer", params });
    expect(r).toMatchObject({ ok: true, costUsd: microsToUsd(planCall(params).worstCaseMicros), costIsWorstCase: true });
    expect(String(errors[0])).toContain("a message iteration with no model");
  });

  it.each([
    ["a fallback_message with a null model", { type: "fallback_message", model: null, input_tokens: 1, output_tokens: 1 }],
    ["an iteration with no model field", { type: "compaction", input_tokens: 1, output_tokens: 1 }],
  ])("keeps the worst case for %s: it can't be placed (PR 10b)", async (_name, iteration) => {
    const params = withFallbacks("default");
    const { client } = fakeClient(() => ({ model: "claude-opus-5-5", usage: { input_tokens: 1, output_tokens: 1, iterations: [iteration] } }));
    const r = await callClaude(deps(client), { kind: "cv_answer", params });
    expect(r).toMatchObject({ ok: true, costUsd: microsToUsd(planCall(params).worstCaseMicros), costIsWorstCase: true });
    expect(String(errors[0])).toContain(`a ${iteration.type} iteration with no model`);
  });
});

describe("the $2/day stop", () => {
  it("refuses the call that would pass $2 before it is sent", async () => {
    const worst = planCall(answer()).worstCaseMicros;
    await spend("2026-12-12T01:00:00Z", microsToUsd(BUDGET_CAPS.dayMicros - worst + 1));
    const { client, calls } = fakeClient();
    const r = await callClaude(deps(client), { kind: "cv_answer", params: answer() });
    expect(r).toEqual({ ok: false, reason: "budget_exhausted", period: "day", resetsAt: new Date("2026-12-13T00:00:00Z") });
    expect(calls).toHaveLength(0);
    expect(await rows()).toHaveLength(1); // nothing reserved
  });

  it("allows the call whose worst case lands exactly on $2", async () => {
    const worst = planCall(answer()).worstCaseMicros;
    await spend("2026-12-12T01:00:00Z", microsToUsd(BUDGET_CAPS.dayMicros - worst));
    const { client, calls } = fakeClient();
    expect((await callClaude(deps(client), { kind: "cv_answer", params: answer() })).ok).toBe(true);
    expect(calls).toHaveLength(1);
  });

  it("counts open reservations, not only settled calls", async () => {
    await spend("2026-12-12T01:00:00Z", "1.990000", "reserved");
    const { client, calls } = fakeClient();
    expect(await callClaude(deps(client), { kind: "cv_answer", params: answer() })).toMatchObject({ ok: false, period: "day" });
    expect(calls).toHaveLength(0);
  });

  it("rolls over at 00:00 UTC", async () => {
    await spend("2026-12-12T01:00:00Z", "2.000000");
    const { client } = fakeClient();
    nowMs = Date.UTC(2026, 11, 12, 23, 59, 59, 999);
    expect(await callClaude(deps(client), { kind: "query_parse", params: parse() })).toMatchObject({ ok: false, period: "day" });
    nowMs = Date.UTC(2026, 11, 13, 0, 0, 0, 0);
    expect((await callClaude(deps(client), { kind: "query_parse", params: parse() })).ok).toBe(true);
  });
});

describe("the $40/month stop", () => {
  it("refuses when the month is spent, even on a fresh day", async () => {
    // Earlier days of the month: 10 x $3.9998 = $39.998. Today is untouched, so only the month binds.
    for (let day = 1; day <= 10; day++) await spend(`2026-12-${String(day).padStart(2, "0")}T12:00:00Z`, "3.999800");
    // $0.002 left: a parse (worst case ~$0.0006) still fits, an answer (~$0.20) does not.
    const { client, calls } = fakeClient();
    expect((await callClaude(deps(client), { kind: "query_parse", params: parse() })).ok).toBe(true);
    expect(await callClaude(deps(client), { kind: "cv_answer", params: answer() })).toEqual({
      ok: false,
      reason: "budget_exhausted",
      period: "month",
      resetsAt: new Date("2027-01-01T00:00:00Z"),
    });
    expect(calls).toHaveLength(1);
  });

  it("does not count last month or future rows", async () => {
    await spend("2026-11-30T23:59:59Z", "40.000000");
    await spend("2027-01-01T00:00:00Z", "40.000000");
    const { client } = fakeClient();
    expect((await callClaude(deps(client), { kind: "cv_answer", params: answer() })).ok).toBe(true);
  });
});

describe("a call that fails", () => {
  it("is settled at its worst case after a timeout, and the error is rethrown", async () => {
    const { client } = fakeClient(() => {
      throw new Error("Request timed out.");
    });
    await expect(callClaude(deps(client), { kind: "cv_answer", params: answer() })).rejects.toThrow("Request timed out.");
    const [row] = await rows();
    expect(row).toMatchObject({ outcome: "error", cost_usd: microsToUsd(planCall(answer()).worstCaseMicros) });
  });

  it("is settled at 0 after an HTTP error (assumed unbilled; PR 9 verifies)", async () => {
    const overloaded = Object.assign(new Error("Overloaded"), { status: 529 });
    const { client } = fakeClient(() => {
      throw overloaded;
    });
    await expect(callClaude(deps(client), { kind: "query_parse", params: parse() })).rejects.toBe(overloaded);
    expect((await rows())[0]).toMatchObject({ outcome: "error", cost_usd: "0.000000" });
  });

  it("passes the caller's abort signal to the client", async () => {
    const controller = new AbortController();
    let seen: AbortSignal | undefined;
    const client: LlmClient<Params, LlmResponse> = {
      messages: {
        create: async (p, options) => {
          seen = options.signal;
          return defaultAnswer(p);
        },
      },
    };
    await callClaude(deps(client), { kind: "query_parse", params: parse(), signal: controller.signal });
    expect(seen).toBe(controller.signal);
  });
});

describe("failing closed", () => {
  it("refuses without calling Anthropic when the database is unreachable, and reports why", async () => {
    const dead = postgres("postgres://nobody:nobody@127.0.0.1:1/none", { max: 1, connect_timeout: 2, onnotice: () => {} });
    const { client, calls } = fakeClient();
    try {
      const r = await callClaude({ ...deps(client), sql: dead }, { kind: "query_parse", params: parse() });
      expect(r).toEqual({ ok: false, reason: "unavailable", cause: "database" });
      expect(calls).toHaveLength(0);
      expect(errors).toHaveLength(1);
    } finally {
      await dead.end({ timeout: 1 });
    }
  });

  it("refuses a call whose worst case alone is over the daily cap", async () => {
    const huge: Params = { model: "claude-opus-5-5", max_tokens: 100_000, messages: [{ role: "user", content: "hi" }] };
    const { client, calls } = fakeClient();
    expect(await callClaude(deps(client), { kind: "cv_answer", params: huge })).toMatchObject({ ok: false, reason: "call_exceeds_budget" });
    expect(calls).toHaveLength(0);
  });

  it.each([
    ["an unpriced model", { model: "claude-opus-4-8", max_tokens: 10 }],
    ["max_tokens 0", { model: "claude-haiku-5-5", max_tokens: 0 }],
    ["fractional max_tokens", { model: "claude-haiku-5-5", max_tokens: 1.5 }],
    ["default fallbacks on a model with no known targets", { model: "claude-haiku-5-5", max_tokens: 10, fallbacks: "default" }],
    ["a fallback list naming an unpriced model", { model: "claude-opus-5-5", max_tokens: 10, fallbacks: [{ model: "claude-unknown" }] }],
    ["an empty fallback list", { model: "claude-opus-5-5", max_tokens: 10, fallbacks: [] }],
    ["fallbacks of another shape", { model: "claude-opus-5-5", max_tokens: 10, fallbacks: true }],
    ["fast mode", { model: "claude-opus-5-5", max_tokens: 10, speed: "fast" }],
    ["US-only inference", { model: "claude-opus-5-5", max_tokens: 10, inference_geo: "us" }],
    ["streaming", { model: "claude-opus-5-5", max_tokens: 10, stream: true }],
  ])("throws before reserving for %s", async (_name, params) => {
    const { client, calls } = fakeClient();
    await expect(callClaude(deps(client), { kind: "query_parse", params: params as unknown as Params })).rejects.toThrow();
    expect(calls).toHaveLength(0);
    expect(await rows()).toHaveLength(0);
  });
});

describe("concurrency", () => {
  it(`${CONCURRENCY} concurrent calls when only one fits: exactly one is sent, ${ROUNDS} rounds`, { timeout: 120_000 }, async () => {
    const worst = planCall(answer()).worstCaseMicros;
    const sentPerRound: number[] = [];

    for (let round = 0; round < ROUNDS; round++) {
      await tdb.sql`truncate llm_usage restart identity`;
      // Room for one worst case, not two.
      await spend("2026-12-12T01:00:00Z", microsToUsd(BUDGET_CAPS.dayMicros - 2 * worst + 1));

      // The client holds every request it receives until all N calls are decided (sent or refused).
      // If it answered at once, the winner would settle to its lower real cost and a later call
      // could fit legitimately; holding them tests the reservation itself. Every call reaches the
      // client or is refused, so the gate always opens. With the lock removed (PR 8's mutation run)
      // all 20 calls were sent in 24 of 25 rounds.
      let decided = 0;
      let open!: () => void;
      const gate = new Promise<void>((resolve) => (open = resolve));
      const bump = () => {
        if (++decided === CONCURRENCY) open();
      };
      const { client, calls } = fakeClient(async (p) => {
        bump();
        await gate;
        return defaultAnswer(p);
      });

      const results = await Promise.all(
        Array.from({ length: CONCURRENCY }, () =>
          callClaude(deps(client), { kind: "cv_answer", params: answer() }).then((r) => {
            if (!r.ok) bump();
            return r;
          }),
        ),
      );
      sentPerRound.push(calls.length);
      expect(results.filter((r) => r.ok)).toHaveLength(calls.length);
      expect(results.filter((r) => !r.ok).every((r) => !r.ok && r.reason === "budget_exhausted")).toBe(true);

      const [sum] = await tdb.sql<{ total: string }[]>`select sum(cost_usd)::text as total from llm_usage`;
      expect(usdToMicros(sum?.total ?? "0")).toBeLessThanOrEqual(BUDGET_CAPS.dayMicros);
    }
    expect(sentPerRound).toEqual(Array<number>(ROUNDS).fill(1));
  });
});

describe("budgetAllows: the same rule as reserve, read only (PR 10c)", () => {
  const worst = planCall(parse()).worstCaseMicros;
  const at = (micros: number) => ({ nowMs, micros });

  it("fits: ok, and no row is written", async () => {
    await spend("2026-12-12T09:00:00Z", "1.000000");
    const before = await rows();
    expect(await budgetAllows(tdb.sql, at(worst))).toEqual({ ok: true });
    expect(await rows()).toEqual(before);
  });

  it("refuses exactly where reserve would: at the day's cap, with the day's end", async () => {
    await spend("2026-12-12T09:00:00Z", microsToUsd(BUDGET_CAPS.dayMicros - worst));
    expect(await budgetAllows(tdb.sql, at(worst))).toEqual({ ok: true });
    expect(await budgetAllows(tdb.sql, at(worst + 1))).toEqual({ ok: false, reason: "budget_exhausted", period: "day", resetsAt: new Date("2026-12-13T00:00:00.000Z") });
    // The reservation agrees with the read on both sides of the line: one micro more spent, and
    // both refuse.
    const { client } = fakeClient();
    await spend("2026-12-12T09:00:01Z", "0.000001");
    expect(await budgetAllows(tdb.sql, at(worst))).toMatchObject({ ok: false, period: "day" });
    expect(await callClaude(deps(client), { kind: "query_parse", params: parse() })).toMatchObject({ ok: false, period: "day" });
    await tdb.sql`delete from llm_usage where cost_usd = 0.000001`;
    expect((await callClaude(deps(client), { kind: "query_parse", params: parse() })).ok).toBe(true);
  });

  it("counts open reservations, and yesterday not at all", async () => {
    const almost = microsToUsd(BUDGET_CAPS.dayMicros - worst + 1);
    await spend("2026-12-11T23:59:59Z", almost);
    await spend("2026-12-12T10:00:00Z", almost, "reserved");
    expect(await budgetAllows(tdb.sql, at(worst))).toMatchObject({ ok: false, period: "day" });
    await tdb.sql`truncate llm_usage`;
    await spend("2026-12-11T23:59:59Z", almost);
    expect(await budgetAllows(tdb.sql, at(worst))).toEqual({ ok: true });
  });

  it("a spent month says month, with the month's end", async () => {
    await spend("2026-12-01T00:00:00Z", microsToUsd(BUDGET_CAPS.monthMicros));
    expect(await budgetAllows(tdb.sql, at(worst))).toEqual({ ok: false, reason: "budget_exhausted", period: "month", resetsAt: new Date("2027-01-01T00:00:00.000Z") });
  });

  it("a call over a cap on its own is call_exceeds_budget; caps can be passed for tests", async () => {
    expect(await budgetAllows(tdb.sql, at(BUDGET_CAPS.dayMicros + 1))).toMatchObject({ ok: false, reason: "call_exceeds_budget" });
    expect(await budgetAllows(tdb.sql, { nowMs, micros: 10, caps: { dayMicros: 5, monthMicros: 100 } })).toMatchObject({ ok: false, reason: "call_exceeds_budget" });
  });

  it("a database error is thrown, for the caller to fail closed", async () => {
    const dead = postgres("postgres://nobody:nothing@127.0.0.1:1/none", { max: 1, connect_timeout: 1, onnotice: () => {} });
    try {
      await expect(budgetAllows(dead, at(worst))).rejects.toThrow();
    } finally {
      await dead.end({ timeout: 1 });
    }
  });
});
