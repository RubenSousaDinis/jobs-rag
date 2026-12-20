// PR 6d (#72, #113): the eval-only `vectors` variant, which searches a chunks column that still holds
// Voyage's 512 values (the pilot's schema eval never ran migration 0004) at 512 as stored, or at
// 256 cut at query time exactly as PR 1g cuts documents and queries.
//
// Two chunks are built so the two sizes disagree on purpose. With q = (e0 + e256)/√2:
//   A = 0.6·e0 + 0.8·e300            512: cos 0.42   cut to 256 (→ e0):          cos 1.00
//   B = 0.5·e0 + 0.5·e1 + 0.707·e256 512: cos 0.85   cut to 256 (→ (e0+e1)/√2):  cos 0.71
// so at 512 B comes first and at 256 A does. Every other chunk has no vector, so only these two
// can be returned. No cut, or a cut of the wrong half, flips them. (Renormalising cannot: cosine
// ignores length. It is kept to match migration 0004 and the HNSW index built on that expression.)

import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { CORPUS_DATE } from "../../../scripts/corpus/generate";
import { createTestDatabase, type TestDatabase } from "../db/test-support/db";
import { EMBEDDING_REQUEST_DIMENSIONS } from "../embedding-config";
import { search, type SearchVariant } from "./search";
import { loadFixtureCorpus } from "./test-support/corpus";

const basis = (entries: [number, number][]) => {
  const v = new Array<number>(EMBEDDING_REQUEST_DIMENSIONS).fill(0);
  for (const [i, x] of entries) v[i] = x;
  return v;
};
const QUERY = basis([
  [0, Math.SQRT1_2],
  [256, Math.SQRT1_2],
]);
const A = basis([
  [0, 0.6],
  [300, 0.8],
]);
const B = basis([
  [0, 0.5],
  [1, 0.5],
  [256, Math.SQRT1_2],
]);

let db: TestDatabase;
let jobA: string;
let jobB: string;

beforeAll(async () => {
  db = await createTestDatabase("search_dims");
  await loadFixtureCorpus(db.sql);
  // As the pilot's eval.chunks: halfvec(512), before migration 0004.
  await db.sql`drop index if exists chunks_embedding_hnsw_idx`;
  await db.sql`alter table chunks alter column embedding type halfvec(512) using null`;
  const two = await db.sql<{ id: number; job_id: string }[]>`
    select distinct on (job_id) id, job_id from chunks order by job_id, id limit 2`;
  [jobA, jobB] = [two[0]!.job_id, two[1]!.job_id];
  await db.sql`update chunks set embedding = ${`[${A.join(",")}]`}::halfvec where id = ${two[0]!.id}`;
  await db.sql`update chunks set embedding = ${`[${B.join(",")}]`}::halfvec where id = ${two[1]!.id}`;
}, 180_000);

afterAll(async () => {
  await db?.drop();
});

async function firstJobs(variant: SearchVariant, vectorPath: "exact" | "hnsw" = "exact") {
  const r = await search(
    { sql: db.sql, embedder: async () => ({ embedding: QUERY, tokens: 0 }), now: () => new Date(CORPUS_DATE), variant },
    { query: "a question the vectors decide", mode: "vector", noCache: true, vectorPath },
  );
  expect(r.mode.used).toBe("vector");
  return r.jobs.map((j) => j.jobId);
}

describe("searching a 512-d chunks column at either size (eval only)", () => {
  it("at 512 as stored, ranks by all 512 values of chunk and query", async () => {
    expect(await firstJobs({ vectors: "native-512" })).toEqual([jobB, jobA]);
  });

  it("at 256 cut at query time, ranks by the first 256 values of both, renormalised", async () => {
    expect(await firstJobs({ vectors: "cut-256" })).toEqual([jobA, jobB]);
  });

  it("gives the same order through an HNSW expression index on the cut, as the eval builds on the pilot", async () => {
    await db.sql`create index chunks_embedding_cut256_test_idx on chunks using hnsw ((l2_normalize(subvector(embedding, 1, 256))::halfvec(256)) halfvec_cosine_ops)`;
    expect(await firstJobs({ vectors: "cut-256" }, "hnsw")).toEqual([jobA, jobB]);
  });

  it("does not search the app's way on such a column: the query is cut to 256 and the column holds 512", async () => {
    const r = await search(
      { sql: db.sql, embedder: async () => ({ embedding: QUERY, tokens: 0 }), now: () => new Date(CORPUS_DATE) },
      { query: "a question the vectors decide", mode: "vector", noCache: true, vectorPath: "exact" },
    ).catch((err: unknown) => err);
    expect(String(r instanceof Error ? r.message : JSON.stringify(r))).toMatch(/different halfvec dimensions|dimensions/);
  });
});
