// PR 5t (#184): migration 0006 on a database that already holds jobs and chunks, as the server does.
// The corpus is crawled, the column 0006 adds is taken away again (in both schemas) and 0006's
// record removed, then the migrations run to the end: 0006 runs against rows written before it.
// It rewrites chunks (ALTER ... TYPE ... USING), so the test also checks that it changes nothing
// but the new column: same rows, same values in every other column, a valid HNSW index.
// Needs Postgres; fails, never skips.

import { afterAll, beforeAll, describe, expect, it } from "vitest";
import journal from "../../../drizzle/meta/_journal.json";
import { loadFixtureCorpus } from "../rag/test-support/corpus";
import { runMigrations } from "./migrate";
import { createTestDatabase, type TestDatabase } from "./test-support/db";

let db: TestDatabase;
let before: { rows: number; fingerprint: string; evalRows: number };

// Every column but employment_type, embedding included, in one hash per table.
const fingerprint = (schema: "public" | "eval") =>
  db.sql.unsafe<{ fp: string; n: number }[]>(`
    select md5(string_agg(md5(row(c.id, c.job_id, c.position, c.heading, c.text, c.hash, c.model, c.embedding::text, c.tsv,
                                  c.function, c.seniority, c.workplace, c.countries, c.regions, c.salary_max_eur,
                                  c.published_at)::text), '' order by c.id)) as fp,
           count(*)::int as n
    from ${schema}.chunks c`);

beforeAll(async () => {
  db = await createTestDatabase("emptype");
  await loadFixtureCorpus(db.sql);
  await db.sql`update chunks c set embedding = ('[' || array_to_string(array_fill(0.0625::float4, array[256]), ',') || ']')::halfvec`;
  // A frozen eval copy, as eval/snapshot.ts makes it.
  await db.sql`insert into eval.jobs select * from public.jobs`;
  await db.sql.unsafe(`
    insert into eval.chunks (id, job_id, position, heading, text, hash, model, embedding, function, seniority, workplace,
                             countries, regions, salary_max_eur, published_at)
    select id, job_id, position, heading, text, hash, model, embedding, function, seniority, workplace,
           countries, regions, salary_max_eur, published_at from public.chunks`);
  // Back to the state before 0006: what it and every later migration made, and their records. A new
  // migration adds its undo here.
  const from = journal.entries.find((m) => m.tag === "0006_chunks_employment_type")!.when;
  await db.sql.unsafe(`
    drop table page_loads;
    alter table companies drop column page_404_streak;
    alter table public.chunks drop column employment_type;
    alter table eval.chunks drop column employment_type;
    delete from drizzle.__drizzle_migrations where created_at >= ${from}`);
  const [pub] = await fingerprint("public");
  const [ev] = await fingerprint("eval");
  before = { rows: pub!.n, fingerprint: pub!.fp, evalRows: ev!.n };
  await runMigrations(db.url);
}, 180_000);

afterAll(async () => {
  await db?.drop();
});

describe("migration 0006 on rows written before it", () => {
  it("started from chunks of every employment type, and no column to hold it", () => {
    expect(before.rows).toBe(1561);
    expect(before.evalRows).toBe(1561);
  });

  it("fills every chunk's employment_type with its job's, in both schemas", async () => {
    for (const schema of ["public", "eval"]) {
      const [row] = await db.sql.unsafe<{ total: number; wrong: number; types: number }[]>(`
        select count(*)::int as total,
               count(*) filter (where c.employment_type is distinct from j.employment_type)::int as wrong,
               count(distinct c.employment_type)::int as types
        from ${schema}.chunks c join ${schema}.jobs j on j.id = c.job_id`);
      expect(row).toEqual({ total: 1561, wrong: 0, types: 4 });
    }
  });

  it("changes nothing else: same rows, same values in every other column", async () => {
    const [pub] = await fingerprint("public");
    expect(pub).toEqual({ fp: before.fingerprint, n: before.rows });
  });

  it("leaves the new index and the HNSW index valid", async () => {
    const rows = await db.sql<{ name: string; valid: boolean }[]>`
      select c.relname as name, i.indisvalid as valid from pg_index i join pg_class c on c.oid = i.indexrelid
      where c.relname in ('chunks_employment_type_idx', 'eval_chunks_employment_type_idx', 'chunks_embedding_hnsw_idx')
      order by 1`;
    expect(rows).toEqual([
      { name: "chunks_embedding_hnsw_idx", valid: true },
      { name: "chunks_employment_type_idx", valid: true },
      { name: "eval_chunks_employment_type_idx", valid: true },
    ]);
  });

  it("leaves no helper function behind", async () => {
    const [row] = await db.sql<{ n: number }[]>`select count(*)::int as n from pg_proc where proname like '%job_employment_type'`;
    expect(row?.n).toBe(0);
  });
});
