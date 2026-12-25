// What `POST /api/match` sends, as one zod schema the server and the browser share. PR 10c.
//
// The response is newline-delimited JSON: zero or more step lines, then exactly one outcome line.
//
//   {"type":"step","step":"profile","state":"started"}
//   {"type":"step","step":"profile","state":"done","ms":1180}
//   …
//   {"type":"outcome","outcome":{…},"counted":true,"limit":{…},"timings":{…}}
//
// The browser imports this file, so it imports zod and the enums and nothing else: no server-only
// module, no database code, no Node built-in (wire.test.ts walks the imports to keep it so). Dates
// travel as ISO strings.
//
// Every object is strict: a field the serialiser forgot to drop fails the round-trip test instead
// of reaching the page. Left out on purpose, for now: the CV profile and `profileDropped` (the
// "under the hood" panel that shows them is PR 15b; until then the browser has no use for text
// derived from the CV), each card's ranking internals (chunks, ranks, score: the match shows its
// own excerpts; `chunksTotal` stays, for "3 of 11 passages"), and the `ok: false` of a refusal.

import { z } from "zod";
import { REGIONS, WORKPLACES } from "../../normalise/enums";

const int = z.number().int();
const count = int.min(0);
const iso = z.iso.datetime();

const countryCode = z.string().regex(/^[A-Z]{2}$/);

/**
 * The request's optional `place` (PR 10q): where the person can work from. Absent, the match is not
 * limited to a place and its outcome has no `place`. The route also checks the country against the
 * closed list and answers 400 for one that isn't in it. A country or region in `filters` wins over it.
 */
export const placeRequestSchema = z.discriminatedUnion("from", [
  /** Read it from the CV. */
  z.strictObject({ from: z.literal("cv") }),
  z.strictObject({ from: z.literal("country"), country: countryCode }),
  /** The person would relocate: no location filter. */
  z.strictObject({ from: z.literal("anywhere") }),
]);
export type PlaceRequest = z.infer<typeof placeRequestSchema>;

/**
 * The place a match used and where it came from (PR 10q), on `matched`, `no_jobs` and a failed search.
 * Absent when the request had none, and in example rows stored before it.
 *
 * `unplacedIncluded`: remote ads with no place tag were searched too. False when the search service
 * did not confirm it (it is older than PR 5ag, or no search answered), so never say they were. True
 * says "no place tag", not "the ad names no place": a town the site doesn't know has no tag either.
 */
const place = z
  .discriminatedUnion("from", [
    z.strictObject({ from: z.literal("filters"), countries: z.array(countryCode), regions: z.array(z.enum(REGIONS)), unplacedIncluded: z.boolean() }),
    z.strictObject({ from: z.literal("choice"), country: countryCode, unplacedIncluded: z.boolean() }),
    z.strictObject({ from: z.literal("cv"), country: countryCode, unplacedIncluded: z.boolean() }),
    z.strictObject({ from: z.literal("anywhere") }),
    /** The CV was asked and gives no one country the person lives in: nothing was filtered by place. */
    z.strictObject({ from: z.literal("no_country") }),
  ])
  .optional();

export const stepEventSchema = z.strictObject({
  type: z.literal("step"),
  step: z.enum(["profile", "search", "answer"]),
  state: z.enum(["started", "done", "failed"]),
  ms: count.optional(),
});

/** The visitor's daily match window after this attempt. */
export const limitSchema = z.strictObject({ max: count, used: count, resetsAt: iso });

export const timingsSchema = z.strictObject({
  profileMs: count.optional(),
  searchMs: count.optional(),
  answerMs: count.optional(),
  totalMs: count,
});

const limiterRefusal = [
  z.strictObject({ reason: z.literal("rate_limited"), action: z.enum(["parse", "cv_match", "search"]), scope: z.enum(["ip", "global"]), retryAt: iso }),
  z.strictObject({ reason: z.literal("budget_exhausted"), period: z.enum(["day", "month"]), resetsAt: iso }),
  z.strictObject({ reason: z.literal("call_exceeds_budget"), worstCaseUsd: z.string() }),
  z.strictObject({ reason: z.literal("unavailable"), cause: z.enum(["database", "config"]) }),
] as const;

export const refusalSchema = z.discriminatedUnion("reason", [
  z.strictObject({ reason: z.literal("cv_empty") }),
  z.strictObject({ reason: z.literal("cv_too_long"), length: count, maxChars: count }),
  ...limiterRefusal,
]);

const callFailure = [
  z.strictObject({ reason: z.literal("not_allowed"), refusal: z.discriminatedUnion("reason", [...limiterRefusal]) }),
  z.strictObject({ reason: z.literal("timeout") }),
  z.strictObject({ reason: z.literal("model_refused"), category: z.string().nullable() }),
  z.strictObject({ reason: z.literal("api_error"), status: int.nullable() }),
] as const;

const profileFailure = z.discriminatedUnion("reason", [
  ...callFailure,
  z.strictObject({ reason: z.literal("invalid_output"), detail: z.enum(["truncated", "unexpected_stop", "no_text", "not_json", "schema"]) }),
]);

const answerFailure = z.discriminatedUnion("reason", [
  ...callFailure,
  z.strictObject({ reason: z.literal("invalid_output"), detail: z.enum(["unexpected_stop", "no_text"]) }),
]);

const removed = z.strictObject({ emails: count, phones: count, links: count });

const spend = z.strictObject({
  calls: z.array(z.strictObject({ kind: z.enum(["cv_profile", "cv_answer"]), model: z.string(), costUsd: z.string(), costIsWorstCase: z.boolean() })),
  totalUsd: z.string(),
});

const searchMode = z.discriminatedUnion("used", [
  z.strictObject({ used: z.literal("hybrid") }),
  z.strictObject({ used: z.literal("words_only"), reason: z.enum(["no-embedder", "embedder-failed"]) }),
]);

/**
 * How the three searches went (issue #179). Optional because the daily example's saved lines
 * (match/example) predate it; absent reads as all answered.
 */
const searches = z.strictObject({ asked: count, answered: count, retried: count }).optional();

/** A job as the match page shows it: the search card without its ranking internals. */
const card = z.strictObject({
  jobId: z.string(),
  title: z.string(),
  company: z.strictObject({ slug: z.string(), name: z.string() }),
  location: z.string(),
  copies: z.array(
    z.strictObject({
      jobId: z.string(),
      location: z.string(),
      jobUrl: z.string(),
      publishedAt: iso.nullable().optional(),
      applyUrl: z.string().optional(),
    }),
  ),
  workplace: z.enum(WORKPLACES).nullable(),
  salary: z.strictObject({ published: z.string().nullable(), minEur: int.nullable(), maxEur: int.nullable() }),
  publishedAt: iso.nullable(),
  jobUrl: z.string(),
  applyUrl: z.string(),
  employmentType: z.string().nullable(),
  function: z.string(),
  seniority: z.string().nullable(),
  department: z.string().nullable().optional(),
  countries: z.array(z.string()).optional(),
  regions: z.array(z.string()).optional(),
  /** The job's chunks in the corpus: the 11 of "job facts + 3 of 11 passages". Optional, as in the search's card. */
  chunksTotal: z.number().int().positive().optional(),
});

// The cited passage and its mark (PR 10h, PRD 005; the contract PR 10i renders). The model cites
// sentences (one block per sentence, answer-request.ts), and an ad block carries the whole passage
// plus what of it was cited:
//
//   { kind: "ad", chunkId, section, text: <the whole passage>, cited: { kind: "sentences", marks: [{ start, end }] } }
//       mark text.slice(start, end): the cited sentence(s). Offsets are UTF-16 indexes, as JS
//       strings count them; marks are sorted, don't overlap, and are never empty or the whole text.
//   { kind: "ad", …, text: <the whole passage>, cited: { kind: "whole" } }
//       every sentence of the passage was cited: show it unmarked.
//   { kind: "ad", …, text: <the cited sentence(s) alone>, cited: { kind: "unlocated" } }
//       the sentence could not be placed in its passage: show it alone, unmarked. Never a guess.
//
// `citedText` stays what the API returned (now the sentence or sentences, not the passage).
const mark = z.strictObject({ start: count, end: count });

const citation = z.strictObject({
  jobId: z.string(),
  citedText: z.string(),
  blocks: z.array(
    z.discriminatedUnion("kind", [
      z.strictObject({
        kind: z.literal("ad"),
        chunkId: int,
        section: z.string(),
        text: z.string(),
        cited: z.discriminatedUnion("kind", [
          z.strictObject({ kind: z.literal("sentences"), marks: z.array(mark).min(1) }),
          z.strictObject({ kind: z.literal("whole") }),
          z.strictObject({ kind: z.literal("unlocated") }),
        ]),
      }),
      z.strictObject({ kind: z.literal("facts"), text: z.string() }),
    ]),
  ),
  includesFacts: z.boolean(),
  sameJobAsSection: z.boolean(),
});

const span = z.strictObject({ text: z.string(), citations: z.array(citation) });

// A reason written "CV: … Job: …" (PRD 005) carries `pair`: the two sides without their labels,
// each with its own spans, so the citation numbers go after the Job line. `text` and `spans` are
// still the whole line, labels included, so a page that ignores `pair` shows it as a paragraph.
// `pair` is null for a reason without both labels, and for every gap and note.
const pairSide = z.strictObject({ text: z.string(), spans: z.array(span) });

const line = z.strictObject({
  text: z.string(),
  spans: z.array(span),
  uncited: z.boolean(),
  pair: z.strictObject({ cv: pairSide, job: pairSide }).nullable(),
});

const assessment = z.discriminatedUnion("parsed", [
  z.strictObject({ parsed: z.literal(true), verdict: z.enum(["strong", "possible", "stretch", "no_fit"]), reasons: z.array(line), gaps: z.array(line), notes: z.array(line) }),
  z.strictObject({ parsed: z.literal(false), raw: z.string() }),
]);

const job = z.strictObject({
  job: card,
  rank: int.min(1),
  queryRanks: z.array(int.nullable()),
  excerpts: z.array(z.strictObject({ chunkId: int, section: z.string(), text: z.string() })),
  facts: z.string(),
  assessment: assessment.nullable(),
});

const message = z.string();

export const wireOutcomeSchema = z.union([
  z.strictObject({ status: z.literal("refused"), refusal: refusalSchema, message }),
  z.strictObject({ status: z.literal("failed"), step: z.literal("profile"), failure: profileFailure, message, removed, spend }),
  z.strictObject({
    status: z.literal("failed"),
    step: z.literal("search"),
    failure: z.strictObject({ reason: z.enum(["unavailable", "invalid_input"]) }),
    message,
    removed,
    place,
    spend,
  }),
  z.strictObject({ status: z.literal("failed"), step: z.literal("internal"), message }),
  z.strictObject({ status: z.literal("no_jobs"), message, removed, searchMode, place, spend }),
  z.strictObject({
    status: z.literal("matched"),
    jobs: z.array(job),
    answer: z.discriminatedUnion("ok", [
      z.strictObject({
        ok: z.literal(true),
        answeredBy: z.string(),
        declined: z.array(z.strictObject({ model: z.string(), category: z.string().nullable() })),
        truncated: z.boolean(),
        droppedSections: count,
        droppedCitations: count,
      }),
      z.strictObject({ ok: z.literal(false), failure: answerFailure, message }),
    ]),
    removed,
    searchMode,
    searches,
    place,
    spend,
  }),
]);

export const outcomeLineSchema = z.strictObject({
  type: z.literal("outcome"),
  outcome: wireOutcomeSchema,
  /**
   * Did this attempt use one of the day's matches? True once the slot is taken, unless it was given
   * back: when the place alone left no jobs (PR 10q), or for a failure on our side (the profile call timing out or erroring, the budget
   * refusing it, search being down; match.ts header, issues #179 and #43). The page's "this did /
   * did not count".
   */
  counted: z.boolean(),
  /** The visitor's window, when the limiter answered. Absent for a refusal before it (CV, config, budget). */
  limit: limitSchema.optional(),
  /** Present when steps ran. */
  timings: timingsSchema.optional(),
});

/** One line of the response body. */
export const matchLineSchema = z.discriminatedUnion("type", [stepEventSchema, outcomeLineSchema]);

export type WireStepEvent = z.infer<typeof stepEventSchema>;
export type WireOutcome = z.infer<typeof wireOutcomeSchema>;
export type WireOutcomeLine = z.infer<typeof outcomeLineSchema>;
export type MatchLine = z.infer<typeof matchLineSchema>;

/** The media type of the response body. */
export const MATCH_STREAM_TYPE = "application/x-ndjson";
