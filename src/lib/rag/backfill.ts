// `pnpm embed`: give a vector to every chunk that has none. PR 4b; lesson 03.
//
// The crawl writes chunks with `embedding = null` when it has no embedder (no key) or its token
// budget ran out. This fills them, under three rules that exist because the free allowance is
// finite and nothing may be paid for twice:
//   1. One Voyage input per distinct (hash, model). The hash is sha256 of the exact embedded input
//      (plan.ts), so two rows with one hash need one vector, whichever jobs they belong to.
//   2. Copy before embedding. A hash that already has a vector for this model anywhere in `chunks`
//      is copied in SQL, with no call.
//   3. Commit per batch. Each Voyage request's vectors are written, with the tokens it cost, in one
//      transaction. A run killed between batches loses nothing that was paid for, and the next run
//      starts from what is still null. A batch whose call or write fails leaves no trace.
// And a budget: a real run needs `maxTokens`, and stops before a batch whose estimate would pass it
// (embed-budget.ts explains the estimate).
//
// Tokens are stored in a `crawl_runs` row (`embed_tokens`, `chunks_embedded`), updated in each
// batch's transaction, so the database total is right even after a kill. A backfill row is one
// with `kind = 'embed'` (PR 11a; before it, `tenants = 0`: store.ts RUN_KIND_SQL).

import type { Sql } from "postgres";
import type { Embedder } from "../crawl/crawl";
import { addRunTokens, finishRun, markInterruptedRuns, startRun, sumRunTokens, tryLock, type RunCounters } from "../crawl/store";
import { EMBEDDING_DIMENSIONS, EMBEDDING_MODEL_LABEL } from "../embedding-config";
import { charsOf, PRIOR_CHARS_PER_TOKEN, TokenBudget, TokenEstimator } from "./embed-budget";
import { EmbedError } from "./embedder";
import { rebuildTermStats, type TermStatsResult } from "./term-stats";
import { capUnderCeiling, describeCeiling, LOWER_BOUND_NOTE } from "./token-ceiling";
import { BATCH_SIZE } from "./voyage";

// The embedded input, in SQL, exactly as plan.ts `embeddingInput` builds it: heading and text
// joined by a blank line, an empty part dropped. Used to read inputs and to count characters.
const INPUT_SQL = `case when heading = '' then text when text = '' then heading else heading || E'\\n\\n' || text end`;

export interface BackfillEstimate {
  model: string;
  /** Chunks of this model with no vector. */
  chunksPending: number;
  /** Of those, chunks whose hash already has a vector stored: copied, no call. */
  chunksCopyable: number;
  /** Distinct hashes that need Voyage: one input each. */
  hashesToEmbed: number;
  /** Characters of those inputs (heading + blank line + text). */
  chars: number;
  /** Chunks with no vector stored under another model label: the backfill ignores them. */
  chunksOtherModel: number;
  /** Token estimates at three characters-per-token ratios, low to high. */
  tokens: { at5: number; at4: number; at3: number };
}

/** What a run would do, read-only: the numbers `--dry-run` prints. */
export async function estimateBackfill(sql: Sql, model = EMBEDDING_MODEL_LABEL): Promise<BackfillEstimate> {
  const [row] = await sql<
    { pending: number; copyable: number; hashes: number; chars: string | null; other: number }[]
  >`
    with pending as (
      select hash, heading, text from chunks where model = ${model} and embedding is null
    ),
    stored as (
      select distinct hash from chunks
      where model = ${model} and embedding is not null and hash in (select hash from pending)
    ),
    todo as (
      select distinct on (hash) hash, ${sql.unsafe(INPUT_SQL)} as input
      from pending where hash not in (select hash from stored)
      order by hash
    )
    select
      (select count(*)::int from pending) as pending,
      (select count(*)::int from pending where hash in (select hash from stored)) as copyable,
      (select count(*)::int from todo) as hashes,
      (select sum(length(input))::bigint from todo) as chars,
      (select count(*)::int from chunks where model <> ${model} and embedding is null) as other`;
  const chars = Number(row?.chars ?? 0);
  return {
    model,
    chunksPending: row?.pending ?? 0,
    chunksCopyable: row?.copyable ?? 0,
    hashesToEmbed: row?.hashes ?? 0,
    chars,
    chunksOtherModel: row?.other ?? 0,
    tokens: { at5: Math.ceil(chars / 5), at4: Math.ceil(chars / 4), at3: Math.ceil(chars / PRIOR_CHARS_PER_TOKEN) },
  };
}

export interface BackfillDeps {
  sql: Sql;
  embed: Embedder;
  log?: (line: string) => void;
}

export interface BackfillOptions {
  /** Hard cap on Voyage tokens for this run. Required: there is no default. */
  maxTokens: number;
  /** Distinct hashes per Voyage request (and per commit). */
  batchSize?: number;
  /** Estimated tokens per request; set from the rate limits so one request fits a minute. */
  maxRequestTokens?: number;
  model?: string;
  dimensions?: number;
  /** Rebuild term_stats at the end (default true). */
  termStats?: boolean;
  /**
   * VOYAGE_TOKEN_CEILING (PR 11a): `maxTokens` is lowered to what is left under it after every
   * run recorded in `crawl_runs`; with nothing left the run refuses before writing a row. Null
   * means none (tests); scripts/embed.ts requires one for a real run.
   */
  tokenCeiling?: number | null;
}

export type BackfillStatus = "ok" | "budget" | "failed";

export interface BackfillResult {
  runId: number | null;
  /** `budget`: stopped before a batch that would pass maxTokens; work is left. */
  status: BackfillStatus;
  error: string | null;
  /** Rows filled by copying a stored vector (no call). */
  copied: number;
  /** Voyage inputs sent and stored (distinct hashes). */
  hashesEmbedded: number;
  /** Rows filled from those vectors. */
  rowsEmbedded: number;
  /** Tokens Voyage charged, failed batches included. */
  tokens: number;
  requests: number;
  /** Distinct hashes still without a vector when the run ended. */
  hashesLeft: number;
  chunksLeft: number;
  termStats: TermStatsResult | null;
  /** The token ceiling, not `maxTokens`, stopped the run (or refused it). */
  ceilingReached: boolean;
}

const message = (err: unknown) => (err instanceof Error ? err.message : String(err));

export async function runBackfill(deps: BackfillDeps, options: BackfillOptions): Promise<BackfillResult> {
  const { sql } = deps;
  const log = deps.log ?? (() => {});
  const model = options.model ?? EMBEDDING_MODEL_LABEL;
  const dimensions = options.dimensions ?? EMBEDDING_DIMENSIONS;
  const batchSize = options.batchSize ?? BATCH_SIZE;
  const maxRequestTokens = options.maxRequestTokens ?? Number.POSITIVE_INFINITY;
  let budget = new TokenBudget(options.maxTokens);
  const estimator = new TokenEstimator();

  const result: BackfillResult = {
    runId: null,
    status: "ok",
    error: null,
    copied: 0,
    hashesEmbedded: 0,
    rowsEmbedded: 0,
    tokens: 0,
    requests: 0,
    hashesLeft: 0,
    chunksLeft: 0,
    termStats: null,
    ceilingReached: false,
  };

  // The crawl's lock: a crawl inserting chunks while this fills them could race on the same hash.
  const unlock = await tryLock(sql);
  if (!unlock) return { ...result, status: "failed", error: "a crawl or another backfill holds the lock" };

  // Read under the lock, so no other run spends between this sum and this run's spending.
  let limitedByCeiling = false;
  if (options.tokenCeiling != null) {
    let recorded: number;
    try {
      recorded = await sumRunTokens(sql);
    } catch (err) {
      await unlock();
      throw err;
    }
    const ceiling = capUnderCeiling(options.maxTokens, recorded, options.tokenCeiling);
    log(describeCeiling(recorded, options.tokenCeiling));
    if (ceiling.cap === 0) {
      await unlock();
      return {
        ...result,
        status: "failed",
        ceilingReached: true,
        error: `token ceiling reached (${describeCeiling(recorded, options.tokenCeiling)}): nothing sent. ${LOWER_BOUND_NOTE}`,
      };
    }
    if (ceiling.limitedByCeiling) {
      limitedByCeiling = true;
      budget = new TokenBudget(ceiling.cap);
      log(`token ceiling: this run may embed ${ceiling.cap} tokens, not --max-tokens ${options.maxTokens}`);
    }
  }

  try {
    const interrupted = await markInterruptedRuns(sql);
    if (interrupted > 0) log(`marked ${interrupted} interrupted run(s) as failed`);
    result.runId = await startRun(sql, "embed");

    result.copied = await copyStoredVectors(sql, model);
    if (result.copied > 0) log(`copied a stored vector into ${result.copied} chunks (no call)`);

    // Keyset paging by hash: each page is the next hashes still null, so a page that was written
    // is never read again, and a failed one is read again by the next run.
    let after = "";
    for (;;) {
      const page = await sql<{ hash: string; input: string }[]>`
        select distinct on (hash) hash, ${sql.unsafe(INPUT_SQL)} as input
        from chunks
        where model = ${model} and embedding is null and hash > ${after}
        order by hash
        limit ${batchSize}`;
      if (page.length === 0) break;

      const batch = fitRequest(page, maxRequestTokens, estimator);
      const inputs = batch.map((r) => r.input);
      const chars = charsOf(inputs);
      const estimate = estimator.estimate(chars);
      if (!budget.fits(estimate)) {
        result.status = "budget";
        if (limitedByCeiling) result.ceilingReached = true;
        result.error =
          `stopped before the next batch: ~${estimate} tokens estimated, ${budget.left} left of --max-tokens ${budget.max}`;
        log(result.error);
        break;
      }

      let out;
      try {
        result.requests++;
        out = await deps.embed(inputs);
      } catch (err) {
        // Tokens a partly failed call already cost are still spent.
        const spent = err instanceof EmbedError ? err.tokens : 0;
        result.tokens += spent;
        budget.spent += spent;
        if (spent > 0 && result.runId !== null) await addRunTokens(sql, result.runId, 0, spent);
        throw err;
      }
      result.tokens += out.tokens;
      budget.spent += out.tokens;
      estimator.observe(chars, out.tokens);

      // Every vector checked before anything is written: the right count, the right length, all
      // finite. halfvec(N) would reject a wrong length too, but mid-transaction and without saying
      // which input; NaN would be stored.
      const invalid = checkVectors(out.embeddings, batch.length, dimensions);
      if (invalid) {
        await addRunTokens(sql, result.runId, 0, out.tokens);
        throw new Error(`${invalid}; nothing written`);
      }

      const rows = await writeBatch(sql, result.runId, model, batch.map((r) => r.hash), out.embeddings, out.tokens);
      result.hashesEmbedded += batch.length;
      result.rowsEmbedded += rows;
      after = batch[batch.length - 1]!.hash;
      log(
        `batch ${result.requests}: ${batch.length} inputs, ${rows} chunks, ${out.tokens} tokens ` +
          `(run total ${result.tokens} of ${budget.max}; ${estimator.charsPerToken.toFixed(2)} chars/token for the next estimate)`,
      );
    }
  } catch (err) {
    result.status = "failed";
    result.error = message(err);
  } finally {
    try {
      const left = await countLeft(sql, model);
      result.hashesLeft = left.hashes;
      result.chunksLeft = left.chunks;
      // Statistics are text-only and cheap: rebuilt even after a failure, since the crawl may have
      // written chunks before this ran.
      if (options.termStats !== false) result.termStats = await rebuildTermStats(sql);
      if (result.runId !== null) {
        const status = result.status === "ok" ? "ok" : result.status === "budget" ? "aborted" : "failed";
        const counters: RunCounters = {
          tenants: 0, ok: 0, notModified: 0, failed: 0, jobsAdded: 0, jobsUpdated: 0, jobsDeleted: 0,
          chunksEmbedded: result.hashesEmbedded,
          embedTokens: result.tokens,
        };
        await finishRun(sql, result.runId, status, counters, result.error, result.ceilingReached);
      }
    } finally {
      await unlock();
    }
  }
  return result;
}

/** Fills null rows from a vector already stored for the same (hash, model). Returns rows filled. */
export async function copyStoredVectors(sql: Sql, model: string): Promise<number> {
  const rows = await sql`
    update chunks c set embedding = s.embedding
    from (
      select distinct on (hash) hash, embedding from chunks
      where model = ${model} and embedding is not null
        and hash in (select hash from chunks where model = ${model} and embedding is null)
      order by hash, id
    ) s
    where c.model = ${model} and c.embedding is null and c.hash = s.hash`;
  return rows.count;
}

/** The longest prefix of `page` whose estimated tokens fit one request (at least one row). */
function fitRequest<T extends { input: string }>(page: T[], maxTokens: number, estimator: TokenEstimator): T[] {
  let chars = 0;
  let n = 0;
  for (const row of page) {
    if (n > 0 && estimator.estimate(chars + row.input.length) > maxTokens) break;
    chars += row.input.length;
    n++;
  }
  return page.slice(0, n);
}

/** Why a batch's vectors can't be stored, or null when they can. */
export function checkVectors(vectors: number[][], expected: number, dimensions: number): string | null {
  if (vectors.length !== expected) return `embedder returned ${vectors.length} vectors for ${expected} inputs`;
  for (const [i, v] of vectors.entries()) {
    if (v.length !== dimensions) return `vector ${i} has ${v.length} dimensions, expected ${dimensions}`;
    if (!v.every(Number.isFinite)) return `vector ${i} has non-finite values`;
  }
  return null;
}

const vectorLiteral = (v: number[]) => `[${v.join(",")}]`;

/** One batch's vectors and its token cost, in one transaction. Returns rows filled. */
async function writeBatch(
  sql: Sql,
  runId: number | null,
  model: string,
  hashes: string[],
  vectors: number[][],
  tokens: number,
): Promise<number> {
  return sql.begin(async (tx) => {
    const t = tx as unknown as Sql;
    const updated = await t`
      update chunks c set embedding = v.e::halfvec
      from unnest(${hashes}::text[], ${vectors.map(vectorLiteral)}::text[]) as v(hash, e)
      where c.hash = v.hash and c.model = ${model} and c.embedding is null`;
    if (runId !== null) {
      await t`update crawl_runs set chunks_embedded = chunks_embedded + ${hashes.length},
                                    embed_tokens = embed_tokens + ${tokens}
              where id = ${runId}`;
    }
    return updated.count;
  }) as Promise<number>;
}


async function countLeft(sql: Sql, model: string): Promise<{ hashes: number; chunks: number }> {
  const [row] = await sql<{ hashes: number; chunks: number }[]>`
    select count(distinct hash)::int as hashes, count(*)::int as chunks
    from chunks where model = ${model} and embedding is null`;
  return { hashes: row?.hashes ?? 0, chunks: row?.chunks ?? 0 };
}
