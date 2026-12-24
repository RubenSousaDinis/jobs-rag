// Every state's words, built from the search result. PR 7; handoff section 6 ("The words").
//
// The copy is exact and lives here as functions of the result, so the tests can hold each sentence
// to the handoff without rendering a page. Where a sentence depends on a field the service may not
// send (PR 5c to 5e made them optional), the function gives the handoff's "until Mn" version when
// the field is absent: that is permanent behaviour against an older service, not a placeholder.

import "server-only";
import { describeRefusal, searchEmbedRetryable } from "../limits/messages";
import type { Refusal } from "../limits/refusal";
import type { AppliedFilters, SearchResult, TermInfo } from "../rag/search-schema";
import { hasFilters } from "../rag/filters";
import { EMBEDDING_DIMENSIONS, EMBEDDING_MODEL, MAX_DF, QUERY_EMBED_TIMEOUT_MS, RRF_K, SEARCH_DEPTH } from "./constants";
import { chipsOf } from "./chips";
import { count, ms, quotedList } from "./format";
import { updatedWords } from "./home-words";
import type { SortOrder } from "./order";

const maxDfPercent = `${Math.round(MAX_DF * 100)}%`;

/** A term's name for a sentence: the words as typed (M5), or its stem when the list is empty. */
export function termName(t: TermInfo): string {
  return t.typed && t.typed.length > 0 ? t.typed.join(" / ") : t.word;
}

/** True when every term carries `typed` (a service with PR 5e), so sentences can name the words. */
export function canName(terms: readonly TermInfo[]): boolean {
  return terms.every((t) => t.typed !== undefined);
}

/**
 * Above the count line (PRD 008, flow 5): when the boards were last read, which is not when the ads
 * were posted. "today" only on the crawl's own UTC day, so a stale corpus shows its real date; null
 * (no line) when the crawl time is unknown.
 */
export function checkedLine(lastCrawlAt: string | null, now: Date): string | null {
  return lastCrawlAt === null ? null : `Open jobs, checked ${updatedWords(lastCrawlAt, now)}`;
}

/** The list's name for a screen reader, by the order it is shown in. */
export const LIST_LABELS = { relevant: "Results, best first", newest: "Results, newest first" } as const;

export interface CountLine {
  strong: string;
  rest: string;
  /** From 1180 px only: " 1 more has no published salary." (M3). */
  noSalary: string | null;
}

/** State 2's count line. */
export function countLine(r: SearchResult): CountLine {
  const passing = r.counts.jobsPassingFilters;
  const shown = r.jobs.length;
  const n = r.counts.jobsNoSalary;
  const noSalary = typeof n === "number" && n > 0 ? ` ${count(n)} more ${n === 1 ? "has" : "have"} no published salary.` : null;
  const showing = r.counts.cards > shown ? ` Showing the best ${count(shown)}.` : "";
  if (!hasFilters(r.filters)) {
    if (shown === 0) return { strong: "No matches", rest: ` in ${count(passing)} jobs. No filters on.`, noSalary: null };
    // No " Showing the best n." here: "20 best matches" already says it (the mock agrees; PR 7 decision).
    // Nothing close (PR 5m): they are the nearest, not matches.
    const what = nothingClose(r) ? `closest ${shown === 1 ? "job" : "jobs"}` : `best ${shown === 1 ? "match" : "matches"}`;
    return { strong: `${count(shown)} ${what}`, rest: ` of ${count(passing)} jobs. No filters on.`, noSalary };
  }
  const total = r.corpus?.jobs;
  const strong = total !== undefined ? `${count(passing)} of ${count(total)} jobs` : passing === 1 ? "1 job" : `${count(passing)} jobs`;
  const retrieved = r.counts.jobsRetrieved;
  const found = r.mode.used === "text" && retrieved > 0 && retrieved < passing ? `; the word search found ${count(retrieved)}` : "";
  return { strong, rest: ` ${passing === 1 ? "passes" : "pass"} your filters${found}.${showing}`, noSalary };
}

/** The service found nothing close to the words (PR 5m). False when an older service sends no closeness. */
export const nothingClose = (r: SearchResult): boolean => r.closeness?.nothingClose === true;

/** Above the list when nothing is close (PR 5m, issue #68). The CPO may change the words at acceptance. */
export const NOTHING_CLOSE_WORDS = {
  heading: "Nothing in the open jobs is close to these words.",
  sentence: "These are the nearest anyway; try other words.",
  listLabel: "The closest jobs, though none is close",
} as const;

export function noSalaryToggleLabel(r: SearchResult): string {
  const n = r.counts.jobsNoSalary;
  return typeof n === "number" && n > 0 ? `Include no-salary jobs (${count(n)})` : "Include no-salary jobs";
}

/** "too common for the word search: “engineer”", or the count version without `typed`. */
function droppedLine(dropped: readonly TermInfo[]): string {
  if (canName(dropped)) return `too common for the word search: ${dropped.map((t) => `“${termName(t)}”`).join(", ")}`;
  return dropped.length === 1 ? "1 of your words is too common for the word search" : `${dropped.length} of your words are too common for the word search`;
}

/** The search's margin note, from 1180 px (handoff 3.7). */
export function searchNoteLines(r: SearchResult, paused: boolean): string[] {
  const lines = [
    r.mode.used === "text"
      ? `words only · search by meaning ${paused ? "paused" : "unavailable"}`
      : `hybrid · ${count(r.vector.hits)} passages by meaning, ${count(r.text.hits)} by words`,
    r.timings.total !== undefined ? `${ms(r.timings.total)} · filters set by hand` : "filters set by hand",
  ];
  if (r.terms.dropped.length > 0 && !r.terms.retried) lines.push(droppedLine(r.terms.dropped));
  return lines;
}

export interface NoticeCopy {
  heading: string;
  sentence: string;
  why: string;
  retry: boolean;
}

const MEANING_SENTENCE = "These results come from word matching only, so jobs that say it in other words are missing.";

const DEGRADED_WHY: Record<string, string> = {
  not_configured: "No embedding provider is set up on this deployment.",
  timeout: `The embedding provider took longer than ${QUERY_EMBED_TIMEOUT_MS / 1000} seconds to answer.`,
  rate_limited: "The embedding provider’s rate limit was reached.",
  provider_error: "The embedding provider answered with an error.",
  bad_embedding: "The embedding provider sent an answer that could not be used.",
  internal: "Something failed on our side before the search by meaning could run.",
};

/** States 7 and 8. Paused (the page's own limiter said no) wins: the search then asked for words only. */
export function notice(r: SearchResult, refusal: Refusal | null): NoticeCopy | null {
  if (refusal) {
    return { heading: "Search by meaning is paused.", sentence: MEANING_SENTENCE, why: describeRefusal("search_embed", refusal).message, retry: searchEmbedRetryable(refusal) };
  }
  const degraded = r.mode.degraded;
  if (!degraded) return null;
  // A detail this page does not know (a newer service) gets the `internal` line.
  const why = DEGRADED_WHY[degraded.detail] ?? DEGRADED_WHY.internal!;
  return { heading: "Search by meaning is unavailable.", sentence: MEANING_SENTENCE, why, retry: degraded.detail !== "not_configured" };
}

const FIELD_WORDS: Record<string, string> = {
  workplace: "workplace",
  countries: "country",
  regions: "region",
  functions: "function",
  seniority: "seniority",
  employmentTypes: "employment type",
  companies: "company",
};

/** One `filtersDropped` entry, `field: "value"`, read back: the value is JSON-quoted, never printed raw. */
export function droppedFilter(entry: string): { field: string; value: string } {
  const at = entry.indexOf(": ");
  if (at < 0) return { field: entry, value: "" };
  const field = entry.slice(0, at);
  const raw = entry.slice(at + 2);
  let value = raw;
  try {
    const parsed: unknown = JSON.parse(raw);
    if (typeof parsed === "string") value = parsed;
  } catch {
    // Not JSON: shown as it came, still as text.
  }
  return { field: FIELD_WORDS[field] ?? field, value };
}

/** The machine lines under the tools row, in the handoff's order (10, 11, 12, 13). */
export function machineLines(r: SearchResult): string[] {
  const out: string[] = [];
  const hasResults = r.jobs.length > 0;
  const retried = r.terms.retried;
  if (hasResults && retried) {
    const dropped = r.terms.dropped;
    const many = dropped.length !== 1;
    const subject = canName(dropped)
      ? `${quotedList(dropped.map(termName))} ${many ? "are" : "is"} too common`
      : `${dropped.length} of your words ${many ? "are" : "is"} too common`;
    const found = retried.firstPassJobs === 0 ? "none" : count(retried.firstPassJobs);
    out.push(
      `${subject} to search by default: ${many ? "each is" : "it is"} in over ${maxDfPercent} of all passages. ` +
        `Your filters pass only ${count(retried.jobsPassingFilters)} job${retried.jobsPassingFilters === 1 ? "" : "s"} and the other words found ${found} of them, ` +
        `so ${many ? "these words were" : "this word was"} searched too.`,
    );
  }
  if (hasResults && r.terms.allCommon) {
    out.push(`Every word here is common: each is in over ${maxDfPercent} of all passages. The word search kept them all, so expect loose matches by words.`);
  }
  if (hasResults && r.counts.jobsRetrieved > r.counts.cards) {
    out.push(
      r.counts.cards > r.jobs.length
        ? `${count(r.counts.jobsRetrieved)} ads matched and count as ${count(r.counts.cards)} results: the same ad posted in several places is one result.`
        : `${count(r.counts.jobsRetrieved)} ads matched, shown as ${count(r.counts.cards)} results: the same ad posted in several places is one result.`,
    );
  }
  if (r.filtersDropped.length > 0) {
    const parts = r.filtersDropped.map(droppedFilter).map((d) => `${d.field} “${d.value}”`);
    out.push(parts.length === 1 ? `Ignored: ${parts[0]}. It is not a filter this site knows.` : `Ignored: ${parts.join(", ")}. They are not filters this site knows.`);
  }
  return out;
}

export type Way = { kind: "include-no-salary"; label: string } | { kind: "chip"; label: string; chipId: string } | { kind: "clear"; label: string };

export interface EmptyCopy {
  heading: string;
  text: string;
  ways: Way[];
}

function ways(f: AppliedFilters): Way[] {
  const chips = chipsOf(f);
  const out: Way[] = [];
  if (f.salaryMinEur !== null && !f.includeNoSalary) out.push({ kind: "include-no-salary", label: "Include jobs with no published salary" });
  for (const c of chips) out.push({ kind: "chip", label: `Switch off “${c.label}”`, chipId: c.id });
  if (chips.length > 1) out.push({ kind: "clear", label: "Switch off every filter" });
  return out;
}

const UNAVAILABLE_MEANING = "Search by meaning would look past the exact words, but it is unavailable right now. ";

/** States 4, 5 and 6, or null when there are results. */
export function emptyState(r: SearchResult): EmptyCopy | null {
  if (r.jobs.length > 0) return null;
  const passing = r.counts.jobsPassingFilters;
  const words = r.mode.used === "text";
  if (hasFilters(r.filters) && passing === 0) {
    return { heading: "No jobs pass these filters.", text: "Rewording will not help: the filters removed every job before the search ran.", ways: ways(r.filters) };
  }
  if (hasFilters(r.filters)) {
    return {
      heading: passing === 1 ? "The 1 job your filters pass does not have these words." : `None of the ${count(passing)} jobs your filters pass has these words.`,
      text: `${words ? UNAVAILABLE_MEANING : ""}Try other words, or switch a filter off.`,
      ways: ways(r.filters),
    };
  }
  return { heading: "No ad has these words.", text: `${words ? UNAVAILABLE_MEANING : ""}Check the spelling, or say it another way.`, ways: [] };
}

export const INVALID_WORDS = {
  empty: "Type a few words to search for. Filters narrow the jobs down; your words rank them.",
  too_long: "That search is longer than 2,000 characters. Shorten it and search again.",
  rejected: "This search could not be run as written. Change it and search again.",
} as const;
export type InvalidCase = keyof typeof INVALID_WORDS;

export const UNAVAILABLE_WORDS = {
  heading: "Search is unavailable right now.",
  text: "The search service did not answer. Nothing is wrong with your search: it is kept in the address bar, so you can try again in a minute.",
} as const;

// ---- the panel ----

export interface WordRow {
  word: string;
  passages: number | null;
  share: number | null;
  fate: "kept" | "dropped" | "second pass";
}

export interface WordTable {
  heading: "word" | "word stem";
  showPassages: boolean;
  rows: WordRow[];
  /** The paragraph under the table, or the sentence shown instead of it when no word can be searched. */
  text: string;
  empty: boolean;
}

export function wordTable(r: SearchResult): WordTable {
  const terms = [...r.terms.kept, ...r.terms.dropped];
  if (terms.length === 0) {
    return { heading: "word", showPassages: false, rows: [], empty: true, text: "No word here can be searched by words: the word search ignores words like “the” and “of”." };
  }
  const named = canName(terms);
  const showPassages = terms.every((t) => t.chunks !== undefined);
  const row = (t: TermInfo, fate: WordRow["fate"]): WordRow => ({ word: named ? termName(t) : t.word, passages: t.chunks ?? null, share: t.df, fate });
  const dropFate = r.terms.retried ? "second pass" : "dropped";
  const of = r.corpus ? `of the ${count(r.corpus.chunks)} passages` : "of all passages";
  return {
    heading: named ? "word" : "word stem",
    showPassages,
    rows: [...r.terms.kept.map((t) => row(t, "kept")), ...r.terms.dropped.map((t) => row(t, dropFate))],
    empty: false,
    text:
      `A word found in more than ${maxDfPercent} ${of} is dropped. It matches almost everything, and Postgres full-text search cannot discount it.` +
      (r.terms.retried ? " Inside a small set of filtered jobs the dropped words are searched after all, in a second pass that ranks after the first." : ""),
  };
}

export function fusionText(r: SearchResult, sort: SortOrder): string {
  // PR 5q: the order is no longer the scores' alone, so the panel says what else moved it. Only what
  // the service reports: it deploys apart from the app, so its rule is not this build's constants.
  // Under Newest the cards are in date order, which no score decides.
  const rule = sort === "relevant" ? r.staleRule : undefined;
  const stale = rule ? ` An ad ranks by its score × ${rule.factor} when every copy we found was posted more than ${rule.afterDays} days ago; the score shown is unchanged.` : "";
  return r.mode.used === "text"
    ? `Word search only. Search by meaning did not run, so nothing was fused: a passage scores 1/(${RRF_K} + its rank by words).${stale}`
    : `Both searches run inside your filters: ${count(r.vector.hits)} passages ranked by meaning, ${count(r.text.hits)} by words. A passage scores 1/(${RRF_K} + rank) in each list, added. A job keeps its best passage’s score, and copies of one ad collapse into one card.${stale}`;
}

export interface TimingRow {
  stage: string;
  ms: number;
  note: string | null;
  /** Bar width as a share of the slowest stage, 0–1. */
  width: number;
}

const STAGE_ORDER = ["embed", "terms", "count", "candidates", "vector", "text", "fuse", "details"] as const;

/**
 * The rows of "Where the time went". `parse` (PR 9c, design 10 handoff 3.6) is the reading of the
 * sentence, timed by the page around parseQuery: it comes first, and counts in the bars' scale.
 */
export function timingRows(r: SearchResult, parse: { ms: number; note: string } | null = null): TimingRow[] {
  const rows = searchTimingRows(r);
  if (!parse) return rows;
  const max = Math.max(parse.ms, ...rows.map((row) => row.ms), 0.0001);
  return [{ stage: "parse", ms: parse.ms, note: parse.note, width: parse.ms / max }, ...rows.map((row) => ({ ...row, width: row.ms / max }))];
}

function searchTimingRows(r: SearchResult): TimingRow[] {
  const note = (stage: (typeof STAGE_ORDER)[number]): string | null => {
    switch (stage) {
      case "embed":
        if (r.embedding.source === "cache") return "query vector from the cache";
        if (r.embedding.source === "embedder") return `${EMBEDDING_MODEL}, ${EMBEDDING_DIMENSIONS} dimensions · ${count(r.embedding.tokens)} tokens`;
        return "failed: no query vector, so no search by meaning";
      case "terms":
        return "how common each word is";
      case "count":
        return "jobs passing the filters";
      case "candidates":
        if (r.vector.path === "hnsw") return "5,000 or more passages inside the filters: the index is faster";
        return r.vector.candidates === null ? null : `${count(r.vector.candidates)} passages inside the filters: few enough for an exact scan`;
      case "vector":
        return r.vector.path === "exact" ? "exact scan" : `HNSW index, top ${SEARCH_DEPTH} passages`;
      case "text":
        return r.terms.retried ? "two passes: the kept words, then all of them" : `full-text search, top ${SEARCH_DEPTH} passages`;
      case "fuse":
        return r.mode.used === "hybrid" ? "RRF, then one result per job" : "one list only, then one result per job";
      case "details":
        return `loads the ${count(r.jobs.length)} cards and their copies`;
    }
  };
  const present = STAGE_ORDER.filter((s) => r.timings[s] !== undefined);
  const max = Math.max(...present.map((s) => r.timings[s]!), 0.0001);
  return present.map((s) => ({ stage: s, ms: r.timings[s]!, note: note(s), width: r.timings[s]! / max }));
}

export const PANEL_WORDS = {
  words: "The word search",
  filters: "The filters this search ran with",
  filtersNote: "Read from the address bar and checked against closed lists before the search runs. Shown as plain text, never as HTML.",
  fusion: "How two lists become one",
  time: "Where the time went",
  timeNote: "Embed, terms and count run side by side, and so do the two searches, so the total is less than the sum.",
} as const;
