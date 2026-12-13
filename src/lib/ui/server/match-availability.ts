// How many matches this address has left, read without taking one. PR 10c.
//
// For the match page's first load: "2 of 3 matches left today", or why matching is closed, before
// the visitor pastes anything. It reads the limiter's two cv_match windows and the budget, and
// writes nothing: no slot, no ledger row, no prune (a test counts the rows before and after).
//
// A server helper, not a `GET /api/match`. The page renders on the server and can call it there;
// after a match the outcome line carries the new window. A public GET would be one more endpoint
// that queries the database on every call with no limit of its own, for no screen that needs it.
//
// It fails closed like the limiter: no secret means `unavailable: config`, a database error or no
// answer within LIMIT_TIMEOUT_MS (the search limit's) means `unavailable: database`.

import "server-only";
import type { Sql } from "postgres";
import { readWindows, visitorHash, type WindowUsage } from "../../limits/rate-limit";
import { budgetAllows, planCall } from "../../llm/budget";
import { buildProfileRequest } from "../../llm/match/profile";
import { MAX_CV_CHARS } from "../../llm/match/redact";
import { matchSql } from "./match-db";
import { LIMIT_TIMEOUT_MS } from "./search-limit";

type Env = Readonly<Record<string, string | undefined>>;

export interface MatchWindow {
  max: number;
  used: number;
  resetsAt: Date;
}

export type MatchAvailability =
  | {
      ok: true;
      /** This address's window (3 a UTC day). */
      address: MatchWindow;
      /** The site's window (30 a UTC day). */
      site: MatchWindow;
      /** "ok" when the day and the month can still pay for a match's first call. */
      budget: "ok" | { exhausted: "day" | "month"; resetsAt: Date };
    }
  | { ok: false; unavailable: "database" | "config" };

export interface AvailabilityDeps {
  env: Env;
  /** Tests pass their own; the app uses the match pool. */
  sql?: () => Sql;
  clock?: { now(): number };
  timeoutMs?: number;
  onError?: (error: unknown) => void;
}

/**
 * The profile call's worst case for the longest CV the guard accepts. A shorter CV reserves a little
 * less, so near the cap this can say "exhausted" a fraction of a cent early: the safe direction.
 */
const PROFILE_WORST_CASE_MICROS = planCall(buildProfileRequest("x".repeat(MAX_CV_CHARS))).worstCaseMicros;

const window = (w: WindowUsage | undefined): MatchWindow => {
  if (!w) throw new Error("LIMITS.cv_match is missing a window");
  return { max: w.max, used: w.used, resetsAt: w.resetsAt };
};

/** Never throws. */
export async function matchAvailability(deps: AvailabilityDeps, ip: string | null): Promise<MatchAvailability> {
  // Kinds only: an error's message is free text.
  const onError = deps.onError ?? ((e: unknown) => console.error("match availability:", e instanceof Error ? e.name : typeof e));
  const clock = deps.clock ?? { now: () => Date.now() };
  const nowMs = clock.now();
  const ipHash = visitorHash(deps.env, ip, nowMs);
  if (ipHash === null) return { ok: false, unavailable: "config" };

  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<MatchAvailability>((resolve) => {
    timer = setTimeout(() => {
      onError(new Error("match availability: no answer in time"));
      resolve({ ok: false, unavailable: "database" });
    }, deps.timeoutMs ?? LIMIT_TIMEOUT_MS);
  });
  const read = async (): Promise<MatchAvailability> => {
    const sql = (deps.sql ?? (() => matchSql(deps.env)))();
    const [windows, budget] = await Promise.all([
      readWindows({ sql, clock: { now: () => nowMs } }, "cv_match", ipHash),
      budgetAllows(sql, { nowMs, micros: PROFILE_WORST_CASE_MICROS }),
    ]);
    if (!budget.ok && budget.reason === "call_exceeds_budget") {
      // The profile call alone over a cap is a bug in its max_tokens, not a spent day.
      onError(new Error("match availability: the profile call exceeds the budget"));
      return { ok: false, unavailable: "config" };
    }
    return {
      ok: true,
      address: window(windows.find((w) => w.scope === "ip")),
      site: window(windows.find((w) => w.scope === "global")),
      budget: budget.ok ? "ok" : { exhausted: budget.period, resetsAt: budget.resetsAt },
    };
  };
  try {
    return await Promise.race([read(), timeout]);
  } catch (error) {
    onError(error);
    return { ok: false, unavailable: "database" };
  } finally {
    clearTimeout(timer);
  }
}
