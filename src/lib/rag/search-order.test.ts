// The text side's order must not depend on chunk ids. PR 5f.
//
// The fixture crawl runs two workers, so every build of a database hands out chunk ids in a
// different order (PR 10f). Most text hits tie on ts_rank_cd (on the fixture, 59 to 200 of a
// query's top 200), so a tie broken by `c.id` changed which chunks made the depth cut and which job
// ranked first between two builds of the same corpus: the eval's row, and a recorded match
// request, could not be reproduced on a fresh clone. Here one database is built, searched, then
// every chunk id is reversed (a build with the opposite order) and searched again.

import { afterAll, beforeAll, expect, it } from "vitest";
import { CORPUS_DATE } from "../../../scripts/corpus/generate";
import { createTestDatabase, type TestDatabase } from "../db/test-support/db";
import { search, type SearchResult } from "./search";
import { loadFixtureCorpus } from "./test-support/corpus";

let db: TestDatabase;
const now = () => new Date(CORPUS_DATE);

beforeAll(async () => {
  db = await createTestDatabase("search_order");
  await loadFixtureCorpus(db.sql);
}, 120_000);
afterAll(async () => {
  await db?.drop();
});

// Broad words, where ties are the rule, and a narrow query. Text mode: no vectors.
const QUERIES = ["engineer", "manager", "customer support associate", "senior backend engineer Python PostgreSQL", "OCaml compiler engineer"];

/** What a reader of the result sees, without the ids that are allowed to change. */
const shape = (r: SearchResult) => r.jobs.map((j) => ({ job: j.jobId, chunks: (j.matchedChunks ?? []).map((c) => c.text) }));

it("reversing every chunk id changes no ranking and no matched passage", async () => {
  const run = (query: string) => search({ sql: db.sql, embedder: null, now }, { query, mode: "text", noCache: true });
  const before = await Promise.all(QUERIES.map(run));
  // The tie is real, asserted so a corpus change can't make this test vacuous: in "engineer"'s
  // top 200, more chunks share a score than not.
  const [tie] = await db.sql<{ tied: number }[]>`
    with top as (select ts_rank_cd(tsv, to_tsquery('simple', 'engin')) r from chunks where tsv @@ to_tsquery('simple', 'engin') order by 1 desc limit 200)
    select count(*)::int as tied from top where r in (select r from top group by r having count(*) > 1)`;
  expect(tie!.tied).toBeGreaterThan(100);

  const [top] = await db.sql<{ max: string }[]>`select max(id)::text as max from chunks`;
  // New ids are all above the old ones (no key collides mid-update) and in the opposite order.
  await db.sql`update chunks set id = ${Number(top!.max) + 1_000_000} - id`;
  const after = await Promise.all(QUERIES.map(run));

  for (let i = 0; i < QUERIES.length; i++) expect(shape(after[i]!), QUERIES[i]).toEqual(shape(before[i]!));
});
