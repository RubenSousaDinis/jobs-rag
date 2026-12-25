// PR 5ah (#55): choosing and ranking chunks must not read the TOAST relation.
//
// The server keeps the chunk heap and every index in shared buffers and has no room for TOAST, so each
// TOAST block a stage reads there is a random disk read. The tsvs are inline since PR 1f, but the
// toaster then moves smaller values out of a long row: the hash, the countries, the regions. The
// text side read every ranked chunk's hash to drop duplicates, and the candidate count read the
// locations row by row in a sequential scan. Neither shows in a result, only in what was read, so
// this counts TOAST blocks from Postgres' own statistics.
//
// Same connection path as the service (createTestDatabase → connect); one connection, so its
// statistics can be flushed on demand. Needs Postgres; fails, never skips.

import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { CORPUS_DATE } from "../../../scripts/corpus/generate";
import { connect, type DbHandle } from "../db/client";
import { createTestDatabase, type TestDatabase } from "../db/test-support/db";
import { parseSearchRequest, type SearchRequestInput } from "./filters";
import { countCandidates, queryTerms, textSide } from "./search";
import { fillStandInVectors, loadFixtureCorpus } from "./test-support/corpus";

let db: TestDatabase;
let one: DbHandle;
const now = new Date(CORPUS_DATE);

beforeAll(async () => {
  db = await createTestDatabase("toast_reads");
  await loadFixtureCorpus(db.sql);
  await fillStandInVectors(db.sql);
  // Every row rewritten, so the stored layout is the toaster's own for a full row, vector included.
  await db.sql`vacuum full analyze chunks`;
  one = connect(db.url, { max: 1 });
}, 180_000);

afterAll(async () => {
  await one?.close();
  await db?.drop();
});

async function toastBlocks(): Promise<number> {
  await one.sql`select pg_stat_force_next_flush()`;
  const [row] = await one.sql<{ n: string }[]>`
    select coalesce(toast_blks_read + toast_blks_hit, 0) as n from pg_statio_all_tables where relid = 'chunks'::regclass`;
  return Number(row!.n);
}

async function blocksFor<T>(run: () => Promise<T>): Promise<{ blocks: number; result: T }> {
  const before = await toastBlocks();
  const result = await run();
  return { blocks: (await toastBlocks()) - before, result };
}

const filtersOf = (filters: SearchRequestInput["filters"]) => parseSearchRequest({ query: "x", filters }).request.filters;

describe("choosing and ranking chunks reads nothing from TOAST (PR 5ah)", () => {
  it("the text side ranks without reading the hashes the toaster moved out", async () => {
    const { kept } = await queryTerms(one.sql, "backend engineer payments");
    const { blocks, result } = await blocksFor(() => textSide(one.sql, kept, filtersOf({}), now));
    // Not vacuous: hits whose hash is out of line are among the ones returned.
    const [out] = await db.sql<{ n: number }[]>`
      select count(*)::int as n from chunks where id = any(${result.map((h) => h.id)}::int8[]) and pg_column_toast_chunk_id(hash) is not null`;
    expect(out!.n).toBeGreaterThan(0);
    expect(blocks).toBe(0);
  });

  it("the candidate count answers a location filter from the indexes", async () => {
    const f = filtersOf({ workplace: ["remote"], regions: ["Europe"] });
    const [out] = await db.sql<{ n: number }[]>`
      select count(*)::int as n from chunks
      where workplace = 'remote' and (pg_column_toast_chunk_id(countries) is not null or pg_column_toast_chunk_id(regions) is not null)`;
    expect(out!.n).toBeGreaterThan(0);
    const { blocks, result } = await blocksFor(() => countCandidates(one.sql, f, now));
    expect(result).toBeGreaterThan(0);
    expect(blocks).toBe(0);
  });
});
