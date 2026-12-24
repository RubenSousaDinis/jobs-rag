// PRs 1f and 1g (#68): migrations 0003 and 0004 on a database that holds chunks the way production
// does today: 512-d vectors, written before 0003, most of them in TOAST. A fresh database migrated
// to 0002 first, then filled, then migrated to the end, as the server will be. Never jobsrag's tables.
// Needs the Docker Postgres; fails, never skips.

import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { migrate } from "drizzle-orm/postgres-js/migrator";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { CORPUS_DATE } from "../../../scripts/corpus/generate";
import { EMBEDDING_REQUEST_DIMENSIONS } from "../embedding-config";
import { search } from "../rag/search";
import { loadFixtureCorpus, standInVector } from "../rag/test-support/corpus";
import { chunksLayout, embeddingFingerprint, type ChunksLayout, type EmbeddingFingerprint } from "./chunk-storage";
import { connect } from "./client";
import { MIGRATIONS_FOLDER, runMigrations } from "./migrate";
import { createTestDatabase, type TestDatabase } from "./test-support/db";

let db: TestDatabase;
let before: { layout: ChunksLayout; expected: EmbeddingFingerprint; hnsw: string };

/** drizzle/ with only the migrations up to `lastTag`, in a scratch folder. */
function migrationsUpTo(lastTag: string): string {
  const dir = mkdtempSync(path.join(tmpdir(), "jobsrag-migrations-"));
  cpSync(MIGRATIONS_FOLDER, dir, { recursive: true });
  const journalPath = path.join(dir, "meta", "_journal.json");
  const journal = JSON.parse(readFileSync(journalPath, "utf8")) as { entries: { tag: string }[] };
  journal.entries = journal.entries.slice(0, journal.entries.findIndex((e) => e.tag === lastTag) + 1);
  writeFileSync(journalPath, JSON.stringify(journal));
  return dir;
}

beforeAll(async () => {
  // createTestDatabase migrates to the end; this test needs the database as it was before 0003, so
  // it starts from an empty one of its own and drives drizzle's migrator directly.
  db = await createTestDatabase("storage");
  await db.sql.unsafe("drop schema public cascade; drop schema eval cascade; drop schema drizzle cascade; create schema public");
  const old = migrationsUpTo("0002_pg_prewarm");
  const handle = connect(db.url, { max: 1 });
  try {
    await migrate(handle.db, { migrationsFolder: old });
  } finally {
    await handle.close();
    rmSync(old, { recursive: true, force: true });
  }
  // Today's crawler writes chunks.employment_type (0006, PR 5t) and reads companies.page_404_streak
  // (0008, PR 11f), which a 0002 database lacks: the columns exist only while the corpus loads, and
  // 0006 and 0008 add them back at the end.
  await db.sql`alter table chunks add column employment_type text`;
  await db.sql`alter table companies add column page_404_streak integer not null default 0`;
  await loadFixtureCorpus(db.sql);
  await db.sql`alter table chunks drop column employment_type`;
  await db.sql`alter table companies drop column page_404_streak`;
  const ids = (await db.sql<{ id: string }[]>`select id from chunks order by id`).map((r) => Number(r.id));
  for (const id of ids) {
    await db.sql`update chunks set embedding = ${`[${standInVector(id, EMBEDDING_REQUEST_DIMENSIONS).join(",")}]`}::halfvec where id = ${id}`;
  }
  const [idx] = await db.sql<{ def: string }[]>`select indexdef as def from pg_indexes where indexname = 'chunks_embedding_hnsw_idx'`;
  before = { layout: await chunksLayout(db.sql), expected: await embeddingFingerprint(db.sql, "cut-to-256"), hnsw: idx!.def };
  await runMigrations(db.url);
}, 300_000);

afterAll(async () => {
  await db?.drop();
});

describe("migrations 0003 + 0004 on production-shaped rows", () => {
  it("started from rows like production's: 512-d, most embeddings in TOAST", () => {
    expect(before.layout.rows).toBeGreaterThan(1000);
    expect(before.layout.embeddingOutOfLine).toBeGreaterThan(0.5);
    expect(before.layout.tsvOutOfLine).toBeGreaterThan(0.1);
  });

  it("stores each vector as its first 256 values renormalised, for every row", async () => {
    const after = await embeddingFingerprint(db.sql);
    expect(after).toEqual(before.expected);
    const [dims] = await db.sql<{ d: number; n: number }[]>`
      select min(vector_dims(embedding)) as d, max(abs(l2_norm(embedding) - 1)) < 0.01 as n from chunks`;
    expect(dims).toEqual({ d: 256, n: true });
  });

  it("keeps embedding PLAIN and tsv MAIN in both schemas, and every row's in the heap", async () => {
    const rows = await db.sql<{ schema: string; column: string; storage: string }[]>`
      select n.nspname as schema, a.attname as column, a.attstorage::text as storage
      from pg_attribute a join pg_class c on c.oid = a.attrelid join pg_namespace n on n.oid = c.relnamespace
      where c.relname = 'chunks' and a.attname in ('embedding', 'tsv') order by 1, 2`;
    expect(rows).toEqual([
      { schema: "eval", column: "embedding", storage: "p" },
      { schema: "eval", column: "tsv", storage: "m" },
      { schema: "public", column: "embedding", storage: "p" },
      { schema: "public", column: "tsv", storage: "m" },
    ]);
    const after = await chunksLayout(db.sql);
    expect(after.rows).toBe(before.layout.rows);
    expect(after.embeddingOutOfLine).toBe(0);
    expect(after.tsvOutOfLine).toBe(0);
  });

  it("rebuilds the HNSW index with the same definition, valid", async () => {
    const [idx] = await db.sql<{ def: string; valid: boolean }[]>`
      select indexdef as def, i.indisvalid as valid from pg_indexes x
      join pg_index i on i.indexrelid = (quote_ident(x.schemaname) || '.' || quote_ident(x.indexname))::regclass
      where x.indexname = 'chunks_embedding_hnsw_idx'`;
    expect(idx).toEqual({ def: before.hnsw, valid: true });
  });

  it("serves a hybrid search on the HNSW path afterwards", async () => {
    const embedder = async () => ({ embedding: standInVector(7, EMBEDDING_REQUEST_DIMENSIONS), tokens: 1 });
    const r = await search({ sql: db.sql, embedder, now: () => new Date(CORPUS_DATE) }, { query: "backend engineer payments", vectorPath: "hnsw" });
    expect(r.mode.degraded ?? null).toBeNull();
    expect(r.vector.hits).toBe(200);
    expect(r.jobs.length).toBeGreaterThan(0);
  });
});
