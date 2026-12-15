// The frozen real snapshot: the pilot corpus copied once into schema `eval`, and the committed
// manifest that names what was copied. PR 6b; spec §10 and §20.4; lesson 06b.
//
// Why frozen: the live corpus changes every day (jobs close, new ones arrive), and a gold set that
// points at it decays under the labels. So the eval searches a copy that never changes.
//
// What is copied: `jobs` and `chunks` (vectors included) into `eval.jobs` and `eval.chunks`, which
// the migrations create with the production columns and indexes; and four side tables the search
// also reads, created here as `like public.<table> including all`:
//   - companies    the card's company name. Only the snapshot's boards: a board that leaves the
//                  live corpus must not take its jobs out of the eval;
//   - term_stats,  the word frequencies of the snapshot's own chunks, not the live corpus', or the
//     corpus_stats common-word rule would move under a frozen corpus;
//   - query_cache  the gold queries' vectors. Seeded once with a key, then every run is keyless, and
//                  nothing is ever written to the live cache.
// Why the side tables are not in a migration: they matter only to the eval, and a migration would
// add four empty tables to the production database (decision in the PR).
//
// The search reads them through `search_path = eval, public` (snapshotConnection): the production
// `search()` runs unchanged, with unqualified names resolving to the snapshot. `assertSnapshotReady`
// checks, by the server's own answer, that every table the search reads resolves to `eval` before
// the first query, so a missing table can never fall through to the live one.
//
// Writes: only to schema `eval`, every name qualified. The live tables are read inside one
// repeatable-read transaction (one consistent view while a crawl may be writing), never written; a
// test fingerprints them before and after.
//
// The manifest (eval/snapshot-manifest.json) is committed; the ads' text is not (spec §20.6). It
// holds per board its slug and per job its id and the first 16 hex characters of its content hash:
// enough to tell "still the same ad" from "edited" when rebuilding, at a quarter of the bytes.

import { readFile } from "node:fs/promises";
import path from "node:path";
import type { Sql } from "postgres";
import { z } from "zod";
import { connect, type DbHandle } from "../src/lib/db/client";

export const MANIFEST_FILE = path.join("eval", "snapshot-manifest.json");

/** Hex characters of the content hash kept in the manifest. */
export const HASH_CHARS = 16;

/** Ashby's public job page. A job's URL is this unless the manifest says otherwise. */
export const URL_PATTERN = "https://jobs.ashbyhq.com/{board}/{id}";

/** Tables the search reads that the snapshot creates beside eval.jobs and eval.chunks. */
export const SIDE_TABLES = ["companies", "term_stats", "corpus_stats", "query_cache"] as const;
/** Every table `search()` reads: each must resolve to schema `eval` on a snapshot connection. */
export const SEARCH_TABLES = ["jobs", "chunks", ...SIDE_TABLES] as const;

/** The search_path a snapshot connection sends. */
export const SNAPSHOT_SEARCH_PATH = "eval, public";

// ---------------------------------------------------------------------------------------------
// The manifest
// ---------------------------------------------------------------------------------------------

/** One job: id, hash prefix, and its URL only when it is not the pattern's. */
export type ManifestJob = [id: string, hash: string] | [id: string, hash: string, url: string];

export interface ManifestBoard {
  slug: string;
  /** The board name as Ashby's URLs spell it, when it is not the slug (case differs: "Aven"). */
  board?: string;
  jobs: ManifestJob[];
}

export interface Manifest {
  version: 1;
  /** YYYY-MM-DD (UTC), the day the snapshot was frozen. */
  capturedOn: string;
  counts: { boards: number; jobs: number; chunks: number; chunksWithVector: number };
  hashChars: number;
  urlPattern: string;
  boards: ManifestBoard[];
}

const uuid = z.string().regex(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/);
const hex = z.string().regex(/^[0-9a-f]+$/);
const manifestSchema = z.object({
  version: z.literal(1),
  capturedOn: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  counts: z.object({ boards: z.number().int().min(0), jobs: z.number().int().min(0), chunks: z.number().int().min(0), chunksWithVector: z.number().int().min(0) }),
  hashChars: z.number().int().min(8).max(64),
  urlPattern: z.string(),
  boards: z.array(
    z.object({
      slug: z.string().min(1),
      board: z.string().min(1).optional(),
      jobs: z.array(z.union([z.tuple([uuid, hex]), z.tuple([uuid, hex, z.string().url()])])),
    }),
  ),
});

/** The URL a manifest job stands for. */
export function manifestJobUrl(m: Pick<Manifest, "urlPattern">, b: ManifestBoard, j: ManifestJob): string {
  return j[2] ?? m.urlPattern.replace("{board}", b.board ?? b.slug).replace("{id}", j[0]);
}

export interface SnapshotJobRow {
  id: string;
  company_slug: string;
  job_url: string;
  content_hash: string;
}

/**
 * The manifest for the frozen jobs. Pure. A board's spelling in URLs is taken from its first job
 * when every job agrees with the pattern under it; a job whose URL fits neither keeps its URL.
 * Boards and jobs are sorted, so the same snapshot always gives the same file.
 */
export function buildManifest(rows: readonly SnapshotJobRow[], capturedOn: string, chunks: { total: number; withVector: number }): Manifest {
  const bySlug = new Map<string, SnapshotJobRow[]>();
  for (const r of rows) bySlug.set(r.company_slug, [...(bySlug.get(r.company_slug) ?? []), r]);
  const boards: ManifestBoard[] = [...bySlug.keys()].sort().map((slug) => {
    const jobs = bySlug.get(slug)!.sort((a, b) => a.id.localeCompare(b.id));
    const spelled = /^https:\/\/jobs\.ashbyhq\.com\/([^/]+)\//.exec(jobs[0]!.job_url)?.[1];
    const board = spelled && spelled !== slug && spelled.toLowerCase() === slug.toLowerCase() ? spelled : undefined;
    const b: ManifestBoard = { slug, ...(board ? { board } : {}), jobs: [] };
    b.jobs = jobs.map((r): ManifestJob => {
      const short = r.content_hash.slice(0, HASH_CHARS);
      const plain: ManifestJob = [r.id, short];
      return manifestJobUrl({ urlPattern: URL_PATTERN }, b, plain) === r.job_url ? plain : [r.id, short, r.job_url];
    });
    return b;
  });
  return {
    version: 1,
    capturedOn,
    counts: { boards: boards.length, jobs: rows.length, chunks: chunks.total, chunksWithVector: chunks.withVector },
    hashChars: HASH_CHARS,
    urlPattern: URL_PATTERN,
    boards,
  };
}

/** The manifest as committed: one job per line, so a diff shows jobs, not one giant line. */
export function encodeManifest(m: Manifest): string {
  const boards = m.boards.map((b) => {
    const head = `    {"slug": ${JSON.stringify(b.slug)}${b.board ? `, "board": ${JSON.stringify(b.board)}` : ""}, "jobs": [`;
    return `${head}\n${b.jobs.map((j) => `      ${JSON.stringify(j)}`).join(",\n")}\n    ]}`;
  });
  return (
    `{\n  "version": ${m.version},\n  "capturedOn": ${JSON.stringify(m.capturedOn)},\n  "counts": ${JSON.stringify(m.counts)},\n` +
    `  "hashChars": ${m.hashChars},\n  "urlPattern": ${JSON.stringify(m.urlPattern)},\n  "boards": [\n${boards.join(",\n")}\n  ]\n}\n`
  );
}

/** Parses and checks a manifest's text. Throws naming the first problem. */
export function parseManifest(text: string): Manifest {
  const parsed = manifestSchema.safeParse(JSON.parse(text));
  if (!parsed.success) throw new Error(`snapshot manifest is malformed: ${parsed.error.issues[0]?.path.join(".")}: ${parsed.error.issues[0]?.message}`);
  const m = parsed.data as Manifest;
  const jobs = m.boards.reduce((n, b) => n + b.jobs.length, 0);
  if (jobs !== m.counts.jobs) throw new Error(`snapshot manifest lists ${jobs} jobs but counts.jobs is ${m.counts.jobs}`);
  return m;
}

export async function readManifest(file = MANIFEST_FILE): Promise<Manifest | null> {
  try {
    return parseManifest(await readFile(file, "utf8"));
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code === "ENOENT") return null;
    throw err;
  }
}

// ---------------------------------------------------------------------------------------------
// Freezing
// ---------------------------------------------------------------------------------------------

/** The snapshot is already there: freezing again would move the corpus under the labels. */
export class SnapshotExistsError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "SnapshotExistsError";
  }
}

export interface FreezeResult {
  jobs: number;
  chunks: number;
  chunksWithVector: number;
  boards: number;
  terms: number;
  /** --from-manifest only: manifest jobs whose ad changed (hash differs) or that are gone. */
  changed: number;
  gone: number;
  manifest: Manifest;
}

/** Column names of a table, generated columns left out (Postgres computes `tsv`). */
async function insertableColumns(tx: Sql, schema: string, table: string): Promise<string[]> {
  const rows = await tx<{ column_name: string }[]>`
    select column_name from information_schema.columns
    where table_schema = ${schema} and table_name = ${table} and is_generated = 'NEVER'
    order by ordinal_position`;
  const cols = rows.map((r) => r.column_name);
  if (cols.length === 0) throw new Error(`${schema}.${table} does not exist: run pnpm db:migrate`);
  for (const c of cols) if (!/^[a-z_][a-z0-9_]*$/.test(c)) throw new Error(`unexpected column name ${JSON.stringify(c)}`);
  return cols;
}

/** How many jobs and chunks schema `eval` holds. */
export async function evalCounts(sql: Sql): Promise<{ jobs: number; chunks: number }> {
  const [row] = await sql<{ jobs: number; chunks: number }[]>`
    select (select count(*)::int from eval.jobs) as jobs, (select count(*)::int from eval.chunks) as chunks`;
  return row!;
}

/**
 * Copies the live corpus (or, with `only`, the manifest's jobs whose ad is unchanged) into schema
 * `eval`, in one transaction: all of it or none. Refuses (SnapshotExistsError) when eval.jobs or
 * eval.chunks already hold a row. Never writes outside schema `eval`.
 */
export async function freezeSnapshot(sql: Sql, options: { capturedOn: string; only?: Manifest }): Promise<FreezeResult> {
  return (await sql.begin("isolation level repeatable read", async (txAny) => {
    const tx = txAny as unknown as Sql;
    // Exclusive on the eval tables only: two freezes at once would both see them empty.
    await tx`lock table eval.jobs, eval.chunks in exclusive mode`;
    const before = await evalCounts(tx);
    if (before.jobs > 0 || before.chunks > 0) {
      throw new SnapshotExistsError(`schema eval already holds a snapshot (${before.jobs} jobs, ${before.chunks} chunks): refusing to overwrite it`);
    }
    for (const t of SIDE_TABLES) await tx.unsafe(`create table if not exists eval.${t} (like public.${t} including all)`);
    // query_cache is kept: it holds the gold queries' vectors, which do not depend on the corpus.
    await tx`delete from eval.companies`;
    await tx`delete from eval.term_stats`;
    await tx`delete from eval.corpus_stats`;

    const jobCols = (await insertableColumns(tx, "eval", "jobs")).join(", ");
    let changed = 0;
    let gone = 0;
    if (options.only) {
      const ids = options.only.boards.flatMap((b) => b.jobs.map((j) => j[0]));
      const hashes = options.only.boards.flatMap((b) => b.jobs.map((j) => j[1]));
      const [row] = await tx<{ same: number; edited: number }[]>`
        select count(*) filter (where left(j.content_hash, length(m.h)) = m.h)::int as same,
               count(*) filter (where left(j.content_hash, length(m.h)) <> m.h)::int as edited
        from unnest(${ids}::uuid[], ${hashes}::text[]) as m(id, h) join public.jobs j on j.id = m.id`;
      changed = row!.edited;
      gone = ids.length - row!.same - row!.edited;
      await tx.unsafe(
        `insert into eval.jobs (${jobCols})
         select ${jobCols.split(", ").map((c) => `j.${c}`).join(", ")}
         from unnest($1::uuid[], $2::text[]) as m(id, h) join public.jobs j on j.id = m.id and left(j.content_hash, length(m.h)) = m.h`,
        [ids, hashes] as never,
      );
    } else {
      await tx.unsafe(`insert into eval.jobs (${jobCols}) select ${jobCols} from public.jobs`);
    }
    const chunkCols = (await insertableColumns(tx, "eval", "chunks")).join(", ");
    await tx.unsafe(
      `insert into eval.chunks (${chunkCols})
       select ${chunkCols.split(", ").map((c) => `c.${c}`).join(", ")} from public.chunks c join eval.jobs j on j.id = c.job_id`,
    );
    await tx`select setval(pg_get_serial_sequence('eval.chunks', 'id'), coalesce((select max(id) from eval.chunks), 0) + 1, false)`;
    await tx`insert into eval.companies select * from public.companies where slug in (select distinct company_slug from eval.jobs)`;
    // rebuildTermStats (src/lib/rag/term-stats.ts), on eval's tables by name.
    const terms = await tx`insert into eval.term_stats (word, ndoc) select word, ndoc from ts_stat('select tsv from eval.chunks')`;
    await tx`insert into eval.corpus_stats (id, chunk_count) values (1, (select count(*) from eval.chunks))`;

    const rows = await tx<SnapshotJobRow[]>`select id, company_slug, job_url, content_hash from eval.jobs`;
    const [c] = await tx<{ total: number; with_vector: number }[]>`
      select count(*)::int as total, count(embedding)::int as with_vector from eval.chunks`;
    const manifest = buildManifest(rows, options.capturedOn, { total: c!.total, withVector: c!.with_vector });
    return {
      jobs: rows.length,
      chunks: c!.total,
      chunksWithVector: c!.with_vector,
      boards: manifest.counts.boards,
      terms: terms.count,
      changed,
      gone,
      manifest,
    };
  })) as FreezeResult;
}

// ---------------------------------------------------------------------------------------------
// Reading the snapshot
// ---------------------------------------------------------------------------------------------

/** A connection whose unqualified table names are the snapshot's. Check it with assertSnapshotReady. */
export function snapshotConnection(url: string, max = 4): DbHandle {
  return connect(url, { max, searchPath: SNAPSHOT_SEARCH_PATH, applicationName: "jobs-rag eval snapshot" });
}

/**
 * Throws unless every table the search reads resolves to schema `eval` on this connection and the
 * snapshot holds jobs. Without it, a missing eval.query_cache would send the cache's writes to the
 * live table, and a missing eval.term_stats would score words by the live corpus.
 */
export async function assertSnapshotReady(sql: Sql): Promise<{ jobs: number; chunks: number; chunksWithVector: number }> {
  const rows = await sql<{ t: string; schema: string | null }[]>`
    select t, (select n.nspname from pg_class c join pg_namespace n on n.oid = c.relnamespace where c.oid = to_regclass(t)) as schema
    from unnest(${[...SEARCH_TABLES]}::text[]) as t`;
  const wrong = rows.filter((r) => r.schema !== "eval");
  if (wrong.length) {
    throw new Error(
      `not a snapshot connection: ${wrong.map((r) => `${r.t} → ${r.schema ?? "missing"}`).join(", ")} (run pnpm eval:snapshot first; the connection needs search_path "${SNAPSHOT_SEARCH_PATH}")`,
    );
  }
  const [c] = await sql<{ jobs: number; chunks: number; with_vector: number }[]>`
    select (select count(*)::int from eval.jobs) as jobs, count(*)::int as chunks, count(embedding)::int as with_vector from eval.chunks`;
  if (!c || c.jobs === 0) throw new Error("schema eval holds no snapshot: run pnpm eval:snapshot first");
  return { jobs: c.jobs, chunks: c.chunks, chunksWithVector: c.with_vector };
}
