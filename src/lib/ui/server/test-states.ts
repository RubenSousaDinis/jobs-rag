// The flag that puts the results page into a degraded state on purpose. PR 7; plan, "each degraded
// state reachable by a flag".
//
// Screenshots and browser tests have to reach states a healthy service rarely gives (search by
// meaning failing for each of six reasons, the limiter refusing, the service down) without breaking
// a real service. Two keys, both needed:
//
//   SEARCH_UI_TEST_STATES=1   on the server (an environment variable: nothing a browser can set)
//   ?state=<name>[,<name>]     in the address, choosing the state
//
// Without the variable the `state` parameter is ignored, and the page shows only what came from the
// search and the limiter. Names:
//
//   meaning-<detail>   search by meaning unavailable: not_configured, timeout, rate_limited,
//                      provider_error, bad_embedding, internal (asks the search for words only,
//                      then reports that detail, as a degraded search would)
//   paused-ip, paused-global, paused-unavailable
//                      the limiter's three refusals, without touching the limiter
//   unavailable        the search service did not answer (no search is sent)
//   invalid            the search answered invalid_input (no search is sent)
//   legacy             the result without the fields PR 5c to 5e added, as an older service sends it

import "server-only";
import type { Refusal } from "../../limits/refusal";
import { EMBED_FAILURES } from "../../rag/query-cache";
import type { SearchResult } from "../../rag/search-schema";

export const TEST_STATES_ENV = "SEARCH_UI_TEST_STATES";

const DETAILS = ["not_configured", ...EMBED_FAILURES] as const;
type Detail = (typeof DETAILS)[number];

export interface TestState {
  degraded: Detail | null;
  paused: "ip" | "global" | "unavailable" | null;
  outcome: "unavailable" | "invalid" | null;
  legacy: boolean;
}

type Env = Readonly<Record<string, string | undefined>>;

/** The states the address asks for, or null: always null unless the server's variable is "1". */
export function readTestState(env: Env, param: string | string[] | undefined): TestState | null {
  if (env[TEST_STATES_ENV]?.trim() !== "1") return null;
  const raw = Array.isArray(param) ? param[0] : param;
  if (!raw) return null;
  const state: TestState = { degraded: null, paused: null, outcome: null, legacy: false };
  for (const name of raw.split(",").map((s) => s.trim())) {
    if (name.startsWith("meaning-")) {
      const detail = name.slice("meaning-".length);
      if ((DETAILS as readonly string[]).includes(detail)) state.degraded = detail as Detail;
    } else if (name === "paused-ip" || name === "paused-global" || name === "paused-unavailable") {
      state.paused = name.slice("paused-".length) as TestState["paused"];
    } else if (name === "unavailable" || name === "invalid") state.outcome = name;
    else if (name === "legacy") state.legacy = true;
  }
  return state;
}

/** The refusal the limiter would give, for `paused-*`, with the retry time it would compute. */
export function testRefusal(kind: NonNullable<TestState["paused"]>, now: Date): Refusal {
  if (kind === "unavailable") return { ok: false, reason: "unavailable", cause: "database" };
  const hour = 3_600_000;
  const day = 24 * hour;
  const t = now.getTime();
  return kind === "ip"
    ? { ok: false, reason: "rate_limited", action: "search", scope: "ip", retryAt: new Date(Math.floor(t / hour) * hour + hour) }
    : { ok: false, reason: "rate_limited", action: "search", scope: "global", retryAt: new Date(Math.floor(t / day) * day + day) };
}

/** A words-only result reported as a degraded search, as search() reports one. */
export function asDegraded(result: SearchResult, detail: Detail): SearchResult {
  return {
    ...result,
    mode: { requested: "hybrid", used: "text", degraded: { reason: detail === "not_configured" ? "no-embedder" : "embedder-failed", detail } },
    embedding: { source: "none", tokens: 0 },
  };
}

/** The result as a service from before PR 5c sends it: every field added since then left out. */
export function asLegacy(result: SearchResult): SearchResult {
  const { corpus: _corpus, ...rest } = result;
  void _corpus;
  const term = ({ word, df }: SearchResult["terms"]["kept"][number]) => ({ word, df });
  return {
    ...rest,
    counts: { jobsPassingFilters: result.counts.jobsPassingFilters, jobsRetrieved: result.counts.jobsRetrieved, cards: result.counts.cards },
    terms: { kept: result.terms.kept.map(term), dropped: result.terms.dropped.map(term), allCommon: result.terms.allCommon },
    jobs: result.jobs.map((card) => {
      const { matchedChunks: _m, chunksTotal: _t, department: _d, countries: _c, regions: _r, ...base } = card;
      void [_m, _t, _d, _c, _r];
      return { ...base, copies: card.copies.map(({ jobId, location, jobUrl }) => ({ jobId, location, jobUrl })) };
    }),
  };
}
