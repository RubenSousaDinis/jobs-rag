// The words of a search whose sentence was read into filters. PR 9c; design 10 handoff 3.3 to 3.7,
// 6.2 and the slot table's search rows (section 7).
//
// As copy.ts: every sentence is a function of the data, so the tests hold each one to the handoff
// without rendering a page. What the model wrote (`notFilterable`, `dropped`, `semanticQuery`,
// `keywords`, the model id) only ever leaves here inside plain strings, which the components render
// as React text nodes, never as HTML and never as a link (handoff section 1).

import "server-only";
import { PARSE_TIMEOUT_MS, parseFailureWords, type ParseQueryResult } from "../llm/parse/parse-query";
import type { AddressFilters } from "./address";
import { chipsOf } from "./chips";
import type { NoticeCopy } from "./copy";
import { count, ms as msText } from "./format";

/** A value the model wrote, as the line under the chips and the panel's row show it. */
const NF_MAX = 60;
const cut = (s: string) => (s.length > NF_MAX ? `${s.slice(0, NF_MAX)}…` : s);
const quoted = (values: readonly string[]) => values.map((v) => `“${cut(v)}”`).join(", ");

/** `Not filtered: “visa sponsorship”. This site has no filter for it, so check each ad.` (6.2). */
export function unfilteredLine(notFilterable: readonly string[]): string | null {
  const n = notFilterable.length;
  if (n === 0) return null;
  const shown = n > 3 ? `${quoted(notFilterable.slice(0, 3))} and ${count(n - 3)} more` : quoted(notFilterable);
  return `Not filtered: ${shown}. This site has no filter for ${n === 1 ? "it" : "them"}, so check each ad.`;
}

/** Handoff 3.4, item 5. */
export function droppedLine(n: number): string | null {
  if (n === 0) return null;
  return n === 1
    ? "1 value the model returned was not usable and was dropped. See How this search ran."
    : `${count(n)} values the model returned were not usable and were dropped. See How this search ran.`;
}

/** `$0.00015`: the ledger's six decimals without the trailing zeros, at least two kept. */
export function dollars(costUsd: string): string {
  const [whole = "0", frac = ""] = costUsd.split(".");
  const trimmed = frac.replace(/0+$/, "");
  return `$${whole}.${trimmed.length < 2 ? trimmed.padEnd(2, "0") : trimmed}`;
}

/** `claude-haiku-5-5 · $0.00015`. No tokens: P1, the result does not carry them yet. */
function callLine(r: Extract<ParseQueryResult, { ok: true }>): string {
  return r.call ? `${r.model} · ${dollars(r.call.costUsd)}` : r.model;
}

export interface ReadingRow {
  label: "searched as" | "filters" | "not filtered" | "dropped";
  value: string;
}

/**
 * What the page keeps of a reading, for the lines under the chips, the panel's reading section and
 * its JSON, and the margin note. Plain strings and ids, so the client can keep it after a change by
 * hand (the address then carries `f` and the server reads nothing, handoff 3.3).
 */
export interface ReadingView {
  ok: boolean;
  /** The ids of the chips the model set (`wp:remote`): they carry the square (handoff 3.3). */
  chipIds: string[];
  unfiltered: string | null;
  dropped: string | null;
  /** The panel's first line: the call, the cache, or "not read: …". */
  callLine: string;
  rows: ReadingRow[];
  /** The model's answer after validation, as JSON text; null when the sentence was not read. */
  json: string | null;
  cached: boolean;
  /** The margin note's reading (handoff 3.6, last paragraph). */
  noteLine: string;
}

/**
 * The view of one reading. `searchedAs` is the string the search ran on: the panel names it only
 * when it is not the visitor's sentence (handoff 5.2, P5: today it always is, so the row is left out).
 */
export function readingView(run: { result: ParseQueryResult; ms: number | null }, searchedAs: string): ReadingView {
  const r = run.result;
  if (!r.ok) {
    return {
      ok: false,
      chipIds: [],
      unfiltered: null,
      dropped: null,
      callLine: `not read: ${parseFailureWords(r.failure).why}`,
      rows: [],
      json: null,
      cached: false,
      noteLine: "sentence not read: no filters",
    };
  }
  const chips = chipsOf(r.filters as AddressFilters);
  const rows: ReadingRow[] = [];
  if (searchedAs !== r.query && r.semanticQuery !== "") rows.push({ label: "searched as", value: `“${r.semanticQuery}”` });
  rows.push({ label: "filters", value: chips.length > 0 ? chips.map((c) => c.label).join(", ") : "none" });
  rows.push({ label: "not filtered", value: r.notFilterable.length > 0 ? quoted(r.notFilterable) : "nothing" });
  rows.push({ label: "dropped", value: r.dropped.length > 0 ? r.dropped.join("; ") : "nothing" });
  const cached = r.source === "cache";
  return {
    ok: true,
    chipIds: chips.map((c) => c.id),
    unfiltered: unfilteredLine(r.notFilterable),
    dropped: droppedLine(r.dropped.length),
    callLine: cached ? "answer from the cache: no model call, no cost" : callLine(r),
    rows,
    json: JSON.stringify({ semanticQuery: r.semanticQuery, keywords: r.keywords, filters: r.filters, notFilterable: r.notFilterable }, null, 2),
    cached,
    noteLine: cached ? "sentence read from the cache, no model call" : run.ms === null ? `sentence read by ${r.model}` : `sentence read by ${r.model} in ${msText(run.ms)}`,
  };
}

/** The `parse` row of "Where the time went" (handoff 3.6), or null when the page did not time it. */
export function parseTiming(run: { result: ParseQueryResult; ms: number | null }): { ms: number; note: string } | null {
  if (run.ms === null) return null;
  const r = run.result;
  if (r.ok) return { ms: run.ms, note: r.source === "cache" ? "from the cache" : callLine(r) };
  const f = r.failure as { reason: string };
  const notes: Record<string, string> = {
    timeout: `no answer in ${PARSE_TIMEOUT_MS / 1000} seconds: stopped`,
    not_allowed: "refused before any model call",
    model_refused: "the model declined to read it",
    invalid_output: "the model’s answer could not be used",
    api_error: "the model’s API answered with an error",
  };
  return { ms: run.ms, note: notes[f.reason] ?? "not read" };
}

/** One notice box, or two parts in one box (handoff 3.5). */
export interface PageNotice {
  heading: string;
  sentence: string;
  /** A single notice's reason line. */
  why: string | null;
  parts: { label: string; why: string }[];
  retry: boolean;
}

const PARSE_SENTENCE = "Your sentence was not read into filters, so these results use all your words, with no filter on. Set filters with the chips.";
const BOTH_SENTENCE =
  "Your sentence was not read into filters, and the jobs were found by word matching only. Set filters with the chips; jobs that say it in other words are missing.";

/**
 * The page's notice: the reading's (6.2), search by meaning's (PR 7's states 7 and 8), or both in one
 * box with the reading first ("it happened first"). `meaningPaused`: PR 7's notice came from the
 * page's own limiter (paused) rather than a degraded search (unavailable).
 */
export function pageNotice(run: { result: ParseQueryResult } | null, meaning: NoticeCopy | null, meaningPaused: boolean): PageNotice | null {
  const failed = run && !run.result.ok && run.result.failure.reason !== "invalid_query" ? parseFailureWords(run.result.failure) : null;
  if (!failed) return meaning ? { heading: meaning.heading, sentence: meaning.sentence, why: meaning.why, parts: [], retry: meaning.retry } : null;
  const parseKind = failed.paused ? "paused" : "unavailable";
  if (!meaning) return { heading: `Automatic filters are ${parseKind}.`, sentence: PARSE_SENTENCE, why: failed.why, parts: [], retry: failed.retry };
  const meaningKind = meaningPaused ? "paused" : "unavailable";
  return {
    heading: parseKind === meaningKind ? `Two parts of this search are ${parseKind}.` : "Two parts of this search did not run.",
    sentence: BOTH_SENTENCE,
    why: null,
    parts: [
      { label: `Automatic filters: ${parseKind}.`, why: failed.why },
      { label: `Search by meaning: ${meaningKind}.`, why: meaning.why },
    ],
    retry: failed.retry || meaning.retry,
  };
}
