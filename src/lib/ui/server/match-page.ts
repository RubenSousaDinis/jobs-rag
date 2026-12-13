// What the match page needs from the server before the visitor types: whether the links to it are
// shown, and what its form says on arrival. PR 10d.
//
// The links (the header's "Match my CV", the home page's line) ship only when a match can run: a
// model client is configured, or the test-states flag is on (CTO, PR 10d decision 3). Until PR 10b
// there is no client, so `/` and `/search` look exactly as before, and `/match` reached directly
// says it is not set up (handoff state 7, `config`).

import "server-only";
import { matchClientFromEnv } from "../../llm/match/client-from-env";
import type { MatchClient } from "../../llm/match/match";
import type { WireOutcome } from "../../llm/match/wire";
import type { MatchAvailability } from "./match-availability";
import { testStatesOn } from "./test-states";

type Env = Readonly<Record<string, string | undefined>>;
type Refusal = Extract<WireOutcome, { status: "refused" }>["refusal"];
export type FirstLoadRefusal = Exclude<Refusal, { reason: "cv_empty" | "cv_too_long" }>;

/** The links to /match are rendered: a model client exists, or the test-states flag is on. */
export function matchLinksShown(env: Env, client: () => MatchClient | null = () => matchClientFromEnv(env)): boolean {
  return client() !== null || testStatesOn(env);
}

/**
 * The form's first state from the read-only availability: how many matches are left, and the
 * notice (with a refused button) when matching is closed. In the order the route checks: the
 * budget before the limit, this address before the site.
 */
export function firstLoad(a: MatchAvailability): { left: number | null; refusal: FirstLoadRefusal | null } {
  if (!a.ok) return { left: null, refusal: { reason: "unavailable", cause: a.unavailable } };
  const left = Math.max(0, a.address.max - a.address.used);
  if (a.budget !== "ok") return { left, refusal: { reason: "budget_exhausted", period: a.budget.exhausted, resetsAt: a.budget.resetsAt.toISOString() } };
  if (left === 0) return { left, refusal: { reason: "rate_limited", action: "cv_match", scope: "ip", retryAt: a.address.resetsAt.toISOString() } };
  if (a.site.used >= a.site.max) return { left, refusal: { reason: "rate_limited", action: "cv_match", scope: "global", retryAt: a.site.resetsAt.toISOString() } };
  return { left, refusal: null };
}
