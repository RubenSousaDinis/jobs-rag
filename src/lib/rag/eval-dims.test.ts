// The 512 → 256 gate's metric (PR 1g), on stand-in vectors built so the right answer is known:
//   "same":      every vector's last 256 values are zero, so the cut changes no distance at all:
//                overlap@10 and Spearman must be exactly 1.
//   "unrelated": the first 256 values are small noise and the last 256 carry the signal, so the
//                256-d ranking has nothing to do with the 512-d one: overlap must be near chance.
// Each case in its own schema holding the two tables the file reads, as they are before
// migration 0004 (halfvec(512)). Fails, never skips.

import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { connect, type DbHandle } from "../db/client";
import { createTestDatabase, type TestDatabase } from "../db/test-support/db";
import { runEvalDims, type EvalDimsRow } from "./eval-dims";
import { standInVector } from "./test-support/corpus";

const JOBS = 100;
const CHUNKS_PER_JOB = 5;

let db: TestDatabase;
const handles: DbHandle[] = [];

/** 512 values: `head` scaled by `a`, then `tail` scaled by `b`. */
const join = (seed: number, a: number, b: number) => [
  ...standInVector(seed, 256).map((x) => x * a),
  ...standInVector(seed + 7_919, 256).map((x) => x * b),
];

async function gateOn(schema: string, vector: (seed: number) => number[]): Promise<EvalDimsRow[]> {
  await db.sql.unsafe(`
    create schema ${schema};
    create table ${schema}.chunks (id bigserial primary key, job_id uuid not null, embedding public.halfvec(512));
    create table ${schema}.query_cache (hash text primary key, model text not null, text text not null,
                                       embedding public.halfvec(512), created_at date not null default current_date)`);
  const h = connect(db.url, { max: 1, searchPath: `${schema}, public` });
  handles.push(h);
  for (let j = 0; j < JOBS; j++) {
    for (let c = 0; c < CHUNKS_PER_JOB; c++) {
      const seed = j * CHUNKS_PER_JOB + c + 1;
      await h.sql`insert into chunks (job_id, embedding) values
        (${`00000000-0000-4000-8000-${String(j).padStart(12, "0")}`}::uuid, ${`[${vector(seed).join(",")}]`}::halfvec)`;
    }
  }
  await h.sql`create index on chunks using hnsw (embedding halfvec_cosine_ops)`;
  for (let q = 0; q < 12; q++) {
    await h.sql`insert into query_cache (hash, model, text, embedding, created_at)
      values (${`${q.toString(16).padStart(2, "0")}${"ab".repeat(31)}`}, 'voyage-4@512', ${`query ${q}`},
              ${`[${vector(100_000 + q).join(",")}]`}::halfvec, ${`2026-12-${String(q + 1).padStart(2, "0")}`}::date)`;
  }
  // A row of another model, and one with no vector: neither is a query of the gate.
  await h.sql`insert into query_cache (hash, model, text, embedding, created_at) values
    ('ff', 'voyage-4@1024', 'other', ${`[${vector(9).join(",")}]`}::halfvec, '2026-12-31'), ('fe', 'voyage-4@512', 'parse only', null, '2026-12-31')`;
  return runEvalDims(h.sql);
}

beforeAll(async () => {
  db = await createTestDatabase("evaldims");
}, 60_000);

afterAll(async () => {
  for (const h of handles) await h.close();
  await db?.drop();
});

const summary = (rows: EvalDimsRow[], method: string) => rows.find((r) => r.method === method && r.query.startsWith("summary"))!;
const perQuery = (rows: EvalDimsRow[], method: string) => rows.filter((r) => r.method === method && !r.query.startsWith("summary"));

describe("eval-dims.sql", () => {
  it("scores 1 and 1 when the cut changes no distance, on both methods, for the 10 newest queries", async () => {
    const rows = await gateOn("dims_same", (seed) => join(seed, 1, 0));
    for (const method of ["hnsw200", "exact"]) {
      const q = perQuery(rows, method);
      // The 10 newest of 12 (created 12-03 … 12-12), never the other model's row or the parse-only one.
      expect(q.map((r) => r.query).sort()).toEqual(Array.from({ length: 10 }, (_, i) => `${(i + 2).toString(16).padStart(2, "0")}ababababab`));
      expect(q.every((r) => r.overlap_at_10 === 1 && r.spearman === 1)).toBe(true);
      expect(summary(rows, method)).toMatchObject({ overlap_at_10: 1, spearman: 1 });
      expect(summary(rows, method).query).toContain("worst overlap 1.00, 10 queries");
    }
  }, 120_000);

  it("scores near chance when the first 256 values carry nothing of the ranking", async () => {
    const rows = await gateOn("dims_unrelated", (seed) => join(seed, 0.05, 1));
    const exact = summary(rows, "exact");
    // Chance: 10 of 100 jobs, so ~0.1 expected; 0.4 leaves room for noise and still fails a working cut.
    expect(exact.overlap_at_10).toBeLessThan(0.4);
    for (const r of perQuery(rows, "exact")) expect(r.spearman!).toBeGreaterThanOrEqual(-1);
    // hnsw200 only re-ranks 512's own candidates: biased up, never below exact here.
    expect(summary(rows, "hnsw200").overlap_at_10!).toBeGreaterThanOrEqual(exact.overlap_at_10!);
  }, 120_000);
});
