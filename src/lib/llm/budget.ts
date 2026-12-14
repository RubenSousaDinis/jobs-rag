// The one way to call Claude: reserve the call's worst case in the ledger, send it, settle the real
// cost. PR 8, lesson 09. The rules are in budget-rules.ts, the prices in prices.ts.
//
// Spec §11: "$2/day and $40/month hard stops for Anthropic calls, checked before each call."
// Checking "spent so far < cap" before a call is not enough on a public app: ten requests that
// arrive together all read the same total, all pass, and all spend. So a call first *reserves* the
// most it could cost, and the check counts reservations too:
//
//   1. reserve (one transaction):
//        pg_advisory_xact_lock          serialises reservations; released at commit
//        sum(cost_usd) for the UTC day and month in llm_usage (settled rows + open reservations)
//        if sum + worst case > cap:      refuse, insert nothing
//        else insert a row: outcome 'reserved', cost_usd = worst case
//   2. send the request
//   3. settle: update that row to the real usage and cost (or to the failure's cost, below)
//
// The ledger is llm_usage itself, so there is no second counter to drift from it, and no migration.
// The lock is transaction-scoped, so it works behind a transaction pooler (no session state). A
// process that dies between 1 and 3 leaves its reservation at the worst case: over-counted, never
// under-counted, and it only weighs on the day it was made.
//
// The eslint config forbids importing the Anthropic SDK (except as types) anywhere but
// src/lib/llm/anthropic.ts, and that file anywhere but here. PR 9b created anthropic.ts; this file
// re-exports its factory as `liveLlmClient`, which returns only the narrow `LlmClient` interface.
// The one place that builds it for the app is parse/client-from-env.ts, which hands it to
// `parseQuery`, which sends through `callClaude`. Every call in the app goes through `callClaude`.

import type { Sql, TransactionSql } from "postgres";
import type { Refusal } from "../limits/refusal";
import { BUDGET_CAPS, decideReservation, failedCallMicros, periodsAt, type BudgetCaps, type Periods } from "./budget-rules";
import {
  answerPriceOf,
  costMicros,
  inputTokensUpperBound,
  microsToUsd,
  priceOf,
  usdToMicros,
  worstCaseMicros,
  type LlmUsage,
} from "./prices";

// retrieveModelInfo: scripts only, a lint rule refuses it under src/ (PR 10b).
export { createAnthropicClient as liveLlmClient, retrieveModelInfo, type AnthropicClientOptions, type ModelFacts } from "./anthropic";

/** What the app calls Claude for. Stored in `llm_usage.kind`. */
export type LlmKind = "query_parse" | "cv_profile" | "cv_answer";

/** The request body, as far as the budget needs to see it. The SDK's params type satisfies this. */
export interface LlmParams {
  model: string;
  max_tokens: number;
}

export interface LlmResponse {
  model: string;
  usage: LlmUsage;
}

export interface LlmRequestOptions {
  signal?: AbortSignal;
  /**
   * Always 0. The SDK retries timeouts and 5xx by default (2 retries), and a retried timeout can be
   * billed again; one reservation covers one attempt. A caller that wants a retry calls again and
   * reserves again.
   */
  maxRetries: 0;
}

/** The Anthropic client's `messages.create`, or a fake with the same shape. */
export interface LlmClient<P extends LlmParams, R extends LlmResponse> {
  messages: { create(params: P, options: LlmRequestOptions): Promise<R> };
}

export interface BudgetDeps<P extends LlmParams, R extends LlmResponse> {
  sql: Sql;
  client: LlmClient<P, R>;
  clock: { now(): number };
  /** Overrides BUDGET_CAPS, for tests only. */
  caps?: BudgetCaps;
  /**
   * Called with every ledger error: the one behind an `unavailable` refusal (so a bug that fails
   * closed is still loud), a failed settle (usageId set; the call's result is still returned), and
   * a response whose model has no price (settled at the worst case). Defaults to console.error.
   */
  onError?: (error: unknown, usageId?: number) => void;
}

export interface LlmCall<P> {
  kind: LlmKind;
  params: P;
  /** The visitor's daily-rotating IP hash (limits/ip-hash.ts), or null for calls not tied to one. */
  ipHash?: string | null;
  signal?: AbortSignal;
}

export type LlmResult<R> =
  | {
      ok: true;
      value: R;
      costUsd: string;
      usageId: number;
      /** True when the answering model had no price and the call was settled at its worst case. */
      costIsWorstCase: boolean;
    }
  | Refusal;

/** Two 32-bit keys: a different key space from the crawl's single 64-bit lock key (store.ts). */
const BUDGET_LOCK: readonly [number, number] = [0x6c6c6d, 1]; // "llm", ledger

/** Request options the budget can't price. Sending them would make the reservation wrong. */
const UNPRICED_OPTIONS = ["speed", "inference_geo", "service_tier", "stream"] as const;

/**
 * Where `fallbacks: "default"` may send a refused request, per requested model (PR 10a). The API
 * picks the model by refusal category ("server-defined default routing"), so the reservation
 * covers the dearest of these.
 *
 * NOT VERIFIED against the API: the refusals-and-fallback page (read 2026-12-13) names no targets
 * for the default mode; the claude-api reference says to read them from `allowed_fallback_models`
 * on the model's /v1/models entry and to "expect Claude Opus 5 / claude-opus-4-8". PR 10b reads
 * that field with the key. A target missing here still settles safely: an answer from a model
 * with no price keeps the worst case and is reported.
 */
export const FALLBACK_TARGETS: Readonly<Record<string, readonly string[]>> = {
  "claude-opus-5-5": ["claude-opus-5", "claude-opus-4-8"],
};

export interface PlannedCall {
  worstCaseMicros: number;
  inputTokensBound: number;
}

/** The models a request's `fallbacks` may run, or [] without one. Throws for a shape it can't price. */
function fallbackModels(model: string, fallbacks: unknown): readonly string[] {
  if (fallbacks === undefined) return [];
  if (fallbacks === "default") {
    const targets = FALLBACK_TARGETS[model];
    if (!targets) throw new Error(`fallbacks "default" on ${model}: no known targets in FALLBACK_TARGETS`);
    return targets;
  }
  if (Array.isArray(fallbacks) && fallbacks.length > 0) {
    return fallbacks.map((f: unknown) => {
      const m = (f as { model?: unknown } | null)?.model;
      if (typeof m !== "string") throw new Error("fallbacks: every entry needs a model");
      return m;
    });
  }
  throw new Error("fallbacks must be \"default\" or a list of { model }");
}

/** Checks a request can be priced and returns its worst case. Throws on a programming error. */
export function planCall(params: LlmParams): PlannedCall {
  const price = priceOf(params.model);
  if (!price) throw new Error(`no price for model ${params.model}; add it to src/lib/llm/prices.ts`);
  if (!Number.isInteger(params.max_tokens) || params.max_tokens <= 0) {
    throw new Error(`max_tokens must be a positive integer, got ${params.max_tokens}`);
  }
  const record = params as unknown as Record<string, unknown>;
  for (const option of UNPRICED_OPTIONS) {
    // `speed: fast` and `inference_geo: us` change the rates, `service_tier` too, and `stream` is
    // a different response shape. None is needed yet; supporting one means extending prices.ts.
    if (record[option] !== undefined) throw new Error(`${option} is not priced by the budget yet`);
  }
  const json = JSON.stringify(params);
  const inputTokensBound = inputTokensUpperBound(json);
  const request = { inputTokensBound, maxTokens: params.max_tokens, usesCache: json.includes('"cache_control"') };
  // A server-side fallback is a second attempt, billed on its own at its own model's rates, and a
  // non-streaming decline mid-output still bills the declined attempt's tokens (refusals-and-
  // fallback docs, "How refusals are billed" and "Non-streaming responses", read 2026-12-13). So
  // the worst case is the requested model's worst case plus the dearest fallback's. With default
  // routing only one fallback runs per call; a named list could run each of its models in turn.
  const targets = fallbackModels(params.model, record.fallbacks);
  const targetWorst = targets.map((m) => {
    const p = answerPriceOf(m);
    if (!p) throw new Error(`no price for fallback model ${m}; add it to FALLBACK_ONLY_PRICES in src/lib/llm/prices.ts`);
    return worstCaseMicros(p, request);
  });
  const fallbackMicros = fallbackReserveMicros(record.fallbacks === "default" ? "default" : "list", targetWorst);
  return { inputTokensBound, worstCaseMicros: worstCaseMicros(price, request) + fallbackMicros };
}

/**
 * What the fallbacks add to a reservation, given each target's worst case: the dearest with default
 * routing (one fallback runs), the sum with a named list (each may run in turn). Exported so a test
 * can pin it with targets of different prices: today's two default targets cost the same.
 */
export function fallbackReserveMicros(mode: "default" | "list", targetWorstMicros: readonly number[]): number {
  return mode === "default" ? Math.max(0, ...targetWorstMicros) : targetWorstMicros.reduce((a, b) => a + b, 0);
}

/**
 * The real cost of a finished call: the sum of `usage.iterations` when the API reports attempts
 * (a fallback ran), else the top-level usage at the answering model's price. Null when a model in
 * it has no price: the caller then keeps the worst case.
 *
 * Over-counts one case, on purpose: a refusal before any output in a category that is not billed
 * still reports its tokens in `iterations` ("its tokens are reported on its usage.iterations entry
 * either way"), and is summed here. The response doesn't say which categories were billed in a
 * form this code can trust to stay fixed, and over-counting is the safe direction.
 *
 * An iteration may name no model (PR 10b, measured): every real Opus 5.5 answer with the fallback
 * beta carried `iterations: [{ type: "message", model: null, ... }]`, with no fallback run. A
 * "message" iteration is the requested model's own attempt (fallback attempts are
 * "fallback_message"), so it is priced at `requestedModel`. Any other iteration with no model
 * can't be placed, and keeps the worst case. So does that one when the response's own model is a
 * different priced model (a rule learned from one response, so it is checked against the one fact
 * the response does name: CTO review, PR 10b).
 */
export function responseCostMicros(response: LlmResponse, requestedModel: string): { micros: number } | { unpriced: string } {
  const iterations = response.usage.iterations;
  if (Array.isArray(iterations) && iterations.length > 0) {
    // By price entry, not by string: a dated snapshot of the requested model is the same model.
    const served = answerPriceOf(response.model);
    const answeredByAnother = served !== undefined && served !== answerPriceOf(requestedModel);
    let micros = 0;
    for (const it of iterations) {
      const model = typeof it.model === "string" ? it.model : it.type === "message" && !answeredByAnother ? requestedModel : null;
      if (model === null) return { unpriced: `a ${it.type} iteration with no model` };
      const p = answerPriceOf(model);
      if (!p) return { unpriced: model };
      micros += costMicros(p, it);
    }
    return { micros };
  }
  const p = answerPriceOf(response.model);
  return p ? { micros: costMicros(p, response.usage) } : { unpriced: response.model };
}

type Reservation = { ok: true; id: number } | Refusal;

/** What the UTC day and month hold in llm_usage: settled rows and open reservations alike. */
async function spentIn(sql: Sql | TransactionSql, p: Periods): Promise<{ dayMicros: number; monthMicros: number }> {
  // ISO strings cast to timestamptz: the drizzle-wrapped connection (db/client.ts) replaces
  // postgres.js's Date serialiser, as in crawl/store.ts.
  const t = (d: Date) => d.toISOString();
  const [spent] = await sql<{ day: string; month: string }[]>`
    select coalesce(sum(cost_usd) filter (where at >= ${t(p.dayStart)}::timestamptz and at < ${t(p.dayEnd)}::timestamptz), 0)::text as day,
           coalesce(sum(cost_usd), 0)::text as month
    from llm_usage
    where at >= ${t(p.monthStart)}::timestamptz and at < ${t(p.monthEnd)}::timestamptz`;
  return { dayMicros: usdToMicros(spent?.day ?? "0"), monthMicros: usdToMicros(spent?.month ?? "0") };
}

type BudgetRefusal = Extract<Refusal, { reason: "budget_exhausted" | "call_exceeds_budget" }>;

function refusalFor(spent: { dayMicros: number; monthMicros: number }, micros: number, caps: BudgetCaps, p: Periods): BudgetRefusal | null {
  const decision = decideReservation({ spentDayMicros: spent.dayMicros, spentMonthMicros: spent.monthMicros, reserveMicros: micros, caps });
  if (decision.ok) return null;
  if (decision.reason === "call_exceeds_budget") return { ok: false, reason: "call_exceeds_budget", worstCaseUsd: microsToUsd(micros) };
  return { ok: false, reason: "budget_exhausted", period: decision.period, resetsAt: decision.period === "day" ? p.dayEnd : p.monthEnd };
}

/**
 * Would a call that may cost `micros` fit right now? The same sums and the same rule as `reserve`,
 * but read-only: no lock, no row. PR 10c asks it before a CV match takes the visitor's daily slot,
 * so a spent day doesn't also spend a match. It decides nothing: two requests can both read "fits"
 * and the reservation in `callClaude` still has the last word. Throws on a database error.
 */
export async function budgetAllows(sql: Sql, input: { nowMs: number; micros: number; caps?: BudgetCaps }): Promise<{ ok: true } | BudgetRefusal> {
  const p = periodsAt(input.nowMs);
  return refusalFor(await spentIn(sql, p), input.micros, input.caps ?? BUDGET_CAPS, p) ?? { ok: true };
}

export async function reserve(
  sql: Sql,
  input: { kind: LlmKind; model: string; ipHash: string | null; nowMs: number; micros: number; caps: BudgetCaps },
): Promise<Reservation> {
  const p = periodsAt(input.nowMs);
  return sql.begin(async (tx): Promise<Reservation> => {
    await tx`select pg_advisory_xact_lock(${BUDGET_LOCK[0]}::int, ${BUDGET_LOCK[1]}::int)`;
    const refusal = refusalFor(await spentIn(tx, p), input.micros, input.caps, p);
    if (refusal) return refusal;
    const [row] = await tx<{ id: number }[]>`
      insert into llm_usage (at, kind, model, cost_usd, outcome, ip_hash)
      values (${new Date(input.nowMs).toISOString()}::timestamptz, ${input.kind}, ${input.model}, ${microsToUsd(input.micros)}, 'reserved',
              ${input.ipHash})
      returning id`;
    if (!row) throw new Error("llm_usage insert returned no row");
    return { ok: true, id: Number(row.id) };
  });
}

export async function settle(
  sql: Sql,
  id: number,
  result: { micros: number; outcome: "ok" | "error"; model: string; usage?: LlmUsage; ms: number },
): Promise<void> {
  const u = result.usage;
  // `outcome = 'reserved'` makes settling idempotent: a row is settled once.
  await sql`
    update llm_usage set
      cost_usd = ${microsToUsd(result.micros)},
      outcome = ${result.outcome},
      model = ${result.model},
      input_tokens = ${u?.input_tokens ?? 0},
      output_tokens = ${u?.output_tokens ?? 0},
      cache_read = ${u?.cache_read_input_tokens ?? 0},
      cache_write = ${u?.cache_creation_input_tokens ?? 0},
      ms = ${result.ms}
    where id = ${id} and outcome = 'reserved'`;
}

/**
 * Sends one Messages request if the budget allows it. Refusals come back as values; an error from
 * the API is settled and then rethrown, so the caller's own fallback (timeout, refusal) still runs.
 */
export async function callClaude<P extends LlmParams, R extends LlmResponse>(
  deps: BudgetDeps<P, R>,
  call: LlmCall<P>,
): Promise<LlmResult<R>> {
  const plan = planCall(call.params);
  const startMs = deps.clock.now();
  const report = deps.onError ?? ((e: unknown, id?: number) => console.error(`llm budget${id ? ` (llm_usage ${id})` : ""}:`, e));

  let reservation: Reservation;
  try {
    reservation = await reserve(deps.sql, {
      kind: call.kind,
      model: call.params.model,
      ipHash: call.ipHash ?? null,
      nowMs: startMs,
      micros: plan.worstCaseMicros,
      caps: deps.caps ?? BUDGET_CAPS,
    });
  } catch (error) {
    // Fail closed: no ledger, no call.
    report(error);
    return { ok: false, reason: "unavailable", cause: "database" };
  }
  if (!reservation.ok) return reservation;
  const id = reservation.id;

  const settleQuietly = async (result: Parameters<typeof settle>[2]) => {
    try {
      await settle(deps.sql, id, result);
    } catch (error) {
      // The reservation stays at the worst case: over-counted, the safe direction.
      report(error, id);
    }
  };

  let response: R;
  try {
    response = await deps.client.messages.create(call.params, { signal: call.signal, maxRetries: 0 });
  } catch (error) {
    await settleQuietly({
      micros: failedCallMicros(error, plan.worstCaseMicros),
      outcome: "error",
      model: call.params.model,
      ms: deps.clock.now() - startMs,
    });
    throw error;
  }

  // Price by the model(s) that ran. If one isn't known, keep the worst case rather than guess, and
  // say so: every call settled at its worst case spends the day's budget several times too fast.
  const cost = responseCostMicros(response, call.params.model);
  const answeredPrice = "micros" in cost;
  const micros = "micros" in cost ? cost.micros : plan.worstCaseMicros;
  if ("unpriced" in cost) {
    report(new Error(`response model ${cost.unpriced} has no price; settled at the worst case`), id);
  }
  await settleQuietly({
    micros,
    outcome: "ok",
    model: response.model,
    usage: response.usage,
    ms: deps.clock.now() - startMs,
  });
  return { ok: true, value: response, costUsd: microsToUsd(micros), usageId: id, costIsWorstCase: !answeredPrice };
}
