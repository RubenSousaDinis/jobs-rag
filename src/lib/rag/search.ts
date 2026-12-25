// Search: one query and its filters in, up to 20 job cards out, with everything the "under the
// hood" panel shows (spec §20.5). PR 5; lessons 04, 05, 06. PR 7's page and PR 10's CV match call
// `search`; there is no HTTP route here.
//
//   query ─┬─ embed (query cache, then Voyage) ─→ vector side: top 200 chunks by cosine ─┐
//          └─ terms minus the very common ones ─→ text side:   top 200 of ≤ 2,000 chunks ─┤
//                                                                                          ▼
//               RRF (k = 60) → group by job (best chunk) → collapse dedupe_key
//                 → demote stale cards (> 180 days old: score × 0.9, PR 5q) → top 20 cards
//
// Ported from the earlier project (vagas, src/lib/rag/search.ts): the vector, text and hybrid
// sides, `strict_order` iterative HNSW scans, the OR-of-terms text query and the MAX_DF rule.
// Changed: document frequencies come from `term_stats` (precomputed after each crawl) instead of
// `ts_stat` per query; vagas' `kind` filter became the filter set of spec §7 (filters.ts); results
// are grouped by job after fusion (group.ts); `rerankSearch` was not ported (rerank lost there:
// 88% against hybrid's 92% recall@5).
//
// Degrades, never fails, when the embedder is missing or fails: the search runs on the text side
// alone and the result says so (spec §11: past the embedding limit, search is text-only), with a
// kind from a closed list (query-cache.ts, EMBED_FAILURES), never the error's message (PR 5b).

import type { Sql } from "postgres";
import { andFilters, filterConditions, hasFilters, parseSearchRequest, type Filters } from "./filters";
import { collapseCopies, demoteStale, fuseChunks, groupByJob, sectionOf, STALE_AFTER_DAYS, STALE_FACTOR, topChunks, type ChunkHit, type Grouping } from "./group";
import { embedFailureKind, embedQuery, QUERY_EMBED_TIMEOUT_MS, vectorLiteral, type QueryEmbedder } from "./query-cache";
import { EMBEDDING_DIMENSIONS, EMBEDDING_REQUEST_DIMENSIONS } from "../embedding-config";
import type { JobCard, SearchResult, Stage, TermInfo } from "./search-schema";
import { StageClock } from "./stage-clock";

/**
 * Chunks each side returns before fusion. Deep enough that a job whose best chunk is 150th on one
 * side and 3rd on the other gets credit for both. Not deep enough for every case: on the fixtures,
 * 14 copies of one ad took text ranks 1–112 (lesson 06), so ~25 copies of a long ad would fill a
 * side alone. vagas used 50 at 583 chunks; not tuned here yet (PR 6).
 */
export const SEARCH_DEPTH = 200;

/**
 * A query term found in more than this share of chunks is dropped from the text query. Postgres
 * full text has no IDF: "experience" would rank like "kubernetes". vagas measured text recall@5
 * 62% → 73% and hybrid 81% → 92% with this rule (lesson 05). Not re-tuned here.
 *
 * The share is measured over the whole corpus, and a filtered search runs inside a smaller set: a
 * word common in the corpus can be the only one the filtered jobs share with the query (PR 5d; see
 * RETRY_MAX_FILTERED_JOBS).
 */
export const MAX_DF = 0.1;

/**
 * Text mode with filters: when the filters pass at most this many jobs and the kept words found
 * fewer of them, the dropped words are searched too, and what they add ranks after every chunk the
 * kept words found (PR 5d). Gold query F01 is the case: "senior software engineer" under filters
 * passing two jobs, both right; "senior" and "engineer" were dropped as common in the whole corpus,
 * "software" is in neither ad, and the search returned nothing.
 *
 * Why 50: the most cards a request can ask for (filters.ts). Inside a filter that small the common
 * words can only bring in jobs the visitor's own filters chose, at most one page of them, so they
 * can't flood the list the way MAX_DF prevents; and the retry ranks at most ~50 jobs' chunks. A
 * broad filter (hundreds of jobs) keeps today's behaviour exactly. Not tuned: no gold query sits
 * between 3 and a few hundred filtered jobs.
 */
export const RETRY_MAX_FILTERED_JOBS = 50;

/**
 * A kept query word found in fewer than this share of chunks is a rare word: a language, a tool, a
 * product name ("ruby" 0.15%, "kafka" 0.37%, "terraform" 0.48% on the pilot). In hybrid, the text
 * hits that contain one get a third RRF list (rareTextList; PR 5g). Not tuned: 1% was set before
 * the hybrid runs, as "about one passage in a hundred".
 */
export const RARE_DF = 0.01;

/**
 * Below this many candidate chunks the vector side scans them exactly instead of walking the HNSW
 * graph. An exact scan is always right, and cheap at this size: 5.6 ms p50 for 311 candidates and
 * 19 ms for 8,866 at the pilot's size (stand-in vectors, PR 5), where HNSW on the 311 needed 95 ms
 * to find all 200 rows. Spec §7's figure, not tuned: on stand-in vectors the exact scan was still
 * as fast as HNSW at 8,866 candidates, so real vectors may justify a higher threshold.
 */
export const EXACT_SCAN_MAX_CANDIDATES = 5_000;

/**
 * Matched passages a card carries (PR 5c), best first. On the pilot (4,191 jobs, text mode, 971
 * cards over the 50 bench queries) a card's job had 3 chunks matched at the median, 6 at p75, 9 at
 * p90 and 19 at most: 5 shows every match for 72% of cards and the rest past the 5th rank below the
 * job's score, which comes from its best chunk alone. Cost: at most 20 × 5 chunks (~1.5 kB at p95
 * length) on a response the client caps at 2 MB (src/lib/search/client.ts).
 */
export const MATCHED_CHUNKS_MAX = 5;

/**
 * Below this cosine similarity, the nearest chunk is not close to the query (PR 5m, issue #68). Only
 * one half of the "nothing close" rule (closenessOf): a query flagged must also have no word in the
 * corpus, so a typo'd query with one real word ("bakend enginer berlin") never is.
 *
 * Measured with `pnpm search:bench --closeness` on the fixture corpus (199 jobs, 1,561 chunks,
 * voyage-4@512 stored at 256 dimensions; PR 5m, lesson 5m). Among queries with no word in the corpus, the
 * misspelt real ones scored 0.420 to 0.571 and the junk 0.239 to 0.312; real queries 0.577 to 0.753.
 * 0.35 sits in that gap, nearer the junk: a misspelt query keeps 0.07 of headroom, junk 0.04.
 * Which way it errs: a bigger corpus has a nearer neighbour for everything, so in production (~57k
 * jobs, ~70× the fixture) junk scores higher and can climb past 0.35, unflagged. That is the safe
 * direction: a missed warning shows the list as before; a false one would doubt good results.
 * Re-measure on the deployed corpus before raising it.
 */
export const NOTHING_CLOSE_SIMILARITY = 0.35;

/**
 * The page's "nothing is close" signal. Flagged only when both signals say so: no query word is in
 * the corpus (`textMatched`, from term_stats or a text hit, whatever the filters: a word the filters
 * hide is still a real word) and the nearest chunk is under NOTHING_CLOSE_SIMILARITY. Never flagged
 * when a signal is missing: no vector (text mode, a failed embedder), or no word at all (a query of
 * stop words only, which has nothing to judge).
 */
export function closenessOf(x: { words: readonly TermInfo[]; textHits: number; bestSimilarity: number | null }): NonNullable<SearchResult["closeness"]> {
  const textMatched = x.textHits > 0 || x.words.some((t) => (t.chunks ?? 0) > 0);
  const nothingClose = x.words.length > 0 && !textMatched && x.bestSimilarity !== null && x.bestSimilarity < NOTHING_CLOSE_SIMILARITY;
  return { nothingClose, bestSimilarity: x.bestSimilarity, textMatched };
}

/**
 * How the text side treats common words (PR 6b, plan "The common-word rule does not fit job
 * titles"). Eval variants only: the default is today's rule, and nothing in the app asks for another.
 *
 *   chunk-df      today: a word's frequency is the share of chunks holding it (term_stats), and a
 *                 word in more than MAX_DF of them is dropped.
 *   job-df        (a) the frequency is the share of jobs holding the word in any chunk, for the drop
 *                 rule, the weights and the rare-word list alike. Counted per query here (one scan of
 *                 the query words' chunks); a default would need it precomputed like term_stats.
 *   all-then-any  (b) first the chunks of jobs that hold every query word (dropped ones included)
 *                 somewhere in the ad, then today's any-kept-word chunks after them.
 */
export type TextVariant = "chunk-df" | "job-df" | "all-then-any";
export const TEXT_VARIANTS: readonly TextVariant[] = ["chunk-df", "job-df", "all-then-any"];

/**
 * How the vector side reads the chunks' vectors (PR 6d, #113). Eval only: the pilot's schema eval
 * never ran migration 0004, so its column still holds Voyage's 512 values, and the 512 → 256 cut is
 * measured on it without rewriting them.
 *
 *   stored      today: the column holds EMBEDDING_DIMENSIONS values; the query is cut to match.
 *   native-512  the query uncut against the column as stored: the search before PR 1g.
 *   cut-256     both cut at query time the way PR 1g cuts them: the query by toStoredVector, the
 *               chunks by migration 0004's own expression (cut256Expr), so the eval can build an
 *               HNSW index on that expression and walk it as the deployed search walks its column.
 */
export type VectorVariant = "stored" | "native-512" | "cut-256";

/**
 * Migration 0004's cut of a 512-d column, as SQL over `column` (a fixed name, never input). The
 * query and the eval's HNSW index (eval/real.ts, ensureCut256Index) both build it here, so the
 * planner's expression match cannot drift between them.
 */
export const cut256Expr = (column: "c.embedding" | "embedding"): string =>
  `l2_normalize(subvector(${column}, 1, ${EMBEDDING_DIMENSIONS}))::halfvec(${EMBEDDING_DIMENSIONS})`;

/** An eval variant of the search. Absent fields are the defaults, which are what the app runs. */
export interface SearchVariant {
  text?: TextVariant;
  grouping?: Grouping;
  vectors?: VectorVariant;
  /**
   * The factor on a stale card's score (PR 5q; group.ts, STALE_FACTOR). 1 turns the demotion off;
   * 0 is the partition (every fresh card before every stale one).
   */
  staleFactor?: number;
}

export interface SearchDeps {
  sql: Sql;
  /**
   * Eval variants (PR 6b). Deliberately here and not on the request: a visitor can't reach them, and
   * the search service's contract does not change.
   */
  variant?: SearchVariant;
  /** Query embedder. Null or absent: text-only, and the result says why. */
  embedder?: QueryEmbedder | null;
  /** Clock for "posted within N days". Tests pin it to the fixture corpus' date. */
  now?: () => Date;
  /**
   * Aborted when the caller has given up (the search service's time limit, PR 5b). Checked between
   * stages, so no new SQL starts after it; a statement already running is stopped by Postgres'
   * `statement_timeout`, not here.
   */
  signal?: AbortSignal;
  /**
   * Records each stage's start and end as they happen (PR 5i), so the service can log the stages of
   * a search it gave up on. Absent: search() keeps its own; the result's `timings` are the same.
   */
  clock?: StageClock;
}

export type ModeUsed = SearchResult["mode"]["used"];
export type { JobCard, SearchResult, TermInfo } from "./search-schema";

/** Gives `p` a rejection handler now, so it can't reject unobserved; awaiting it later still throws. */
function observed<T>(p: Promise<T>): Promise<T> {
  p.catch(() => {});
  return p;
}

const elapsed = (start: number) => Math.round((performance.now() - start) * 10) / 10;

interface ChunkRow {
  id: string;
  job_id: string;
}
interface TextRow extends ChunkRow {
  rare: boolean;
}
const toHit = (r: ChunkRow): ChunkHit => ({ id: Number(r.id), jobId: r.job_id });

/** The query's stemmed terms with their document frequency, split by MAX_DF. */
export async function queryTerms(sql: Sql, query: string): Promise<SearchResult["terms"]> {
  return (await termsAndCorpus(sql, query)).terms;
}

/**
 * `queryTerms`, plus the chunk count the frequencies are computed over (`corpus_stats`), in one
 * round trip. The count is read even when the query has no term left (only stop words), so the
 * corpus line never depends on the words.
 */
export async function termsAndCorpus(sql: Sql, query: string, df: "chunk" | "job" = "chunk"): Promise<{ terms: SearchResult["terms"]; chunks: number }> {
  // The stems come from to_tsvector of the whole query, exactly as before PR 5e: the same stemming
  // as `chunks.tsv` ('english'), so they match term_stats' lexemes. `typed` is only looked up beside
  // them, so it can never change a stem: the query is split into tokens by the parser 'english'
  // uses ('default'), and each token is stemmed alone. Ordinality is the token's position; a token
  // that gives no lexeme (a stop word, punctuation) never joins a stem.
  //
  // ts_debug gives the same mapping directly, but cost ~0.6 ms a search on the pilot against
  // ~0.05 ms for this. The one difference: the parser emits a hyphenated word whole and then its
  // parts, and the whole word stemmed alone gives every part's stem too ("full-stack" → full-stack,
  // full, stack). So a token with several lexemes counts for a stem only when no single-lexeme token
  // gives it: `full` comes from the part "full", `full-stack` from the whole word, as in ts_debug
  // (a test compares the two).
  const rows = await sql<{ chunk_count: number; word: string | null; ndoc: number | null; typed: string[] | null }[]>`
    with words as (
      select unnest(tsvector_to_array(to_tsvector('english', ${query}))) as word
    ), tokens as (
      select l.lex, lower(p.token) as token, p.ord, cardinality(v.lexemes) as n
      from ts_parse('default', ${query}) with ordinality as p(tokid, token, ord)
      cross join lateral (select tsvector_to_array(to_tsvector('english', p.token)) as lexemes) v
      cross join unnest(v.lexemes) as l(lex)
    ), firsts as (
      -- A window, not a correlated "not exists": the planner guesses 1,000 rows per function scan,
      -- and the correlated form's estimated cost (2.5M) switched JIT on: ~270 ms a search.
      select lex, token, min(ord) as pos
      from (select *, bool_or(n = 1) over (partition by lex) as has_single from tokens) t
      where n = 1 or not has_single
      group by lex, token
    ), typed as (
      select lex, array_agg(token order by pos) as typed from firsts group by lex
    )
    select cs.chunk_count, w.word, ts.ndoc, ty.typed
    from corpus_stats cs
    left join words w on true
    left join term_stats ts on ts.word = w.word
    left join typed ty on ty.lex = w.word
    order by w.word`;
  const chunks = rows[0]?.chunk_count ?? 0;
  const terms = rows
    .filter((r): r is typeof r & { word: string } => r.word !== null)
    .map((r) => {
      const share = r.ndoc === null || r.chunk_count === 0 ? null : r.ndoc / r.chunk_count;
      return { word: r.word, df: share, chunks: share === null ? 0 : r.ndoc!, typed: r.typed ?? [] };
    });
  if (df === "job" && terms.length > 0) {
    const perJob = await jobFrequencies(sql, terms.map((t) => t.word));
    // `chunks` stays the chunk count the panel shows; only the share that decides drop, weight and
    // rarity changes. A word no chunk holds keeps df null, as before.
    for (const t of terms) if (t.df !== null) t.df = perJob.get(t.word) ?? t.df;
  }
  return { terms: splitByDf(terms), chunks };
}

/**
 * Per word, the share of jobs with at least one chunk holding it (TextVariant `job-df`). The
 * denominator is the jobs that have chunks, the population the text side searches.
 */
export async function jobFrequencies(sql: Sql, words: readonly string[]): Promise<Map<string, number>> {
  const rows = await sql<{ word: string; njobs: number; total: number }[]>`
    with total as (select count(distinct job_id)::int as n from chunks)
    select w.word, (select count(distinct c.job_id)::int from chunks c
                    where c.tsv @@ to_tsquery('simple', quote_literal(w.word))) as njobs,
           total.n as total
    from unnest(${words as string[]}::text[]) as w(word), total`;
  return new Map(rows.filter((r) => r.total > 0).map((r) => [r.word, r.njobs / r.total]));
}

function splitByDf(terms: TermInfo[]): SearchResult["terms"] {
  const kept = terms.filter((t) => t.df === null || t.df <= MAX_DF);
  const dropped = terms.filter((t) => t.df !== null && t.df > MAX_DF);
  // vagas returned nothing when every word was common. A job search for "engineer" would then find
  // no job: keep them all instead, and say so.
  if (kept.length === 0 && dropped.length > 0) return { kept: dropped, dropped: [], allCommon: true };
  return { kept, dropped, allCommon: false };
}

/** The rarest a term is taken to be: a term missing from `term_stats` weighs as 1 chunk in 100,000. */
export const MIN_DF = 1e-5;

/**
 * A term's weight in the text score: its inverse document frequency, ln(1 / df) (PR 5g). Postgres'
 * ts_rank has no IDF, so before this "ruby" (df 0.15% on the pilot) counted the same as "remote"
 * (8.2%). Now it weighs 6.5 against remote's 2.5 and backend's (2.9%) 3.5.
 */
export function termWeight(df: number | null): number {
  return Math.log(1 / Math.min(1, Math.max(df ?? MIN_DF, MIN_DF)));
}

/** A term for the text side: the stemmed word and its document frequency (null: unknown). */
export type TextTerm = Pick<TermInfo, "word" | "df">;

/** A text hit, and whether it contains one of the query's rare words (isRare). */
export type TextHit = ChunkHit & { rare: boolean };

/** Whether a term is rare (RARE_DF). An unknown df is not: such a word matches no chunk anyway. */
export const isRare = (t: TextTerm) => t.df !== null && t.df < RARE_DF;

/** How the text side runs. Absent fields are the defaults, which are what the app runs. */
export interface TextOptions {
  /** TextVariant `all-then-any`'s first pass: only chunks of jobs whose ad holds every term. */
  requireAll?: boolean;
  /** The most chunks the statement reads and scores (TEXT_CANDIDATES). Tests set a small one. */
  candidates?: number;
  /**
   * The share of chunks the filters pass, for sizing the slice of a tier the cap cuts (planTiers).
   * The jobs' share stands in for it. Absent: 1, as with no filters.
   */
  passFraction?: number;
  /**
   * The share passing the filters that narrow a tier through an index: all but the location and the
   * workplace (it has none). How many of a tier's rows a location is checked on. Absent: 1.
   */
  passIndexed?: number;
  /** Overrides LOCATION_ROW_BY_ROW_MAX. Tests compare 0 (never row by row) with Infinity (always). */
  locationRowByRowMax?: number;
}

/** Text side: the chunks holding any of the terms, ranked by IDF-weighted matches (textQuery), top SEARCH_DEPTH. */
export async function textSide(sql: Sql, terms: readonly TextTerm[], filters: Filters, now: Date, opts: TextOptions = {}): Promise<TextHit[]> {
  if (terms.length === 0) return [];
  const rows = await sql.begin(async (tx) => {
    const t = tx as unknown as Sql;
    await textSettings(t);
    const plan = await candidatePlan(t, terms, opts);
    const first = await t<TextRow[]>`${textQuery(sql, terms, plan, filters, now, opts)}`;
    // A slice sized from the jobs' pass rate can come out nearly empty when the filters and the
    // words go together less than that rate says: read the tiers whole then, in table order.
    const enough = Math.min(SEARCH_DEPTH, (opts.candidates ?? TEXT_CANDIDATES) / 2);
    if (first.length >= enough || plan.every((p) => p.slice >= 1)) return first;
    return t<TextRow[]>`${textQuery(sql, terms, plan.map((p) => ({ ...p, slice: 1 })), filters, now, opts)}`;
  });
  return rows.map((r) => ({ ...toHit(r), rare: r.rare }));
}

/**
 * The tiers to read for `terms`, and how much of each (candidateTiers, tierSize, planTiers). Sized
 * one at a time from the top, and only until they hold more than the cap: the lower tiers are the
 * costly ones for the index (every chunk holding any word, against the largest tsquery), and the
 * plan never reads past the first tier that overflows.
 */
async function candidatePlan(t: Sql, terms: readonly TextTerm[], opts: TextOptions): Promise<TierPlan[]> {
  const tiers = candidateTiers(terms);
  const cap = opts.candidates ?? TEXT_CANDIDATES;
  const passFraction = opts.passFraction ?? 1;
  const sizes: number[] = [];
  let expected = 0;
  for (const tier of tiers) {
    const size = await tierSize(t, tier);
    // No size (a planner change): read the tiers whole, in table order, as with no slicing.
    if (size === null) return tiers.map((tsquery) => ({ tsquery, slice: 1 }));
    sizes.push(size);
    expected += size * passFraction;
    if (expected > cap) break;
  }
  return planTiers(tiers.slice(0, sizes.length), sizes, cap, passFraction);
}

/**
 * How many chunks a tier holds, from the GIN index alone. Postgres has no function for this: a
 * count(*) reads every matching row from the table, which is the cost being avoided. But a bitmap
 * scan builds its whole bitmap from the index before it reads a row, and EXPLAIN ANALYZE reports the
 * bitmap's size; with `limit 1` the table is read for one row. The index's entries include rows
 * deleted or updated since the last vacuum, so this can count high, never low. Null when the plan
 * has no single bitmap index scan (a planner change).
 */
export async function tierSize(t: Sql, tier: string): Promise<number | null> {
  // Inside the caller's transaction; the bitmap scan this reads needs the text side's settings.
  await textSettings(t);
  const rows = await t<{ "QUERY PLAN": unknown }[]>`
    explain (analyze, timing off, summary off, format json)
    select 1 from chunks c where c.tsv @@ to_tsquery('simple', ${tier}) limit 1`;
  const sizes: number[] = [];
  const walk = (node: unknown): void => {
    if (typeof node !== "object" || node === null) return;
    const n = node as { "Node Type"?: string; "Actual Rows"?: number; Plans?: unknown[]; Plan?: unknown };
    if (n["Node Type"] === "Bitmap Index Scan" && typeof n["Actual Rows"] === "number") sizes.push(n["Actual Rows"]);
    if (n.Plan) walk(n.Plan);
    for (const child of n.Plans ?? []) walk(child);
  };
  const plan = rows[0]?.["QUERY PLAN"];
  for (const top of Array.isArray(plan) ? plan : []) walk(top);
  return sizes.length === 1 ? sizes[0]! : null;
}

/** A tier to read, and the share of job-id space read from it (1: all of it). */
export interface TierPlan {
  tsquery: string;
  slice: number;
  /** Chunks in the whole tier (tierSize); absent when it couldn't be read. */
  size?: number;
}

/**
 * The share of the cap a slice aims at. A slice of the job-id space holds about its share of a
 * tier's chunks, not exactly; aiming a little under the cap leaves room, so the Limit, which would
 * cut in table order, rarely has to.
 */
export const SLICE_HEADROOM = 0.8;

/**
 * Which tiers to read, best first, and how much of each. Tiers that fit the cap together are read
 * whole. The first that doesn't is read only for the chunks of jobs whose id falls in the lowest
 * `slice` of the id space, sized to fill what is left of the cap; the tiers after it are not read.
 *
 * Why a slice of job ids and not the Limit alone: the Limit takes rows in the order the table holds
 * them, which is the order the crawl wrote the boards, so a common word's 2,000 candidates out of
 * 70,000 would all come from the first boards crawled, and a rebuild would change them. Job ids are
 * random UUIDs: the slice is a sample spread over every company, and the same in every build.
 */
export function planTiers(tiers: readonly string[], sizes: readonly number[], cap: number, passFraction = 1): TierPlan[] {
  const plan: TierPlan[] = [];
  let used = 0;
  for (let i = 0; i < tiers.length; i++) {
    const expected = sizes[i]! * passFraction;
    if (expected === 0) continue;
    if (used + expected <= cap) {
      plan.push({ tsquery: tiers[i]!, slice: 1, size: sizes[i]! });
      used += expected;
      continue;
    }
    plan.push({ tsquery: tiers[i]!, slice: Math.max(0, ((cap - used) * SLICE_HEADROOM) / expected), size: sizes[i]! });
    break;
  }
  return plan;
}

/** The job id under which a slice of the id space lies: the lowest `slice` of 2^32 leading values. */
export function jobIdBelow(slice: number): string {
  const top = Math.min(2 ** 32 - 1, Math.floor(slice * 2 ** 32));
  return `${top.toString(16).padStart(8, "0")}-0000-0000-0000-000000000000`;
}

/**
 * The text side's planner settings, `SET LOCAL` as for the vector side (vectorSettings). No
 * sequential scan: under the candidate Limit the planner prices a sequential scan by how soon it
 * expects to find enough rows, and its guess for a tier's tsquery is blind (1 row, or a third of the
 * table). On the fixture it chose one for every tier; at full size a sequential scan of a tier few
 * chunks hold reads the whole table. The tiers' only other plan is a bitmap scan of the GIN index,
 * which reads the candidates and nothing else.
 *
 * No plain index scan either: for a sliced tier (planTiers) the planner may walk the job-id index
 * over the slice and test every chunk in it, all chunks of those jobs and not only the tier's (seen
 * on the fixture). Without it, the slice is either a second bitmap ANDed with the tier's, or a
 * filter on the tier's rows.
 *
 * No parallel workers: a Parallel Append runs the tiers at once, in workers, so the Limit takes
 * whichever rows come first instead of the best tier's first. Seen on the fixture: the same
 * statement read 60 rows in one run and 106 in the next, from a different mix of tiers.
 *
 * Always a plan made for the values (PR 5k). postgres.js prepares every statement, and after five
 * runs of one SQL text on a connection Postgres may keep a generic plan, priced without the tsquery
 * (every tier guessed at 0.5% of the chunks) or the slice's bound (a third of them). For a sliced
 * tier that plan drops the job-id bitmap and filters the whole tier's rows instead: on the 504k
 * stand-in, a 13-word CV query read 147k chunks (76k heap pages) to keep 640, 8 s against 0.3 s.
 * A query's SQL text depends only on its tier count, so a pooled service connection gets there by
 * itself; EXPLAIN plans with the values and never shows it. Planning each statement costs ~2 ms.
 *
 * No JIT (PR 5ah): with these settings off, a plan node Postgres can't avoid is priced at 10^10. That
 * passes the cost that switches JIT on, and compiling took ~250 ms a search on a laptop.
 */
async function textSettings(t: Sql): Promise<void> {
  await t`select set_config('enable_seqscan', 'off', true), set_config('enable_indexscan', 'off', true),
                 set_config('max_parallel_workers_per_gather', '0', true),
                 set_config('plan_cache_mode', 'force_custom_plan', true),
                 set_config('jit', 'off', true)`;
}

/** `EXPLAIN (ANALYZE, BUFFERS)` of the text side's statement for these terms, as text lines. */
export async function explainTextTerms(sql: Sql, terms: readonly TextTerm[], filters: Filters, now: Date, opts: TextOptions = {}): Promise<string[]> {
  const rows = await sql.begin(async (tx) => {
    const t = tx as unknown as Sql;
    await textSettings(t);
    const plan = await candidatePlan(t, terms, opts);
    return t<{ "QUERY PLAN": string }[]>`explain (analyze, buffers) ${textQuery(sql, terms, plan, filters, now, opts)}`;
  });
  return rows.map((r) => r["QUERY PLAN"]);
}

/**
 * The most chunks the text side scores for one search (PR 5h). Before, it scored every
 * chunk holding any kept word: ~50k chunks for "backend engineer payments" at full size (487k
 * chunks), 92.7 s on the server with "engineer" kept and ~10 s without, against the service's 4 s
 * deadline. Now it scores at most this many, chosen by candidateTiers, so a search costs about the
 * same whatever the corpus size. (It can read more rows than it scores: those a filter then rejects.)
 * A query whose words match fewer chunks than this in total is ranked exactly as before.
 *
 * Measured on a 504k-chunk stand-in (`pnpm scale:standin`, `pnpm text:bench`, local SSD): the
 * ranked read takes 150–310 ms cold and 24–73 ms warm, against 3.8–25 s and 0.8–5.3 s before for common words. Not
 * free: past the cap the order is no longer exactly the old one (`pnpm text:compare`). 5,000 kept
 * more of it (median overlap of the 200 text chunks with the old ones 93% against 75%) at about
 * twice the cold time; 2,000 because the server reads a row about 3× slower than the stand-in.
 */
export const TEXT_CANDIDATES = 2_000;

/**
 * The most query words the candidate tiers count matches over (candidateTiers). Tier m of k words
 * is an OR of C(k, m) ANDs: 20 clauses for 3 of 6, 126 for 5 of 9 words, evaluated by the GIN index
 * for every chunk holding any word. The rarest 6 decide the tiers; the others still score.
 */
export const TIER_MAX_WORDS = 6;

/** A word as a quoted tsquery operand: a quote or backslash in it can't become an operator. */
const operand = (w: string) => `'${w.replace(/\\/g, "\\\\").replace(/'/g, "''")}'`;

function combinations<T>(xs: readonly T[], m: number): T[][] {
  if (m === 0) return [[]];
  if (xs.length < m) return [];
  const [head, ...rest] = xs;
  return [...combinations(rest, m - 1).map((c) => [head!, ...c]), ...combinations(rest, m)];
}

/**
 * The text side's candidate tiers, best first, as tsquery texts for `to_tsquery('simple', …)`:
 * the chunks holding all of the (at most TIER_MAX_WORDS rarest) words, then those holding all but
 * one, and so on down to those holding any word. Disjoint, and together exactly the chunks holding
 * any word, so when they fit TEXT_CANDIDATES nothing changes. When they don't, the cap is filled
 * from the top tier down and only the last tier it reaches is cut: a chunk with more of the query's
 * words is never left out for one with fewer. The index can briefly break "disjoint", while a vacuum
 * moves new rows into it: see textQuery.
 *
 * The tiers come from the GIN index alone (AND, OR and NOT of posting lists), so choosing the
 * candidates reads no table row: the heap is read for the candidates only.
 */
export function candidateTiers(terms: readonly TextTerm[]): string[] {
  const byRarity = [...terms].sort((a, b) => (a.df ?? 0) - (b.df ?? 0) || a.word.localeCompare(b.word));
  const ladder = byRarity.slice(0, TIER_MAX_WORDS).map((t) => operand(t.word));
  const any = `(${byRarity.map((t) => operand(t.word)).join(" | ")})`;
  const atLeast = (m: number) => `(${combinations(ladder, m).map((c) => `(${c.join(" & ")})`).join(" | ")})`;
  const tiers: string[] = [];
  for (let m = ladder.length; m >= 2; m--) tiers.push(m === ladder.length ? atLeast(m) : `${atLeast(m)} & !${atLeast(m + 1)}`);
  tiers.push(ladder.length >= 2 ? `${any} & !${atLeast(2)}` : any);
  return tiers;
}

/**
 * TextVariant `all-then-any`: the chunks of jobs whose ad holds every word of `all` (kept and
 * dropped), ranked as usual, then the any-kept-word chunks (`textSide` on `kept`) not already in it.
 * Per job and not per chunk: a chunk holding every word of "senior product designer" is rare, an ad
 * holding them all is the point.
 */
export async function textSideAllThenAny(sql: Sql, all: readonly TextTerm[], kept: readonly TextTerm[], filters: Filters, now: Date, opts: TextOptions = {}): Promise<TextHit[]> {
  const first = await textSide(sql, all, filters, now, { ...opts, requireAll: true });
  if (first.length >= SEARCH_DEPTH) return first;
  return appendNew(first, await textSide(sql, kept, filters, now, opts));
}

/**
 * The third RRF list of a hybrid search (PR 5g): the text hits that contain a rare query word, in
 * text order. Empty when the query has no rare word or there is no vector list to balance: in text
 * mode the text side's own order already weighs rarity (termWeight), and a second copy of it would
 * change nothing but the scores.
 *
 * Why: the text side put the 7 remote jobs that mention Ruby at ranks 1–11 for "backend engineer
 * ruby" (remote filter), but after RRF they were at 2, 5, 6 and 17. A chunk the vector side liked
 * (rank 1) with any text match (rank 30, "backend") scores 1/61 + 1/90; a Ruby chunk at text rank 1
 * that the vector side never returned scores 1/61. The vector side doesn't know "ruby" matters.
 */
export function rareTextList(byVector: readonly ChunkHit[], byText: readonly TextHit[]): ChunkHit[] {
  if (byVector.length === 0) return [];
  return byText.filter((h) => h.rare);
}

export interface RetryInput {
  /** The mode the search runs in, after any degradation. */
  used: ModeUsed;
  filtered: boolean;
  droppedWords: number;
  /** Jobs passing the filters, counted over every job (not only those with a vector). */
  jobsPassingFilters: number;
  /** The kept words' text side: chunks returned, and the distinct jobs among them. */
  firstPassHits: number;
  firstPassJobs: number;
}

/**
 * Whether the dropped words get a second text pass (RETRY_MAX_FILTERED_JOBS). Pure, so each
 * condition has its own test. Never without filters: unfiltered searches stay as they were.
 * Text mode only: in hybrid, a filter this small sends the vector side to an exact scan of the
 * filtered chunks, which already finds the jobs; what the retry would do to RRF there is unmeasured
 * until real vectors exist (PR 6b).
 */
export function shouldRetryDropped(x: RetryInput): boolean {
  return (
    x.used === "text" &&
    x.filtered &&
    x.droppedWords > 0 &&
    x.jobsPassingFilters <= RETRY_MAX_FILTERED_JOBS &&
    x.firstPassJobs < x.jobsPassingFilters &&
    x.firstPassHits < SEARCH_DEPTH
  );
}

/** `first`, then the chunks of `second` not already in it, cut at SEARCH_DEPTH. */
export function appendNew<T extends ChunkHit>(first: readonly T[], second: readonly T[]): T[] {
  const seen = new Set(first.map((h) => h.id));
  return [...first, ...second.filter((h) => !seen.has(h.id))].slice(0, SEARCH_DEPTH);
}

/**
 * The most rows, over all the tiers of one search, whose location is checked row by row (locationOfRow)
 * instead of by a condition the planner may answer from the countries and regions indexes (PR 5ah).
 *
 * The plain condition costs nothing when the planner does use those indexes. When it filters the
 * tier's rows instead, it reads the arrays of every row, and the toaster stores them out of line for
 * 22% of rows: up to 2,400 TOAST blocks a search on the 504k stand-in. The planner doesn't know which
 * values are out of line, so its costs can't avoid it (with cpu_tuple_cost raised 20,000-fold the worst
 * search still read 2,300). Row by row reads no TOAST, but can't use the indexes, so it reads every row
 * of the tier's slice from the heap: hence a bound. Past it, a search can still read TOAST.
 *
 * 10,000: measured on 299 random location searches, everything in memory. The slowest
 * searches ended within about 30 ms of the old warm time (at 40,000, 30 of them were more than 30 ms
 * slower, and the largest heap read went from 11,700 pages to 34,000). TOAST blocks at the 90th
 * percentile fell from 538 to 0, and with `includeUnknownLocation` from 971 to 108; 5,000 left 256 there.
 * A CV match with a place (long queries, that flag on) still reads ~450 to 560 at the median for a small
 * country, from ~1,400; 20,000 saved no more, and 40,000 read none but six times the heap in twice the time.
 */
export const LOCATION_ROW_BY_ROW_MAX = 10_000;

/**
 * Which tiers check the location row by row: from the best tier down, while their rows together stay
 * within LOCATION_ROW_BY_ROW_MAX. A tier that doesn't fit, or of unknown size, doesn't.
 */
function locationRowByRow(tiers: readonly TierPlan[], filters: Filters, opts: TextOptions): boolean[] {
  if (!hasLocation(filters)) return tiers.map(() => false);
  const max = opts.locationRowByRowMax ?? LOCATION_ROW_BY_ROW_MAX;
  let rows = 0;
  return tiers.map((tier) => {
    const more = tier.size === undefined ? Infinity : tier.size * tier.slice * (opts.passIndexed ?? 1);
    if (rows + more > max) return false;
    rows += more;
    return true;
  });
}

const hasLocation = (f: Filters) => f.countries.length > 0 || f.regions.length > 0;

/** The filters as two sets that together are all of them: the location, and everything else. */
function splitLocation(f: Filters): { location: Filters; others: Filters } {
  const { countries, regions, includeUnknownLocation } = f;
  return {
    location: { ...NO_FILTERS, countries, regions, includeUnknownLocation },
    others: { ...f, countries: [], regions: [], includeUnknownLocation: false },
  };
}
const NO_FILTERS: Filters = parseSearchRequest({ query: "x" }).request.filters;

/**
 * The location filter on one row of `chunks c` without reading TOAST: from the chunk's own arrays when
 * both are stored in the row, else from its job (`jobs` rows are short enough to keep them inline),
 * found by primary key. pg_column_toast_chunk_id (Postgres 17) looks at the pointer, not the value.
 * The crawl writes a job and its chunks' filter columns in one transaction (crawl/store.ts,
 * writeBoard), so both answer the same.
 */
function locationOfRow(sql: Sql, location: Filters, now: Date) {
  return sql`and case
    when pg_column_toast_chunk_id(c.countries) is null and pg_column_toast_chunk_id(c.regions) is null
      then true ${andFilters(sql, location, "c", "chunks", now)}
    else (select true ${andFilters(sql, location, "j", "jobs", now)} from jobs j where j.id = c.job_id)
  end`;
}

function textQuery(sql: Sql, terms: readonly TextTerm[], plan: readonly TierPlan[], filters: Filters, now: Date, opts: TextOptions = {}) {
  const { requireAll = false, candidates = TEXT_CANDIDATES } = opts;
  const words = terms.map((t) => t.word);
  const weights = terms.map((t) => termWeight(t.df));
  const rare = terms.map(isRare);
  // The score (PR 5g): for each query term the chunk contains, its weight (termWeight, the IDF)
  // times 1 + ln(occurrences). ts_rank_cd, the score before, has no IDF: in "backend engineer ruby
  // remote" a passage saying "remote" three times outranked one naming Ruby, and none of the 18
  // jobs that mention Ruby reached the 20 cards. The logarithm keeps some of the old reward for
  // repetition: with presence alone (variant A, b20e26d) the pilot's named-skill series went from
  // 43.5% to 93.0% precision@10, but the fixture gold set lost M02's right answer (rank 2 → 12): a
  // query no word of which is rare in its answer, found by "food" repeated, lost to chunks holding
  // one incidental rare word ("waste", "reduce"). ts_rank_cd stays as the first tie-break.
  //
  // The occurrence count is ts_rank_cd of the one term with the heading (A) and body (B) labels both
  // weighted 1: for a single lexeme every occurrence is a cover of length 1, so the rank is the
  // count (checked equal to cardinality(positions) on 4,210 lexeme rows of the pilot, and in
  // search.test.ts). Reading positions with unnest(c.tsv) gives the same count but expands every
  // lexeme of every matching chunk: on the pilot's worst query (12,484 matching chunks) ~245 ms
  // against ~110 ms here and ~52 ms for the old ts_rank_cd order.
  //
  // OR, not AND: websearch_to_tsquery would need every word in one chunk and match almost nothing.
  // The words are already stemmed lexemes, so 'simple' only lowercases; quote_literal escapes each
  // one as a quoted tsquery operand, so no word can inject tsquery operators. No words: a null
  // query, which matches nothing.
  // Ties: most hits share a score (on the fixture, 59 to 200 of a query's top 200), so the
  // tie-break decides which chunks make the depth cut and which job ranks first. It is the chunk's
  // place in its ad, then the job, then the hash ((job_id, hash) is unique): never `c.id`, which
  // follows the order the crawl wrote the boards in and changes from one build to the next (PR 5f,
  // search-order.test.ts). Place first, not job first: among tied chunks the cut takes every job's
  // early chunks before any job's later ones, so it reaches more jobs (on the fixture gold set,
  // 1,642 jobs in the queries' top 200s against 1,596; 6 of the 7 queries that differ gain, C05
  // loses 5), and with the job first needle E6 lost its place in search.test.ts.
  //
  // Candidates (PR 5h): the statement scores at most `candidates` chunks, read tier by tier
  // (candidateTiers) from the GIN index. A Limit over an Append of the tiers' scans stops pulling
  // rows once it has enough, and a tier it never reaches never runs. Inside the last tier read, the
  // rows come in heap order: see TEXT_CANDIDATES for what that costs the 5f guarantee.
  //
  // Each chunk once (`distinct on` its id, PR 5w, #27). The tiers are disjoint, but the index can put one
  // chunk in two of them for a moment: new rows wait in the GIN pending list, and a vacuum moves them
  // to the main index word by word, so a scan meanwhile finds a chunk whole in the list and with some
  // of its words in the index. RRF adds a score per appearance, so those chunks jumped the queue. The
  // distinct used to be over the sort keys, which end in the hash, to save a sort: it compared the hash
  // of every ranked row, and the toaster stores 26% of hashes out of line (PR 5ah, #55). Each is a
  // TOAST read, and a random disk read when that block isn't in memory. The final sort reads a
  // hash only to break a tie between two chunks of one job at one position.
  // Not covered: this runs after the cap. When the words match more than `candidates` chunks, a
  // duplicate still takes a slot, and tierSize counts it, so the set read can change until the
  // vacuum ends, as it does with dead rows.
  // No tier at all (every word in no chunk): one tier that matches nothing keeps the SQL valid.
  const chosen: readonly TierPlan[] = plan.length > 0 ? plan : [{ tsquery: candidateTiers(terms)[0]!, slice: 1 }];
  const rowByRow = locationRowByRow(chosen, filters, opts);
  const { location, others } = splitLocation(filters);
  const tiers = chosen.map(
    (tier, i) => sql`(
      select c.id, c.job_id, c.position, c.hash, c.tsv from chunks c
      where c.tsv @@ to_tsquery('simple', ${tier.tsquery}) ${andFilters(sql, rowByRow[i] ? others : filters, "c", "chunks", now)}
      ${rowByRow[i] ? locationOfRow(sql, location, now) : sql``}
      ${tier.slice < 1 ? sql`and c.job_id < ${jobIdBelow(tier.slice)}::uuid` : sql``}
      ${requireAll ? sql`and c.job_id in (${allTermsJobs(sql)})` : sql``})`,
  );
  return sql`
    with t as (
      select w, to_tsquery('simple', quote_literal(w)) as term, wt, rare
      from unnest(${words}::text[], ${weights}::float8[], ${rare}::bool[]) as x(w, wt, rare)
    ), q as (
      select to_tsquery('simple', string_agg(quote_literal(w), ' | ')) as query from t
    ), cand as (
      select distinct on (u.id) u.* from (
        select * from (${tiers.reduce((a, b) => sql`${a} union all ${b}`)}) a
        limit ${candidates}
      ) u
      order by u.id
    )
    select c.id, c.job_id, s.rare
    from cand c, q,
         lateral (select sum(t.wt * (1 + ln(ts_rank_cd('{0.1, 0.2, 1, 1}', c.tsv, t.term)))) as score,
                         coalesce(bool_or(t.rare), false) as rare
                  from t where c.tsv @@ t.term) s,
         lateral (select ts_rank_cd(c.tsv, q.query) as cover) r
    order by s.score desc, r.cover desc, c.position, c.job_id, c.hash
    limit ${SEARCH_DEPTH}`;
}

/**
 * The jobs whose chunks, together, hold every term of `t` (textQuery's CTE). No filters here: the
 * filter columns are copied from the job onto each of its chunks, so the outer query's filter on
 * `c` already decides the job.
 */
function allTermsJobs(sql: Sql) {
  return sql`
    select c2.job_id from chunks c2 join t on c2.tsv @@ t.term
    group by c2.job_id
    having count(distinct t.w) = (select count(*) from t)`;
}

/**
 * How many chunks with a vector pass the filters, counted only up to the exact-scan threshold:
 * `count(*)` over a `limit`ed subquery stops reading as soon as it has enough, so a filter matching
 * half the corpus costs the same as one matching 5,000.
 *
 * The filters are read from `jobs`, then the passing jobs' chunks by index (PR 5ah). Filtering
 * `chunks` gave a sequential scan whenever the planner expected 5,000 passing rows early, and each row
 * scanned had its countries and regions read, which the toaster had moved out of 22% of rows: on the
 * 504k stand-in, up to 97k heap pages, or 2,900 TOAST blocks, for one count. This reads about 5,000
 * chunks whatever the filter. Same number: the crawl writes a job and its chunks' filter columns in
 * one transaction (crawl/store.ts, writeBoard), and the count is one statement, so one snapshot.
 */
export async function countCandidates(sql: Sql, filters: Filters, now: Date): Promise<number> {
  return sql.begin(async (tx) => {
    const t = tx as unknown as Sql;
    await countSettings(t);
    const [row] = await t<{ n: number }[]>`${countCandidatesQuery(sql, filters, now)}`;
    return row?.n ?? 0;
  });
}

/** `EXPLAIN (ANALYZE, BUFFERS)` of countCandidates' statement, as text lines (PR 5t, #184). */
export async function explainCountCandidates(sql: Sql, filters: Filters, now: Date): Promise<string[]> {
  const rows = await sql.begin(async (tx) => {
    const t = tx as unknown as Sql;
    await countSettings(t);
    return t<{ "QUERY PLAN": string }[]>`explain (analyze, buffers) ${countCandidatesQuery(sql, filters, now)}`;
  });
  return rows.map((r) => r["QUERY PLAN"]);
}

/** JIT off: for a narrow filter the estimated cost turns it on, and compiling takes longer than counting. */
async function countSettings(t: Sql): Promise<void> {
  await t`select set_config('jit', 'off', true)`;
}

function countCandidatesQuery(sql: Sql, filters: Filters, now: Date) {
  // `offset 0` keeps the lateral a nested loop, chunks looked up job by job: flattened, the planner
  // may hash the whole chunk table for a filter it guesses to be broad.
  return sql`
    select count(*)::int as n from (
      select 1 from jobs j
      cross join lateral (select 1 from chunks c where c.job_id = j.id and c.embedding is not null offset 0) c
      where true ${andFilters(sql, filters, "j", "jobs", now)}
      limit ${EXACT_SCAN_MAX_CANDIDATES}
    ) s`;
}

/** What the count stage tells the text side about the filters. No count, or an empty corpus: the defaults. */
export function textOptionsOf(c: JobCounts | null): TextOptions {
  if (!c || c.total === 0) return {};
  return { passFraction: c.passing / c.total, ...(c.passingIndexed === null ? {} : { passIndexed: c.passingIndexed / c.total }) };
}

export interface JobCounts {
  /** Every job in the corpus. */
  total: number;
  /** Jobs passing the filters. */
  passing: number;
  /** Jobs passing every filter but the salary floor, with no published salary; null unless asked (see below). */
  noSalary: number | null;
  /** Jobs passing every filter but the location and the workplace; null without a location filter. Sizes the text side's reads (PR 5ah). */
  passingIndexed: number | null;
}

/**
 * The count stage, one statement: every job, the jobs passing the filters, and (with a salary floor
 * set and `includeNoSalary` off) the jobs the floor turns away only for publishing no salary, and
 * (with a location filter) the jobs passing the filters an index can narrow a tier by. One scan of
 * `jobs` with an aggregate FILTER per count, so every number comes from one snapshot:
 * `total` equals `passing` when nothing filters even while a crawl is writing, and turning
 * `includeNoSalary` on adds exactly `noSalary`, because the floor's own rule (filters.ts) is
 * `salary_max_eur >= floor`, or that `or salary_max_eur is null`.
 *
 * Cost: `jobs` has no index on its filter columns, so a filtered count already read the whole table
 * before PR 5e, and the extra aggregates ride on that scan: the count stage's median stayed 1.0 ms
 * on the pilot (4,191 jobs, 50 bench queries × 10, interleaved with the old code). The exception is
 * a company filter, which used to read only that company's rows through `jobs_company_slug_idx`
 * (0.14 ms for the largest board) and now reads every row (0.43 ms), as an unfiltered search always
 * has. At ~70× the pilot that is a full scan per company-filtered search; measure it there (PR 5e).
 */
export async function countJobs(sql: Sql, f: Filters, now: Date): Promise<JobCounts> {
  const askNoSalary = f.salaryMinEur !== null && !f.includeNoSalary;
  const [row] = await sql<{ total: number; passing: number; no_salary: number | null; indexed: number | null }[]>`${countJobsQuery(sql, f, now)}`;
  return { total: row?.total ?? 0, passing: row?.passing ?? 0, noSalary: askNoSalary ? (row?.no_salary ?? 0) : null, passingIndexed: row?.indexed ?? null };
}

/** `EXPLAIN (ANALYZE, BUFFERS)` of the count stage's statement, as text lines (PR 5l, issue #130). */
export async function explainCountJobs(sql: Sql, f: Filters, now: Date): Promise<string[]> {
  const rows = await sql<{ "QUERY PLAN": string }[]>`explain (analyze, buffers) ${countJobsQuery(sql, f, now)}`;
  return rows.map((r) => r["QUERY PLAN"]);
}

function countJobsQuery(sql: Sql, f: Filters, now: Date) {
  const all = (conditions: ReturnType<typeof filterConditions>) =>
    conditions.length === 0 ? sql`true` : sql`${sql` and `.join(conditions)}`;
  const askNoSalary = f.salaryMinEur !== null && !f.includeNoSalary;
  const passing = filterConditions(sql, f, "j", "jobs", now);
  const others = filterConditions(sql, { ...f, salaryMinEur: null }, "j", "jobs", now);
  const indexed = filterConditions(sql, { ...splitLocation(f).others, workplace: [], includeUnknownWorkplace: false }, "j", "jobs", now);
  return sql`
    select count(*)::int as total,
           count(*) filter (where ${all(passing)})::int as passing,
           ${askNoSalary ? sql`count(*) filter (where ${all(others)} and j.salary_max_eur is null)::int` : sql`null::int`} as no_salary,
           ${hasLocation(f) ? sql`count(*) filter (where ${all(indexed)})::int` : sql`null::int`} as indexed
    from jobs j`;
}

/**
 * Vector side: top SEARCH_DEPTH chunks by cosine distance, through HNSW or an exact scan.
 *
 * In a transaction because the settings are `SET LOCAL` (`set_config(…, true)`): the production
 * database may sit behind a transaction pooler, where a plain `SET` would leak into, or vanish
 * from, the next request that borrows the connection.
 */
export async function vectorSide(
  sql: Sql,
  embedding: readonly number[],
  filters: Filters,
  now: Date,
  path: "hnsw" | "exact",
  vectors: VectorVariant = "stored",
): Promise<VectorHit[]> {
  const rows = await sql.begin(async (tx) => {
    const t = tx as unknown as Sql;
    await vectorSettings(t, path);
    return t<(ChunkRow & { similarity: number })[]>`${vectorQuery(sql, embedding, filters, now, path, vectors)}`;
  });
  // Clamped: float16 storage can put a self-match a hair past 1.
  return rows.map((r) => ({ ...toHit(r), similarity: Math.max(-1, Math.min(1, Number(r.similarity))) }));
}

/** A vector-side hit with its cosine similarity to the query (PR 5m): the first one's feeds closenessOf. */
export interface VectorHit extends ChunkHit {
  similarity: number;
}

/** `EXPLAIN (ANALYZE, BUFFERS)` of the vector side's query, under the same settings, as text lines. */
export async function explainVectorSide(
  sql: Sql,
  embedding: readonly number[],
  filters: Filters,
  now: Date,
  path: "hnsw" | "exact",
): Promise<string[]> {
  return sql.begin(async (tx) => {
    const t = tx as unknown as Sql;
    await vectorSettings(t, path);
    const rows = await t<{ "QUERY PLAN": string }[]>`explain (analyze, buffers) ${vectorQuery(sql, embedding, filters, now, path)}`;
    return rows.map((r) => r["QUERY PLAN"]);
  }) as Promise<string[]>;
}

/**
 * `EXPLAIN (ANALYZE, BUFFERS)` of the text side's query for `query`'s kept terms, or with `"all"`
 * its every term: the query the retry runs (shouldRetryDropped).
 */
export async function explainTextSide(sql: Sql, query: string, filters: Filters, now: Date, words: "kept" | "all" = "kept"): Promise<string[]> {
  const terms = await queryTerms(sql, query);
  const chosen = words === "all" ? [...terms.kept, ...terms.dropped] : terms.kept;
  return explainTextTerms(sql, chosen, filters, now);
}

function vectorQuery(sql: Sql, embedding: readonly number[], filters: Filters, now: Date, path: "hnsw" | "exact", vectors: VectorVariant = "stored") {
  // The path is part of the statement text on purpose (see vectorSettings): one prepared statement
  // per path, never one plan shared by both. The column expression is a fixed string, never input.
  const column = sql.unsafe(vectors === "cut-256" ? cut256Expr("c.embedding") : "c.embedding");
  const literal = vectorLiteral(embedding, vectors === "native-512" ? EMBEDDING_REQUEST_DIMENSIONS : EMBEDDING_DIMENSIONS);
  return sql`
    select /* vector:${sql.unsafe(path === "hnsw" ? "hnsw" : "exact")} */ c.id, c.job_id,
           1 - (${column} <=> ${literal}::halfvec) as similarity
    from chunks c
    where c.embedding is not null ${andFilters(sql, filters, "c", "chunks", now)}
    order by ${column} <=> ${literal}::halfvec
    limit ${SEARCH_DEPTH}`;
}

async function vectorSettings(t: Sql, path: "hnsw" | "exact"): Promise<void> {
  // postgres.js prepares statements, and Postgres may cache a generic plan after five runs and reuse
  // it whatever the enable_* settings say: measured in PR 5, the "exact" path then ran the HNSW plan
  // and the other way round. A fresh plan per run costs ~0.1 ms and makes the settings binding.
  await t`select set_config('plan_cache_mode', 'force_custom_plan', true)`;
  if (path === "hnsw") {
    // HNSW collects hnsw.ef_search (default 40) candidates and applies the WHERE afterwards. With
    // a selective filter all 40 can fail it, and the query returns 0 rows instead of 200 (vagas
    // PR 4, measured; lesson 04). strict_order (pgvector 0.8) keeps walking the graph until it has
    // enough rows that pass, in exact distance order. ef_search = depth so one pass can fill it.
    // The two caps: strict_order gives up after hnsw.max_scan_tuples visited rows (default 20,000)
    // or when its memory (hnsw.scan_mem_multiplier × work_mem, default 1×) runs out. Measured on
    // stand-in vectors at the pilot's size, a 0.9% filter then returned ~180 of 200 rows; with
    // 100,000 and 4× it returned 200 every time. With a broad filter the scan stops at 200 rows long
    // before either cap, so raising them costs nothing there.
    await t`select set_config('hnsw.iterative_scan', 'strict_order', true),
                   set_config('hnsw.ef_search', ${String(SEARCH_DEPTH)}, true),
                   set_config('hnsw.max_scan_tuples', '100000', true),
                   set_config('hnsw.scan_mem_multiplier', '4', true),
                   set_config('enable_sort', 'off', true)`;
    // enable_sort off: the only plan without a sort is the HNSW index scan, so the planner can't
    // choose a bitmap scan plus sort here. That choice is made above, by counting candidates.
  } else {
    // No index scan: HNSW is out, and the filter indexes still serve the WHERE (as bitmap scans).
    // Every candidate's distance is computed: exact, and cheap below EXACT_SCAN_MAX_CANDIDATES.
    await t`select set_config('enable_indexscan', 'off', true)`;
  }
}

interface JobRow {
  id: string;
  title: string;
  company_slug: string;
  company_name: string | null;
  location: string;
  workplace: JobCard["workplace"];
  comp_summary: string | null;
  salary_min_eur: number | null;
  salary_max_eur: number | null;
  published_at: Date | string | null;
  job_url: string;
  apply_url: string;
  dedupe_key: string;
  employment_type: string | null;
  function: string;
  department: string | null;
  seniority: string | null;
  countries: string[];
  regions: string[];
}

const iso = (d: Date | string | null) => (d === null ? null : new Date(d).toISOString());

/** Validates `input` (filters.ts) and runs the search. Throws only on invalid input or a database error. */
export async function search(deps: SearchDeps, input: unknown): Promise<SearchResult> {
  const started = performance.now();
  const { request, dropped } = parseSearchRequest(input);
  // Already stripped of control characters, whitespace-collapsed and non-empty (filters.ts).
  const query = request.query;
  const { sql } = deps;
  const now = deps.now?.() ?? new Date();
  const f = request.filters;
  const timings: SearchResult["timings"] = {};
  const clock = deps.clock ?? new StageClock();
  const timed = async <T>(stage: Stage, fn: () => Promise<T>): Promise<T> => {
    clock.start(stage);
    try {
      return await fn();
    } finally {
      timings[stage] = clock.end(stage);
    }
  };

  // Started together: the embedding (a network call on a cache miss), the term frequencies and the
  // filter count don't depend on each other.
  const wantsVector = request.mode !== "text";
  // One deadline for the whole embed step (PR 5s, #184): cache read, Voyage and cache write. Only
  // the Voyage fetch had one, so a cache query slowed by the crawl's load could hold the step past
  // it (the server logged 3.9 s).
  // The caller's abort is in it too, so a search given up on stops its Voyage request.
  const embedStepSignal = () => {
    const deadline = AbortSignal.timeout(QUERY_EMBED_TIMEOUT_MS);
    return deps.signal ? AbortSignal.any([deps.signal, deadline]) : deadline;
  };
  const embedding = wantsVector && deps.embedder
    ? timed("embed", () =>
        embedQuery(sql, deps.embedder!, query, { noCache: request.noCache, signal: embedStepSignal(), uncut: deps.variant?.vectors === "native-512" }),
      ).then(
        (e) => ({ ok: true as const, e }),
        // The kind only: the message can quote the provider's response, and the result is public.
        (err: unknown) => ({ ok: false as const, detail: embedFailureKind(err) }),
      )
    : null;
  // Both are awaited later, behind other awaits. If one rejects first (a dead database), the other's
  // rejection would have no handler yet, and in a long-lived service an unhandled rejection exits
  // the process (PR 5 review). `observed` attaches a handler now; awaiting still throws.
  const textVariant = deps.variant?.text ?? "chunk-df";
  const termsPromise = observed(timed("terms", () => termsAndCorpus(sql, query, textVariant === "job-df" ? "job" : "chunk")));
  const countPromise = observed(timed("count", () => countJobs(sql, f, now)));

  let used: ModeUsed = request.mode;
  let degraded: SearchResult["mode"]["degraded"] = null;
  let embedded: { embedding: number[]; source: "cache" | "embedder"; tokens: number } | null = null;
  if (wantsVector) {
    const outcome = embedding ? await embedding : null;
    if (!outcome) degraded = { reason: "no-embedder", detail: "not_configured" };
    else if (!outcome.ok) degraded = { reason: "embedder-failed", detail: outcome.detail };
    else embedded = outcome.e;
    if (degraded) used = "text";
  }

  const { terms, chunks: corpusChunks } = await termsPromise;
  deps.signal?.throwIfAborted();
  let path: SearchResult["vector"]["path"] = null;
  let candidates: number | null = null;

  const vectorPromise = embedded
    ? (async () => {
        path = request.vectorPath === "auto" ? "hnsw" : request.vectorPath;
        if (request.vectorPath === "auto" && hasFilters(f)) {
          candidates = await timed("candidates", () => countCandidates(sql, f, now));
          if (candidates < EXACT_SCAN_MAX_CANDIDATES) path = "exact";
        }
        return timed("vector", () => vectorSide(sql, embedded.embedding, f, now, path!, deps.variant?.vectors));
      })()
    : Promise.resolve([] as VectorHit[]);
  let retried: SearchResult["terms"]["retried"] = null;
  const textPromise =
    used === "vector"
      ? Promise.resolve([] as TextHit[])
      : timed("text", async () => {
          // With filters, the share of jobs they pass sizes the candidate slice (planTiers). The
          // count runs alongside the terms, so this rarely waits; unfiltered searches don't.
          const counted = hasFilters(f) ? await countPromise : null;
          const opts = textOptionsOf(counted);
          const first =
            textVariant === "all-then-any"
              ? await textSideAllThenAny(sql, [...terms.kept, ...terms.dropped], terms.kept, f, now, opts)
              : await textSide(sql, terms.kept, f, now, opts);
          // The job count is only awaited when a retry is possible, so other searches wait for
          // nothing new (it runs alongside the terms anyway).
          if (used !== "text" || !hasFilters(f) || terms.dropped.length === 0) return first;
          const x: RetryInput = {
            used,
            filtered: true,
            droppedWords: terms.dropped.length,
            jobsPassingFilters: (await countPromise).passing,
            firstPassHits: first.length,
            firstPassJobs: new Set(first.map((h) => h.jobId)).size,
          };
          if (!shouldRetryDropped(x)) return first;
          const all = await textSide(sql, [...terms.kept, ...terms.dropped], f, now, opts);
          retried = { firstPassHits: x.firstPassHits, firstPassJobs: x.firstPassJobs, jobsPassingFilters: x.jobsPassingFilters };
          return appendNew(first, all);
        });

  const [byVector, byText, jobCounts] = await Promise.all([vectorPromise, textPromise, countPromise]);
  deps.signal?.throwIfAborted();

  clock.start("fuse");
  const hits = groupByJob(fuseChunks(byVector, byText, rareTextList(byVector, byText)), deps.variant?.grouping);
  timings.fuse = clock.end("fuse");

  const staleFactor = deps.variant?.staleFactor ?? STALE_FACTOR;
  const jobs = await timed("details", async () => {
    if (hits.length === 0) return { cards: 0, jobs: [] as JobCard[] };
    const rows = await sql<JobRow[]>`
      select j.id, j.title, j.company_slug, co.name as company_name, j.location, j.workplace, j.comp_summary,
             j.salary_min_eur, j.salary_max_eur, j.published_at, j.job_url, j.apply_url, j.dedupe_key,
             j.employment_type, j.function, j.department, j.seniority, j.countries, j.regions
      from jobs j join companies co on co.slug = j.company_slug
      where j.id = any(${hits.map((h) => h.jobId)}::uuid[])`;
    const byId = new Map(rows.map((r) => [r.id, r]));
    // Demoted over every card, before the cut: a stale card can fall out and a newer one come in.
    const cards = demoteStale(
      collapseCopies(hits, new Map(rows.map((r) => [r.id, r.dedupe_key]))),
      new Map(rows.map((r) => [r.id, r.published_at === null ? null : new Date(r.published_at)])),
      now,
      staleFactor,
    );
    const top = cards.slice(0, request.limit);

    // Copies that weren't retrieved still belong on the card (a copy's chunks rank identically, but
    // the depth can cut a group of 30 short); copies failing the filters (another country) don't.
    const keys = [...new Set(top.map((c) => byId.get(c.hit.jobId)?.dedupe_key).filter((k): k is string => !!k))];
    // In parallel with the copies: every chunk of each card's job, filters or not, since "4 of 9
    // matched" counts the whole ad. One grouped query for the cards returned (PR 5c).
    // The heading and text of the chunks the cards show (PR 5j): at most MATCHED_CHUNKS_MAX per card,
    // where each side used to return them for all its 200 rows. On the server each value the toaster
    // moved out of line is a random TOAST read; 200 per side cost ~1.5–2 s cold.
    const shown = top.map(({ hit }) => topChunks(hit, MATCHED_CHUNKS_MAX));
    const shownIds = [...new Set(top.flatMap(({ hit }, i) => [hit.best.id, ...shown[i]!.map((c) => c.id)]))];
    const [copyRows, totalRows, textRows] = await Promise.all([
      keys.length
        ? sql<{ id: string; location: string; job_url: string; apply_url: string; published_at: Date | string | null; dedupe_key: string }[]>`
            select j.id, j.location, j.job_url, j.apply_url, j.published_at, j.dedupe_key from jobs j
            where j.dedupe_key = any(${keys}::text[]) ${andFilters(sql, f, "j", "jobs", now)}
            order by j.location, j.id`
        : [],
      top.length
        ? sql<{ job_id: string; n: number }[]>`
            select c.job_id, count(*)::int as n from chunks c
            where c.job_id = any(${top.map((c) => c.hit.jobId)}::uuid[])
            group by c.job_id`
        : [],
      shownIds.length
        ? sql<{ id: string; heading: string; text: string }[]>`
            select c.id, c.heading, c.text from chunks c where c.id = any(${shownIds}::int8[])`
        : [],
    ]);
    const chunksTotal = new Map(totalRows.map((t) => [t.job_id, t.n]));
    const texts = new Map(textRows.map((t) => [Number(t.id), t]));

    const out: JobCard[] = [];
    for (const [i, { hit }] of top.entries()) {
      const r = byId.get(hit.jobId);
      const best = texts.get(hit.best.id);
      // Deleted by a crawl between the queries (a job's chunks go with it).
      if (!r || !best) continue;
      const others = copyRows.filter((c) => c.dedupe_key === r.dedupe_key && c.id !== r.id);
      out.push({
        jobId: r.id,
        title: r.title,
        company: { slug: r.company_slug, name: r.company_name ?? r.company_slug },
        location: r.location,
        // Each copy carries its own date and apply link (PR 5e): copies of one ad are separate
        // postings, posted on different days, each with its own application form.
        copies: [r, ...others].map((c) => ({
          jobId: c.id,
          location: c.location,
          jobUrl: c.job_url,
          publishedAt: iso(c.published_at),
          applyUrl: c.apply_url,
        })),
        workplace: r.workplace,
        salary: { published: r.comp_summary, minEur: r.salary_min_eur, maxEur: r.salary_max_eur },
        publishedAt: iso(r.published_at),
        jobUrl: r.job_url,
        applyUrl: r.apply_url,
        employmentType: r.employment_type,
        function: r.function,
        department: r.department,
        seniority: r.seniority,
        countries: r.countries,
        regions: r.regions,
        bestChunk: {
          id: hit.best.id,
          section: sectionOf(best.heading),
          heading: best.heading,
          text: best.text,
          vectorRank: hit.best.vectorRank,
          textRank: hit.best.textRank,
        },
        matchedChunks: shown[i]!.flatMap((c) => {
          const t = texts.get(c.id);
          return t ? [{ c, t }] : [];
        }).map(({ c, t }) => ({
          id: c.id,
          section: sectionOf(t.heading),
          heading: t.heading,
          text: t.text,
          vectorRank: c.vectorRank,
          textRank: c.textRank,
          score: c.score,
        })),
        vectorRank: hit.vectorRank,
        textRank: hit.textRank,
        score: hit.score,
        chunksMatched: hit.chunksMatched,
        // A job's chunks are deleted with it, so a job retrieved a moment ago has at least the ones
        // that matched; the fallback covers a crawl deleting it between the two queries.
        chunksTotal: chunksTotal.get(r.id) ?? hit.chunksMatched,
      });
    }
    return { cards: cards.length, jobs: out };
  });

  timings.total = elapsed(started);
  return {
    query,
    mode: { requested: request.mode, used, degraded },
    filters: f,
    filtersDropped: dropped,
    terms: { ...terms, retried },
    embedding: embedded ? { source: embedded.source, tokens: embedded.tokens } : { source: "none", tokens: 0 },
    vector: { path, candidates, hits: byVector.length },
    text: { hits: byText.length },
    counts: { jobsPassingFilters: jobCounts.passing, jobsRetrieved: hits.length, cards: jobs.cards, jobsNoSalary: jobCounts.noSalary },
    corpus: { jobs: jobCounts.total, chunks: corpusChunks },
    closeness: closenessOf({
      words: [...terms.kept, ...terms.dropped],
      textHits: byText.length,
      bestSimilarity: embedded ? (byVector[0]?.similarity ?? null) : null,
    }),
    ...(staleFactor === 1 ? {} : { staleRule: { afterDays: STALE_AFTER_DAYS, factor: staleFactor } }),
    timings,
    jobs: jobs.jobs,
  };
}
