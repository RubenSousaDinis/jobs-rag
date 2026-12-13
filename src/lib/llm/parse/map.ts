// From the model's response to the filters `search()` takes, as pure functions. PR 9a, lesson 10.
//
//   1. readParseResponse: stop_reason first, then the text blocks, JSON.parse, zod, unknown enum
//      values dropped and reported.
//   2. mapToFilters: §8 field names to the search's, salary to euros with the normaliser's own FX
//      table, then parseSearchRequest, the same validation every search request gets. Nothing the
//      model writes reaches SQL unless that validation would let a visitor's own request through.
//
// What a prompt injection could still do, given this code: pick any values the closed lists allow
// (odd filters), a country code this repo knows, a company slug (one board, compared by equality),
// a salary floor in the plausible range, a posted-within window of 1 to 3,650 days. All of it
// reaches Postgres as bound parameters. And it can write any text into semantic_query, keywords and
// not_filterable: that text goes back to the visitor who typed the query, and to the UI panel,
// which must render it as escaped text (spec §20.5).

import { toEur } from "../../normalise/fx";
import { PLAUSIBLE_EUR_PER_YEAR } from "../../normalise/salary";
import { parseSearchRequest, type Filters } from "../../rag/filters";
import type { ParseResponse } from "./request";
import { dropUnknownEnums, parseOutputSchema, type ParseOutput } from "./schema";

export type InvalidOutputDetail = "truncated" | "unexpected_stop" | "no_text" | "not_json" | "schema" | "filters";

export type ReadResult =
  | { ok: true; output: ParseOutput; dropped: string[] }
  | { ok: false; reason: "model_refused"; category: string | null }
  | { ok: false; reason: "invalid_output"; detail: InvalidOutputDetail };

/** The validated answer, or why there is none. Never throws. */
export function readParseResponse(response: ParseResponse): ReadResult {
  // stop_reason before content: a refusal or a cut-off answer is not bound by the schema.
  if (response.stop_reason === "refusal") {
    return { ok: false, reason: "model_refused", category: response.stop_details?.category ?? null };
  }
  if (response.stop_reason === "max_tokens") return { ok: false, reason: "invalid_output", detail: "truncated" };
  if (response.stop_reason !== "end_turn") return { ok: false, reason: "invalid_output", detail: "unexpected_stop" };

  const text = response.content
    .filter((b) => b.type === "text" && typeof b.text === "string")
    .map((b) => b.text)
    .join("");
  if (!text.trim()) return { ok: false, reason: "invalid_output", detail: "no_text" };

  let json: unknown;
  try {
    json = JSON.parse(text);
  } catch {
    return { ok: false, reason: "invalid_output", detail: "not_json" };
  }
  const parsed = parseOutputSchema.safeParse(json);
  if (!parsed.success) return { ok: false, reason: "invalid_output", detail: "schema" };
  return { ok: true, ...dropUnknownEnums(parsed.data) };
}

/**
 * A company name as a guess at its Ashby board slug: lowercase, spaces to hyphens. On the real
 * sample most slugs are that shape ("united-talent-agency", company-name.ts). A guess that is not
 * slug-shaped is dropped by parseSearchRequest and reported; one that is shaped right but wrong
 * matches no board. Not checked against real slugs (the corpus is not reachable from here, §14).
 */
export function companySlugGuess(name: string): string {
  return name.trim().toLowerCase().replace(/[\s_]+/g, "-");
}

export interface MappedFilters {
  filters: Filters;
  dropped: string[];
}

/** salary_min as a yearly euro floor, or why it was dropped. */
function salaryFloor(s: ParseOutput["filters"]["salary_min"], dropped: string[]): number | null {
  if (s === null) return null;
  const label = `salary_min: ${JSON.stringify(s)}`;
  const eur = toEur(s.amount, s.currency);
  if (eur === null) {
    dropped.push(`${label} (unknown currency)`);
    return null;
  }
  // The same range the normaliser trusts for published salaries: outside it is a slip ("120"
  // meaning 120k), and a floor of 0 or a negative one would filter on nothing meaningful.
  if (!Number.isFinite(eur) || eur < PLAUSIBLE_EUR_PER_YEAR.min || eur > PLAUSIBLE_EUR_PER_YEAR.max) {
    dropped.push(`${label} (not a plausible yearly salary)`);
    return null;
  }
  return Math.round(eur);
}

function daysWindow(d: number | null, dropped: string[]): number | null {
  if (d === null) return null;
  if (!Number.isInteger(d) || d < 1 || d > 3_650) {
    dropped.push(`posted_within_days: ${JSON.stringify(d)}`);
    return null;
  }
  return d;
}

/**
 * The validated answer as search filters. `query` is the visitor's normalised query: only used to
 * satisfy parseSearchRequest's own shape (it needs a non-empty query); semantic_query may be empty.
 * Throws a SearchInputError only if the search's validation refuses the shape, which the zod limits
 * in schema.ts are there to prevent; the caller treats it as invalid output.
 */
export function mapToFilters(output: ParseOutput, query: string): MappedFilters {
  const dropped: string[] = [];
  const f = output.filters;
  const salaryMinEur = salaryFloor(f.salary_min, dropped);
  const postedWithinDays = daysWindow(f.posted_within_days, dropped);
  const parsed = parseSearchRequest({
    query,
    filters: {
      workplace: f.workplace,
      countries: f.countries,
      regions: f.regions,
      functions: f.function,
      seniority: f.seniority,
      employmentTypes: f.employment_type,
      companies: f.companies.map(companySlugGuess),
      salaryMinEur,
      postedWithinDays,
    },
  });
  return { filters: parsed.request.filters, dropped: [...dropped, ...parsed.dropped] };
}
