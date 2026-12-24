// The model of /eval: series, latest runs, changes, per-question scores, and the page's number
// formats (design 12 handoff 3.4 to 3.11, 5.3, 5.6, 6.2, 7). PR 12c.
//
// Pure functions over the saved rows. Every number the page shows is read from a row, from TRIED,
// from the gold file or from the constants below; none is typed here. A row's `corpus` and `mode`
// are strings: a value this code does not know is shown as saved, never thrown on.

import type { SavedRow } from "../../../eval/results";
import { metricsFromRanks } from "../../../eval/results";
import type { CorpusStats, SavedQuery } from "../../../eval/score";
import type { GoldQuery } from "../../../eval/gold-fixture";
import { EMPTY_FILTERS, type AddressFilters } from "./address";
import { chipsOf } from "./chips";

// ---- constants (handoff 5.3) ----

export const SHOWN_RUNS = 10;
export const QUESTION_CUT = 160;
/** "And one the search missed": the question is cut here (handoff 6.2). */
export const MISSED_CUT = 200;
/** At most this many ids in "{m} found none: …" and in "{m} questions moved: …" (handoff 6.2). */
export const NONE_FOUND_SHOWN = 12;
export const MOVED_SHOWN = 6;
export const MODE_ORDER = ["hybrid", "vector", "text"] as const;
export const CORPUS_ORDER = ["snapshot", "fixture"] as const;

export const MODE_NAMES: Readonly<Record<string, { name: string; inWords: string; marks: readonly ("dot" | "dia")[] }>> = {
  hybrid: { name: "Both, fused", inWords: "both searches fused", marks: ["dot", "dia"] },
  vector: { name: "By meaning", inWords: "search by meaning only", marks: ["dot"] },
  text: { name: "By words", inWords: "word search only", marks: ["dia"] },
};
export const CORPUS_NAMES: Readonly<Record<string, string>> = { snapshot: "Real ads", fixture: "Synthetic ads" };
export const GROUP_NAMES = { meaning: "By meaning", "exact-term": "Exact term", filter: "With filters", cv: "CV-shaped" } as const;
export const GROUP_WHAT = {
  meaning: "The right ads avoid the searcher’s words, or say them only in passing.",
  "exact-term": "A term that has to match as written: a language, a certificate, a company’s name.",
  filter: "Structured filters are part of the question, and the words must match too.",
  cv: "A paragraph about an invented person, sent whole as the question.",
} as const;
export type GroupKey = keyof typeof GROUP_NAMES;
export const GROUP_KEYS = Object.keys(GROUP_NAMES) as GroupKey[];

// ---- number formats (handoff 5.6) ----

export const isNum = (x: unknown): x is number => typeof x === "number" && Number.isFinite(x);
/** A share: percent, one decimal, always. */
export const pct = (x: number): string => `${(x * 100).toFixed(1)}%`;
/** MRR: three decimals. */
export const dec3 = (x: number): string => x.toFixed(3);
/** The arithmetic in the margin: the saved value to four decimals. */
export const dec4 = (x: number): string => x.toFixed(4);
/** Counts. */
export const n = (x: number): string => x.toLocaleString("en");
/** "One answer more or less moves it": 100 / total, one decimal. */
export const movesBy = (total: number): string => (100 / total).toFixed(1);
export const plural = (count: number, one: string, many: string): string => (count === 1 ? one : many);

/** A count behind a share, only when share × total is within 1e-6 of a whole number. */
export function countOf(share: number, total: number): number | null {
  if (!isNum(share) || !isNum(total)) return null;
  const c = share * total;
  return Math.abs(c - Math.round(c)) < 1e-6 ? Math.round(c) : null;
}

export interface Change {
  /** The signed figure, aria-hidden on the page. */
  text: string;
  /** What a screen reader hears instead. */
  says: string;
}

/** A change of a share, in points: one decimal, a sign, U+2212 for minus, no "%". */
export function pointsChange(after: number, before: number): Change {
  const d = (after - before) * 100;
  const t = Math.abs(d).toFixed(1);
  if (t === "0.0") return { text: "0.0", says: "no change from the run before" };
  return d > 0 ? { text: `+${t}`, says: `${t} points up on the run before` } : { text: `−${t}`, says: `${t} points down on the run before` };
}

/** A change of MRR: three decimals with a sign. */
export function mrrChange(after: number, before: number): Change {
  const d = after - before;
  const t = Math.abs(d).toFixed(3);
  if (t === "0.000") return { text: "0.000", says: "no change from the run before" };
  return d > 0 ? { text: `+${t}`, says: `${t} up on the run before` } : { text: `−${t}`, says: `${t} down on the run before` };
}

const ORDINAL_WORDS = ["first", "second", "third"];
/** "first", "second", "third", then "4th", "11th", "21st", "22nd". */
export function ordinal(k: number): string {
  if (k >= 1 && k <= 3) return ORDINAL_WORDS[k - 1]!;
  const tens = k % 100;
  const suffix = tens >= 11 && tens <= 13 ? "th" : k % 10 === 1 ? "st" : k % 10 === 2 ? "nd" : k % 10 === 3 ? "rd" : "th";
  return `${k}${suffix}`;
}

const SMALL_WORDS = ["zero", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten", "eleven", "twelve", "thirteen", "fourteen", "fifteen", "sixteen", "seventeen", "eighteen", "nineteen", "twenty"];
/** A small count in words ("about ten for each company"), digits past twenty. */
export const inWords = (k: number): string => SMALL_WORDS[k] ?? n(k);

// ---- names ----

export const modeKnown = (mode: string): boolean => mode in MODE_NAMES;
export const modeInWords = (mode: string): string | null => MODE_NAMES[mode]?.inWords ?? null;
export const corpusKnown = (corpus: string): boolean => corpus in CORPUS_NAMES;
/** "Synthetic ads", "Real ads", or Corpus “x” for one this page does not know. */
export const seriesName = (corpus: string): string => CORPUS_NAMES[corpus] ?? `Corpus “${corpus}”`;

// ---- series ----

export interface Run extends SavedRow {
  /** Index in the file: file order decides "latest" and "the run before". */
  at: number;
  /** The previous row of the same series and mode, in file order. */
  prev: Run | null;
}

export interface Series {
  /** s1, s2, … in page order: public fragment ids. */
  id: string;
  key: string;
  corpus: string;
  gold: SavedRow["gold"];
  k: number;
  depth: number;
  /** In file order. */
  runs: Run[];
  /** Modes in order of first appearance. */
  modes: string[];
  latest: Record<string, Run>;
  /** The first of hybrid, vector, text with a run, else the first mode found. */
  headMode: string;
  head: Run;
  /** corpusStats of the newest run that has it. */
  stats: CorpusStats | null;
}

const seriesKey = (r: SavedRow) => JSON.stringify([r.corpus, r.gold.version, r.k, r.depth]);

/** Rows that share corpus, gold version, k and depth. Real ads first, then synthetic, then the rest;
 *  within a corpus, the series with the newest run first. */
export function seriesOf(rows: readonly SavedRow[]): Series[] {
  const map = new Map<string, Run[]>();
  rows.forEach((r, at) => {
    const key = seriesKey(r);
    const list = map.get(key) ?? [];
    list.push({ ...r, at, prev: null });
    map.set(key, list);
  });
  const corpusRank = (c: string) => {
    const i = (CORPUS_ORDER as readonly string[]).indexOf(c);
    return i === -1 ? CORPUS_ORDER.length : i;
  };
  const all = [...map.entries()].map(([key, runs]): Series => {
    const last: Record<string, Run> = {};
    for (const r of runs) {
      r.prev = last[r.mode] ?? null;
      last[r.mode] = r;
    }
    const modes = [...new Set(runs.map((r) => r.mode))];
    const headMode = MODE_ORDER.find((m) => last[m]) ?? modes[0]!;
    const first = runs[0]!;
    const withStats = [...runs].reverse().find((r) => r.corpusStats);
    return {
      id: "",
      key,
      corpus: first.corpus,
      gold: first.gold,
      k: first.k,
      depth: first.depth,
      runs,
      modes,
      latest: last,
      headMode,
      head: last[headMode]!,
      stats: withStats?.corpusStats ?? null,
    };
  });
  all.sort((a, b) => corpusRank(a.corpus) - corpusRank(b.corpus) || b.runs.at(-1)!.at - a.runs.at(-1)!.at);
  all.forEach((s, i) => {
    s.id = `s${i + 1}`;
  });
  return all;
}

/** The modes of a series' table: hybrid, vector, text always, then any mode the page does not know. */
export const tableModes = (s: Series): string[] => [...MODE_ORDER, ...s.modes.filter((m) => !modeKnown(m))];
/** The modes with a run, in table order. */
export const modesWithRun = (s: Series): string[] => tableModes(s).filter((m) => s.latest[m]);

// ---- the gold file ----

export interface GoldSet {
  corpus: string;
  /** goldVersion(file) at build time. */
  version: string;
  queries: readonly GoldQuery[];
}

/** The files behind a row's `gold.file`: the real series saves two as one string, "a+b" (its
 *  questions and their labels), and each needs its own link (PR 7i). */
export function goldFiles(saved: string): string[] {
  return saved.split("+").filter((file) => file !== "");
}

/** The series' questions, only when the gold file is the one its runs were scored against. */
export function goldFor(s: Pick<Series, "corpus" | "gold">, golds: readonly GoldSet[]): readonly GoldQuery[] | null {
  return golds.find((g) => g.corpus === s.corpus && g.version === s.gold.version)?.queries ?? null;
}

/** A question's filters as the search page's chips name them. */
export function filterLabels(q: Pick<GoldQuery, "filters">): string[] {
  if (!q.filters) return [];
  const f: AddressFilters = { ...EMPTY_FILTERS, ...(q.filters as Partial<AddressFilters>) };
  return chipsOf(f).map((c) => c.label);
}

/** The text cut at the last whole word before `max` characters (the ellipsis is the caller's). */
export function cutAtWord(text: string, max: number): string {
  if (text.length <= max) return text;
  const head = text.slice(0, max);
  const cut = head.replace(/\s+\S*$/, "");
  return cut.length > 0 ? cut : head;
}

// ---- one question ----

export interface QuestionScore {
  id: string;
  ranks: (number | null)[];
  returned: number;
  answers: number;
  /** Right answers in the top k. */
  found: number;
  hit: boolean;
  /** The best rank, or null when none came back. */
  first: number | null;
  /** 1 ÷ first, or 0. */
  rr: number;
}

/** One question's numbers, by the same rules as the run's (metricsFromRanks). */
export function scoreQuestion(p: SavedQuery, k: number): QuestionScore {
  const m = metricsFromRanks([p], k);
  const got = p.ranks.filter((r): r is number => r !== null);
  return {
    id: p.id,
    ranks: p.ranks,
    returned: p.returned,
    answers: p.ranks.length,
    found: Math.round(m.recallAtK * p.ranks.length),
    hit: m.hitAtK === 1,
    first: got.length ? Math.min(...got) : null,
    rr: m.mrr,
  };
}

/** The machine's line for one question (handoff 6.2, "The rank line"). */
export function rankLine(sc: QuestionScore, k: number): string {
  const got = sc.ranks.filter((r): r is number => r !== null).sort((a, b) => a - b);
  if (sc.returned === 0) return "the search returned nothing → counts as 0";
  if (!got.length) return `not in the ${sc.returned} returned → counts as 0`;
  const late = got.filter((r) => r > k);
  const lost = sc.ranks.length - got.length;
  const parts = [`${plural(got.length, "rank", "ranks")} ${got.join(", ")}`];
  if (late.length) parts.push(late.length === got.length ? `below the top ${k}` : `${late.join(", ")} ${plural(late.length, "is", "are")} below the top ${k}`);
  if (lost) parts.push(`${lost} not in the ${sc.returned} returned`);
  parts.push(sc.first === 1 ? "first at 1 → 1.000" : `first at ${sc.first} → 1 ÷ ${sc.first} = ${dec3(sc.rr)}`);
  return parts.join(" · ");
}

export type Cell = "on" | "late" | "off" | "void";

/** The strip's cells, rank 1 to depth (the dividing line is the component's). */
export function stripCells(sc: Pick<QuestionScore, "ranks" | "returned">, k: number, depth: number): Cell[] {
  const ranks = new Set(sc.ranks.filter((r): r is number => r !== null));
  return Array.from({ length: depth }, (_, i) => {
    const rank = i + 1;
    if (ranks.has(rank)) return rank <= k ? "on" : "late";
    return rank > sc.returned ? "void" : "off";
  });
}

/** "And one the search missed": its sentence. */
export function missWords(sc: QuestionScore, k: number): string {
  if (sc.returned === 0) return "The search returned nothing for it.";
  if (sc.first === null) {
    return sc.answers === 1
      ? `Its one right answer is not among the ${sc.returned} jobs returned.`
      : `Not one of its ${sc.answers} right answers is among the ${sc.returned} jobs returned.`;
  }
  return sc.answers === 1
    ? `Its one right answer came back at rank ${sc.first}, below the top ${k}.`
    : `Its right answers came back below the top ${k}, the first at rank ${sc.first}.`;
}

/** The worked example's last sentence (handoff 6.2, "The takeaway, by case"). */
export function takeaway(sc: QuestionScore, k: number): string {
  if (sc.found === sc.answers && sc.first === 1) return `Every right answer is in the top ${k}, and the first result is one of them. On this question the three numbers agree.`;
  if (sc.found === sc.answers) {
    const above = (sc.first ?? 1) - 1;
    return `Recall calls this question perfect. MRR does not: ${above} ${plural(above, "job that is not a right answer sits", "jobs that are not right answers sit")} above the first right one, and a person would read past ${plural(above, "it", "them")}.`;
  }
  if (sc.found > 0) {
    const lost = sc.answers - sc.found;
    return `Hit counts this question as found. Recall does not let it off: ${lost} of its ${sc.answers} right answers ${plural(lost, "is", "are")} missing from the top ${k}.`;
  }
  return "All three numbers count this question as a miss.";
}

// ---- what moved against the run before ----

export type Moved =
  | { kind: "first" }
  | { kind: "no-ranks"; prev: Run }
  | { kind: "none"; prev: Run }
  | { kind: "moved"; prev: Run; questions: { id: string; from: (number | null)[]; to: (number | null)[] }[] };

/** The questions whose ranks differ from the run before (same series and mode), when both have ranks. */
export function movedSince(run: Run): Moved {
  const prev = run.prev;
  if (!prev) return { kind: "first" };
  if (!prev.perQuery || !run.perQuery) return { kind: "no-ranks", prev };
  const before = new Map(prev.perQuery.map((p) => [p.id, p.ranks]));
  const questions = run.perQuery
    .map((p) => ({ id: p.id, from: before.get(p.id), to: p.ranks }))
    .filter((x): x is { id: string; from: (number | null)[]; to: (number | null)[] } => x.from !== undefined && JSON.stringify(x.from) !== JSON.stringify(x.to));
  return questions.length ? { kind: "moved", prev, questions } : { kind: "none", prev };
}

/** One side of a moved question: "rank 4", "ranks 1, 2", "rank 2 (1 not returned)", "not returned". */
export function ranksWords(ranks: readonly (number | null)[]): string {
  const got = ranks.filter((r): r is number => r !== null).sort((a, b) => a - b);
  if (!got.length) return "not returned";
  const lost = ranks.length - got.length;
  return `${plural(got.length, "rank", "ranks")} ${got.join(", ")}${lost ? ` (${lost} not returned)` : ""}`;
}

// ---- section 1's words ----

/** Under a series' heading: what its corpus is. */
export function corpusWhat(corpus: string, stats: CorpusStats | null): string {
  if (corpus === "fixture") {
    return stats ? `${n(stats.jobs)} job ads this project wrote itself, at ${n(stats.boards)} invented companies` : "Job ads this project wrote itself, at invented companies";
  }
  if (corpus === "snapshot") {
    return stats && stats.capturedOn
      ? `${n(stats.jobs)} real job ads from ${n(stats.boards)} public boards, copied once on ${stats.capturedOn} and not changed since`
      : "Real job ads from public boards, copied once and not changed since";
  }
  return "No description: this page does not know this corpus";
}
