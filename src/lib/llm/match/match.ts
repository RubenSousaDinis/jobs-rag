// The CV match, end to end (spec §9). PR 10a, lesson 11.
//
//   guard ─ config ─ budget (read) ─ limit (cv_match) ─ profile (Haiku) ─ 3 searches ─ RRF ─ answer (Opus) ─ parse
//     │        │          │                │                  │                 │                    │
//   refused  refused    refused          refused            failed            failed      matched, without reasons
//   ($0)     ($0)    ($0, no slot)       ($0)           (profile cost)    (profile cost)    (8 jobs + excerpts)
//
// PR 10c added the budget read before the slot, the step events (`onStep`) the route streams, and
// `limit`, `timings` and `counted` on the outcomes.
//
// One entry point, `matchCv`, that never throws: every way a match can end is a value of
// `MatchOutcome`, and the page renders each one (spec §3.2). No model call is retried (spec §9.5:
// cost); a search the service couldn't serve is, once (retrieve.ts, issue #179).
//
// Privacy (spec §11), and what keeps it:
//   - The CV lives in this function's memory for one request. It is passed to Anthropic (profile,
//     answer) after redaction, and to nothing else. The search service gets only the three derived
//     queries, redacted again, and the filters (retrieve.ts). No SQL statement in this
//     path holds it: the ledger rows (llm_usage) and the limit rows (rate_limits) are kind, model,
//     tokens, cost, a daily-rotating IP hash and counters.
//   - Errors are logged by kind, never by message: a client error can carry the request body, and
//     the request body is the CV. `onError` receives `{ step, kind }` and nothing else; the hooks
//     handed to the ledger and the limiter are wrapped the same way.
//   - The outcome holds the profile and the answer: it goes back to the visitor's own browser and
//     is not stored. The page renders it as escaped text (spec §20.5).
//   - Since PR 10q, when the request has a `place`, the search service also gets a country as a filter,
//     the CV's or the one the visitor picked, and the ids of the jobs found, for their residence
//     passages. The country is one code of the closed list (profile.ts, the route), and no other field
//     of the profile goes with it.
//
// When is the day's match counted? At the start, after the CV passes the guard and before the first
// model call. Whether a match that fails later keeps it depends on whose fault the failure is.
//
//   Given back, as failures on our side:
//     - the profile call times out, or the API errors or can't be reached (issue #43);
//     - the budget or the ledger refuses the profile call after the slot was taken: nothing was
//       sent (issue #43);
//     - the search service can't serve the match, `unavailable` (issue #179).
//   We know of no way for a visitor to cause these, but it isn't ruled out. For a 4xx: it can be our
//   own fault (the request's shape, the API account), so it is given back too. The known way for a CV
//   to cause one, a lone surrogate, is closed in redact.ts; another may exist. For a timeout: nobody
//   has measured whether a CV can slow the call enough. The site's 30 a day bounds what is left.
//   Kept, because the visitor's own input can cause it at will, after a paid call: the model refuses
//   the CV, its profile is unusable, the search calls the filters `invalid_input`. Given back, those
//   would let one address try without limit and use up the site's day.
//   Given back too, for a result (PR 10q): no jobs, when the place alone is why. That means a place in
//   force, no filter set by hand, and the same searches finding jobs without the place, or failing when
//   asked. A visitor can cause it at will by picking a country, after the paid profile call, so an
//   address gets it back at most EMPTY_GIVE_BACKS_PER_DAY times a day; after that, or if that count
//   can't be read, it counts. The same cap covers a search step that failed with a place in force when
//   the searches that did answer found nothing.
//   Kept too: a failure at the answer step, because the visitor still gets the jobs; no jobs found
//   for any other reason, which is a result; and an internal fault after the slot was taken (a bug), unless the slot had
//   already gone back.
//
// Only the address's slot goes back. The site's slot stays for every match that took one. The ledger
// has a row for every call that was sent, and none for a call the budget or the ledger refused. When
// giving the slot back fails, the outcome says the attempt counted.

import type { Sql } from "postgres";
import { describeRefusal } from "../../limits/messages";
import { giveBackAddressSlot, limitRequest, takeEmptyGiveBack } from "../../limits/rate-limit";
import type { Refusal } from "../../limits/refusal";
import { LIMITS } from "../../limits/rules";
import { ANSWER_TIMEOUT_MS, PROFILE_TIMEOUT_MS, RESIDENCE_TIMEOUT_MS } from "./constants";
import { CV_EMPTY, cvTooLong, HEADINGS } from "./words";
import { errorKind } from "../../search/error-kind";
import { budgetAllows, callClaude, planCall, type BudgetDeps, type LlmClient, type LlmKind } from "../budget";
import type { BudgetCaps } from "../budget-rules";
import { microsToUsd, usdToMicros } from "../prices";
import { answerModelFrom, buildAnswerRequest, type AnswerRequest } from "./answer-request";
import { parseAnswer, type JobAssessment, type ParsedAnswer } from "./parse-answer";
import { buildProfileRequest, readProfileResponse, type Profile, type ProfileInvalidDetail, type ProfileRequest } from "./profile";
import { guardCv, redactContacts, type CvRefusal, type Redaction } from "./redact";
import type { MatchResponse } from "./response";
import { decidePlace, filtersFor, limitsOf, narrowsByHand, type PlaceRequest, type WorkPlace } from "./place";
import { retrieve, withResidence, type MatchJob, type MatchPassage, type MatchSearch, type MatchSearchMode, type SearchCounts, type VisitorFilters } from "./retrieve";

// The timeouts live in constants.ts (the match page prints them); re-exported for the code and tests
// that import them from here.
export { ANSWER_TIMEOUT_MS, MATCH_WORST_CASE_MS, PROFILE_TIMEOUT_MS } from "./constants";

export type MatchRequest = ProfileRequest | AnswerRequest;
export type MatchClient = LlmClient<MatchRequest, MatchResponse>;

/** Where a match stopped, for the log. Never carries a message, a request or the CV. */
export interface MatchErrorEvent {
  step: "limit" | "ledger" | "profile" | "search" | "answer" | "internal";
  /** An error's name or code (search/error-kind.ts), or a kind from a closed list. */
  kind: string;
}

/**
 * A step of the match as it happens, for the page's progress line (PR 10c). Carries nothing derived
 * from the CV: the step, its state and, once it ended, how long it took.
 */
export interface MatchStepEvent {
  step: "profile" | "search" | "answer";
  state: "started" | "done" | "failed";
  /** On done and failed: the step's duration, from `deps.clock`. */
  ms?: number;
}

/** The visitor's daily match window (`LIMITS.cv_match`, per address), as the page shows it. */
export interface MatchLimit {
  max: number;
  /** Includes this attempt when it took a slot. */
  used: number;
  resetsAt: Date;
}

/** How long each step took, present when the step ran; `totalMs` from the guard to the end. */
export interface MatchTimings {
  profileMs?: number;
  searchMs?: number;
  answerMs?: number;
  totalMs: number;
}

export interface MatchDeps {
  /** The app database: rate_limits and llm_usage (spec §14). */
  sql: Sql;
  /** IP_HASH_SECRET (limits) and CV_ANSWER_MODEL (answer-request.ts). */
  env: Readonly<Record<string, string | undefined>>;
  clock: { now(): number };
  /** The Anthropic client's `messages.create`, or a fake with that shape (PR 10b adds the real one). */
  client: MatchClient;
  search: MatchSearch;
  /** Default: one console.error line with the step and the kind. */
  onError?: (event: MatchErrorEvent) => void;
  /** Each step's start and end, for a streamed progress line. A listener that throws is ignored. */
  onStep?: (event: MatchStepEvent) => void;
  /** Tests only. */
  timeouts?: { profileMs?: number; residenceMs?: number; answerMs?: number };
  /**
   * Scripts only (scripts/match-measure.ts, PR 10b): the caps of a measurement's own ledger. The
   * route can't set it (MatchRouteDeps has no such field), so the app always runs on BUDGET_CAPS.
   */
  caps?: BudgetCaps;
  /**
   * Scheduled runs only (the daily example, PR 10l): the window this run counts against, in place
   * of a visitor's cv_match slot. With it the limiter is not called, so the run takes none of the
   * site's 30 daily matches, and its ledger rows carry no address hash. The budget still applies.
   * The route can't set it (MatchRouteDeps has no such field).
   */
  ownWindow?: MatchLimit;
}

export interface MatchInput {
  cv: string;
  /** The visitor's chips: the same filters a search takes. */
  filters?: VisitorFilters;
  /** Where the person can work from (PR 10q). Absent: no place is decided, searched by or reported. */
  place?: PlaceRequest;
  /** The visitor's address, as the request handler read it; hashed by the limiter, never stored. */
  ip: string | null;
}

/** One model call of the match, for the footer and the panel. */
export interface MatchCall {
  kind: Extract<LlmKind, "cv_profile" | "cv_answer">;
  /** The model that answered; for the answer, a fallback model if one served it. */
  model: string;
  costUsd: string;
  /** True when the answering model had no price and the call was settled at its worst case. */
  costIsWorstCase: boolean;
}

export interface MatchSpend {
  calls: MatchCall[];
  /** Sum of the calls' costs, in dollars, six decimals. A call that failed is in the ledger, not here. */
  totalUsd: string;
}

/**
 * The place a match used (place.ts), with what the search confirmed: `unplacedIncluded` is true only
 * when the service said it also searched the remote ads with no place tag.
 */
export type UsedPlace = Exclude<WorkPlace, { from: "anywhere" | "no_country" }> & { unplacedIncluded: boolean } | Extract<WorkPlace, { from: "anywhere" | "no_country" }>;

function usedPlace(place: WorkPlace | null, unplacedIncluded: boolean): { place?: UsedPlace } {
  if (!place) return {};
  return { place: place.from === "anywhere" || place.from === "no_country" ? place : { ...place, unplacedIncluded } };
}

/** What the guard removed, for the line "We removed 1 e-mail address and 1 link before sending". */
export type RemovedCounts = Redaction["removed"];

/** Why a model call gave no usable answer. */
export type CallFailure =
  /** The budget said no, or the ledger is unreachable (callClaude's refusals). */
  | { reason: "not_allowed"; refusal: Refusal }
  /** No answer in time; the request was aborted. */
  | { reason: "timeout" }
  /** A final stop_reason "refusal": the requested model and every fallback declined. */
  | { reason: "model_refused"; category: string | null }
  /** The API answered with an HTTP error (status), or the connection failed (null). */
  | { reason: "api_error"; status: number | null };

export type ProfileFailure = CallFailure | { reason: "invalid_output"; detail: ProfileInvalidDetail };

export type AnswerFailure = CallFailure | { reason: "invalid_output"; detail: "unexpected_stop" | "no_text" };

/** A job of the result, with what the page shows when there are no reasons. */
export interface MatchedJob {
  job: MatchJob["card"];
  rank: number;
  /** Rank of the job in each derived query's results, null where absent (the panel). */
  queryRanks: (number | null)[];
  /** The ad's passages sent to the model, the residence passage last when it was added; the excerpts shown when the answer failed. */
  excerpts: MatchPassage[];
  /** This site's facts sentence for the job, as sent. Never shown as the ad's words. */
  facts: string;
  /** Null when the answer failed or has no section for this job. */
  assessment: JobAssessment | null;
}

/**
 * Every outcome after the slot was taken carries the visitor's window (`limit`) and the steps'
 * durations (`timings`). The outcomes that may or may not use the slot, a refusal and every failure,
 * say which with `counted`.
 */
export type MatchOutcome =
  /**
   * Nothing was sent and nothing spent: the CV, the configuration, the budget or a limit said no.
   * `counted` is false, also when the budget or the ledger refused the profile call after the slot
   * was taken (a race, or a ledger that went away) and the address got it back. True when that
   * refusal's slot was not given back: the give-back failed, or the run brought its own window.
   */
  | {
      status: "refused";
      refusal: ({ ok: false } & CvRefusal) | Refusal;
      message: string;
      counted: boolean;
      /** Known once the limiter answered: after the slot, or when this address's window is full. */
      limit?: MatchLimit;
    }
  /** A step before the jobs failed. The profile call may have cost money. */
  | {
      status: "failed";
      step: "profile";
      failure: ProfileFailure;
      message: string;
      /**
       * False when the address got its slot back, for `timeout` or `api_error`; `limit` then says so
       * (issue #43). True for those two when the give-back failed or the run brought its own window,
       * and always for `model_refused` and `invalid_output`.
       */
      counted: boolean;
      removed: RemovedCounts;
      spend: MatchSpend;
      limit: MatchLimit;
      timings: MatchTimings;
    }
  | {
      status: "failed";
      step: "search";
      failure: { reason: "unavailable" | "invalid_input" };
      message: string;
      /**
       * False when the address got its slot back because the search service couldn't serve the match
       * (`unavailable`); `limit` then says so (issue #179). True when that give-back failed or the
       * run brought its own window, and always for `invalid_input`.
       */
      counted: boolean;
      removed: RemovedCounts;
      profile: Profile;
      searches: SearchCounts;
      place?: UsedPlace;
      spend: MatchSpend;
      limit: MatchLimit;
      timings: MatchTimings;
    }
  /** A bug: something threw that shouldn't. Logged by kind. */
  | { status: "failed"; step: "internal"; message: string; counted: boolean; limit?: MatchLimit }
  /** The searches found nothing inside the visitor's filters. No answer call was made. */
  | {
      status: "no_jobs";
      message: string;
      /** False when the address got its slot back because the place alone left no jobs (header, PR 10q). */
      counted: boolean;
      removed: RemovedCounts;
      profile: Profile;
      searchMode: MatchSearchMode;
      searches: SearchCounts;
      place?: UsedPlace;
      spend: MatchSpend;
      limit: MatchLimit;
      timings: MatchTimings;
    }
  /** Up to 8 jobs, with reasons (`answer.ok`) or, when the answer failed, with excerpts only. */
  | {
      status: "matched";
      jobs: MatchedJob[];
      answer:
        | {
            ok: true;
            answeredBy: string;
            declined: ParsedAnswer["declined"];
            truncated: boolean;
            droppedSections: number;
            droppedCitations: number;
            /** Lines under "Gaps:" that were not gaps (parse-answer.ts). For scripts: not on the wire. */
            movedGaps: number;
          }
        | { ok: false; failure: AnswerFailure; message: string };
      removed: RemovedCounts;
      profile: Profile;
      /** Values the profile's validation dropped (an unknown seniority). For the panel. */
      profileDropped: string[];
      searchMode: MatchSearchMode;
      /** Fewer answered than asked: the jobs come from the searches that did (issue #179). */
      searches: SearchCounts;
      place?: UsedPlace;
      spend: MatchSpend;
      limit: MatchLimit;
      timings: MatchTimings;
    };

/**
 * The outcome's `message`: the page shows design 10's words (words.ts) for every case it knows and
 * this only for a case it doesn't, so it is built from the same words (PR 10d: one source).
 */
export const MESSAGES = {
  cvEmpty: CV_EMPTY,
  cvTooLong: cvTooLong,
  profileFailed: HEADINGS.profile,
  searchFailed: HEADINGS.searchDown,
  noJobs: HEADINGS.noJobs,
  answerFailed: HEADINGS.answerFailed,
  internal: HEADINGS.internal,
} as const;

const statusOf = (error: unknown): number | null => {
  const status = typeof error === "object" && error !== null ? (error as { status?: unknown }).status : undefined;
  return typeof status === "number" ? status : null;
};

function addCall(spend: MatchSpend, call: MatchCall): MatchSpend {
  return { calls: [...spend.calls, call], totalUsd: microsToUsd(usdToMicros(spend.totalUsd) + usdToMicros(call.costUsd)) };
}

type CallResult = { ok: true; response: MatchResponse; call: MatchCall } | { ok: false; failure: CallFailure };

/** One budgeted call with its own timeout. The ledger row is settled by callClaude in every case. */
async function budgetedCall(
  deps: BudgetDeps<MatchRequest, MatchResponse>,
  kind: MatchCall["kind"],
  params: MatchRequest,
  ipHash: string | null,
  timeoutMs: number,
  log: (e: MatchErrorEvent) => void,
): Promise<CallResult> {
  const controller = new AbortController();
  let timedOut = false;
  const timer = setTimeout(() => {
    timedOut = true;
    controller.abort(new DOMException(`${kind} took over ${timeoutMs} ms`, "TimeoutError"));
  }, timeoutMs);
  try {
    const r = await callClaude(deps, { kind, params, ipHash, signal: controller.signal });
    if (!r.ok) return { ok: false, failure: { reason: "not_allowed", refusal: r } };
    return { ok: true, response: r.value, call: { kind, model: r.value.model, costUsd: r.costUsd, costIsWorstCase: r.costIsWorstCase } };
  } catch (error) {
    // The error can quote the request (the CV): only its kind leaves this function.
    const step = kind === "cv_profile" ? "profile" : "answer";
    if (timedOut) {
      log({ step, kind: "timeout" });
      return { ok: false, failure: { reason: "timeout" } };
    }
    // Not even the error's name or code: on a client error those are free text too. The status is
    // a number, and a missing one means the connection itself failed.
    const status = statusOf(error);
    log({ step, kind: status === null ? "no_status" : `http_${status}` });
    return { ok: false, failure: { reason: "api_error", status } };
  } finally {
    clearTimeout(timer);
  }
}

/** What `run` learned that the catch in `matchCv` needs if something throws later. */
interface RunState {
  /** The visitor's window once the slot is taken, and again once it is given back. */
  limit: MatchLimit | null;
  /**
   * True from the moment a slot is taken until the address gets it back. Also true for a run with its
   * own window (`ownWindow`), which holds no visitor's slot and has none to give back.
   */
  counted: boolean;
}

/** Matches one CV against the open jobs. Never throws. */
export async function matchCv(deps: MatchDeps, input: MatchInput): Promise<MatchOutcome> {
  const log = (e: MatchErrorEvent) => {
    try {
      (deps.onError ?? ((ev: MatchErrorEvent) => console.error(`cv match: ${ev.step} ${ev.kind}`)))(e);
    } catch {
      // A broken logger is not a reason to fail the match.
    }
  };
  const step = (e: MatchStepEvent) => {
    try {
      deps.onStep?.(e);
    } catch {
      // Nor is a broken progress listener (a closed stream, for one): the match runs to its end.
    }
  };
  const state: RunState = { limit: null, counted: false };
  try {
    return await run(deps, input, log, step, state);
  } catch (error) {
    log({ step: "internal", kind: errorKind(error) });
    return { status: "failed", step: "internal", message: MESSAGES.internal, counted: state.counted, ...(state.limit ? { limit: state.limit } : {}) };
  }
}

async function run(
  deps: MatchDeps,
  input: MatchInput,
  log: (e: MatchErrorEvent) => void,
  onStep: (e: MatchStepEvent) => void,
  state: RunState,
): Promise<MatchOutcome> {
  const startedMs = deps.clock.now();
  const timings: Omit<MatchTimings, "totalMs"> = {};
  const timed = (): MatchTimings => ({ ...timings, totalMs: deps.clock.now() - startedMs });
  /** Starts a step; the returned function ends it and records its duration. */
  const begin = (name: MatchStepEvent["step"]) => {
    const t0 = deps.clock.now();
    onStep({ step: name, state: "started" });
    return (end: "done" | "failed") => {
      const ms = deps.clock.now() - t0;
      timings[`${name}Ms`] = ms;
      onStep({ step: name, state: end, ms });
    };
  };

  // 1. The guard: before anything external, and before the limit (a refused CV costs no match).
  const guarded = guardCv(typeof input.cv === "string" ? input.cv : "");
  if (!guarded.ok) {
    return {
      status: "refused",
      refusal: guarded,
      message: guarded.reason === "cv_empty" ? MESSAGES.cvEmpty : MESSAGES.cvTooLong(guarded.length, guarded.maxChars),
      counted: false,
    };
  }
  const { cv, removed } = guarded;
  const refused = (refusal: Refusal, window: MatchLimit | null): MatchOutcome => ({
    status: "refused",
    refusal,
    message: describeRefusal("cv_match", refusal).message,
    counted: state.counted,
    ...(window ? { limit: window } : {}),
  });

  // 2. Configuration: an answer model this code can't price is refused before the slot is taken.
  const answerModel = answerModelFrom(deps.env);
  if (!answerModel) {
    log({ step: "internal", kind: "answer_model_not_allowed" });
    return refused({ ok: false, reason: "unavailable", cause: "config" }, null);
  }

  // 3. The budget, read only, before the slot (PR 10c). Without this a spent day refused at the
  // profile call, after the visitor's daily match was taken: "used up" twice over. The read decides
  // nothing: the reservation in callClaude still does, so a request that races another past this
  // check can still be refused there. It then gets its slot back (step 5); the common case takes none.
  const profileRequest = buildProfileRequest(cv);
  let budgetRead: Awaited<ReturnType<typeof budgetAllows>>;
  try {
    budgetRead = await budgetAllows(deps.sql, { nowMs: deps.clock.now(), micros: planCall(profileRequest).worstCaseMicros, ...(deps.caps ? { caps: deps.caps } : {}) });
  } catch (error) {
    // Fail closed, as the ledger does: no ledger, no slot and no call.
    log({ step: "ledger", kind: errorKind(error) });
    return refused({ ok: false, reason: "unavailable", cause: "database" }, null);
  }
  if (!budgetRead.ok) return refused(budgetRead, null);

  // 4. The day's match (3 per address, 30 for the site): taken here, given back only for
  // some failures on our side (header).
  // A scheduled run brings its own window instead and takes no visitor's slot.
  let limit: MatchLimit;
  let ipHash: string | null;
  if (deps.ownWindow) {
    limit = deps.ownWindow;
    ipHash = null;
  } else {
    const slot = await limitRequest(
      { sql: deps.sql, clock: deps.clock, env: deps.env, onError: (e) => log({ step: "limit", kind: errorKind(e) }) },
      { action: "cv_match", ip: input.ip },
    );
    if (!slot.ok) {
      // A full address window is still a known window: the page can say when it opens again.
      const full = slot.reason === "rate_limited" && slot.scope === "ip" ? { max: MATCHES_PER_DAY, used: MATCHES_PER_DAY, resetsAt: slot.retryAt } : null;
      return refused(slot, full);
    }
    const window = slot.windows.find((w) => w.scope === "ip");
    if (!window) throw new Error("LIMITS.cv_match has no per-address rule");
    limit = { max: window.max, used: window.used, resetsAt: window.resetsAt };
    ipHash = slot.ipHash;
  }
  state.limit = limit;
  state.counted = true;
  /** Gives the address its slot back, at most once. Nothing changes when it can't. */
  const giveBack = async () => {
    if (ipHash === null || !state.counted) return;
    const used = await giveBackAddressSlot({ sql: deps.sql, onError: (e) => log({ step: "limit", kind: errorKind(e) }) }, "cv_match", ipHash, limit.resetsAt);
    if (used === null) return;
    limit = { ...limit, used };
    state.limit = limit;
    state.counted = false;
  };

  const budget: BudgetDeps<MatchRequest, MatchResponse> = {
    sql: deps.sql,
    client: deps.client,
    clock: deps.clock,
    onError: (e) => log({ step: "ledger", kind: errorKind(e) }),
    ...(deps.caps ? { caps: deps.caps } : {}),
  };
  let spend: MatchSpend = { calls: [], totalUsd: "0.000000" };

  // 5. Profile.
  const endProfile = begin("profile");
  const profiled = await budgetedCall(budget, "cv_profile", profileRequest, ipHash, deps.timeouts?.profileMs ?? PROFILE_TIMEOUT_MS, log);
  if (!profiled.ok) {
    endProfile("failed");
    // A timeout, an API error, or a refusal by the budget or the ledger: treated as ours (header).
    await giveBack();
    // A budget refusal at the first call is a refusal: nothing was sent and nothing spent.
    if (profiled.failure.reason === "not_allowed") return refused(profiled.failure.refusal, limit);
    return { status: "failed", step: "profile", failure: profiled.failure, message: MESSAGES.profileFailed, counted: state.counted, removed, spend, limit, timings: timed() };
  }
  spend = addCall(spend, profiled.call);
  const read = readProfileResponse(profiled.response);
  if (!read.ok) {
    endProfile("failed");
    log({ step: "profile", kind: read.reason === "model_refused" ? "model_refused" : `invalid_output_${read.detail}` });
    const failure: ProfileFailure = read.reason === "model_refused" ? { reason: "model_refused", category: read.category } : { reason: "invalid_output", detail: read.detail };
    // The slot stays taken: this call was paid for, and a CV can be written to cause it.
    return { status: "failed", step: "profile", failure, message: MESSAGES.profileFailed, counted: state.counted, removed, spend, limit, timings: timed() };
  }
  endProfile("done");
  // The model could still write a contact detail into a query (it saw only placeholders, but it can
  // invent one): the queries are redacted again before they leave for the search service.
  const profile: Profile = { ...read.profile, searchQueries: read.profile.searchQueries.map((q) => redactContacts(q).text) };

  // 6. Retrieve. CV-derived searches don't count against the search limit: the match has its own.
  // The place is decided here, once; the search, the model and the outcome all read this value.
  const place = input.place ? decidePlace(input.place, input.filters, profile.country) : null;
  const filters = place ? filtersFor(place, input.filters) : input.filters;
  const inForce = place !== null && limitsOf(place) !== null;
  /** The slot back, through the day's cap on what a visitor can cause by picking a place (header). */
  const giveBackEmpty = async () => {
    if (ipHash === null) return;
    if (await takeEmptyGiveBack({ sql: deps.sql, clock: deps.clock, onError: (e) => log({ step: "limit", kind: errorKind(e) }) }, ipHash)) await giveBack();
  };
  const endSearch = begin("search");
  const found = await retrieve(deps.search, profile.searchQueries, filters, place);
  if (!found.ok) {
    endSearch("failed");
    log({ step: "search", kind: found.reason });
    // Search being down is a failure on our side: the address gets its slot back. Not for
    // `invalid_input`, which the visitor's filters can cause at will after a paid profile call.
    // When some searches did answer and found no job in the place, it goes through the cap: a visitor
    // who picks a country with no jobs would otherwise get every match back while one search fails.
    if (found.reason === "unavailable") await (inForce && found.searches.answered > 0 ? giveBackEmpty() : giveBack());
    return { status: "failed", step: "search", failure: { reason: found.reason }, message: MESSAGES.searchFailed, counted: state.counted, removed, profile, searches: found.searches, ...usedPlace(place, false), spend, limit, timings: timed() };
  }
  const used = usedPlace(place, found.unplacedIncluded);
  if (found.jobs.length === 0) {
    if (inForce && !narrowsByHand(input.filters) && ipHash !== null) {
      // Is the place the reason? The same searches without it say. If they fail, that is on us.
      const without = await retrieve(deps.search, profile.searchQueries, input.filters);
      if (!without.ok || without.jobs.length > 0) await giveBackEmpty();
    }
    endSearch("done");
    return { status: "no_jobs", message: MESSAGES.noJobs, counted: state.counted, removed, profile, searchMode: found.mode, searches: found.searches, ...used, spend, limit, timings: timed() };
  }

  // Only a request with a place reads the residence passages. Without one, all that changed in what the
  // model is sent is the facts sentence, which names every place the ad lists (place.ts).
  const jobs = place ? await withResidence(deps.search, found.jobs, deps.timeouts?.residenceMs ?? RESIDENCE_TIMEOUT_MS) : found.jobs;
  endSearch("done");

  const jobsWithout = (assessments: (JobAssessment | null)[] | null): MatchedJob[] =>
    jobs.map((j, i) => ({
      job: j.card,
      rank: j.rank,
      queryRanks: j.queryRanks,
      excerpts: j.passages,
      facts: j.facts,
      assessment: assessments?.[i] ?? null,
    }));
  const base = { removed, profile, profileDropped: read.dropped, searchMode: found.mode, searches: found.searches, ...used, limit };

  // 7. Answer.
  const endAnswer = begin("answer");
  const answered = await budgetedCall(
    budget,
    "cv_answer",
    buildAnswerRequest(jobs, cv, answerModel, place),
    ipHash,
    deps.timeouts?.answerMs ?? ANSWER_TIMEOUT_MS,
    log,
  );
  if (!answered.ok) {
    endAnswer("failed");
    return { status: "matched", jobs: jobsWithout(null), answer: { ok: false, failure: answered.failure, message: MESSAGES.answerFailed }, ...base, spend, timings: timed() };
  }
  spend = addCall(spend, answered.call);
  const parsed = parseAnswer(answered.response, jobs);
  if (!parsed.ok) {
    endAnswer("failed");
    log({ step: "answer", kind: parsed.reason === "model_refused" ? "model_refused" : `invalid_output_${parsed.detail}` });
    const failure: AnswerFailure = parsed.reason === "model_refused" ? { reason: "model_refused", category: parsed.category } : { reason: "invalid_output", detail: parsed.detail };
    return { status: "matched", jobs: jobsWithout(null), answer: { ok: false, failure, message: MESSAGES.answerFailed }, ...base, spend, timings: timed() };
  }
  endAnswer("done");
  const a = parsed.answer;
  return {
    status: "matched",
    jobs: jobsWithout(a.assessments),
    answer: {
      ok: true,
      answeredBy: a.answeredBy,
      declined: a.declined,
      truncated: a.truncated,
      droppedSections: a.droppedSections,
      droppedCitations: a.droppedCitations,
      movedGaps: a.movedGaps,
    },
    ...base,
    spend,
    timings: timed(),
  };
}

/** The per-address daily limit, for the form's button ("3 matches a day"). From LIMITS, not retyped. */
export const MATCHES_PER_DAY = LIMITS.cv_match.find((r) => r.scope === "ip")!.max;
