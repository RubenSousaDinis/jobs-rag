// The spend rules for Anthropic calls, as pure functions: the caps, the UTC periods they apply to,
// and whether one more call fits. PR 8, lesson 09. The I/O is in budget.ts.
//
// Spec §11: "$2/day and $40/month hard stops for Anthropic calls, checked before each call."
// Spec §11's worst day is 30 matches x $0.10 + 1,500 parses x $0.0003 = ~$3.50 (estimated), so the
// daily stop can bite on a busy day; the monthly one is the plan's whole Anthropic line (§15).

export interface BudgetCaps {
  dayMicros: number;
  monthMicros: number;
}

export const BUDGET_CAPS: BudgetCaps = {
  dayMicros: 2_000_000, // $2 / UTC day
  monthMicros: 40_000_000, // $40 / UTC month
};

export interface Periods {
  dayStart: Date;
  dayEnd: Date;
  monthStart: Date;
  monthEnd: Date;
}

/** The UTC day and month that contain `nowMs`. Ends are exclusive. */
export function periodsAt(nowMs: number): Periods {
  const d = new Date(nowMs);
  const y = d.getUTCFullYear();
  const m = d.getUTCMonth();
  const day = d.getUTCDate();
  return {
    dayStart: new Date(Date.UTC(y, m, day)),
    dayEnd: new Date(Date.UTC(y, m, day + 1)),
    monthStart: new Date(Date.UTC(y, m, 1)),
    monthEnd: new Date(Date.UTC(y, m + 1, 1)),
  };
}

export type ReservationDecision =
  | { ok: true }
  | { ok: false; reason: "budget_exhausted"; period: "day" | "month" }
  | { ok: false; reason: "call_exceeds_budget" };

/**
 * Does a call that may cost `reserveMicros` fit, given what is already spent or reserved?
 * A call fits only if both periods stay at or under their cap with the call's worst case added:
 * the check is on what the call *could* cost, because what it will cost is known only afterwards.
 */
export function decideReservation(input: {
  spentDayMicros: number;
  spentMonthMicros: number;
  reserveMicros: number;
  caps: BudgetCaps;
}): ReservationDecision {
  const { spentDayMicros, spentMonthMicros, reserveMicros, caps } = input;
  // A call whose worst case alone is over a cap could never run; say so instead of blaming the day.
  if (reserveMicros > caps.dayMicros || reserveMicros > caps.monthMicros) {
    return { ok: false, reason: "call_exceeds_budget" };
  }
  // The month is checked first: when both are spent, "until next month" is the true answer.
  if (spentMonthMicros + reserveMicros > caps.monthMicros) {
    return { ok: false, reason: "budget_exhausted", period: "month" };
  }
  if (spentDayMicros + reserveMicros > caps.dayMicros) {
    return { ok: false, reason: "budget_exhausted", period: "day" };
  }
  return { ok: true };
}

/**
 * What a call that failed is settled at.
 *
 * ASSUMPTION, not verified: a request the Messages API answers with an HTTP error (4xx/5xx) is not
 * billed, so an error with a status settles at 0. The pricing page (read 2026-12-12) does not say
 * this; its only statement about failed requests is about web search. PR 9 must check it with one
 * real failing call against the console's usage, and change this to the worst case if it is billed.
 *
 * Anything else (a timeout, a dropped connection, an abort) may have been billed in full after we
 * stopped listening, so it keeps its worst case. Over-counting a rare failure is the safe direction.
 */
export function failedCallMicros(error: unknown, worstCaseMicros: number): number {
  const status = typeof error === "object" && error !== null ? (error as { status?: unknown }).status : undefined;
  return typeof status === "number" && status >= 400 && status <= 599 ? 0 : worstCaseMicros;
}
