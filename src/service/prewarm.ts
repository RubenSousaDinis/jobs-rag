// Reading everything a search touches into memory. PR 1d, widened in PR 1e; issue #68. When it runs
// (at boot, then on an interval) is keep-warm.ts, PR 1h.
//
// Why: the corpus database sits on spinning disks (~10 ms a random read). PR 1d warmed the two
// search indexes; the stage log (PR 5i) then showed every other stage cold-read bound too: terms,
// count, candidates, text and details took 0.2-3 s on a first search and 2-54 ms on a repeat.
// pg_prewarm reads a relation sequentially instead: hundreds of MB in seconds.
//
// What: every relation of the tables a search reads (their heaps and every index on them, found
// in the catalog so a new index is covered), into shared buffers, in priority order and only as
// far as shared_buffers holds them. Then, best-effort, the chunk text's TOAST relation into the
// OS page cache ('read' mode): `details` reads it, and it won't fit in buffers next to the rest.
// `pg_prewarm.autoprewarm` (compose.yaml) restores the buffer list after a database restart; this
// covers a fresh volume, a service restart after eviction, and a database where autoprewarm is off.

import type { Sql } from "postgres";
import { CHUNKS_EMBEDDING_INDEX, CHUNKS_TSV_INDEX } from "../lib/db/schema";
import { errorKind } from "../lib/search/error-kind";

/** The tables a search reads (src/lib/rag/search.ts); their indexes come from the catalog. */
export const SEARCH_TABLES = ["chunks", "jobs", "term_stats", "corpus_stats"] as const;

export interface CatalogRelation {
  /** As regclass prints it: the bare name in the search path, schema-qualified otherwise. */
  name: string;
  /** The table it belongs to (itself, for a heap). */
  table: string;
  isIndex: boolean;
  pages: number;
}

/**
 * Load order, lowest first. The HNSW and full-text indexes are read on every search and cost the
 * most when cold; jobs and the term statistics are small; the chunk heap is large and read only
 * for the candidates; the filter indexes last.
 */
export function tierOf(r: CatalogRelation): number {
  if (r.name === CHUNKS_EMBEDDING_INDEX) return 0;
  if (r.name === CHUNKS_TSV_INDEX) return 1;
  if (r.table === "jobs") return 2;
  if (r.table === "term_stats" || r.table === "corpus_stats") return 3;
  if (r.table === "chunks" && !r.isIndex) return 4;
  return 5;
}

export interface PrewarmPlan {
  load: CatalogRelation[];
  skipped: CatalogRelation[];
}

/**
 * Orders the relations by tier and takes them while the total stays within `budgetPages`. At the
 * first one past it, it and everything after are skipped, even a small one that would fit: a later
 * relation must not take buffers from an earlier, hotter one.
 */
export function planPrewarm(relations: readonly CatalogRelation[], budgetPages: number): PrewarmPlan {
  const ordered = [...relations].sort(
    (a, b) =>
      tierOf(a) - tierOf(b) ||
      a.table.localeCompare(b.table) ||
      Number(a.isIndex) - Number(b.isIndex) ||
      a.name.localeCompare(b.name),
  );
  let used = 0;
  const cut = ordered.findIndex((r) => (used += r.pages) > budgetPages);
  return cut === -1 ? { load: ordered, skipped: [] } : { load: ordered.slice(0, cut), skipped: ordered.slice(cut) };
}

export interface WarmedRelation {
  name: string;
  pages: number;
}

/** A relation read by this run. A slow one was on disk; a statement waiting on a lock is slow too. */
export interface TimedRelation extends WarmedRelation {
  ms: number;
}

export interface LoadedRelation extends TimedRelation {
  /**
   * Pages that were not in shared buffers, so Postgres had to ask the OS for them. Whether the OS
   * had them in its own cache or went to the disk is not visible from here: `ms` tells.
   */
  read: number;
}

export interface PrewarmResult {
  /** Read into shared buffers, in load order. */
  loaded: LoadedRelation[];
  /** Left out because shared_buffers could not hold them. */
  skipped: WarmedRelation[];
  budgetPages: number;
  /** The chunk text's TOAST relation, read into the OS page cache; null when chunks has none. */
  toast: (TimedRelation & { error?: undefined }) | { name: string; error: string } | null;
}

/** `signal` (PR 1h): the service is stopping; the statement running is cancelled in Postgres. */
export type Prewarm = (sql: Sql, signal?: AbortSignal) => Promise<PrewarmResult>;

/**
 * Runs `fn` in its own transaction with no statement timeout. The service's connections cancel
 * statements after the request deadline (4 s); a warm-up is meant to run longer. One transaction per
 * relation, so its lock is released as soon as it is read, not held for the whole warm-up.
 */
const untimed = <T>(sql: Sql, fn: (tx: Sql) => Promise<T>): Promise<T> =>
  sql.begin(async (tx) => {
    await tx`set local statement_timeout = 0`;
    return fn(tx as unknown as Sql);
  }) as Promise<T>;

/**
 * Blocks of a relation this session asked for and did not find in shared buffers, not yet reported
 * to the statistics views. Take the difference of two calls in one transaction: the counter is only
 * reset between transactions, and not after each one (at most once a second), so its value alone can
 * include an earlier run. Read here rather than in pg_statio_*, which lag and add up every session.
 */
async function blocksMissed(tx: Sql, name: string, signal?: AbortSignal): Promise<number> {
  const [row] = await tx<{ missed: number }[]>`
    select coalesce(pg_stat_get_xact_blocks_fetched(oid) - pg_stat_get_xact_blocks_hit(oid), 0)::int as missed
    from (select ${name}::regclass::oid as oid) r`.signal(signal);
  return row!.missed;
}

/**
 * Reads the search's relations into memory; `budgetPages` overrides shared_buffers (tests). Every
 * statement takes the signal, so a stopping service cancels the one running in Postgres.
 */
export function prewarmSearchRelations(options: { budgetPages?: number } = {}): Prewarm {
  return async (sql, signal) => {
    // Untimed too: pg_relation_size waits for any lock a concurrent reindex holds.
    const inventory = await untimed(sql, async (tx) => {
      const relations = await tx<CatalogRelation[]>`
        select c.oid::regclass::text as name, t.relname as table,
               c.relkind in ('i', 'I') as "isIndex",
               (pg_relation_size(c.oid) / current_setting('block_size')::int)::int as pages
        from pg_class t
        join pg_class c on c.oid = t.oid or c.oid in (select indexrelid from pg_index where indrelid = t.oid)
        where t.oid = any(array(select to_regclass(name) from unnest(${[...SEARCH_TABLES]}::text[]) as name))`.signal(signal);
      // pg_settings gives shared_buffers in blocks, the unit pg_prewarm counts in.
      const [settings] = await tx<{ buffers: number }[]>`
        select setting::int as buffers from pg_settings where name = 'shared_buffers'`.signal(signal);
      const [toast] = await tx<{ name: string }[]>`
        select reltoastrelid::regclass::text as name
        from pg_class where oid = to_regclass('chunks') and reltoastrelid <> 0`.signal(signal);
      return { relations, buffers: settings!.buffers, toast };
    });
    const { relations, buffers } = inventory;
    const budgetPages = options.budgetPages ?? buffers;
    const plan = planPrewarm(relations, budgetPages);

    const loaded: LoadedRelation[] = [];
    for (const r of plan.load) {
      loaded.push(
        await untimed(sql, async (tx) => {
          const before = await blocksMissed(tx, r.name, signal);
          const started = performance.now();
          const [row] = await tx<{ pages: string }[]>`select pg_prewarm(${r.name}::regclass, 'buffer') as pages`.signal(signal);
          const ms = Math.round(performance.now() - started);
          // pg_prewarm returns bigint, which postgres.js hands over as a string.
          return { name: r.name, pages: Number(row!.pages), ms, read: (await blocksMissed(tx, r.name, signal)) - before };
        }),
      );
    }

    // Best-effort: a failure here leaves the buffers warm and is reported, not thrown.
    let toast: PrewarmResult["toast"] = null;
    // regclass text round-trips: quoted and schema-qualified as needed (pg_toast.pg_toast_N).
    const t = inventory.toast;
    if (t) {
      try {
        // No count of cold pages here: 'read' mode goes past shared buffers and their counters, so
        // the milliseconds are the only sign of whether the OS still had them.
        toast = await untimed(sql, async (tx) => {
          const started = performance.now();
          const [row] = await tx<{ pages: string }[]>`select pg_prewarm(${t.name}::regclass, 'read') as pages`.signal(signal);
          return { name: t.name, pages: Number(row!.pages), ms: Math.round(performance.now() - started) };
        });
      } catch (err) {
        toast = { name: t.name, error: errorKind(err) };
      }
    }

    return { loaded, skipped: plan.skipped.map(({ name, pages }) => ({ name, pages })), budgetPages, toast };
  };
}

// 8 kB pages: Postgres' default block size, and the pgvector image's.
const mb = (pages: number) => ((pages * 8192) / 1_048_576).toFixed(1).replace(/\.0$/, "");

/**
 * The one summary line, and the diagnosis of what had gone cold (PR 1h): `<name> <pages>p <ms>ms`
 * per relation, plus `<n> read` when that many of its pages were not in shared buffers any more.
 */
export function prewarmSummary(r: PrewarmResult, ms: number): string {
  const sum = (of: (w: LoadedRelation) => number) => r.loaded.reduce((total, w) => total + of(w), 0);
  const pages = sum((w) => w.pages);
  const toast = !r.toast
    ? "no chunk text to read"
    : r.toast.error !== undefined
      ? `chunk text not read (${r.toast.error})`
      : `chunk text ${r.toast.pages} pages (${mb(r.toast.pages)} MB) into the OS cache in ${r.toast.ms} ms`;
  const skipped = r.skipped.length
    ? `skipped past ${r.budgetPages} buffers: ${r.skipped.map((s) => `${s.name} ${s.pages}p`).join(", ")}`
    : "skipped none";
  const each = r.loaded.map((w) => `${w.name} ${w.pages}p ${w.ms}ms${w.read ? ` ${w.read} read` : ""}`).join(", ");
  return `prewarm: ${pages} pages (${mb(pages)} MB) into shared buffers, ${sum((w) => w.read)} were not there, ${toast}, total ${ms} ms; ${skipped}; ${each}`;
}
