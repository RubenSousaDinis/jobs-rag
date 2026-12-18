// Reading the two search indexes into shared buffers when the service starts. PR 1d; issue #68.
//
// Why: the corpus database sits on spinning disks (~10 ms a random read). A vector search touches
// ~800-1,400 index pages, so a cold one took 8-9 s, past the 4 s deadline, and warming by searches
// alone meant ~74k random reads (~12 min) of failed searches after every restart. pg_prewarm reads
// an index sequentially instead: hundreds of MB in seconds. `pg_prewarm.autoprewarm` (compose.yaml)
// restores the buffer list after a database restart; this covers a fresh volume, a service restart
// after eviction, and a database where autoprewarm is off.

import type { Sql } from "postgres";
import { CHUNKS_EMBEDDING_INDEX, CHUNKS_TSV_INDEX } from "../lib/db/schema";
import { errorKind } from "../lib/search/error-kind";

export const SEARCH_INDEXES = [CHUNKS_EMBEDDING_INDEX, CHUNKS_TSV_INDEX] as const;

export interface WarmedIndex {
  index: string;
  pages: number;
}

export type Prewarm = (sql: Sql) => Promise<WarmedIndex[]>;

/** Reads each search index into shared buffers; resolves with the pages read per index. */
export const prewarmSearchIndexes: Prewarm = (sql) =>
  sql.begin(async (tx) => {
    // The service's pool cancels statements after the request deadline (4 s); this one is meant
    // to run longer. `local`: the limit comes back when the transaction ends, before the
    // connection returns to the pool.
    await tx`set local statement_timeout = 0`;
    const rows = await tx<{ index: string; pages: string }[]>`
      select name as index, pg_prewarm(name::regclass) as pages
      from unnest(${[...SEARCH_INDEXES]}::text[]) with ordinality as t(name, n)
      order by n`;
    // pg_prewarm returns bigint, which postgres.js hands over as a string.
    return rows.map((r) => ({ index: r.index, pages: Number(r.pages) }));
  });

/**
 * Runs the warm-up and logs one line, with the pages read and the time, or the failure's kind
 * (never its message). Never rejects: a cold cache makes searches slow, not impossible.
 */
export async function warmOnBoot(
  sql: Sql,
  deps: { prewarm: Prewarm; log: (line: string) => void; now?: () => number },
): Promise<void> {
  const now = deps.now ?? (() => performance.now());
  const started = now();
  try {
    const warmed = await deps.prewarm(sql);
    const pages = warmed.reduce((sum, w) => sum + w.pages, 0);
    // 8 kB pages: Postgres' default block size, and the pgvector image's.
    const mb = ((pages * 8192) / 1_048_576).toFixed(1).replace(/\.0$/, "");
    const each = warmed.map((w) => `${w.index} ${w.pages}`).join(", ");
    deps.log(`prewarm: ${pages} pages (${mb} MB) in ${Math.round(now() - started)} ms: ${each}`);
  } catch (err) {
    deps.log(`prewarm failed: ${errorKind(err)}; searches read the indexes from disk until they are cached`);
  }
}
