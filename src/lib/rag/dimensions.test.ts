// PR 1g (#68): Voyage answers at 512 dimensions; chunks are stored and searched at 256. Every vector
// crossing that line goes through toStoredVector, and the migrated rows went through pgvector's
// l2_normalize(subvector(…)): the two must agree, or new chunks and queries would sit in a slightly
// different space from the migrated ones. A fresh migrated database; fails, never skips.

import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createTestDatabase, type TestDatabase } from "../db/test-support/db";
import { EMBEDDING_DIMENSIONS, EMBEDDING_REQUEST_DIMENSIONS, toStoredVector } from "../embedding-config";
import { embedQuery } from "./query-cache";
import { standInVector } from "./test-support/corpus";

let db: TestDatabase;

beforeAll(async () => {
  db = await createTestDatabase("dims");
}, 60_000);

afterAll(async () => {
  await db?.drop();
});

describe("toStoredVector", () => {
  it("cuts a vector the way migration 0004 cut the stored ones, within float16 rounding", async () => {
    for (let seed = 1; seed <= 20; seed++) {
      const v = standInVector(seed, EMBEDDING_REQUEST_DIMENSIONS);
      const [row] = await db.sql<{ e: string }[]>`
        select l2_normalize(subvector(${`[${v.join(",")}]`}::halfvec(512), 1, 256))::text as e`;
      const sqlCut = JSON.parse(row!.e) as number[];
      const tsCut = toStoredVector(v);
      expect(tsCut).toHaveLength(EMBEDDING_DIMENSIONS);
      expect(Math.hypot(...tsCut)).toBeCloseTo(1, 12);
      // float16 keeps ~3 significant digits: |x| < 1, so an absolute 1e-3 is the rounding, not a drift.
      tsCut.forEach((x, i) => expect(Math.abs(x - sqlCut[i]!)).toBeLessThan(1e-3));
    }
  });

  it("refuses a vector shorter than the stored dimension, and one with no length", () => {
    expect(() => toStoredVector(standInVector(1, 128))).toThrow(/fewer than 256/);
    expect(() => toStoredVector(new Array<number>(512).fill(0))).toThrow(/no length/);
  });
});

describe("embedQuery", () => {
  it("caches Voyage's 512-d vector and hands search the 256-d cut, from the embedder and from the cache", async () => {
    const raw = standInVector(42, EMBEDDING_REQUEST_DIMENSIONS);
    let calls = 0;
    const embedder = async () => {
      calls++;
      return { embedding: raw, tokens: 3 };
    };
    const first = await embedQuery(db.sql, embedder, "rust platform engineer");
    const second = await embedQuery(db.sql, embedder, "rust platform engineer");
    expect(calls).toBe(1);
    expect(second.source).toBe("cache");
    for (const r of [first, second]) {
      expect(r.embedding).toHaveLength(EMBEDDING_DIMENSIONS);
      r.embedding.forEach((x, i) => expect(Math.abs(x - toStoredVector(raw)[i]!)).toBeLessThan(1e-3));
    }
    const [row] = await db.sql<{ dims: number }[]>`select vector_dims(embedding) as dims from query_cache`;
    expect(row!.dims).toBe(EMBEDDING_REQUEST_DIMENSIONS);
  });

  it("rejects an embedder answer that isn't Voyage's 512 dimensions", async () => {
    const embedder = async () => ({ embedding: standInVector(1, EMBEDDING_DIMENSIONS), tokens: 1 });
    await expect(embedQuery(db.sql, embedder, "short vector", { noCache: true })).rejects.toThrow(/expected 512/);
  });
});
