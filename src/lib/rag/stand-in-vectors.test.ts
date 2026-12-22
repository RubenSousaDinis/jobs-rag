// Two builds of the fixture database give a chunk the same stand-in vector. PR 5x, issue #31.
//
// Vectors used to be seeded by chunk id, and ids differ on every build (the crawl runs two
// workers), so each build had other neighbours and a search test failed on some of them. Needs
// Postgres; fails, never skips.

import { afterAll, beforeAll, expect, it } from "vitest";
import { createTestDatabase, type TestDatabase } from "../db/test-support/db";
import { fillStandInVectors, loadFixtureCorpus } from "./test-support/corpus";

let db: TestDatabase;

beforeAll(async () => {
  db = await createTestDatabase("stand_in");
}, 60_000);
afterAll(async () => {
  await db?.drop();
});

/** Builds the fixture database from empty, with chunk ids starting after `lastId`. */
async function build(lastId: number) {
  await db.reset();
  await db.sql`select setval(pg_get_serial_sequence('chunks', 'id'), ${lastId})`;
  await loadFixtureCorpus(db.sql);
  await fillStandInVectors(db.sql);
  const rows = await db.sql<{ key: string; id: string; vector: string }[]>`
    select job_id::text || ':' || hash as key, id::text, md5(embedding::text) as vector from chunks`;
  return { ids: new Set(rows.map((r) => r.id)), vectors: new Map(rows.map((r) => [r.key, r.vector])) };
}

it("a chunk's stand-in vector is the same on two builds that share no chunk id", async () => {
  const first = await build(1);
  const second = await build(1_000_000);
  expect(first.vectors.size).toBeGreaterThan(1_000);
  expect([...second.ids].filter((id) => first.ids.has(id))).toEqual([]);

  const changed = [...first.vectors].filter(([key, vector]) => second.vectors.get(key) !== vector);
  expect(changed.length, "chunks whose vector changed").toBe(0);
  expect(second.vectors.size).toBe(first.vectors.size);
  // Every chunk has its own vector: one shared by all would also be "the same on two builds".
  expect(new Set(first.vectors.values()).size).toBe(first.vectors.size);
}, 180_000);
