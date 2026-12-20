// PR 5t (#184): an employment-type filter must not look each chunk's job up in `jobs`.
//
// The server answered 503 for "marine biology data pipelines" + part-time: employment type was checked
// by a scalar subquery on jobs' primary key, once per chunk the candidate count, the text side and
// the HNSW scan considered, so a rare value read every chunk and paid one index lookup into `jobs`
// for each (on the 487k stand-in, ~1M buffer hits for the count alone). This counts the index scans
// on `jobs` a whole search() makes, from Postgres' own statistics: with a per-chunk lookup they
// number in the hundreds on the fixture corpus (one per chunk checked), without it a handful (the
// cards' details and their copies).
//
// Same connection path as the service (createTestDatabase → connect). One connection, so the
// statistics this backend gathered can be flushed on demand (pg_stat_force_next_flush, PG 15+)
// instead of waiting for the idle flush. Needs Postgres; fails, never skips.

import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { CORPUS_DATE } from "../../../scripts/corpus/generate";
import { connect, type DbHandle } from "../db/client";
import { createTestDatabase, type TestDatabase } from "../db/test-support/db";
import { EMBEDDING_REQUEST_DIMENSIONS } from "../embedding-config";
import type { SearchRequestInput } from "./filters";
import { search } from "./search";
import { fillStandInVectors, loadFixtureCorpus, standInVector } from "./test-support/corpus";

let db: TestDatabase;
let one: DbHandle;

beforeAll(async () => {
  db = await createTestDatabase("freads");
  await loadFixtureCorpus(db.sql);
  await fillStandInVectors(db.sql);
  await db.sql`analyze`;
  one = connect(db.url, { max: 1 });
}, 180_000);

afterAll(async () => {
  await one?.close();
  await db?.drop();
});

/** Index scans on `jobs` so far, as Postgres' statistics count them, this backend's flushed first. */
async function jobsIndexScans(): Promise<number> {
  await one.sql`select pg_stat_force_next_flush()`;
  // The flush happens when that statement's transaction ends; each statement here is its own
  // transaction, so the next one reads a fresh statistics snapshot.
  const [row] = await one.sql<{ n: string }[]>`select coalesce(idx_scan, 0) as n from pg_stat_user_tables where relid = 'jobs'::regclass`;
  return Number(row!.n);
}

const embedder = async (text: string) => ({ embedding: standInVector(text.length, EMBEDDING_REQUEST_DIMENSIONS), tokens: 1 });

async function scansFor(input: SearchRequestInput) {
  const before = await jobsIndexScans();
  const result = await search({ sql: one.sql, embedder, now: () => new Date(CORPUS_DATE) }, { ...input, noCache: true });
  return { scans: (await jobsIndexScans()) - before, result };
}

describe("an employment-type filter reads chunks, not one job per chunk (PR 5t)", () => {
  it("hybrid, auto path: the count, the text side and the vector side make no per-chunk lookup into jobs", async () => {
    const { scans, result } = await scansFor({ query: "marine biology data pipelines", mode: "hybrid", filters: { employmentTypes: ["PartTime"] } });
    // The filter still filters: every card is part-time, and the vector side ran.
    expect(result.jobs.length).toBeGreaterThan(0);
    expect(result.jobs.every((j) => j.employmentType === "PartTime")).toBe(true);
    expect(result.vector.hits).toBeGreaterThan(0);
    expect(result.mode.used).toBe("hybrid");
    // A per-chunk lookup made one index scan per chunk checked: 1,561 chunks on the fixture.
    expect(scans).toBeLessThanOrEqual(10);
  });

  it("the HNSW path too, where the filter is checked on every row the index walk visits", async () => {
    const { scans, result } = await scansFor({ query: "contract", mode: "vector", vectorPath: "hnsw", filters: { employmentTypes: ["Contract"] } });
    expect(result.jobs.length).toBeGreaterThan(0);
    expect(result.jobs.every((j) => j.employmentType === "Contract")).toBe(true);
    expect(scans).toBeLessThanOrEqual(10);
  });
});
