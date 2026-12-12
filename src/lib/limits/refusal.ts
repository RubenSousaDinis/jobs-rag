// Why a request or an LLM call was not allowed, as data. PR 8, lesson 09.
//
// Refusals are values, not exceptions: a refusal is a normal outcome on a public app, and every
// caller has to decide what the page shows instead (spec §11's "Past the limit" column). A typed
// union makes the compiler check that each caller handles each case; see messages.ts.

import type { Action, Scope } from "./rules";

export type Refusal =
  | { ok: false; reason: "rate_limited"; action: Action; scope: Scope; retryAt: Date }
  | { ok: false; reason: "budget_exhausted"; period: "day" | "month"; resetsAt: Date }
  /** The call's worst case alone is over a cap: a bug in the caller (`max_tokens` or input too big). */
  | { ok: false; reason: "call_exceeds_budget"; worstCaseUsd: string }
  /** Fail closed: the database (rate limits, ledger) or the configuration (IP secret) is missing. */
  | { ok: false; reason: "unavailable"; cause: "database" | "config" };
