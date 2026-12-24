// Applies every migration to a brand-new, empty database and checks the result against spec §4.
// PR 1. Needs the Docker Postgres (`docker compose up -d db`) or CI's service container; it fails,
// rather than skips, when the database is unreachable, so a green run always means it ran.

import { randomBytes } from "node:crypto";
import postgres, { type Sql } from "postgres";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { EMBEDDING_DIMENSIONS, EMBEDDING_MODEL_LABEL, EMBEDDING_REQUEST_DIMENSIONS } from "../embedding-config";
import { resolveDatabaseUrl } from "./config";
import { runMigrations } from "./migrate";

const adminUrl = resolveDatabaseUrl(process.env);
const dbName = `jobsrag_test_${randomBytes(4).toString("hex")}`;
const testUrl = (() => {
  const u = new URL(adminUrl);
  u.pathname = `/${dbName}`;
  return u.toString();
})();

let admin: Sql;
let sql: Sql;

beforeAll(async () => {
  admin = postgres(adminUrl, { max: 1, onnotice: () => {} });
  await admin.unsafe(`create database ${dbName}`);
  await runMigrations(testUrl);
  sql = postgres(testUrl, { max: 1, onnotice: () => {} });
}, 60_000);

afterAll(async () => {
  await sql?.end({ timeout: 5 });
  if (admin) {
    await admin.unsafe(`drop database if exists ${dbName} with (force)`);
    await admin.end({ timeout: 5 });
  }
});

/** The first row of a result, failing the test with `what` when there is none. */
function first<T>(rows: readonly T[], what: string): T {
  const row = rows[0];
  if (row === undefined) throw new Error(`expected a row: ${what}`);
  return row;
}

/** Every table of spec §4, schema-qualified. */
const EXPECTED_TABLES = [
  "public.companies",
  "public.jobs",
  "public.chunks",
  "public.term_stats",
  "public.corpus_stats",
  "public.query_cache",
  "public.llm_usage",
  "public.rate_limits",
  "public.crawl_runs",
  "public.page_loads",
  "eval.jobs",
  "eval.chunks",
];

/** Every index of spec §4's "Indexes" list: [table, index name, fragment of its definition]. */
const EXPECTED_INDEXES: Array<[string, string, string]> = [
  ["chunks", "chunks_embedding_hnsw_idx", "USING hnsw (embedding halfvec_cosine_ops)"],
  ["chunks", "chunks_tsv_idx", "USING gin (tsv)"],
  ["chunks", "chunks_job_id_idx", "USING btree (job_id)"],
  ["chunks", "chunks_published_at_idx", "USING btree (published_at)"],
  ["chunks", "chunks_salary_max_eur_idx", "USING btree (salary_max_eur)"],
  ["chunks", "chunks_countries_idx", "USING gin (countries)"],
  ["chunks", "chunks_regions_idx", "USING gin (regions)"],
  ["chunks", "chunks_function_seniority_idx", "USING btree (function, seniority)"],
  ["chunks", "chunks_hash_model_idx", "USING btree (hash, model)"],
  ["chunks", "chunks_job_id_hash_key", "UNIQUE INDEX chunks_job_id_hash_key ON public.chunks USING btree (job_id, hash)"],
  ["jobs", "jobs_company_slug_idx", "USING btree (company_slug)"],
  ["jobs", "jobs_dedupe_key_idx", "USING btree (dedupe_key)"],
  ["jobs", "jobs_content_hash_idx", "USING btree (content_hash)"],
];

const JOB_ID = "00000000-0000-4000-8000-000000000001";

// Tests in this block run in order and share one database: the tsv test inserts the rows the
// cascade test then deletes.
describe("migration 0000_init on an empty database", () => {
  it("installs pgvector >= 0.8 (halfvec, hnsw.iterative_scan)", async () => {
    const row = first(
      await sql<{ extversion: string }[]>`select extversion from pg_extension where extname = 'vector'`,
      "vector extension",
    );
    const [major = 0, minor = 0] = row.extversion.split(".").map(Number);
    expect(major > 0 || minor >= 8, `pgvector ${row.extversion} < 0.8`).toBe(true);
  });

  it("runs on Postgres 17", async () => {
    const row = first(await sql<{ server_version_num: string }[]>`show server_version_num`, "version");
    expect(Math.floor(Number(row.server_version_num) / 10000)).toBe(17);
  });

  it("creates every table of spec §4", async () => {
    const rows = await sql<{ name: string }[]>`
      select table_schema || '.' || table_name as name
      from information_schema.tables
      where table_schema in ('public', 'eval') and table_type = 'BASE TABLE'`;
    const names = rows.map((r) => r.name);
    for (const table of EXPECTED_TABLES) expect(names).toContain(table);
  });

  it.each(["public", "eval"])("%s.chunks.embedding is halfvec(EMBEDDING_DIMENSIONS)", async (schema) => {
    const row = first(
      await sql<{ type: string }[]>`
        select format_type(a.atttypid, a.atttypmod) as type
        from pg_attribute a
        join pg_class c on c.oid = a.attrelid
        join pg_namespace n on n.oid = c.relnamespace
        where n.nspname = ${schema} and c.relname = 'chunks' and a.attname = 'embedding'`,
      `${schema}.chunks.embedding`,
    );
    expect(row.type).toBe(`halfvec(${EMBEDDING_DIMENSIONS})`);
  });

  it("query_cache.embedding holds Voyage's answer, EMBEDDING_REQUEST_DIMENSIONS (PR 1g)", async () => {
    const row = first(
      await sql<{ type: string }[]>`
        select format_type(atttypid, atttypmod) as type from pg_attribute
        where attrelid = 'public.query_cache'::regclass and attname = 'embedding'`,
      "query_cache.embedding",
    );
    expect(row.type).toBe(`halfvec(${EMBEDDING_REQUEST_DIMENSIONS})`);
  });

  it.each(EXPECTED_INDEXES)("%s has index %s", async (table, name, fragment) => {
    const row = first(
      await sql<{ indexdef: string }[]>`
        select indexdef from pg_indexes
        where schemaname = 'public' and tablename = ${table} and indexname = ${name}`,
      `index ${name}`,
    );
    expect(row.indexdef).toContain(fragment);
  });

  it("eval.chunks carries the same HNSW index as production", async () => {
    const row = first(
      await sql<{ indexdef: string }[]>`
        select indexdef from pg_indexes
        where schemaname = 'eval' and indexname = 'eval_chunks_embedding_hnsw_idx'`,
      "eval HNSW index",
    );
    expect(row.indexdef).toContain("USING hnsw (embedding halfvec_cosine_ops)");
  });

  it("chunks.tsv is generated: heading weighs A, text weighs B, english config", async () => {
    await sql`insert into companies (slug, source) values ('acme', 'seed')`;
    await sql`
      insert into jobs (id, company_slug, title, function, location, job_url, apply_url, content_hash, dedupe_key)
      values (${JOB_ID}, 'acme', 'Backend Engineer', 'engineering',
              'Lisbon', 'https://example.test/j', 'https://example.test/a', 'h1', 'd1')`;
    const chunk = first(
      await sql<{ tsv: string }[]>`
        insert into chunks (job_id, position, heading, text, hash, model, function)
        values (${JOB_ID}, 0, 'Acme — Backend Engineer', 'We use Postgres daily.',
                'c1', ${EMBEDDING_MODEL_LABEL}, 'engineering')
        returning tsv::text as tsv`,
      "inserted chunk",
    );
    // Stemmed by the english config; weight A on heading terms, B on body terms.
    expect(chunk.tsv).toContain("'backend':2A");
    expect(chunk.tsv).toContain("'postgr':6B");
  });

  it("deleting a job cascades to its chunks; deleting a company with jobs is refused", async () => {
    await expect(sql`delete from companies where slug = 'acme'`).rejects.toThrow(/foreign key/);
    await sql`delete from jobs where id = ${JOB_ID}`;
    const { n } = first(await sql<{ n: number }[]>`select count(*)::int as n from chunks`, "count");
    expect(n).toBe(0);
  });

  it("corpus_stats holds exactly one row and refuses a second", async () => {
    const { n } = first(await sql<{ n: number }[]>`select count(*)::int as n from corpus_stats`, "count");
    expect(n).toBe(1);
    await expect(sql`insert into corpus_stats (id) values (2)`).rejects.toThrow(/corpus_stats_single_row/);
  });

  it("running the migrations again is a no-op", async () => {
    await expect(runMigrations(testUrl)).resolves.toBeUndefined();
  });
});
