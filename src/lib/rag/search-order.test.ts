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
import { connect } from "../db/client";
import { createTestDatabase, type TestDatabase } from "../db/test-support/db";
import { parseSearchRequest } from "./filters";
import { candidateTiers, search, textSide, tierSize, type SearchResult, type TextTerm } from "./search";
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

const sql_cols = "id, job_id, position, heading, text, hash, model, embedding, function, seniority, workplace, countries, regions, salary_max_eur, published_at";

/**
 * Writes every chunk back, in `order`, into an index that holds live rows only and has nothing left
 * for a vacuum to do. `id` is the expression for the new ids.
 *
 * The index sizes tiers by its entries, dead rows' included (tierSize), so a leftover dead copy
 * changes the hits whatever the order or the ids: that is issue #32, not what these tests are about.
 * A delete or an update and a vacuum leave them behind when another session here (an autovacuum
 * worker, say) holds an old enough snapshot (PR 5ac, #65). A truncate starts new, empty files, so no
 * dead row can stay. One transaction: the temp table lives on one connection.
 */
async function rewriteChunks(order: string, id = "id"): Promise<void> {
  await db.sql.begin(async (tx) => {
    await tx.unsafe(`create temp table moved on commit drop as select ${sql_cols} from chunks`);
    await tx.unsafe(`truncate chunks`);
    await tx.unsafe(`insert into chunks (${sql_cols}) select ${sql_cols.replace(/^id/, id)} from moved order by ${order}`);
  });
  // Moves the new rows out of the GIN pending list and refreshes the statistics. Left there, an
  // autovacuum could move them during the searches, and rows count twice meanwhile (PR 5ae, #68).
  await db.sql.unsafe(`vacuum analyze chunks`);
}

/** Fails unless the index holds each tier's live rows and nothing else. */
async function expectOnlyLiveEntries(tiers: readonly string[]): Promise<void> {
  const entries = await db.sql.begin(async (tx) => {
    const sizes: (number | null)[] = [];
    for (const tier of tiers) sizes.push(await tierSize(tx as unknown as typeof db.sql, tier));
    return sizes;
  });
  const live: number[] = [];
  for (const tier of tiers) live.push((await db.sql<{ n: number }[]>`select count(*)::int as n from chunks where tsv @@ to_tsquery('simple', ${tier})`)[0]!.n);
  expect(entries, "index entries per tier: only live rows").toEqual(live);
}

// This used to reverse the ids with an update of every row. When an autovacuum was moving new rows into
// the word index at that moment, old and new copies counted together: "engineer", 573 entries when
// clean, could reach 2,292, past the candidate cap, and the search read other chunks (#32). The ids had
// no part in it. The likely cause of #68's own failures, which left no record (PR 5ae). Now both sides
// are written the same way, so only the ids differ.
it("reversing every chunk id changes no ranking and no matched passage", async () => {
  const run = (query: string) => search({ sql: db.sql, embedder: null, now }, { query, mode: "text", noCache: true });
  const runAll = async () => {
    const results = await Promise.all(QUERIES.map(run));
    for (const r of results) await expectOnlyLiveEntries(candidateTiers(r.terms.kept));
    return results;
  };
  // Every chunk, by what it is and not by its id, in id order.
  const byId = async () => (await db.sql<{ k: string }[]>`select job_id::text || ':' || hash as k from chunks order by id`).map((c) => c.k);
  // The tie is real, asserted so a corpus change can't make this test vacuous: in "engineer"'s
  // top 200, more chunks share a score than not.
  const [tie] = await db.sql<{ tied: number }[]>`
    with top as (select ts_rank_cd(tsv, to_tsquery('simple', 'engin')) r from chunks where tsv @@ to_tsquery('simple', 'engin') order by 1 desc limit 200)
    select count(*)::int as tied from top where r in (select r from top group by r having count(*) > 1)`;
  expect(tie!.tied).toBeGreaterThan(100);

  const [top] = await db.sql<{ max: string }[]>`select max(id)::text as max from chunks`;
  // A snapshot older than both rewrites, held to the end, as in the next test: the session that
  // would keep an update's dead rows in the index is always here.
  const other = connect(db.url, { max: 1 });
  try {
    await other.sql.begin("isolation level repeatable read", async (snapshot) => {
      await snapshot`select 1`;
      await rewriteChunks("job_id, hash");
      const before = await runAll();
      const idOrder = await byId();
      await rewriteChunks("job_id, hash", `${Number(top!.max) + 1_000_000} - id`); // the opposite order
      // Without this, a rewrite that kept the ids would compare two identical tables and pass.
      expect((await byId()).join() === idOrder.reverse().join(), "the chunk ids are in the opposite order").toBe(true);
      const after = await runAll();
      for (let i = 0; i < QUERIES.length; i++) expect(shape(after[i]!), QUERIES[i]).toEqual(shape(before[i]!));
    });
  } finally {
    await other.close();
  }
});

// PR 5h: when the candidate cap binds, which chunks of the last tier are read must not depend on
// where the rows sit in the table either. The crawl writes boards one after another, so "the first
// rows the scan meets" would be the first boards crawled: every card from a few companies.
it("with the candidate cap binding, rewriting the table in another physical order changes no text hit", async () => {
  const filters = parseSearchRequest({ query: "x" }).request.filters;
  const terms: TextTerm[] = [{ word: "engin", df: 0.3 }, { word: "python", df: 0.02 }];
  const CAP = 60;
  const [n] = await db.sql<{ n: number }[]>`select count(*)::int as n from chunks where tsv @@ to_tsquery('simple', 'engin & !python')`;
  expect(n!.n).toBeGreaterThan(3 * CAP); // the cap binds inside the last tier
  const key = async () => {
    const hits = await textSide(db.sql, terms, filters, now(), { candidates: CAP });
    const rows = await db.sql<{ id: string; k: string }[]>`select id::text, job_id::text || hash as k from chunks where id = any(${hits.map((h) => h.id)}::bigint[])`;
    const byId = new Map(rows.map((r) => [Number(r.id), r.k]));
    return hits.map((h) => byId.get(h.id));
  };
  const rewrite = async (order: "asc" | "desc") => {
    await rewriteChunks(`job_id ${order}, hash ${order}`);
    await expectOnlyLiveEntries(candidateTiers(terms));
  };
  // What a scan of the cut tier meets first: the rows a cut in table order would take.
  const metFirst = async () => (await db.sql<{ id: string }[]>`select id::text from chunks where tsv @@ to_tsquery('simple', 'engin & !python') order by ctid limit ${CAP}`).map((r) => r.id);

  // On purpose, a snapshot older than both rewrites: the likely reason the old version failed beside a
  // busy suite, not proven (PR 5ac, #65).
  const other = connect(db.url, { max: 1 });
  try {
    await other.sql.begin("isolation level repeatable read", async (snapshot) => {
      await snapshot`select 1`; // the first statement takes the snapshot, kept until the end
      await rewrite("asc");
      const [before, metBefore] = [await key(), await metFirst()];
      expect(before.length).toBeGreaterThan(CAP / 2);
      // The same rows, written back in the reverse order: a scan now meets other rows first. (Not
      // all of them: a short row can fill a gap in an earlier page.)
      await rewrite("desc");
      expect((await metFirst()).filter((id) => metBefore.includes(id)).length).toBeLessThan(CAP / 10);
      expect(await key()).toEqual(before);
    });
  } finally {
    await other.close();
  }
});

// PR 5w, issue #27: new rows wait in the GIN index's pending list, and a vacuum moves them to the main
// index one word at a time. A scan reads both, so halfway through, a chunk is found whole in the
// list and with only some of its words in the index: it is in two tiers at once, came back twice,
// and RRF counted it twice. In CI an autovacuum did it to a freshly crawled database. Here a vacuum
// throttled to a crawl holds the index in that state.
it("a vacuum moving new rows into the word index changes no ranking and no matched passage", async () => {
  const query = "senior backend engineer Python PostgreSQL";
  const run = () => search({ sql: db.sql, embedder: null, now }, { query, mode: "text", noCache: true });
  // Only the vacuum below may touch the pending list.
  await db.sql`alter table chunks set (autovacuum_enabled = false)`;
  await db.sql`vacuum chunks`;
  const before = await run();
  // Every row again, as new index entries: a changed id rules out an update that skips the indexes.
  await db.sql`update chunks set id = id + 10000000`;

  const tiers = candidateTiers(before.terms.kept);
  const entries = () =>
    db.sql.begin(async (tx) => {
      let sum = 0;
      for (const tier of tiers) sum += (await tierSize(tx as unknown as typeof db.sql, tier)) ?? NaN;
      return sum;
    });
  // Each chunk once per version (the old one is dead). More than that: a chunk is in two tiers.
  const settled = await entries();
  expect(settled).toBe(2 * before.text.hits);

  const vacuum = connect(db.url, { max: 1 });
  try {
    await vacuum.sql`select set_config('vacuum_cost_delay', '1', false), set_config('vacuum_cost_limit', '1', false)`;
    const [backend] = await vacuum.sql<{ pid: number }[]>`select pg_backend_pid() as pid`;
    let running = true;
    const vacuuming = vacuum.sql`vacuum (index_cleanup on) chunks`.then(
      () => (running = false),
      () => (running = false), // cancelled below
    );
    let checked = 0;
    while (running && checked < 5) {
      if ((await entries()) <= settled) continue;
      const during = await run();
      if ((await entries()) <= settled) continue; // moved on meanwhile: not a sample of the window
      expect(during.text.hits).toBe(before.text.hits);
      expect(shape(during)).toEqual(shape(before));
      checked++;
    }
    await db.sql`select pg_cancel_backend(${backend!.pid})`;
    await vacuuming;
    // One search inside the window proves it (without the fix each returns 132 hits, not 117); none
    // would prove nothing. Up to five, but not required: a slow runner may fit fewer.
    expect(checked).toBeGreaterThanOrEqual(1);
  } finally {
    await vacuum.close();
  }
}, 60_000);
