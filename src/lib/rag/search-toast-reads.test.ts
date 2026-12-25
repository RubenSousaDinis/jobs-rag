// PR 5ah (#55): choosing and ranking chunks must not read the TOAST relation.
//
// The server keeps the chunk heap and every index in shared buffers and has no room for TOAST, so a
// TOAST block a stage reads there can be a random disk read. The tsvs are inline since PR 1f, but the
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
import { andFilters, parseSearchRequest, type Filters, type SearchRequestInput } from "./filters";
import { candidateTiers, countCandidates, countJobs, isRare, queryTerms, SEARCH_DEPTH, explainTextTerms, explainCountCandidates, termWeight, textOptionsOf, textSide, tierSize, type TextTerm } from "./search";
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

  it("the candidate count reads a location filter from the jobs, not from the chunks", async () => {
    const f = filtersOf({ workplace: ["remote"], regions: ["Europe"] });
    const [out] = await db.sql<{ n: number }[]>`
      select count(*)::int as n from chunks
      where workplace = 'remote' and (pg_column_toast_chunk_id(countries) is not null or pg_column_toast_chunk_id(regions) is not null)`;
    expect(out!.n).toBeGreaterThan(0);
    const { blocks, result } = await blocksFor(() => countCandidates(one.sql, f, now));
    expect(result).toBeGreaterThan(0);
    expect(blocks).toBe(0);
  });

  it("the text side checks a location without reading the arrays the toaster moved out", async () => {
    // Remote jobs only: an index can't narrow by workplace, so the planner filters the rows it reads.
    const { kept } = await queryTerms(one.sql, "backend engineer payments");
    for (const f of [filtersOf({ regions: ["Europe"], workplace: ["remote"] }), filtersOf({ countries: ["PT"], includeUnknownLocation: true })]) {
      const opts = textOptionsOf(await countJobs(one.sql, f, now));
      const { blocks, result } = await blocksFor(() => textSide(one.sql, kept, f, now, opts));
      expect(result.length).toBeGreaterThan(0);
      expect(blocks).toBe(0);
      // Not vacuous: with the plain condition, the same search reads TOAST.
      const plain = await blocksFor(() => textSide(one.sql, kept, f, now, { ...opts, locationRowByRowMax: 0 }));
      expect(plain.blocks).toBeGreaterThan(0);
      expect(plain.result).toEqual(result);
    }
  });
});

describe("the plan stays cheap (PR 5ah)", () => {
  const terms: TextTerm[] = [{ word: "engin", df: 0.3 }];
  /** Tiers whose location is checked row by row, from the plan. */
  const rowByRow = async (words: TextTerm[], opts: Parameters<typeof textSide>[4]) =>
    (await explainTextTerms(one.sql, words, filtersOf({ countries: ["PT"] }), now, opts)).filter((l) => l.includes("pg_column_toast_chunk_id")).length;

  it("checks the location row by row only up to a number of rows, after the filters an index narrows by", async () => {
    // "engin" is in ~570 fixture chunks: more than 100 rows, but not once 1% of them are left.
    expect(await rowByRow(terms, {})).toBe(1);
    expect(await rowByRow(terms, { locationRowByRowMax: 100 })).toBe(0);
    expect(await rowByRow(terms, { locationRowByRowMax: 100, passIndexed: 0.01 })).toBe(1);
  });

  it("the number is for the whole search, not for each tier", async () => {
    const two: TextTerm[] = [{ word: "engin", df: 0.3 }, { word: "python", df: 0.02 }];
    // As the search sizes them, dead rows included: a vacuum can leave some behind (PR 5ac).
    const [both, either] = await one.sql.begin(async (tx) => {
      const t = tx as unknown as typeof one.sql;
      const [first, second] = candidateTiers(two);
      return [(await tierSize(t, first!))!, (await tierSize(t, second!))!] as const;
    });
    expect(both).toBeGreaterThan(0);
    // Each tier fits alone; together they are one row over.
    expect(await rowByRow(two, { locationRowByRowMax: both + either })).toBe(2);
    expect(await rowByRow(two, { locationRowByRowMax: both + either - 1 })).toBe(1);
  });

  // Vacuous where Postgres was built without JIT (Homebrew's); the project's image and CI have it.
  it("never compiles a statement (JIT)", async () => {
    const f = filtersOf({ countries: ["PT"], functions: ["design"] });
    // The smallest threshold, so any statement that may use JIT does.
    await one.sql`set jit_above_cost = 0`;
    try {
      const plans = [...(await explainTextTerms(one.sql, terms, f, now)), ...(await explainCountCandidates(one.sql, f, now))];
      expect(plans.filter((l) => l.startsWith("JIT"))).toEqual([]);
    } finally {
      await one.sql`reset jit_above_cost`;
    }
  });
});

const QUERIES = ["backend engineer payments", "customer support associate", "senior data scientist python", "OCaml compiler engineer", "nurse night shifts", "delivery driver van"];
const FILTERS: SearchRequestInput["filters"][] = [
  {},
  { countries: ["PT"] },
  { countries: ["DE"], includeUnknownLocation: true },
  { regions: ["Europe"], workplace: ["remote"] },
  { regions: ["EU"], workplace: ["remote"], includeUnknownWorkplace: true, includeUnknownLocation: true },
  { countries: ["US"], functions: ["engineering"], postedWithinDays: 60 },
  { regions: ["UK"], salaryMinEur: 50_000, includeNoSalary: true },
  { functions: ["engineering"], seniority: ["senior"] },
  { employmentTypes: ["PartTime"] },
  { companies: ["trundlepike"], regions: ["Europe"] },
];

/**
 * What the text side must return, written the plain way: every chunk holding a word and passing the
 * filters on its own columns, scored, no tiers, no jobs table. Same order whenever the words match
 * fewer chunks than the candidate cap, which is always on the fixture (1,561 chunks).
 */
const reference = (terms: readonly TextTerm[], f: Filters) => db.sql<{ id: string; job_id: string; rare: boolean }[]>`
  with t as (
    select w, to_tsquery('simple', quote_literal(w)) as q, wt, rare
    from unnest(${terms.map((t) => t.word)}::text[], ${terms.map((t) => termWeight(t.df))}::float8[], ${terms.map(isRare)}::bool[]) as x(w, wt, rare)
  )
  select c.id, c.job_id, s.rare from chunks c,
    lateral (select sum(t.wt * (1 + ln(ts_rank_cd('{0.1, 0.2, 1, 1}', c.tsv, t.q)))) as score, bool_or(t.rare) as rare
             from t where c.tsv @@ t.q) s
  where s.score is not null ${andFilters(db.sql, f, "c", "chunks", now)}
  order by s.score desc, ts_rank_cd(c.tsv, (select to_tsquery('simple', string_agg(quote_literal(w), ' | ')) from t)) desc, c.position, c.job_id, c.hash
  limit ${SEARCH_DEPTH}`;

describe("the results are those of the filters on the chunks (PR 5ah)", () => {
  it("60 searches rank the same chunks in the same order as the plain statement", async () => {
    let hits = 0;
    for (const raw of FILTERS) {
      const f = filtersOf(raw);
      const opts = textOptionsOf(await countJobs(one.sql, f, now));
      for (const query of QUERIES) {
        const { kept } = await queryTerms(one.sql, query);
        const got = await textSide(one.sql, kept, f, now, opts);
        const want = (await reference(kept, f)).map((r) => ({ id: Number(r.id), jobId: r.job_id, rare: r.rare }));
        expect(got, `${query} ${JSON.stringify(raw)}`).toEqual(want);
        hits += got.length;
      }
    }
    expect(hits).toBeGreaterThan(1_000);
  }, 60_000);

  it("with the cap binding, checking the location row by row picks the same candidates", async () => {
    const terms: TextTerm[] = [{ word: "engin", df: 0.3 }, { word: "python", df: 0.02 }];
    for (const raw of FILTERS.filter((x) => x?.countries || x?.regions)) {
      const f = filtersOf(raw);
      const opts = { ...textOptionsOf(await countJobs(one.sql, f, now)), candidates: 40 };
      const checked = await textSide(one.sql, terms, f, now, { ...opts, locationRowByRowMax: Infinity });
      expect(checked, JSON.stringify(raw)).toEqual(await textSide(one.sql, terms, f, now, { ...opts, locationRowByRowMax: 0 }));
    }
  });

  it("the candidate count is the chunks with a vector passing the filters on their own columns", async () => {
    // Some chunks still wait for their vector, as after a crawl; those don't count.
    await db.sql`update chunks set embedding = null where id % 7 = 0`;
    for (const raw of FILTERS) {
      const f = filtersOf(raw);
      const [want] = await db.sql<{ n: number }[]>`
        select count(*)::int as n from chunks c where c.embedding is not null ${andFilters(db.sql, f, "c", "chunks", now)}`;
      expect(await countCandidates(one.sql, f, now), JSON.stringify(raw)).toBe(want!.n);
    }
  });

  it("the crawl keeps a job's filter columns and its chunks' equal, which both rely on", async () => {
    const [r] = await db.sql<{ drifted: number; total: number }[]>`
      select count(*)::int as total, count(*) filter (where
        (c.workplace, c.countries, c.regions, c.function, c.seniority, c.salary_max_eur, c.published_at, c.employment_type) is distinct from
        (j.workplace, j.countries, j.regions, j.function, j.seniority, j.salary_max_eur, j.published_at, j.employment_type))::int as drifted
      from chunks c left join jobs j on j.id = c.job_id`;
    expect(r!.total).toBeGreaterThan(1_000);
    expect(r!.drifted).toBe(0);
  });
});
