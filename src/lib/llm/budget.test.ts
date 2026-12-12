// The spend ledger against a real Postgres, with a fake Anthropic client: reserve before sending,
// settle after, refuse when the worst case doesn't fit, fail closed, and hold under concurrency.
// PR 8. No request leaves the machine.

import postgres from "postgres";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { createTestDatabase, type TestDatabase } from "../db/test-support/db";
import { callClaude, planCall, type BudgetDeps, type LlmClient, type LlmParams, type LlmResponse } from "./budget";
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
    ["server-side fallbacks", { model: "claude-opus-5-5", max_tokens: 10, fallbacks: "default" }],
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
