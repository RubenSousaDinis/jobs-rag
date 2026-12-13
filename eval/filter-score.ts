// Filter scoring for the query → filters eval (spec §10, "Filter eval"): exact match per field.
// PR 9a builds and tests the scoring with hand-made outputs; PR 9b runs it on real parses. Pure.
//
// Both sides are compared as the search sees them (`Filters`, after parseSearchRequest), so a value
// the search would drop anyway can't count as a match or a miss. Lists compare as sets: order and
// duplicates carry no meaning in a filter. Every field is scored on every query, including fields
// the gold leaves empty: a parser that adds a filter nobody asked for narrows the results, and that
// is a miss too. The two toggles (includeUnknownWorkplace, includeNoSalary) are the visitor's
// choices, not the parser's, so they are not scored.

import { parseSearchRequest, type Filters, type SearchRequestInput } from "../src/lib/rag/filters";

export const SCORED_FIELDS = [
  "workplace",
  "countries",
  "regions",
  "functions",
  "seniority",
  "employmentTypes",
  "companies",
  "salaryMinEur",
  "postedWithinDays",
] as const satisfies readonly (keyof Filters)[];
export type ScoredField = (typeof SCORED_FIELDS)[number];

/** Gold filters (as eval/gold-fixture.ts writes them) in the shape the search uses. */
export function normaliseExpected(expected: SearchRequestInput["filters"]): Filters {
  return parseSearchRequest({ query: "gold", filters: expected }).request.filters;
}

function sameField(a: Filters, b: Filters, field: ScoredField): boolean {
  const x = a[field];
  const y = b[field];
  if (Array.isArray(x) && Array.isArray(y)) {
    const sx = new Set<string>(x);
    const sy = new Set<string>(y);
    return sx.size === sy.size && [...sx].every((v) => sy.has(v));
  }
  return x === y;
}

export type FieldMatches = Record<ScoredField, boolean>;

/** Exact match per field for one query. */
export function scoreFilters(expected: SearchRequestInput["filters"], parsed: Filters): FieldMatches {
  const e = normaliseExpected(expected);
  return Object.fromEntries(SCORED_FIELDS.map((f) => [f, sameField(e, parsed, f)])) as FieldMatches;
}

export interface FilterScoreRow {
  id: string;
  expected: SearchRequestInput["filters"];
  /** The parser's filters; null when the parse fell back (every field then counts against the empty set). */
  parsed: Filters | null;
}

export interface FilterScoreTable {
  perQuery: { id: string; fallback: boolean; matches: FieldMatches; matched: number }[];
  perField: Record<ScoredField, { matched: number; total: number }>;
  matched: number;
  total: number;
}

const EMPTY: Filters = normaliseExpected(undefined);

export function filterScoreTable(rows: readonly FilterScoreRow[]): FilterScoreTable {
  const perField = Object.fromEntries(SCORED_FIELDS.map((f) => [f, { matched: 0, total: 0 }])) as FilterScoreTable["perField"];
  const perQuery = rows.map((r) => {
    const matches = scoreFilters(r.expected, r.parsed ?? EMPTY);
    for (const f of SCORED_FIELDS) {
      perField[f].total += 1;
      if (matches[f]) perField[f].matched += 1;
    }
    return { id: r.id, fallback: r.parsed === null, matches, matched: SCORED_FIELDS.filter((f) => matches[f]).length };
  });
  const matched = perQuery.reduce((s, q) => s + q.matched, 0);
  return { perQuery, perField, matched, total: rows.length * SCORED_FIELDS.length };
}

const pct = (n: number, d: number) => (d === 0 ? "n/a" : `${((100 * n) / d).toFixed(1)}%`);

/** The per-field table as markdown, for the PR and docs/eval-results.md. */
export function formatFilterTable(t: FilterScoreTable): string {
  const lines = ["| Field | Exact matches | Share |", "|---|---|---|"];
  for (const f of SCORED_FIELDS) lines.push(`| ${f} | ${t.perField[f].matched} / ${t.perField[f].total} | ${pct(t.perField[f].matched, t.perField[f].total)} |`);
  lines.push(`| **All fields** | ${t.matched} / ${t.total} | ${pct(t.matched, t.total)} |`);
  return lines.join("\n");
}
