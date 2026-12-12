// The wire format of a search: what goes in, what comes out, as zod schemas. PR 5.
//
// `search()` runs in a small service next to the self-hosted database, and the Vercel app calls it
// over HTTPS (Rúben, 2026-12-12). So both sides are plain JSON end to end: no Date, Map, Set,
// bigint or class instance anywhere. The service validates the request with `searchRequestSchema`
// (filters.ts; `parseSearchRequest` then drops unknown enum values); the app validates the response
// with `searchResultSchema`. The TypeScript types are inferred from these schemas, so the two can't
// drift.
//
// Field encodings:
//   - job ids: uuid strings; chunk ids: numbers (a bigserial, far below 2^53);
//   - dates: ISO 8601 strings in UTC (`publishedAt`), or null;
//   - salaries: whole euros a year, numbers, or null when not published; `published` is the text
//     as the ad gave it;
//   - ranks: 1-based integers, null when the item is not in that list;
//   - score: the RRF score, a float; df: a share of chunks, 0–1, null when the word is in none;
//   - timings: milliseconds, floats rounded to 0.1.

import { z } from "zod";
import { EMPLOYMENT_TYPES, FUNCTIONS, REGIONS, SENIORITIES, WORKPLACES } from "../normalise/enums";

export { searchRequestSchema, type SearchRequestInput } from "./filters";

/** The filters as applied, after validation: every value is in its closed list. */
export const filtersSchema = z.strictObject({
  workplace: z.array(z.enum(WORKPLACES)),
  includeUnknownWorkplace: z.boolean(),
  countries: z.array(z.string().regex(/^[A-Z]{2}$/)),
  regions: z.array(z.enum(REGIONS)),
  functions: z.array(z.enum(FUNCTIONS)),
  seniority: z.array(z.enum(SENIORITIES)),
  employmentTypes: z.array(z.enum(EMPLOYMENT_TYPES)),
  companies: z.array(z.string()),
  salaryMinEur: z.number().int().nullable(),
  includeNoSalary: z.boolean(),
  postedWithinDays: z.number().int().nullable(),
});

const rank = z.number().int().positive().nullable();
const termSchema = z.strictObject({ word: z.string(), df: z.number().min(0).max(1).nullable() });

export const jobCardSchema = z.strictObject({
  jobId: z.guid(),
  title: z.string(),
  company: z.strictObject({ slug: z.string(), name: z.string() }),
  location: z.string(),
  copies: z.array(z.strictObject({ jobId: z.guid(), location: z.string(), jobUrl: z.string() })).min(1),
  workplace: z.enum(WORKPLACES).nullable(),
  salary: z.strictObject({ published: z.string().nullable(), minEur: z.number().int().nullable(), maxEur: z.number().int().nullable() }),
  publishedAt: z.iso.datetime().nullable(),
  jobUrl: z.string(),
  applyUrl: z.string(),
  employmentType: z.string().nullable(),
  function: z.string(),
  seniority: z.string().nullable(),
  bestChunk: z.strictObject({
    id: z.number().int().positive(),
    section: z.string(),
    heading: z.string(),
    text: z.string(),
    vectorRank: rank,
    textRank: rank,
  }),
  vectorRank: rank,
  textRank: rank,
  score: z.number().positive(),
  chunksMatched: z.number().int().positive(),
});

const STAGES = ["embed", "terms", "count", "candidates", "vector", "text", "fuse", "details", "total"] as const;

export const searchResultSchema = z.strictObject({
  query: z.string(),
  mode: z.strictObject({
    requested: z.enum(["vector", "text", "hybrid"]),
    used: z.enum(["vector", "text", "hybrid"]),
    /** Why `used` differs from `requested`; null when it doesn't. */
    degraded: z.strictObject({ reason: z.enum(["no-embedder", "embedder-failed"]), detail: z.string() }).nullable(),
  }),
  filters: filtersSchema,
  /** Values removed by validation (not in a closed list), as `field: "value"`. */
  filtersDropped: z.array(z.string()),
  terms: z.strictObject({
    kept: z.array(termSchema),
    dropped: z.array(termSchema),
    /** Every term was over MAX_DF, so all were kept rather than none. */
    allCommon: z.boolean(),
  }),
  embedding: z.strictObject({ source: z.enum(["cache", "embedder", "none"]), tokens: z.number().int().min(0) }),
  vector: z.strictObject({
    path: z.enum(["hnsw", "exact"]).nullable(),
    /** Chunks passing the filters, counted up to EXACT_SCAN_MAX_CANDIDATES; null when not counted. */
    candidates: z.number().int().min(0).nullable(),
    hits: z.number().int().min(0),
  }),
  text: z.strictObject({ hits: z.number().int().min(0) }),
  counts: z.strictObject({
    /** Jobs in the corpus passing the filters, before any ranking. */
    jobsPassingFilters: z.number().int().min(0),
    /** Distinct jobs among the fused chunks. */
    jobsRetrieved: z.number().int().min(0),
    /** Cards after collapsing copies, before the limit. */
    cards: z.number().int().min(0),
  }),
  /** Milliseconds per stage; a stage that did not run is absent. Embed, terms and count overlap. */
  timings: z.partialRecord(z.enum(STAGES), z.number().min(0)),
  jobs: z.array(jobCardSchema),
});

export type AppliedFilters = z.infer<typeof filtersSchema>;
export type JobCard = z.infer<typeof jobCardSchema>;
export type SearchResult = z.infer<typeof searchResultSchema>;
export type TermInfo = z.infer<typeof termSchema>;
export type Stage = (typeof STAGES)[number];
