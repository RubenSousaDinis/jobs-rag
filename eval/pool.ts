// The labelling pool: per gold query, every job some search would put in its top 10. PR 6b; spec
// §10 ("Labelling: pooled"); lesson 06b.
//
// Why pooled: nobody can read ~4,190 ads per query. Every ranking the eval will score (text, vector,
// hybrid, and the common-word and grouping variants) contributes its top 10, and only those are
// judged. Known bias (stated on /eval): a right job that no ranking put in its top 10 is never
// labelled, so it counts as wrong for every ranking alike. The deeper bias it can't remove: a new
// variant scored later whose top 10 holds unlabelled jobs is under-scored until those are labelled
// (the pool can be re-run, and the page only asks for the new ones).
//
// What a labeller sees is deliberately not where a job came from: no mode, no rank, a shuffled
// order per query (seeded, so the order is the same every time). Seeing "hybrid's #1" would pull
// grades towards the ranking being measured.
//
// Copies (one ad posted in several cities, collapsed into one card by `dedupe_key`) are one
// candidate: a label on any copy is a label on the card, and scoring finds the card through any of
// its copies (eval/score.ts, `Card`).
//
// The pool holds real ad text, so it is written only under fixtures/real/ (git-ignored, and CI
// fails if anything there is tracked: scripts/check-real-fixtures.sh).

import { createHash } from "node:crypto";
import path from "node:path";
import type { Sql } from "postgres";
import type { QueryEmbedder } from "../src/lib/rag/query-cache";
import { search, type JobCard, type SearchVariant } from "../src/lib/rag/search";
import { GOLD_REAL, slimGold, SLIM_IDS, type RealGoldQuery } from "./gold-real";
import { labelKey, type Label } from "./labels";
import { K, type Mode } from "./score";

export const POOL_DIR = path.join("fixtures", "real");
export const POOL_JSON = path.join(POOL_DIR, "eval-pool.json");
export const LABEL_PAGE = path.join(POOL_DIR, "eval-labelling.html");

/** One ranking that feeds the pool. */
export interface PoolRun {
  name: string;
  mode: Mode;
  variant: SearchVariant;
  /** Cards of this run's result that enter the pool. */
  depth: number;
}

/** Base runs pool their top K: they are the rankings every row is scored on, at recall@K. */
export const BASE_DEPTH = K;
/**
 * Variant runs pool their top 5 only (CTO, PR 90 round 2): the full top 10 of all eight runs was 754
 * judgements, ~3.2–4.2 h of labelling. Cost: a variant's hits at ranks 6–10 that no base run found
 * stay unlabelled and score as not relevant, a small bias against the variants.
 */
export const VARIANT_DEPTH = 5;

/**
 * Every ranking PR 6b scores, so each one's top 10 is labelled: the three modes, the two
 * common-word candidates in text and hybrid (plan: "measured on the real gold set, in text and
 * hybrid"), and the top-3-sum grouping in hybrid (the mode where grouping matters most).
 */
export const POOL_RUNS: readonly PoolRun[] = [
  { name: "text", mode: "text", variant: {}, depth: BASE_DEPTH },
  { name: "vector", mode: "vector", variant: {}, depth: BASE_DEPTH },
  { name: "hybrid", mode: "hybrid", variant: {}, depth: BASE_DEPTH },
  { name: "text job-df", mode: "text", variant: { text: "job-df" }, depth: VARIANT_DEPTH },
  { name: "text all-then-any", mode: "text", variant: { text: "all-then-any" }, depth: VARIANT_DEPTH },
  { name: "hybrid job-df", mode: "hybrid", variant: { text: "job-df" }, depth: VARIANT_DEPTH },
  { name: "hybrid all-then-any", mode: "hybrid", variant: { text: "all-then-any" }, depth: VARIANT_DEPTH },
  { name: "hybrid top3-sum", mode: "hybrid", variant: { grouping: "top3-sum" }, depth: VARIANT_DEPTH },
];

/**
 * The slim round's only run (decision 2026-12-17): the top 5 of hybrid, the mode the site deploys.
 * Its bias: every job graded right is, by construction, in hybrid's top 5, so hybrid's recall@10 on
 * these labels is 100% and means nothing. A row on them leads with the share of the top 5 graded
 * right and MRR; recall returns when other rankings are pooled.
 */
export const SLIM_DEPTH = 5;
/**
 * The vector size the slim pool's hybrid searched at: `pnpm eval:pool --slim` ran on 2026-12-17,
 * before PR 1g cut the search to 256 (#113). A row scored on these grades at another size says so.
 */
export const SLIM_POOLED_AT_DIMENSIONS = 512;
export const SLIM_RUNS: readonly PoolRun[] = [{ name: "hybrid", mode: "hybrid", variant: {}, depth: SLIM_DEPTH }];

/**
 * The ungraded round's runs (PR 6e, #56): the slim run as the search ranks today, at both vector
 * sizes. The slim grades came from one search only; pooling both sides and asking for what is missing
 * gives each the same chance. The pilot's eval.chunks
 * holds 512 values, so 256 is the cut at query time (eval/real.ts, vectorVariantFor).
 */
export const UNGRADED_RUNS: readonly PoolRun[] = [
  { name: "hybrid 256", mode: "hybrid", variant: { vectors: "cut-256" }, depth: SLIM_DEPTH },
  { name: "hybrid 512", mode: "hybrid", variant: { vectors: "native-512" }, depth: SLIM_DEPTH },
];
/** The ungraded round's own files and localStorage suffix: the earlier rounds' page and grades stay as they are. */
export const UNGRADED_POOL_JSON = path.join(POOL_DIR, "eval-pool-ungraded.json");
export const UNGRADED_PAGE = path.join(POOL_DIR, "eval-labelling-ungraded.html");
export const UNGRADED_STORE = "ungraded";

export type PoolScope = "all" | "text-only" | "slim" | "ungraded";

export interface PoolPlan {
  gold: readonly RealGoldQuery[];
  runs: readonly PoolRun[];
  /**
   * Shown on the labelling page when the pool is not the full one; null for the full pool, and for
   * the ungraded round, whose text needs the pool's size (ungradedRound).
   */
  round: string | null;
  /** Whether every query needs a cached vector (any run that isn't text). */
  needsVectors: boolean;
}

/** Which queries and rankings `pnpm eval:pool` pools, per flag. Pure. */
export function poolPlan(scope: PoolScope): PoolPlan {
  if (scope === "slim") {
    return { gold: slimGold(), runs: SLIM_RUNS, round: `Slim round: ${SLIM_IDS.length} questions, hybrid's top ${SLIM_DEPTH}`, needsVectors: true };
  }
  if (scope === "ungraded") return { gold: slimGold(), runs: UNGRADED_RUNS, round: null, needsVectors: true };
  const runs = scope === "text-only" ? POOL_RUNS.filter((r) => r.mode === "text") : POOL_RUNS;
  return { gold: GOLD_REAL, runs, round: null, needsVectors: scope !== "text-only" };
}

/** Passages shown per candidate, and their length cap: enough to judge, short enough to read in seconds. */
export const PASSAGES_MAX = 3;
export const PASSAGE_CHARS = 700;

export interface Candidate {
  /** The card's job id: what a label names. */
  job: string;
  /** Every copy's id, the card's own first. */
  copies: string[];
  title: string;
  company: string;
  location: string;
  workplace: string | null;
  url: string;
  passages: { section: string; text: string }[];
  /** The runs whose top K held it. In the pool file for analysis; never shown on the page. */
  foundBy: string[];
}

export interface PoolQuery extends RealGoldQuery {
  candidates: Candidate[];
}

export interface Pool {
  goldVersion: string;
  capturedOn: string;
  k: number;
  /** Each run's name and the depth it pooled. */
  runs: { name: string; depth: number }[];
  queries: PoolQuery[];
}

/** A stable, rank-free order: by a hash of query and job. */
export const shuffleKey = (q: string, job: string) => createHash("sha256").update(`${q}\0${job}`).digest("hex");

const clip = (s: string, n: number) => (s.length <= n ? s : `${s.slice(0, n - 1).trimEnd()}…`);

/**
 * Adds one run's cards to a query's candidates. Pure. A card whose copies include a candidate's job
 * (or the other way round) is that candidate: its run is added to `foundBy` and its passages fill
 * up to PASSAGES_MAX, new chunks only.
 */
export function addCards(candidates: Candidate[], run: string, cards: readonly JobCard[]): void {
  for (const card of cards) {
    const ids = card.copies.map((c) => c.jobId);
    const all = ids.includes(card.jobId) ? ids : [card.jobId, ...ids];
    let c = candidates.find((x) => x.copies.some((id) => all.includes(id)));
    if (!c) {
      c = {
        job: card.jobId,
        copies: all,
        title: card.title,
        company: card.company.name,
        location: card.location,
        workplace: card.workplace,
        url: card.jobUrl,
        passages: [],
        foundBy: [],
      };
      candidates.push(c);
    } else {
      for (const id of all) if (!c.copies.includes(id)) c.copies.push(id);
    }
    if (!c.foundBy.includes(run)) c.foundBy.push(run);
    for (const m of card.matchedChunks ?? []) {
      if (c.passages.length >= PASSAGES_MAX) break;
      const text = clip(m.text, PASSAGE_CHARS);
      if (!c.passages.some((p) => p.text === text)) c.passages.push({ section: m.section, text });
    }
  }
}

/** Sorts a query's candidates into the page's order. Pure. */
export function shuffled(q: string, candidates: readonly Candidate[]): Candidate[] {
  return [...candidates].sort((a, b) => shuffleKey(q, a.job).localeCompare(shuffleKey(q, b.job)));
}

export interface PoolOptions {
  runs: readonly PoolRun[];
  /** Null: no query vectors, so only text runs may be asked. */
  embedder: QueryEmbedder | null;
  now: Date;
  goldVersion: string;
  capturedOn: string;
}

/**
 * Runs every gold query through every run's search on `sql` (a snapshot connection) and pools the
 * top K cards. Throws when a run asked for vectors ran text (no cached vector for a query): a
 * text-only "hybrid" would quietly pool the wrong jobs.
 */
export async function buildPool(sql: Sql, gold: readonly RealGoldQuery[], o: PoolOptions): Promise<Pool> {
  const queries: PoolQuery[] = [];
  for (const q of gold) {
    const candidates: Candidate[] = [];
    for (const run of o.runs) {
      const result = await search(
        { sql, embedder: run.mode === "text" ? null : o.embedder, now: () => o.now, variant: run.variant },
        { query: q.query, filters: q.filters, mode: run.mode, limit: run.depth },
      );
      if (result.mode.used !== run.mode) {
        throw new Error(`${q.id} ${run.name}: asked for ${run.mode}, search ran ${result.mode.used} (${result.mode.degraded?.detail ?? "?"})`);
      }
      addCards(candidates, run.name, result.jobs);
    }
    queries.push({ ...q, candidates: shuffled(q.id, candidates) });
  }
  return { goldVersion: o.goldVersion, capturedOn: o.capturedOn, k: K, runs: o.runs.map((r) => ({ name: r.name, depth: r.depth })), queries };
}

/** The pool without the cards a label already covers, through any copy, and without emptied queries. Pure. */
export function ungradedOnly(pool: Pool, labels: readonly Label[]): Pool {
  const graded = new Set(labels.map((l) => labelKey(l.q, l.job)));
  const queries = pool.queries
    .map((q) => ({ ...q, candidates: q.candidates.filter((c) => !c.copies.some((id) => graded.has(labelKey(q.id, id)))) }))
    .filter((q) => q.candidates.length > 0);
  return { ...pool, queries };
}

/** The ungraded round's name on the page. It doesn't say what is being compared: the grader is blind. */
export function ungradedRound(pool: Pool): string {
  const cards = pool.queries.reduce((n, q) => n + q.candidates.length, 0);
  return `Ungraded round: ${cards} cards nobody has graded yet, ${pool.queries.length} questions`;
}

/** How many of a round's cards `labels` grade, through any copy: whether an export is finished. Pure. */
export function roundProgress(round: Pool, labels: readonly Label[]): { cards: number; graded: number; missing: number } {
  const { judgements, done } = poolSize(round, new Set(labels.map((l) => labelKey(l.q, l.job))));
  return { cards: judgements, graded: done, missing: judgements - done };
}

/** Per run, how many of the pool's cards it showed; a card two runs showed counts in both. Pure. */
export function shownBy(pool: Pool): Record<string, number> {
  return Object.fromEntries(pool.runs.map((r) => [r.name, pool.queries.reduce((n, q) => n + q.candidates.filter((c) => c.foundBy.includes(r.name)).length, 0)]));
}

/** Judgements the pool asks for, and how many of them existing labels already cover. */
export function poolSize(pool: Pool, labelled: ReadonlySet<string> = new Set()): { judgements: number; done: number; perRun: Record<string, number> } {
  let judgements = 0;
  let done = 0;
  const perRun: Record<string, number> = {};
  for (const q of pool.queries) {
    for (const c of q.candidates) {
      judgements++;
      if (c.copies.some((id) => labelled.has(labelKey(q.id, id)))) done++;
      // Candidates only this run found: what adding the run cost in judgements.
      if (c.foundBy.length === 1) perRun[c.foundBy[0]!] = (perRun[c.foundBy[0]!] ?? 0) + 1;
    }
  }
  return { judgements, done, perRun };
}
