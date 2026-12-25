// Search filters: validation, then SQL. PR 5; lessons 04 and 06.
//
// Public input reaches SQL here, so the order is strict:
//   1. zod checks the shape (types, lengths, ranges). A wrong shape throws.
//   2. Every enum value not in its closed list (enums.ts) is dropped and reported, never passed on.
//      Countries must be ISO-2 codes this repo knows; company slugs must look like slugs.
//   3. What survives reaches Postgres only as bound parameters ($1, $2, …) of postgres.js tagged
//      templates. No string is concatenated into SQL text. The only identifiers in the text are the
//      table alias and column names, chosen by this file, never by input.
//
// Semantics (spec §7):
//   - workplace: `remote` does not match a null workplace; `includeUnknownWorkplace` adds them.
//   - location: a region also matches its member countries and its sub-regions; a job tagged
//     Worldwide passes every location filter (regions.ts). `includeUnknownLocation` (PR 5ag) adds the
//     remote jobs with no region and no country tag: "Remote" and nothing else, but also a city the
//     normaliser doesn't know ("Remote - Boise").
//   - salary floor (EUR a year): passes when `salary_max_eur >= floor`; jobs with no published
//     salary are out unless `includeNoSalary`.
//   - posted within N days: `published_at >= now - N days`; a job with no date is out.
//   - company is not on `chunks`: it is resolved to job ids once (see `filterConditions`). Employment
//     type is copied onto `chunks` like the others since PR 5t (#184).

import type { Sql } from "postgres";
import { z } from "zod";
import { COUNTRY_NAMES } from "../normalise/countries";
import {
  EMPLOYMENT_TYPES,
  FUNCTIONS,
  REGIONS,
  SENIORITIES,
  WORKPLACES,
  type EmploymentType,
  type JobFunction,
  type Region,
  type Seniority,
  type Workplace,
} from "../normalise/enums";
import { expandLocationFilter } from "../normalise/regions";
import { normaliseQuery } from "./query-cache";

/** Longest query accepted. A CV-derived query (PR 10) is a paragraph, not a document. */
export const MAX_QUERY_CHARS = 2_000;

// Values per list: generous for a person, small enough that no request builds a giant array.
const MAX_VALUES = 50;
const value = z.string().max(100);
const list = z.array(value).max(MAX_VALUES).default([]);

const SLUG = /^[A-Za-z0-9][A-Za-z0-9._-]{0,99}$/;

/**
 * The visitor's filters, alone: the search request's `filters`, and the CV match route's body (PR 10c)
 * validates with this same schema, so the two can't drift.
 */
export const searchFiltersSchema = z
  .object({
    workplace: list,
    includeUnknownWorkplace: z.boolean().default(false),
    countries: list,
    regions: list,
    includeUnknownLocation: z.boolean().default(false),
    functions: list,
    seniority: list,
    employmentTypes: list,
    companies: list,
    salaryMinEur: z.number().int().min(0).max(10_000_000).nullable().default(null),
    includeNoSalary: z.boolean().default(false),
    postedWithinDays: z.number().int().min(1).max(3_650).nullable().default(null),
  })
  .default({
    workplace: [],
    includeUnknownWorkplace: false,
    countries: [],
    regions: [],
    includeUnknownLocation: false,
    functions: [],
    seniority: [],
    employmentTypes: [],
    companies: [],
    salaryMinEur: null,
    includeNoSalary: false,
    postedWithinDays: null,
  });

export const searchRequestSchema = z.object({
  query: z.string().max(MAX_QUERY_CHARS),
  mode: z.enum(["vector", "text", "hybrid"]).default("hybrid"),
  /** Bypass the query cache: read nothing, write nothing (spec §11: CV-derived queries). */
  noCache: z.boolean().default(false),
  /** Job cards returned. */
  limit: z.number().int().min(1).max(50).default(20),
  /**
   * Which plan the vector side uses. `auto` decides by counting candidates (search.ts); the other
   * two exist for tests, lesson 04 and EXPLAIN runs.
   */
  vectorPath: z.enum(["auto", "hnsw", "exact"]).default("auto"),
  filters: searchFiltersSchema,
});

export type SearchRequestInput = z.input<typeof searchRequestSchema>;

export interface Filters {
  workplace: Workplace[];
  includeUnknownWorkplace: boolean;
  countries: string[];
  regions: Region[];
  /**
   * With a location filter, also pass remote jobs with no region and no country tag. Alone, nothing.
   * "No tag" is wider than "names no place": there is no city list, so "Remote - Boise" has no tag
   * and passes a filter for Portugal. A caller must not tell the visitor the ad names no place.
   */
  includeUnknownLocation: boolean;
  functions: JobFunction[];
  seniority: Seniority[];
  employmentTypes: EmploymentType[];
  companies: string[];
  salaryMinEur: number | null;
  includeNoSalary: boolean;
  postedWithinDays: number | null;
}

export interface SearchRequest {
  query: string;
  mode: "vector" | "text" | "hybrid";
  noCache: boolean;
  limit: number;
  vectorPath: "auto" | "hnsw" | "exact";
  filters: Filters;
}

export interface ParsedRequest {
  request: SearchRequest;
  /** `field: value` for every value dropped because it is not in the field's closed list. */
  dropped: string[];
}

/** Keeps the values in `allowed`, de-duplicated, in input order; the rest go to `dropped`. */
function keep<T extends string>(field: string, values: readonly string[], allowed: (v: string) => v is T, dropped: string[]): T[] {
  const out: T[] = [];
  for (const v of values) {
    if (!allowed(v)) dropped.push(`${field}: ${JSON.stringify(v)}`);
    else if (!out.includes(v)) out.push(v);
  }
  return out;
}

const inList =
  <T extends string>(xs: readonly T[]) =>
  (v: string): v is T =>
    (xs as readonly string[]).includes(v);

/**
 * Every problem with a request's input, and only those: a wrong shape (the ZodError is `cause`) or a
 * query with nothing left after normalising. The search service answers 400 for this class and 503
 * for anything else (a database error), without reading message text.
 */
export class SearchInputError extends Error {
  constructor(
    message: string,
    readonly issues: readonly { path: (string | number)[]; message: string }[],
    options?: { cause?: unknown },
  ) {
    super(message, options);
    this.name = "SearchInputError";
  }
}

/** A country code of the closed list, upper-cased, or null. The match checks the CV's country with it too (PR 10q). */
export function knownCountry(value: string): string | null {
  const code = value.trim().toUpperCase();
  return /^[A-Z]{2}$/.test(code) && Object.hasOwn(COUNTRY_NAMES, code) ? code : null;
}

/** A region of the closed list, or null. */
export const knownRegion = (value: string): Region | null => (inList(REGIONS)(value) ? value : null);

// C0 and C1 control characters (Unicode category Cc), tab and newlines included. Postgres text can't
// hold NUL at all (`invalid byte sequence for encoding "UTF8": 0x00`), and none of them means
// anything in a search. Replaced with a space, not rejected: a query pasted from a PDF or derived
// from a CV (PR 10) often carries a stray one, and the person did nothing wrong. A query made only
// of them is empty, and empty is rejected.
const CONTROL_CHARS = /\p{Cc}/gu;

/**
 * Validates a request. Throws a SearchInputError for a wrong shape or an empty query; drops (and
 * reports) values outside the closed lists. Control characters in the query become spaces, then
 * whitespace is collapsed (query-cache.ts). The query keeps its case: "Go" the language is not "go".
 */
export function parseSearchRequest(input: unknown): ParsedRequest {
  const parsed = searchRequestSchema.safeParse(input);
  if (!parsed.success) {
    throw new SearchInputError(
      "invalid search request",
      parsed.error.issues.map((i) => ({ path: i.path.map((p) => (typeof p === "symbol" ? String(p) : p)), message: i.message })),
      { cause: parsed.error },
    );
  }
  const raw = parsed.data;
  const query = normaliseQuery(raw.query.replace(CONTROL_CHARS, " "));
  if (!query) throw new SearchInputError("the query is empty", [{ path: ["query"], message: "empty after normalising" }]);
  const dropped: string[] = [];
  const f = raw.filters;
  const countries = keep(
    "countries",
    f.countries.map((c) => c.trim().toUpperCase()),
    (v): v is string => knownCountry(v) !== null,
    dropped,
  );
  const filters: Filters = {
    workplace: keep("workplace", f.workplace, inList(WORKPLACES), dropped),
    includeUnknownWorkplace: f.includeUnknownWorkplace,
    countries,
    regions: keep("regions", f.regions, inList(REGIONS), dropped),
    includeUnknownLocation: f.includeUnknownLocation,
    functions: keep("functions", f.functions, inList(FUNCTIONS), dropped),
    seniority: keep("seniority", f.seniority, inList(SENIORITIES), dropped),
    employmentTypes: keep("employmentTypes", f.employmentTypes, inList(EMPLOYMENT_TYPES), dropped),
    companies: keep("companies", f.companies, (v): v is string => SLUG.test(v), dropped),
    salaryMinEur: f.salaryMinEur,
    includeNoSalary: f.includeNoSalary,
    postedWithinDays: f.postedWithinDays,
  };
  return {
    request: { query, mode: raw.mode, noCache: raw.noCache, limit: raw.limit, vectorPath: raw.vectorPath, filters },
    dropped,
  };
}

/** True when no filter narrows anything (the toggles alone narrow nothing). */
export function hasFilters(f: Pick<Filters, "salaryMinEur" | "postedWithinDays"> & Record<"workplace" | "countries" | "regions" | "functions" | "seniority" | "employmentTypes" | "companies", readonly string[]>): boolean {
  return (
    f.workplace.length > 0 ||
    f.countries.length > 0 ||
    f.regions.length > 0 ||
    f.functions.length > 0 ||
    f.seniority.length > 0 ||
    f.employmentTypes.length > 0 ||
    f.companies.length > 0 ||
    f.salaryMinEur !== null ||
    f.postedWithinDays !== null
  );
}

export type FilterTable = "chunks" | "jobs";

/**
 * The filters as SQL conditions over `alias` (a row of `chunks` or of `jobs`, which share the
 * filter columns), to be joined with `and`. Empty when nothing filters.
 *
 * Employment type was read from `jobs` through a scalar subquery on its primary key until PR 5t:
 * cheap on the pilot (PR 5), but one index lookup per chunk checked. With a rare value (part-time,
 * 3% of jobs) the candidate count, the text side and the HNSW walk each checked tens of thousands
 * of chunks, and the server ran past the 4 s deadline (#184). It is a denormalised, indexed column now
 * (migration 0006), filled by the crawl like the others.
 */
export function filterConditions(sql: Sql, f: Filters, alias: "c" | "j", table: FilterTable, now: Date) {
  const a = sql(alias);
  const out = [];

  if (f.workplace.length > 0) {
    out.push(
      f.includeUnknownWorkplace
        ? sql`(${a}.workplace = any(${f.workplace}::text[]) or ${a}.workplace is null)`
        : sql`${a}.workplace = any(${f.workplace}::text[])`,
    );
  }

  const location = expandLocationFilter(f.countries, f.regions);
  if (location) {
    // Two texts, not one with a boolean parameter: with the flag off the planner sees exactly the
    // condition it always has. `= '{}'` can use the GIN indexes (they hold empty arrays), so the
    // third branch can join the same BitmapOr; `cardinality(...) = 0` could not.
    out.push(
      f.includeUnknownLocation
        ? sql`(${a}.regions && ${location.regions}::text[] or ${a}.countries && ${location.countries}::text[] or (${a}.workplace = 'remote' and ${a}.regions = '{}'::text[] and ${a}.countries = '{}'::text[]))`
        : sql`(${a}.regions && ${location.regions}::text[] or ${a}.countries && ${location.countries}::text[])`,
    );
  }

  if (f.functions.length > 0) out.push(sql`${a}.function = any(${f.functions}::text[])`);
  if (f.seniority.length > 0) out.push(sql`${a}.seniority = any(${f.seniority}::text[])`);

  if (f.salaryMinEur !== null) {
    out.push(
      f.includeNoSalary
        ? sql`(${a}.salary_max_eur >= ${f.salaryMinEur}::int or ${a}.salary_max_eur is null)`
        : sql`${a}.salary_max_eur >= ${f.salaryMinEur}::int`,
    );
  }

  if (f.postedWithinDays !== null) {
    out.push(sql`${a}.published_at >= ${now.toISOString()}::timestamptz - make_interval(days => ${f.postedWithinDays}::int)`);
  }

  if (f.employmentTypes.length > 0) out.push(sql`${a}.employment_type = any(${f.employmentTypes}::text[])`);
  if (f.companies.length > 0) {
    // A company filter is selective (one board), so it is resolved to its job ids once (an InitPlan)
    // and matched on chunks.job_id, which has an index: the exact scan reads only those jobs' chunks.
    // A per-row subquery here forced a scan of every chunk (measured in the PR 5 description).
    out.push(
      table === "jobs"
        ? sql`${a}.company_slug = any(${f.companies}::text[])`
        : sql`${a}.job_id = any(array(select jf.id from jobs jf where jf.company_slug = any(${f.companies}::text[])))`,
    );
  }
  return out;
}

/** `and`-joined conditions, prefixed with `and`, or nothing: appended to a `where true`. */
export function andFilters(sql: Sql, f: Filters, alias: "c" | "j", table: FilterTable, now: Date) {
  const conditions = filterConditions(sql, f, alias, table, now);
  return conditions.length === 0 ? sql`` : sql`and ${sql` and `.join(conditions)}`;
}
