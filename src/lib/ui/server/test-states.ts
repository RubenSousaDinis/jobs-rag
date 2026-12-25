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

//
// PR 9c adds the reading of a sentence (design 10 handoff 6.2), built before the model client
// existed (PR 9b added it). These states still need no client and no key. Each name gives the page a ParseQueryResult without any client, database
// or ledger, after the timing the page would have measured:
//
//   parse-model        filters read by the model (a fixed, synthetic reading: Remote, EU, €100k+,
//                      Engineering; "visa sponsorship" not filtered), whatever the sentence says
//   parse-cache        the same reading, from the cache
//   parse-empty        read, and the sentence named no filter
//   parse-stress       20 "not filtered" values of 200 characters, dropped values, and markup in
//                      every string the model writes (design 10, section 1, untrusted text)
//   parse-timeout, parse-refused, parse-invalid, parse-api_error
//                      the model's four failures
//   parse-paused-ip, parse-paused-global, parse-budget-day, parse-budget-month, parse-unavailable
//                      the limit's, the budget's and the counter's refusals
//   parse-unknown      a failure reason this page does not know
//
// The flag never works on Vercel's production deployment (VERCEL_ENV=production), whatever the
// variable says: a stray variable there must not let an address put the live page in a fake state.

import "server-only";
import type { Refusal } from "../../limits/refusal";
import { parseFallback, type ParseFailure, type ParseQueryResult } from "../../llm/parse/parse-query";
import { PARSE_MODEL } from "../../llm/parse/request";
import type { Filters } from "../../rag/filters";
import { EMBED_FAILURES } from "../../rag/query-cache";
import type { SearchResult } from "../../rag/search-schema";

export const TEST_STATES_ENV = "SEARCH_UI_TEST_STATES";

const DETAILS = ["not_configured", ...EMBED_FAILURES] as const;
type Detail = (typeof DETAILS)[number];

export const PARSE_STATES = [
  "model",
  "cache",
  "empty",
  "stress",
  "timeout",
  "refused",
  "invalid",
  "api_error",
  "paused-ip",
  "paused-global",
  "budget-day",
  "budget-month",
  "unavailable",
  "unknown",
] as const;
export type ParseState = (typeof PARSE_STATES)[number];

export interface TestState {
  degraded: Detail | null;
  paused: "ip" | "global" | "unavailable" | null;
  outcome: "unavailable" | "invalid" | null;
  legacy: boolean;
  parse: ParseState | null;
}

type Env = Readonly<Record<string, string | undefined>>;

/** True when this server lets an address choose a test state. */
export function testStatesOn(env: Env): boolean {
  return env[TEST_STATES_ENV]?.trim() === "1" && env.VERCEL_ENV !== "production";
}

/** The states the address asks for, or null: always null unless the server's variable is "1". */
export function readTestState(env: Env, param: string | string[] | undefined): TestState | null {
  if (!testStatesOn(env)) return null;
  const raw = Array.isArray(param) ? param[0] : param;
  if (!raw) return null;
  const state: TestState = { degraded: null, paused: null, outcome: null, legacy: false, parse: null };
  for (const name of raw.split(",").map((s) => s.trim())) {
    if (name.startsWith("parse-")) {
      const kind = name.slice("parse-".length);
      if ((PARSE_STATES as readonly string[]).includes(kind)) state.parse = kind as ParseState;
    } else if (name.startsWith("meaning-")) {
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
  const { corpus: _corpus, staleRule: _staleRule, ...rest } = result;
  void [_corpus, _staleRule];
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

// Markup in every string the model writes: the page must show it as text (design 10, section 1).
const HOSTILE = ["<script>alert(1)</script>", '<img src=x onerror="alert(2)">', "<b>bold</b>"];
const LONG = "a manager who has shipped something and still remembers what it was like to be on the other side of a code review at five in the afternoon on a Friday, and who says so out loud when it matters to the team";

/** `parse-stress`'s 20 "not filtered" values of 200 characters, three of them carrying markup. */
export function stressNotFilterable(): string[] {
  return Array.from({ length: 20 }, (_, i) => `${HOSTILE[i] ?? `wish ${i + 1}:`} ${LONG}`.slice(0, 200));
}

/** What `parse-<state>` makes the page see, and the time the page would have measured. */
export function testParse(state: ParseState, query: string, now: Date): { result: ParseQueryResult; ms: number } {
  const empty = parseFallback(query, { reason: "invalid_query" });
  const filters: Filters = { ...empty.filters, workplace: ["remote"], regions: ["EU"], functions: ["engineering"], salaryMinEur: 100_000 };
  const fields = {
    query,
    semanticQuery: "backend engineer Python",
    keywords: ["Python"],
    notFilterable: ["visa sponsorship"],
    filters,
    dropped: [] as string[],
  };
  const read = (over: Partial<typeof fields>, source: "model" | "cache" = "model"): ParseQueryResult => ({
    ok: true,
    source,
    model: PARSE_MODEL,
    call: source === "cache" ? null : { usageId: 0, costUsd: "0.000150" },
    cached: true,
    ...fields,
    ...over,
  });
  const fail = (failure: ParseFailure, ms: number) => ({ result: parseFallback(query, failure), ms });
  const hour = 3_600_000;
  const t = now.getTime();
  const dayEnd = new Date(Math.floor(t / (24 * hour)) * 24 * hour + 24 * hour);
  const monthEnd = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 1));
  switch (state) {
    case "model":
      return { result: read({}), ms: 412 };
    case "cache":
      return { result: read({}, "cache"), ms: 3.1 };
    case "empty":
      return { result: read({ semanticQuery: query, keywords: [], notFilterable: [], filters: empty.filters }), ms: 398 };
    case "stress":
      return {
        result: read({
          semanticQuery: `backend engineer ${HOSTILE.join(" ")}`,
          keywords: ["Python", ...HOSTILE],
          notFilterable: stressNotFilterable(),
          dropped: ['salary_min: {"amount":100,"currency":"EUR"} (not a plausible yearly salary)', `function: ${JSON.stringify(`wizardry ${HOSTILE.join(" ")}`)}`],
        }),
        ms: 412,
      };
    case "timeout":
      return fail({ reason: "timeout" }, 2_500);
    case "refused":
      return fail({ reason: "model_refused", category: null }, 380);
    case "invalid":
      return fail({ reason: "invalid_output", detail: "schema" }, 410);
    case "api_error":
      return fail({ reason: "api_error", status: 529 }, 95);
    case "paused-ip":
      return fail({ reason: "not_allowed", refusal: { ok: false, reason: "rate_limited", action: "parse", scope: "ip", retryAt: new Date(Math.floor(t / hour) * hour + hour) } }, 4.2);
    case "paused-global":
      return fail({ reason: "not_allowed", refusal: { ok: false, reason: "rate_limited", action: "parse", scope: "global", retryAt: dayEnd } }, 4.2);
    case "budget-day":
      return fail({ reason: "not_allowed", refusal: { ok: false, reason: "budget_exhausted", period: "day", resetsAt: dayEnd } }, 4.2);
    case "budget-month":
      return fail({ reason: "not_allowed", refusal: { ok: false, reason: "budget_exhausted", period: "month", resetsAt: monthEnd } }, 4.2);
    case "unavailable":
      return fail({ reason: "not_allowed", refusal: { ok: false, reason: "unavailable", cause: "database" } }, 4.2);
    case "unknown":
      return fail({ reason: "something_new" } as unknown as ParseFailure, 4.2);
  }
}
