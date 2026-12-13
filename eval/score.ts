// Scoring for `pnpm eval`: ranked job cards in, recall@10, hit@10 and MRR out. PR 6a; lesson 07.
// Pure: no database, no clock, no file system (except `goldVersion`, which hashes a file's bytes).
//
// Ported from vagas (src/lib/rag/eval.ts and scripts/eval.ts): the three numbers, recall averaged
// per answer rather than per query, MRR looking past k, the markdown row. Changed: a match is a job
// id, not a (source, heading, text) chunk pattern, because the unit of an answer here is a job; k is
// 10 (vagas used 5 over chunks); a query with no answers throws instead of scoring 0; a result card
// stands for every copy collapsed into it (search.ts, `copies`); rows carry per-group recall.
//
// Three numbers, because each hides something the others show:
//   recall@10  share of all right answers found in the top 10 cards. The headline.
//   hit@10     share of queries with at least one right answer in the top 10. Forgiving.
//   MRR        mean over queries of 1 / rank of the first right card in the list (0 if none).
//              Rewards rank 1 over rank 5, which recall@10 can't see. It looks at the whole list
//              (DEPTH cards), so an answer at rank 14 counts for 1/14 instead of 0.

import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";

/** Cards that count for recall@k and hit@k. */
export const K = 10;
/** Cards asked of `search()` per query, so MRR sees past K. The search's default limit. */
export const DEPTH = 20;

export const GROUPS = ["meaning", "exact-term", "filter", "cv"] as const;
export type Group = (typeof GROUPS)[number];

/** What scoring needs of a gold query. */
export interface Scorable {
  id: string;
  group: Group;
  answers: readonly string[];
}

/**
 * One result card, as the job ids it stands for: the card's own job first, then the copies
 * collapsed into it by `dedupe_key`. A right answer is found by a card when its id is any of them.
 */
export type Card = readonly string[];

/** A gold set error: the gold file is wrong, not the search. Fails the run loudly. */
export class GoldSetError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "GoldSetError";
  }
}

export interface QueryScore {
  id: string;
  group: Group;
  /** Per answer, in gold order: the 1-based rank of the first card carrying it, or null if no card does. */
  ranks: (number | null)[];
  /** Answers found within the top k. */
  found: number;
  answers: number;
  recall: number;
  hit: boolean;
  reciprocalRank: number;
}

/**
 * Scores one query. `cards` is the ranked list (up to DEPTH long). Rules for the edge cases:
 *   - no answers: a GoldSetError, never a silent 0 (a 0 would read as the search failing);
 *   - fewer than k cards: what is there is scored; a missing answer counts as not found, and the
 *     denominator stays the number of answers, never the number of cards;
 *   - an answer carried by two cards (a copy returned twice, or a card listed twice): the first,
 *     best-ranked card counts, and the later one adds nothing;
 *   - one card carrying two answers (two copies of one ad in the answers): both are found at that
 *     rank. The gold test forbids that case, so a card is worth at most one answer.
 */
export function scoreQuery(q: Scorable, cards: readonly Card[], k = K): QueryScore {
  if (q.answers.length === 0) throw new GoldSetError(`gold query ${q.id} has no answers`);
  const rankOf = (id: string) => {
    const i = cards.findIndex((card) => card.includes(id));
    return i === -1 ? null : i + 1;
  };
  const ranks = q.answers.map(rankOf);
  const found = ranks.filter((r) => r !== null && r <= k).length;
  const first = cards.findIndex((card) => card.some((id) => q.answers.includes(id)));
  return {
    id: q.id,
    group: q.group,
    ranks,
    found,
    answers: q.answers.length,
    recall: found / q.answers.length,
    hit: found > 0,
    reciprocalRank: first === -1 ? 0 : 1 / (first + 1),
  };
}

export interface GroupSummary {
  queries: number;
  answers: number;
  recall: number;
}

export interface Summary {
  queries: number;
  answers: number;
  recallAtK: number;
  hitAtK: number;
  mrr: number;
  perGroup: Record<Group, GroupSummary>;
}

/**
 * recall@k is averaged per answer, not per query (as in vagas): a query with seven right jobs weighs
 * seven times one with a single right job, because each right job is one a person would have wanted
 * to see. hit@k and MRR are per query.
 */
export function summarise(scores: readonly QueryScore[]): Summary {
  const recall = (xs: readonly QueryScore[]) => {
    const answers = xs.reduce((n, s) => n + s.answers, 0);
    return answers === 0 ? 0 : xs.reduce((n, s) => n + s.found, 0) / answers;
  };
  const mean = (xs: number[]) => (xs.length === 0 ? 0 : xs.reduce((a, b) => a + b, 0) / xs.length);
  const perGroup = Object.fromEntries(
    GROUPS.map((g) => {
      const xs = scores.filter((s) => s.group === g);
      return [g, { queries: xs.length, answers: xs.reduce((n, s) => n + s.answers, 0), recall: recall(xs) }];
    }),
  ) as Record<Group, GroupSummary>;
  return {
    queries: scores.length,
    answers: scores.reduce((n, s) => n + s.answers, 0),
    recallAtK: recall(scores),
    hitAtK: mean(scores.map((s) => (s.hit ? 1 : 0))),
    mrr: mean(scores.map((s) => s.reciprocalRank)),
    perGroup,
  };
}

/** The gold set's version: the first 12 hex characters of the sha256 of the gold file's bytes. */
export function goldVersion(path: string): string {
  return createHash("sha256").update(readFileSync(path)).digest("hex").slice(0, 12);
}

export type Mode = "text" | "vector" | "hybrid";

/** One saved run of one mode: a line of eval/results.json. Never edited once committed (spec §20.4). */
export interface ResultRow {
  date: string;
  commit: string;
  corpus: "fixture";
  mode: Mode;
  gold: { file: string; version: string; queries: number; answers: number };
  /** "none" for text mode; else where the vectors came from (file and its sha256). */
  vectors: string;
  k: number;
  depth: number;
  recallAtK: number;
  hitAtK: number;
  mrr: number;
  perGroupRecall: Record<Group, number>;
}

export function resultRow(
  meta: Pick<ResultRow, "date" | "commit" | "corpus" | "mode" | "vectors"> & { goldFile: string; goldVersion: string },
  s: Summary,
): ResultRow {
  return {
    date: meta.date,
    commit: meta.commit,
    corpus: meta.corpus,
    mode: meta.mode,
    gold: { file: meta.goldFile, version: meta.goldVersion, queries: s.queries, answers: s.answers },
    vectors: meta.vectors,
    k: K,
    depth: DEPTH,
    recallAtK: s.recallAtK,
    hitAtK: s.hitAtK,
    mrr: s.mrr,
    perGroupRecall: Object.fromEntries(GROUPS.map((g) => [g, s.perGroup[g].recall])) as Record<Group, number>,
  };
}

const pct = (x: number) => `${(x * 100).toFixed(1)}%`;

export const MARKDOWN_HEADER =
  "| Date | Commit | Corpus | Mode | Gold | Queries | recall@10 | hit@10 | MRR | meaning | exact-term | filter | cv | Vectors |\n" +
  "|---|---|---|---|---|---|---|---|---|---|---|---|---|---|";

/** One markdown row for docs/eval-results.md. */
export function markdownRow(r: ResultRow): string {
  const g = r.perGroupRecall;
  return (
    `| ${r.date} | ${r.commit} | ${r.corpus} | ${r.mode} | ${r.gold.version} | ${r.gold.queries} | ${pct(r.recallAtK)} | ${pct(r.hitAtK)} | ` +
    `${r.mrr.toFixed(3)} | ${pct(g.meaning)} | ${pct(g["exact-term"])} | ${pct(g.filter)} | ${pct(g.cv)} | ${r.vectors} |`
  );
}

/**
 * The committed baseline for the CI gate: the latest saved row of this corpus, mode and gold
 * version. Null when there is none, which the gate treats as a failure (a changed gold set must
 * save a new baseline row in the same PR).
 */
export function baselineFor(rows: readonly ResultRow[], corpus: string, mode: Mode, version: string): ResultRow | null {
  const matching = rows.filter((r) => r.corpus === corpus && r.mode === mode && r.gold.version === version);
  return matching.at(-1) ?? null;
}

/**
 * The gate's verdict. The fixture corpus, the gold set and the search are deterministic, so a run
 * gives the same recall every time (measured: see the PR). The tolerance is only there for float
 * noise in the sum; one answer lost is 1/answers ≈ 0.018 here, far above it.
 */
export const GATE_TOLERANCE = 1e-9;

export function gateFails(recall: number, baseline: number): boolean {
  return recall < baseline - GATE_TOLERANCE;
}
