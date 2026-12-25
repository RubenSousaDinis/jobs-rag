// The crawl's reads and writes, in plain SQL. PR 3; lesson 01.
//
// Nothing here decides anything: decide.ts does. These functions carry a plan out, and the writes
// for one board happen in one transaction (`writeBoard`), so a board is either fully updated or
// left as it was. Deletes are never part of a board's transaction: they are collected over the
// whole run and applied once, after the 20% guard (`applyDeletions`, spec §5.5). Takedowns of
// `blocked` boards are the exception: applied first, on their own guard (`applyTakedowns`).

import type { Sql, TransactionSql } from "postgres";
import type { NormalisedJob } from "../normalise/job";
import type { ExistingChunk, JobPlan } from "../rag/plan";
import { CATCH_UP_AFTER_MS, type CrawlState, type LastRun } from "../schedule/daily";
import type { CompanyState, CompanyStatus, CompanyWrite, StoredJob } from "./decide";

type Tx = TransactionSql<Record<string, unknown>>;
/** Either the pool or a transaction: reads work on both. */
type Queryable = Sql | Tx;

// postgres.js types a transaction's tagged template loosely; this keeps call sites typed.
const q = (s: Queryable) => s as Sql;

// ---------------------------------------------------------------------------------------------
// Reads
// ---------------------------------------------------------------------------------------------

interface CompanyRow {
  slug: string;
  status: CompanyStatus;
  name: string | null;
  etag: string | null;
  consecutive_failures: number;
  page_404_streak: number;
}

const toCompany = (r: CompanyRow): CompanyState => ({
  slug: r.slug,
  status: r.status,
  name: r.name,
  etag: r.etag,
  consecutiveFailures: r.consecutive_failures,
  page404Streak: r.page_404_streak,
});

/**
 * Boards to fetch: every company that is not `blocked` (or only `slugs`, when given), ordered by
 * md5(slug). That order is a fixed, roughly random shuffle: `--limit 200` picks the same 200 boards
 * on every run, and they are not the alphabetical head, so sizes measured on them extrapolate.
 */
export async function loadCompaniesToFetch(
  sql: Sql,
  opts: { slugs?: readonly string[] | null; limit?: number | null } = {},
): Promise<CompanyState[]> {
  const slugs = opts.slugs ?? null;
  const rows = await sql<CompanyRow[]>`
    select slug, status, name, etag, consecutive_failures, page_404_streak
    from companies
    where status <> 'blocked'
      and (${slugs}::text[] is null or slug = any(${slugs}::text[]))
    order by md5(slug), slug
    limit ${opts.limit ?? null}`;
  return rows.map(toCompany);
}

/** Every company row for these slugs, any status. */
export async function loadCompanies(sql: Sql, slugs: readonly string[]): Promise<CompanyState[]> {
  const rows = await sql<CompanyRow[]>`
    select slug, status, name, etag, consecutive_failures, page_404_streak from companies where slug = any(${slugs}::text[])`;
  return rows.map(toCompany);
}

/** `blocked` boards that still have jobs: the takedown path (spec §5.6). */
export async function loadBlockedWithJobs(sql: Sql, slugs: readonly string[] | null = null): Promise<string[]> {
  const rows = await sql<{ slug: string }[]>`
    select c.slug from companies c
    where c.status = 'blocked'
      and (${slugs}::text[] is null or c.slug = any(${slugs}::text[]))
      and exists (select 1 from jobs j where j.company_slug = c.slug)
    order by c.slug`;
  return rows.map((r) => r.slug);
}

export async function countJobs(sql: Sql): Promise<number> {
  const [row] = await sql<{ n: number }[]>`select count(*)::int as n from jobs`;
  return row?.n ?? 0;
}

/** Stored jobs per board, counted from `jobs`. Boards with none are absent. */
export async function loadJobCounts(sql: Sql, slugs: readonly string[]): Promise<Map<string, number>> {
  const rows = await sql<{ slug: string; n: number }[]>`
    select company_slug as slug, count(*)::int as n from jobs
    where company_slug = any(${slugs}::text[]) group by company_slug`;
  return new Map(rows.map((r) => [r.slug, r.n]));
}

export async function loadStoredJobs(sql: Sql, slug: string): Promise<StoredJob[]> {
  const rows = await sql<{ id: string; content_hash: string }[]>`
    select id, content_hash from jobs where company_slug = ${slug}`;
  return rows.map((r) => ({ id: r.id, contentHash: r.content_hash }));
}

export async function loadJobIds(sql: Sql, slug: string): Promise<string[]> {
  const rows = await sql<{ id: string }[]>`select id from jobs where company_slug = ${slug} order by id`;
  return rows.map((r) => r.id);
}

export async function loadExistingChunks(sql: Sql, jobIds: readonly string[]): Promise<Map<string, ExistingChunk[]>> {
  const out = new Map<string, ExistingChunk[]>();
  if (jobIds.length === 0) return out;
  const rows = await sql<{ id: number; job_id: string; hash: string; model: string; position: number }[]>`
    select id::int as id, job_id, hash, model, position from chunks where job_id = any(${jobIds}::uuid[])`;
  for (const r of rows) {
    const list = out.get(r.job_id) ?? [];
    list.push({ id: r.id, hash: r.hash, model: r.model, position: r.position });
    out.set(r.job_id, list);
  }
  return out;
}

/** The hashes among `hashes` that already have a vector for `model` (the `(hash, model)` index). */
export async function loadEmbeddedHashes(sql: Sql, hashes: readonly string[], model: string): Promise<Set<string>> {
  if (hashes.length === 0) return new Set();
  const rows = await sql<{ hash: string }[]>`
    select distinct hash from chunks
    where hash = any(${hashes}::text[]) and model = ${model} and embedding is not null`;
  return new Set(rows.map((r) => r.hash));
}

// ---------------------------------------------------------------------------------------------
// One board, one transaction
// ---------------------------------------------------------------------------------------------

export interface BoardWrite {
  slug: string;
  /** Used only when the company row doesn't exist yet (fixture runs): `seed`. */
  source: "openroles" | "seed";
  company: CompanyWrite;
  inserts: readonly NormalisedJob[];
  changed: readonly NormalisedJob[];
  unchangedIds: readonly string[];
  chunkPlans: readonly { job: NormalisedJob; plan: JobPlan }[];
  /** Fresh vectors from the embedder, by chunk hash. */
  vectors: ReadonlyMap<string, number[]>;
  model: string;
}

export interface BoardWriteResult {
  chunksInserted: number;
  /** Inserted with no vector: no embedder ran and no stored vector could be reused. */
  chunksPending: number;
}

// Timestamps go to Postgres as ISO strings: `connect()` wraps postgres.js in drizzle, which
// replaces its timestamp serialisers, and a JS Date parameter then fails to encode.
const iso = (d: Date | null) => (d ? d.toISOString() : null);

function jobRecord(row: NormalisedJob["row"]) {
  return {
    id: row.id,
    company_slug: row.companySlug,
    title: row.title,
    department: row.department,
    team: row.team,
    function: row.function,
    seniority: row.seniority,
    employment_type: row.employmentType,
    location: row.location,
    countries: row.countries,
    regions: row.regions,
    workplace: row.workplace,
    salary_min_eur: row.salaryMinEur,
    salary_max_eur: row.salaryMaxEur,
    comp_summary: row.compSummary,
    published_at: iso(row.publishedAt),
    job_url: row.jobUrl,
    apply_url: row.applyUrl,
    content_hash: row.contentHash,
    dedupe_key: row.dedupeKey,
    lang: row.lang,
  };
}

const JOB_COLUMNS = Object.keys(jobRecord({} as NormalisedJob["row"])) as (keyof ReturnType<typeof jobRecord>)[];
const JOB_UPDATE_COLUMNS = JOB_COLUMNS.filter((c) => c !== "id");

const vectorLiteral = (v: number[]) => `[${v.join(",")}]`;


async function upsertCompany(tx: Tx, slug: string, source: string, c: CompanyWrite): Promise<void> {
  // `where status <> 'blocked'`: a takedown that lands mid-run is never undone by the crawl.
  await q(tx)`
    insert into companies (slug, source, name, etag, status, consecutive_failures, last_crawled_at, last_ok_at)
    values (${slug}, ${source}, ${c.name}, ${c.etag}, ${c.status}, ${c.consecutiveFailures}, now(),
            case when ${c.ok}::boolean then now() end)
    on conflict (slug) do update set
      name = coalesce(excluded.name, companies.name),
      etag = excluded.etag,
      status = excluded.status,
      consecutive_failures = excluded.consecutive_failures,
      last_crawled_at = excluded.last_crawled_at,
      last_ok_at = coalesce(excluded.last_ok_at, companies.last_ok_at)
    where companies.status <> 'blocked'`;
}

async function refreshJobCount(tx: Queryable, slugs: readonly string[]): Promise<void> {
  if (slugs.length === 0) return;
  await q(tx)`
    update companies c set job_count = (select count(*) from jobs j where j.company_slug = c.slug)
    where c.slug = any(${slugs}::text[])`;
}

/**
 * A job's chunk inserts and moves. Its deletes are split around them:
 * - rows from another model go first: (job_id, hash) is unique and a model change re-inserts the
 *   same hash, and their vectors can't be reused anyway;
 * - rows edited away go last, in `deleteEditedAway`, after every job of the board has inserted,
 *   because one of them may hold the only stored copy of a vector another job is about to reuse.
 */
async function writeChunks(tx: Tx, job: NormalisedJob, plan: JobPlan, w: BoardWrite): Promise<BoardWriteResult> {
  const sql = q(tx);
  const { row } = job;
  if (plan.toDelete.length > 0) {
    await sql`delete from chunks where id = any(${plan.toDelete}::bigint[]) and model <> ${w.model}`;
  }
  for (const m of plan.toMove) await sql`update chunks set position = ${m.position} where id = ${m.id}`;

  let chunksPending = 0;
  for (const c of plan.toInsert) {
    const fresh = w.vectors.get(c.hash);
    // A fresh vector if the embedder made one, else a copy of one already stored for the same
    // (hash, model): identical text never pays twice (spec §6). Else null: pending, for the backfill.
    const [inserted] = await sql<{ pending: boolean }[]>`
      insert into chunks (job_id, position, heading, text, hash, model, embedding,
                          function, seniority, workplace, countries, regions, salary_max_eur, published_at,
                          employment_type)
      values (${row.id}, ${c.position}, ${c.heading}, ${c.text}, ${c.hash}, ${w.model},
              coalesce(${fresh ? vectorLiteral(fresh) : null}::halfvec,
                       (select s.embedding from chunks s
                        where s.hash = ${c.hash} and s.model = ${w.model} and s.embedding is not null
                        limit 1)),
              ${row.function}, ${row.seniority}, ${row.workplace}, ${row.countries}::text[], ${row.regions}::text[],
              ${row.salaryMaxEur}, ${iso(row.publishedAt)}::timestamptz, ${row.employmentType})
      returning embedding is null as pending`;
    if (inserted?.pending) chunksPending++;
  }

  // Metadata that changed without touching any chunk text (a published date, a re-derived
  // function) still has to reach the denormalised filter columns. Rows already equal are skipped,
  // so an unchanged job writes nothing.
  await sql`
    update chunks set
      function = ${row.function}, seniority = ${row.seniority}, workplace = ${row.workplace},
      countries = ${row.countries}::text[], regions = ${row.regions}::text[],
      salary_max_eur = ${row.salaryMaxEur}, published_at = ${iso(row.publishedAt)}::timestamptz,
      employment_type = ${row.employmentType}
    where job_id = ${row.id}
      and (function, seniority, workplace, countries, regions, salary_max_eur, published_at, employment_type)
          is distinct from
          (${row.function}::text, ${row.seniority}::text, ${row.workplace}::text, ${row.countries}::text[],
           ${row.regions}::text[], ${row.salaryMaxEur}::int, ${iso(row.publishedAt)}::timestamptz,
           ${row.employmentType}::text)`;

  return { chunksInserted: plan.toInsert.length, chunksPending };
}

async function deleteEditedAway(tx: Tx, plan: JobPlan): Promise<void> {
  if (plan.toDelete.length > 0) await q(tx)`delete from chunks where id = any(${plan.toDelete}::bigint[])`;
}

/** Everything a board's response changes, except deletes, in one transaction. */
export async function writeBoard(sql: Sql, w: BoardWrite): Promise<BoardWriteResult> {
  return sql.begin(async (tx) => {
    const t = q(tx);
    // The company row first: a new board's jobs need it (foreign key).
    await upsertCompany(tx, w.slug, w.source, w.company);

    for (const job of w.inserts) {
      await t`insert into jobs ${t(jobRecord(job.row), JOB_COLUMNS)}`;
    }
    for (const job of w.changed) {
      await t`update jobs set ${t(jobRecord(job.row), JOB_UPDATE_COLUMNS)}, last_seen_at = now() where id = ${job.row.id}`;
    }
    if (w.unchangedIds.length > 0) {
      await t`update jobs set last_seen_at = now() where id = any(${w.unchangedIds}::uuid[])`;
    }

    const total: BoardWriteResult = { chunksInserted: 0, chunksPending: 0 };
    for (const { job, plan } of w.chunkPlans) {
      const r = await writeChunks(tx, job, plan, w);
      total.chunksInserted += r.chunksInserted;
      total.chunksPending += r.chunksPending;
    }
    for (const { plan } of w.chunkPlans) await deleteEditedAway(tx, plan);

    await refreshJobCount(tx, [w.slug]);
    return total;
  }) as Promise<BoardWriteResult>;
}

/** A fetch that changed only the company row: `304`, `404`, or a skipped board. */
export async function writeCompanyOnly(sql: Sql, slug: string, source: "openroles" | "seed", c: CompanyWrite): Promise<void> {
  await sql.begin((tx) => upsertCompany(tx, slug, source, c));
}

// ---------------------------------------------------------------------------------------------
// Deletes: once per run, after the guard
// ---------------------------------------------------------------------------------------------

export interface DeferredEtag {
  slug: string;
  etag: string | null;
}

/**
 * Deletes the run's jobs (chunks cascade) and stores the ETags that were held back for them, in
 * one transaction: either both happen or neither does, so a failure here leaves every affected
 * board to be fetched in full again next run.
 *
 * `clearEtagSlugs`: dead boards whose jobs this deletes. Their ETag goes to null with the
 * deletion: if the board comes back with the same content, the server must answer `200`, not
 * `304`, or the board would stay live with zero stored jobs for good.
 */
export async function applyDeletions(
  sql: Sql,
  jobIds: readonly string[],
  deferredEtags: readonly DeferredEtag[],
  clearEtagSlugs: readonly string[],
  slugs: readonly string[],
): Promise<number> {
  return sql.begin(async (tx) => {
    const t = q(tx);
    let deleted = 0;
    if (jobIds.length > 0) {
      const rows = await t`delete from jobs where id = any(${jobIds}::uuid[]) returning id`;
      deleted = rows.length;
    }
    for (const d of deferredEtags) {
      await t`update companies set etag = ${d.etag} where slug = ${d.slug} and status <> 'blocked'`;
    }
    if (clearEtagSlugs.length > 0) {
      await t`update companies set etag = null where slug = any(${clearEtagSlugs}::text[])`;
    }
    await refreshJobCount(tx, slugs);
    return deleted;
  }) as Promise<number>;
}

/**
 * The takedown path (spec §5.6): every job of these `blocked` boards, deleted in one transaction
 * at the start of the run, with each board's ETag cleared, so a board that is unblocked later is
 * fetched in full instead of answering `304` with nothing stored.
 */
export async function applyTakedowns(sql: Sql, slugs: readonly string[]): Promise<number> {
  if (slugs.length === 0) return 0;
  return sql.begin(async (tx) => {
    const t = q(tx);
    const rows = await t`delete from jobs where company_slug = any(${slugs}::text[]) returning id`;
    await t`update companies set etag = null where slug = any(${slugs}::text[])`;
    await refreshJobCount(tx, slugs);
    return rows.length;
  }) as Promise<number>;
}

/**
 * What the run's page checks change (PR 11f, `decidePages`), in one transaction: the streaks that
 * moved, and for boards whose page stayed 404, their jobs deleted together with their ETag. A
 * cleared ETag makes the board answer `200` in full when its page returns, not `304` over nothing.
 */
export async function applyPageChecks(
  sql: Sql,
  streaks: readonly { slug: string; streak: number }[],
  removeSlugs: readonly string[],
): Promise<number> {
  if (streaks.length === 0 && removeSlugs.length === 0) return 0;
  return sql.begin(async (tx) => {
    const t = q(tx);
    await t`
      update companies c set page_404_streak = s.streak
      from unnest(${streaks.map((s) => s.slug)}::text[], ${streaks.map((s) => s.streak)}::int[]) as s(slug, streak)
      where c.slug = s.slug`;
    if (removeSlugs.length === 0) return 0;
    const rows = await t`delete from jobs where company_slug = any(${removeSlugs}::text[]) returning id`;
    await t`update companies set etag = null where slug = any(${removeSlugs}::text[])`;
    await refreshJobCount(tx, removeSlugs);
    return rows.length;
  }) as Promise<number>;
}

// ---------------------------------------------------------------------------------------------
// crawl_runs
// ---------------------------------------------------------------------------------------------

export interface RunCounters {
  tenants: number;
  ok: number;
  notModified: number;
  failed: number;
  jobsAdded: number;
  jobsUpdated: number;
  jobsDeleted: number;
  chunksEmbedded: number;
  embedTokens: number;
}

/** How the error of a run marked by markInterruptedRuns starts; readCrawlState knows it by this. */
const INTERRUPTED = "interrupted:";

/**
 * Runs still `running` when the lock is free were killed (no `finally` ran): mark them `failed`,
 * so the table never shows a crawl in progress that isn't. Call only while holding the lock.
 */
export async function markInterruptedRuns(sql: Sql): Promise<number> {
  const rows = await sql`
    update crawl_runs set status = 'failed', finished_at = now(),
           error = coalesce(error, ${`${INTERRUPTED} the process ended before the run finished`}::text)
    where status = 'running'
    returning id`;
  return rows.length;
}

export type RunKind = "crawl" | "embed";

/**
 * A row's kind, in SQL. Rows written before PR 11a have `kind` null; on those an embed run is the
 * one that fetched no boards (`tenants = 0`), the convention backfill.ts kept until then.
 */
export const RUN_KIND_SQL = `coalesce(kind, case when tenants = 0 then 'embed' else 'crawl' end)`;

/**
 * An `ok` crawl of fewer than half of the boards that aren't blocked (`pnpm crawl --boards`,
 * `--limit`), in SQL. It says nothing about the rest, so it is neither the day's crawl nor a sign that
 * crawls work: the schedule and health leave it out (PR 11h). Only `ok` rows: a run cut short, or
 * failed early, never stored how many boards it asked.
 */
export const PARTIAL_OK_SQL = `(status = 'ok' and tenants * 2 < (select count(*) from companies where status <> 'blocked'))`;

export async function startRun(sql: Sql, kind: RunKind): Promise<number> {
  const [row] = await sql<{ id: number }[]>`insert into crawl_runs (kind) values (${kind}) returning id::int as id`;
  if (!row) throw new Error("crawl_runs insert returned no row");
  return row.id;
}

/**
 * Tokens Voyage charged, added to the run's row as soon as the call returns (or fails), so a run
 * killed before its `finally` still leaves what it spent in `crawl_runs`. That sum is what the
 * token ceiling reads (PR 11a).
 */
export async function addRunTokens(sql: Sql, runId: number | null, chunks: number, tokens: number): Promise<void> {
  if (runId === null || (tokens === 0 && chunks === 0)) return;
  await sql`update crawl_runs set chunks_embedded = chunks_embedded + ${chunks}, embed_tokens = embed_tokens + ${tokens}
            where id = ${runId}`;
}

/**
 * Every Voyage token any run recorded in this database. A lower bound of what the account spent:
 * query embeddings (the search service, `pnpm search`, `pnpm eval`) and runs on other databases
 * are not in it.
 */
export async function sumRunTokens(sql: Sql): Promise<number> {
  const [row] = await sql<{ total: string }[]>`select coalesce(sum(embed_tokens), 0)::bigint::text as total from crawl_runs`;
  return Number(row?.total ?? 0);
}

export async function finishRun(
  sql: Sql,
  id: number,
  status: "ok" | "failed" | "aborted",
  c: RunCounters,
  error: string | null,
  ceilingReached = false,
): Promise<void> {
  // greatest(): the row already holds the tokens recorded call by call (addRunTokens); the final
  // counters must never lower it.
  await sql`
    update crawl_runs set
      finished_at = now(), status = ${status}, tenants = ${c.tenants}, ok = ${c.ok},
      not_modified = ${c.notModified}, failed = ${c.failed}, jobs_added = ${c.jobsAdded},
      jobs_updated = ${c.jobsUpdated}, jobs_deleted = ${c.jobsDeleted},
      chunks_embedded = greatest(chunks_embedded, ${c.chunksEmbedded}),
      embed_tokens = greatest(embed_tokens, ${c.embedTokens}),
      error = ${error}, ceiling_reached = ${ceilingReached}
    where id = ${id}`;
}

/** One crawl at a time: a session-level advisory lock, held on a reserved connection. */
export const CRAWL_LOCK_KEY = 0x6a6f6273; // "jobs"

export async function tryLock(sql: Sql): Promise<(() => Promise<void>) | null> {
  const conn = await sql.reserve();
  const [row] = await conn<{ locked: boolean }[]>`select pg_try_advisory_lock(${CRAWL_LOCK_KEY}) as locked`;
  if (!row?.locked) {
    conn.release();
    return null;
  }
  return async () => {
    await conn`select pg_advisory_unlock(${CRAWL_LOCK_KEY})`;
    conn.release();
  };
}

/**
 * Whether any session holds the crawl lock, in SQL, without trying to take it: health's question
 * (PR 11h). A one-argument advisory lock is in pg_locks as its key's two halves (`classid` high,
 * `objid` low) with `objsubid` 1.
 */
export const CRAWL_LOCK_HELD_SQL = `exists (
  select 1 from pg_locks where locktype = 'advisory' and granted and classid = 0 and objid = ${CRAWL_LOCK_KEY} and objsubid = 1
    and database = (select oid from pg_database where datname = current_database()))`;

/**
 * The last crawl, partial `ok` ones left out, and how many of any kind started in the schedule's
 * window (crawls only, not `pnpm embed`), for the daily crawl's schedule. PR 11h. It takes the crawl lock for the moment it reads: with the lock in
 * hand no run is alive, so a `running` row is dead for certain, and none can end `ok` between the
 * lock's answer and the row's. If another session holds it, the rows are read anyway, `lockHeld`.
 */
export async function readCrawlState(sql: Sql): Promise<CrawlState> {
  const unlock = await tryLock(sql);
  try {
    // Epoch milliseconds, not timestamps: no parsing of Postgres' text format, whatever the client's serialisers.
    const rows = await sql<{ status: LastRun["status"] | null; interrupted: boolean; started: number; finished: number | null; in_window: number }[]>`
      with crawls as (select * from crawl_runs where ${sql.unsafe(RUN_KIND_SQL)} = 'crawl')
      select status, (status = 'failed' and coalesce(starts_with(error, ${INTERRUPTED}), false)) as interrupted,
             (extract(epoch from started_at) * 1000)::float8 as started,
             (extract(epoch from finished_at) * 1000)::float8 as finished,
             counted.in_window
      from (select count(*)::int as in_window from crawls where started_at > now() - ${CATCH_UP_AFTER_MS / 1000} * interval '1 second') counted
      left join lateral (select * from crawls where not ${sql.unsafe(PARTIAL_OK_SQL)} order by id desc limit 1) last on true`;
    const counted = rows[0]!;
    const row = counted.status === null ? null : counted;
    return {
      lockHeld: unlock === null,
      last: row
        ? {
            status: row.status as LastRun["status"],
            interrupted: row.interrupted,
            startedAt: new Date(row.started),
            finishedAt: row.finished === null ? null : new Date(row.finished),
          }
        : null,
      startedInWindow: counted.in_window,
    };
  } finally {
    await unlock?.();
  }
}
