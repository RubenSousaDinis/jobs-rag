// Document frequency per search term, precomputed. PR 4b; spec §7; lesson 05 uses it.
//
// Postgres full text has no IDF: `ts_rank` scores "experience" (in most chunks) like "kubernetes"
// (in a few). The earlier project (vagas) fixed hybrid recall by dropping terms that occur in more
// than 10% of chunks, and it found them by running `ts_stat` over the whole table on every query:
// ~12 ms at 583 chunks, a full scan at hundreds of thousands. Here the same numbers are computed
// once, after each crawl and each embed backfill, into `term_stats(word, ndoc)` plus the chunk count
// in `corpus_stats`. Retrieval (PR 5) reads `ndoc / chunk_count` per query term.
//
// Text only: no vector is read, so it works with no Voyage key (spec §20.3 level 0).

import type { Sql } from "postgres";

export interface TermStatsResult {
  /** Rows in `term_stats`: distinct lexemes across every chunk's `tsv`. */
  terms: number;
  /** Chunks counted: the denominator of a document frequency. */
  chunkCount: number;
  ms: number;
}

/**
 * Rebuilds `term_stats` and `corpus_stats` from `chunks.tsv`, in one transaction: a query running
 * meanwhile sees the old statistics or the new ones, never an empty table or a count that doesn't
 * match the words.
 *
 * `ts_stat`'s `ndoc` counts the chunks that contain a lexeme (heading or text, any weight), which
 * is exactly the document frequency the `MAX_DF` rule needs. The lexemes are the stemmed forms
 * `to_tsquery('english', …)` produces, so a query term is looked up after the same stemming.
 */
export async function rebuildTermStats(sql: Sql): Promise<TermStatsResult> {
  const started = Date.now();
  const result = await sql.begin(async (tx) => {
    const t = tx as unknown as Sql;
    // DELETE, not TRUNCATE: TRUNCATE takes an ACCESS EXCLUSIVE lock, which would block every
    // search reading term_stats for the length of the rebuild.
    await t`delete from term_stats`;
    const inserted = await t`
      insert into term_stats (word, ndoc)
      select word, ndoc from ts_stat('select tsv from chunks')`;
    const [row] = await t<{ n: number }[]>`
      update corpus_stats set chunk_count = (select count(*) from chunks), updated_at = now()
      where id = 1
      returning chunk_count as n`;
    if (!row) throw new Error("corpus_stats has no row (migration 0000 seeds it)");
    return { terms: inserted.count, chunkCount: row.n };
  });
  return { ...result, ms: Date.now() - started };
}
