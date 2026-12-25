// The wire format of a search: what goes in, what comes out, as zod schemas. PR 5.
//
// `search()` runs in a small service next to the self-hosted database, and the Vercel app calls it
// over HTTPS (Rúben, 2026-12-12). So both sides are plain JSON end to end: no Date, Map, Set,
// bigint or class instance anywhere. The service validates the request with `searchRequestSchema`
// (filters.ts; `parseSearchRequest` then drops unknown enum values); the app validates the response
// with `searchResultSchema`. The TypeScript types are inferred from these schemas, so the two can't
// drift.
//
// The service and the app deploy separately, so the result schema strips unknown keys at every level
// (`z.object`, not `z.strictObject`): an app older than the service ignores a field it doesn't know
// yet instead of failing every search. The rule (PR 5b review): deploy the service first; a new field
// is optional in the app's schema until both sides are out; the same holds for a new value in a closed
// list (an enum). Removing or renaming a field takes the same two steps the other way round.
//
// Field encodings:
//   - job ids: uuid strings; chunk ids: numbers (a bigserial, far below 2^53);
//   - dates: ISO 8601 strings in UTC (`publishedAt`), or null;
//   - salaries: whole euros a year, numbers, or null when not published; `published` is the text
//     as the ad gave it;
//   - ranks: 1-based integers, null when the item is not in that list;
//   - score: the RRF score, a float; df: a share of chunks, 0–1, null when the word is in none;
//   - timings: milliseconds, floats rounded to 0.1.
//
// Added in PR 5c, optional here until the service that sends them is deployed (the rule above):
// `matchedChunks`, `chunksTotal`, `department`, `countries`, `regions`. The service always sends
// them; a follow-up makes them required once the app that reads them is out. Added in PR 5d, on the
// same terms: `terms.retried`. Added in PR 5e, on the same terms: `corpus`, `counts.jobsNoSalary`,
// `chunks` and `typed` on each term, `publishedAt` and `applyUrl` on each copy. Added in PR 5m, on
// the same terms: `closeness`. Added in PR 5q, on the same terms: `staleRule`. Added in PR 5ag:
// `filters.includeUnknownLocation`, with a default instead (see there).

import { z } from "zod";
import { EMPLOYMENT_TYPES, FUNCTIONS, REGIONS, SENIORITIES, WORKPLACES } from "../normalise/enums";
import { EMBED_FAILURES } from "./query-cache";

export { searchRequestSchema, type SearchRequestInput } from "./filters";

/** The filters as applied, after validation: every value is in its closed list. */
export const filtersSchema = z.object({
  workplace: z.array(z.enum(WORKPLACES)),
  includeUnknownWorkplace: z.boolean(),
  countries: z.array(z.string().regex(/^[A-Z]{2}$/)),
  regions: z.array(z.enum(REGIONS)),
  /** A service older than PR 5ag doesn't send it, and didn't apply it: false is what happened. */
  includeUnknownLocation: z.boolean().default(false),
  functions: z.array(z.enum(FUNCTIONS)),
  seniority: z.array(z.enum(SENIORITIES)),
  employmentTypes: z.array(z.enum(EMPLOYMENT_TYPES)),
  companies: z.array(z.string()),
  salaryMinEur: z.number().int().nullable(),
  includeNoSalary: z.boolean(),
  postedWithinDays: z.number().int().nullable(),
});

const rank = z.number().int().positive().nullable();
const chunkFields = {
  id: z.number().int().positive(),
  /** The heading after the company and title: `Benefits › Remote`; "" for the top of the ad. */
  section: z.string(),
  heading: z.string(),
  text: z.string(),
  vectorRank: rank,
  textRank: rank,
};
const termSchema = z.object({
  /** The stem, as it is matched against `chunks.tsv` ("engin"), not the word as typed. */
  word: z.string(),
  df: z.number().min(0).max(1).nullable(),
  /** Chunks holding the stem: the numerator of `df` (`term_stats.ndoc`); 0 when `df` is null. PR 5e. */
  chunks: z.number().int().min(0).optional(),
  /**
   * The query's own words that gave this stem, lower-cased, in the order typed, without repeats:
   * "Engineers engineering" → `engin`, ["engineers", "engineering"]. A hyphenated word gives a stem
   * for itself and one per part: "full-stack" → `full-stack` ["full-stack"], `full` ["full"],
   * `stack` ["stack"]. PR 5e.
   */
  typed: z.array(z.string()).optional(),
});

export const jobCardSchema = z.object({
  jobId: z.guid(),
  title: z.string(),
  company: z.object({ slug: z.string(), name: z.string() }),
  location: z.string(),
  /** Every copy of the ad that passes the filters, the card's own first. `publishedAt`, `applyUrl`: PR 5e. */
  copies: z
    .array(
      z.object({
        jobId: z.guid(),
        location: z.string(),
        jobUrl: z.string(),
        publishedAt: z.iso.datetime().nullable().optional(),
        applyUrl: z.string().optional(),
      }),
    )
    .min(1),
  workplace: z.enum(WORKPLACES).nullable(),
  salary: z.object({ published: z.string().nullable(), minEur: z.number().int().nullable(), maxEur: z.number().int().nullable() }),
  publishedAt: z.iso.datetime().nullable(),
  jobUrl: z.string(),
  applyUrl: z.string(),
  employmentType: z.string().nullable(),
  function: z.string(),
  seniority: z.string().nullable(),
  /** The raw department as the ad gave it; `function` is derived from it and the title. */
  department: z.string().nullable().optional(),
  // Plain strings, not the closed lists: a tag the app doesn't know yet must not fail every search.
  /** ISO 3166 alpha-2 codes read from the location; with `regions`, what a location filter matched. */
  countries: z.array(z.string()).optional(),
  regions: z.array(z.string()).optional(),
  /** The chunk that gave the job its score; the same as `matchedChunks[0]`, without the score. */
  bestChunk: z.object(chunkFields),
  /**
   * The job's chunks found by either search, best first by fused score, at most MATCHED_CHUNKS_MAX
   * (search.ts). The list comes from the card's own job, not its copies (copies share their text).
   */
  matchedChunks: z.array(z.object({ ...chunkFields, score: z.number().positive() })).optional(),
  vectorRank: rank,
  textRank: rank,
  score: z.number().positive(),
  /** How many of the job's chunks either search found: the true count, even when `matchedChunks` is cut. */
  chunksMatched: z.number().int().positive(),
  /** How many chunks the job has in the corpus: the 9 of "4 of 9 matched". */
  chunksTotal: z.number().int().positive().optional(),
});

const ms = z.number().min(0).optional();
export const STAGES = ["embed", "terms", "count", "candidates", "vector", "text", "fuse", "details", "total"] as const;

export const searchResultSchema = z.object({
  query: z.string(),
  mode: z.object({
    requested: z.enum(["vector", "text", "hybrid"]),
    used: z.enum(["vector", "text", "hybrid"]),
    /** Why `used` differs from `requested`; null when it doesn't. */
    /** `detail` is a kind from a closed list (query-cache.ts), never an error message. */
    degraded: z.object({ reason: z.enum(["no-embedder", "embedder-failed"]), detail: z.enum(["not_configured", ...EMBED_FAILURES]) }).nullable(),
  }),
  filters: filtersSchema,
  /** Values removed by validation (not in a closed list), as `field: "value"`. */
  filtersDropped: z.array(z.string()),
  terms: z.object({
    kept: z.array(termSchema),
    dropped: z.array(termSchema),
    /** Every term was over MAX_DF, so all were kept rather than none. */
    allCommon: z.boolean(),
    /**
     * Not null when the `dropped` words were searched too, in a second text pass ranked after the
     * first (search.ts, RETRY_MAX_FILTERED_JOBS): the filters passed few jobs and the kept words
     * found fewer of them. The counts are the first pass's, for a line like "'senior' and 'engineer'
     * are common overall (dropped), but your filters leave 2 jobs and the other words found 0 of
     * them, so they were searched too". Optional until the service sending it is deployed (PR 5d).
     */
    retried: z
      .object({
        firstPassHits: z.number().int().min(0),
        firstPassJobs: z.number().int().min(0),
        jobsPassingFilters: z.number().int().min(0),
      })
      .nullable()
      .optional(),
  }),
  embedding: z.object({ source: z.enum(["cache", "embedder", "none"]), tokens: z.number().int().min(0) }),
  vector: z.object({
    path: z.enum(["hnsw", "exact"]).nullable(),
    /** Chunks passing the filters, counted up to EXACT_SCAN_MAX_CANDIDATES; null when not counted. */
    candidates: z.number().int().min(0).nullable(),
    hits: z.number().int().min(0),
  }),
  text: z.object({ hits: z.number().int().min(0) }),
  counts: z.object({
    /** Jobs in the corpus passing the filters, before any ranking. */
    jobsPassingFilters: z.number().int().min(0),
    /** Distinct jobs among the fused chunks. */
    jobsRetrieved: z.number().int().min(0),
    /** Cards after collapsing copies, before the limit. */
    cards: z.number().int().min(0),
    /**
     * Jobs that pass every other filter and publish no salary (`salary_max_eur is null`): what
     * turning `includeNoSalary` on would add to `jobsPassingFilters`. A number only when a salary
     * floor is set and `includeNoSalary` is off; null otherwise. PR 5e.
     */
    jobsNoSalary: z.number().int().min(0).nullable().optional(),
  }),
  /**
   * The whole corpus, whatever the filters. `jobs`: every job, the population `jobsPassingFilters`
   * counts (equal to it when no filter is on), from the same statement. `chunks`: the chunk count
   * `df` is computed over (`corpus_stats`, rebuilt with `term_stats` after each crawl), so it can lag
   * the live chunk table by one crawl. PR 5e.
   */
  corpus: z.object({ jobs: z.number().int().min(0), chunks: z.number().int().min(0) }).optional(),
  /**
   * Whether anything in the corpus is close to the query's words (PR 5m, issue #68), so the page can
   * say "nothing is close" instead of showing unrelated jobs as if they matched. `nothingClose`: no
   * query word is in the corpus AND the nearest chunk's cosine similarity is below
   * NOTHING_CLOSE_SIMILARITY (search.ts); false whenever either signal is missing. `bestSimilarity`:
   * that nearest chunk's cosine similarity (−1 to 1), null when the vector side didn't run.
   * `textMatched`: some query word is in at least one chunk of the corpus, filters or not.
   * Optional: the service and the app deploy separately (the rule at the top of this file).
   */
  closeness: z
    .object({
      nothingClose: z.boolean(),
      bestSimilarity: z.number().min(-1).max(1).nullable(),
      textMatched: z.boolean(),
    })
    .optional(),
  /**
   * The rank-down of old ads, when it ran: a card whose every retrieved copy was posted more than
   * `afterDays` days ago ranked by its score × `factor` (group.ts, demoteStale). Absent when it didn't
   * run, or from a service older than PR 5q, so the page never describes a rule that did not rank
   * its results.
   */
  staleRule: z.object({ afterDays: z.number().int().positive(), factor: z.number().min(0).max(1) }).optional(),
  /** Milliseconds per stage; a stage that did not run is absent. Embed, terms and count overlap. */
  // An object of optional fields, not a record keyed by the stage enum: a record rejects a stage it
  // doesn't know, so a service with a new stage would break every older app (PR 5b review).
  timings: z.object({
    embed: ms,
    terms: ms,
    count: ms,
    candidates: ms,
    vector: ms,
    text: ms,
    fuse: ms,
    details: ms,
    total: ms,
  } satisfies Record<(typeof STAGES)[number], z.ZodOptional<z.ZodNumber>>),
  jobs: z.array(jobCardSchema),
});

/**
 * The search service's `GET /v1/corpus` (PR 5e): what the home page says about the corpus without
 * making a search. Unknown keys are stripped, as in the result.
 */
export const corpusSchema = z.object({
  /** Every job: the same population as a search's `corpus.jobs`. */
  jobs: z.number().int().min(0),
  /** Companies with at least one job. */
  companies: z.number().int().min(0),
  /** The chunk count `df` is computed over, as in a search's `corpus.chunks`. */
  chunks: z.number().int().min(0),
  /** When the last crawl run with status `ok` finished (ISO 8601, UTC); null when none has. */
  lastCrawlAt: z.iso.datetime().nullable(),
});

/**
 * The search service's `POST /v1/residence` (PR 5ag): per job, the passage of its ad that says where
 * the person must live or may work from. A job without one is absent. `text` is the stored chunk,
 * character for character, so a sentence of it can be cited.
 */
export const residenceSchema = z.object({
  passages: z.array(z.object({ jobId: z.guid(), chunkId: z.number().int(), section: z.string(), text: z.string() })),
});

export type ResidencePassage = z.infer<typeof residenceSchema>["passages"][number];
export type Corpus = z.infer<typeof corpusSchema>;
export type AppliedFilters = z.infer<typeof filtersSchema>;
export type JobCard = z.infer<typeof jobCardSchema>;
export type SearchResult = z.infer<typeof searchResultSchema>;
export type TermInfo = z.infer<typeof termSchema>;
export type Stage = (typeof STAGES)[number];
