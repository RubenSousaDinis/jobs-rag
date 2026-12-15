// The named-skill series (PR 5g): "<role> <tech>" queries whose tech is rare in the corpus (df < 2%
// of chunks), scored against a computed relevance, not a hand-labelled one. Lesson 05g.
//
// Why it exists: on the pilot, "backend engineer ruby remote" returned 20 jobs and none mentioned
// Ruby, although 18 jobs do. The fixture gold set has no query whose point is one rare word among
// common ones, so nothing measured it.
//
// Proxy relevance: a job is relevant when any of its chunks matches `\m<tech>\M` (case-insensitive),
// and, when the query carries the remote filter, the job is remote. It rewards the mention, not the
// fit: a Ruby job for a frontend role counts for "backend engineer ruby". That is the bug's
// definition (the rare word must pull its jobs up), not a judgement of the best job.
//
// Units are cards, not jobs: copies of one ad (dedupe_key) are one card, so the relevant set is
// counted in distinct dedupe keys, and a card is relevant when any of its copies is.
//
// Only query text and ids are committed. Relevant job ids are computed from whichever corpus the
// run connects to and are never saved.

import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";

export interface SkillQuery {
  id: string;
  query: string;
  /** The word the relevance regex looks for, as typed in the query. */
  tech: string;
  /** The query runs with `workplace: ["remote"]`, and relevance requires a remote job. */
  remote: boolean;
}

const s = (id: string, role: string, tech: string, remote = false): SkillQuery => ({ id, query: `${role} ${tech}`, tech, remote });

/**
 * 20 queries over 18 technologies. Chosen on the pilot (4,190 jobs, 33,604 chunks) before any
 * search was run: each tech is under 2% of chunks in `term_stats` and has at least 5 relevant jobs
 * (2 for a remote query). Words that are also ordinary English ("swift", "spark", "helm", "rails")
 * were left out, since the regex cannot tell the meanings apart.
 */
export const SKILL_SERIES: readonly SkillQuery[] = [
  s("S01", "backend engineer", "ruby"),
  s("S02", "backend engineer", "ruby", true),
  s("S03", "software engineer", "php", true),
  s("S04", "platform engineer", "pulumi", true),
  s("S05", "fullstack engineer", "graphql"),
  s("S06", "backend developer", "mongodb"),
  s("S07", "devops engineer", "ansible"),
  s("S08", "data engineer", "clickhouse"),
  s("S09", "backend engineer", "golang"),
  s("S10", "machine learning engineer", "cuda"),
  s("S11", "data engineer", "scala"),
  s("S12", "analytics engineer", "bigquery"),
  s("S13", "data engineer", "airflow", true),
  s("S14", "machine learning engineer", "pytorch", true),
  s("S15", "data analyst", "tableau", true),
  s("S16", "backend engineer", "kafka"),
  s("S17", "systems engineer", "rust", true),
  s("S18", "infrastructure engineer", "terraform", true),
  s("S19", "python developer", "fastapi"),
  s("S20", "research engineer", "jax"),
];

export const SKILL_SERIES_FILE = "eval/named-skill.ts";
export const PRECISION_K = 10;
export const RECALL_K = 20;

/** The first 12 hex characters of the series file's sha256: a changed series starts a new series. */
export function seriesVersion(file = SKILL_SERIES_FILE): string {
  return createHash("sha256").update(readFileSync(file)).digest("hex").slice(0, 12);
}

/** The Postgres regex for a tech word: whole word, so "rubie" and "rusty" are not "ruby", "rust". */
export function techPattern(tech: string): string {
  if (!/^[a-z0-9]+$/.test(tech)) throw new Error(`tech must be a plain lowercase word: ${JSON.stringify(tech)}`);
  return `\\m${tech}\\M`;
}

export interface SkillScore {
  id: string;
  /** Distinct relevant cards (dedupe keys) in the corpus. */
  relevant: number;
  /** Relevant cards among the first PRECISION_K returned, over PRECISION_K. */
  precision: number;
  /**
   * Relevant cards among the first RECALL_K, over min(relevant, RECALL_K): capped, so a tech with
   * 100 relevant jobs can still score 1 when the whole page is relevant.
   */
  recall: number;
  /** 1-based ranks of the relevant cards in the returned list. */
  ranks: number[];
}

/**
 * Scores one query. `cards` is the ranked list of dedupe keys returned; `relevantKeys` the corpus'
 * relevant ones. A key listed twice counts once, at its first rank.
 */
export function scoreSkillQuery(id: string, cards: readonly string[], relevantKeys: ReadonlySet<string>): SkillScore {
  if (relevantKeys.size === 0) throw new Error(`${id}: no relevant job in this corpus; the series needs at least one`);
  const seen = new Set<string>();
  const ranks: number[] = [];
  cards.forEach((key, i) => {
    if (seen.has(key)) return;
    seen.add(key);
    if (relevantKeys.has(key)) ranks.push(i + 1);
  });
  const within = (k: number) => ranks.filter((r) => r <= k).length;
  return {
    id,
    relevant: relevantKeys.size,
    precision: within(PRECISION_K) / PRECISION_K,
    recall: within(RECALL_K) / Math.min(relevantKeys.size, RECALL_K),
    ranks,
  };
}

export interface SkillSummary {
  queries: number;
  precisionAtK: number;
  recallAtK: number;
  /** Queries with no relevant card in the first PRECISION_K. */
  zeroAtK: number;
}

export function summariseSkills(scores: readonly SkillScore[]): SkillSummary {
  const n = scores.length;
  const mean = (f: (x: SkillScore) => number) => (n === 0 ? 0 : scores.reduce((a, x) => a + f(x), 0) / n);
  return {
    queries: n,
    precisionAtK: mean((x) => x.precision),
    recallAtK: mean((x) => x.recall),
    zeroAtK: scores.filter((x) => x.precision === 0).length,
  };
}

/** One saved run: a line of eval/named-skill-results.json. Ids and numbers only, never ad text. */
export interface SkillRow {
  date: string;
  commit: string;
  /** Which corpus, e.g. "pilot" (4,190 jobs, captured 2026-12-15). */
  corpus: string;
  mode: "text" | "vector" | "hybrid";
  series: { file: string; version: string; queries: number };
  precisionK: number;
  recallK: number;
  precisionAtK: number;
  recallAtK: number;
  zeroAtK: number;
  perQuery: { id: string; relevant: number; precision: number; recall: number }[];
}
