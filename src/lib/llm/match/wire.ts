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
import { WORKPLACES } from "../../normalise/enums";

const int = z.number().int();
const count = int.min(0);
const iso = z.iso.datetime();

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

const citation = z.strictObject({
  jobId: z.string(),
  citedText: z.string(),
  blocks: z.array(
    z.discriminatedUnion("kind", [
      z.strictObject({ kind: z.literal("ad"), chunkId: int, section: z.string(), text: z.string() }),
      z.strictObject({ kind: z.literal("facts"), text: z.string() }),
    ]),
  ),
  includesFacts: z.boolean(),
  sameJobAsSection: z.boolean(),
});

const line = z.strictObject({
  text: z.string(),
  spans: z.array(z.strictObject({ text: z.string(), citations: z.array(citation) })),
  uncited: z.boolean(),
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
    spend,
  }),
  z.strictObject({ status: z.literal("failed"), step: z.literal("internal"), message }),
  z.strictObject({ status: z.literal("no_jobs"), message, removed, searchMode, spend }),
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
    spend,
  }),
]);

export const outcomeLineSchema = z.strictObject({
  type: z.literal("outcome"),
  outcome: wireOutcomeSchema,
  /**
   * Did this attempt use one of the day's matches? True from the moment the slot was taken, so a
   * match that failed after it is counted (match.ts, header). The page's "this did / did not count".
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
