// Search against the fixture corpus in a real Postgres (own database, dropped afterwards). PR 5.
// No keys, no network: text mode is real; the vector side runs on stand-in vectors (seeded random,
// meaningless), which prove plans, filters and row counts, never ranking quality.

import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { corpusJobs } from "../../../scripts/corpus/checks";
import { COMPANIES } from "../../../scripts/corpus/companies";
import { CORPUS_DATE } from "../../../scripts/corpus/generate";
import { NEEDLES } from "../../../scripts/corpus/needles";
import { expandLocationFilter, passesLocation } from "../normalise/regions";
import { connect } from "../db/client";
import { createTestDatabase, type TestDatabase } from "../db/test-support/db";
import { andFilters, parseSearchRequest, type SearchRequestInput } from "./filters";
import { queryHash, type QueryEmbedder } from "./query-cache";
import { VoyageError } from "./voyage";
import { rrf } from "./fuse";
import { sectionOf } from "./group";
import type { ChunkHit } from "./group";
import {
  appendNew,
  countCandidates,
  candidateTiers,
  explainTextTerms,
  jobIdBelow,
  planTiers,
  SLICE_HEADROOM,
  TIER_MAX_WORDS,
  tierSize,
  explainVectorSide,
  MATCHED_CHUNKS_MAX,
  NOTHING_CLOSE_SIMILARITY,
  queryTerms,
  RETRY_MAX_FILTERED_JOBS,
  search,
  shouldRetryDropped,
  MIN_DF,
  RARE_DF,
  rareTextList,
  termWeight,
  textSide,
  textSideAllThenAny,
  termsAndCorpus,
  vectorSide,
  type RetryInput,
  type TextTerm,
  type SearchResult,
} from "./search";
import { searchRequestSchema, searchResultSchema } from "./search-schema";
import { chunkVector, fillStandInVectors, loadFixtureCorpus, near, standInVector, voyageAnswer } from "./test-support/corpus";

let db: TestDatabase;
const now = () => new Date(CORPUS_DATE);
const corpus = corpusJobs(COMPANIES).filter((j) => j.normalised.isListed);
const idOf = new Map(corpus.map((j) => [j.ref, j.normalised.row.id]));
const refOf = new Map(corpus.map((j) => [j.normalised.row.id, j.ref]));

beforeAll(async () => {
  db = await createTestDatabase("search");
  await loadFixtureCorpus(db.sql);
  // The crawl leaves its rows in the word index's pending list. A vacuum moves them to the main index,
  // and until it ends a chunk can be counted in both (search-order.test.ts, PR 5w): tiers look larger
  // than they are, and the text side slices the wrong one. Autovacuum starts that vacuum when it
  // likes, and up to four tests below can fail if it's halfway (PR 5ad, #69). Done here, it has nothing
  // to move until fillStandInVectors, further down, rewrites every row.
  await db.sql`vacuum analyze chunks`;
}, 120_000);

afterAll(async () => {
  await db?.drop();
});

const run = (input: SearchRequestInput, embedder?: QueryEmbedder | null) => search({ sql: db.sql, embedder, now }, input);
const refs = (r: SearchResult) => r.jobs.map((j) => refOf.get(j.jobId) ?? j.jobId);

/** 1-based card ranks of `answers` in `r`, sorted; 0 for an answer not in the result. */
const ranksOf = (r: SearchResult, answers: readonly string[]) =>
  answers.map((a) => refs(r).indexOf(a) + 1).sort((x, y) => x - y);

// The query a job seeker would type for each exact-term needle. Written from the needle's idea, not
// from the ads.
const EXACT_QUERIES: Record<string, string> = {
  E1: "OCaml",
  E2: "Zig",
  E3: "COBOL mainframe",
  E4: "NEBOSH",
  E5: "HL7 FHIR",
  E6: "SOC 2",
  E7: "Thistlecove",
};

describe("text side: a rare word weighs more than a common one (PR 5g)", () => {
  const filters = parseSearchRequest({ query: "x" }).request.filters;
  // Two fixture words, chosen for their shapes (asserted below so a corpus change can't make the
  // tests vacuous): "kubernet" is in some chunks once and never twice; "python" is in some chunks
  // twice or more without "kubernet".
  const A = "kubernet";
  const B = "python";

  /** Each chunk's occurrences of `words`, read from its own tsv, not from the text side. */
  async function occurrences(ids: readonly number[], words: readonly string[]): Promise<Map<number, Map<string, number>>> {
    const rows = await db.sql<{ id: string; lexeme: string; n: number }[]>`
      select c.id, u.lexeme, cardinality(u.positions)::int as n
      from chunks c, unnest(c.tsv) u
      where c.id = any(${ids as number[]}::bigint[]) and u.lexeme = any(${words as string[]}::text[])`;
    const out = new Map<number, Map<string, number>>(ids.map((id) => [id, new Map()]));
    for (const r of rows) out.get(Number(r.id))!.set(r.lexeme, r.n);
    return out;
  }

  /** The score the text side is meant to rank by, computed here: Σ weight × (1 + ln occurrences). */
  const expected = (counts: Map<string, number>, terms: readonly TextTerm[]) =>
    terms.reduce((sum, t) => sum + (counts.has(t.word) ? termWeight(t.df) * (1 + Math.log(counts.get(t.word)!)) : 0), 0);

  async function ranked(terms: TextTerm[]) {
    const hits = await textSide(db.sql, terms, filters, now());
    const occ = await occurrences(hits.map((h) => h.id), terms.map((t) => t.word));
    return hits.map((h) => ({ id: h.id, counts: occ.get(h.id)!, score: expected(occ.get(h.id)!, terms) }));
  }

  it("marks a hit rare exactly when it contains a query word under RARE_DF", async () => {
    const terms = [{ word: A, df: RARE_DF / 2 }, { word: B, df: RARE_DF * 2 }];
    const hits = await textSide(db.sql, terms, filters, now());
    const occ = await occurrences(hits.map((h) => h.id), [A]);
    expect(hits.some((h) => h.rare) && hits.some((h) => !h.rare)).toBe(true);
    for (const h of hits) expect(h.rare, String(h.id)).toBe(occ.get(h.id)!.has(A));
    // df exactly at the threshold is not rare; an unknown df is not rare.
    const none = await textSide(db.sql, [{ word: A, df: RARE_DF }, { word: B, df: null }], filters, now());
    expect(none.every((h) => !h.rare)).toBe(true);
  });

  it("rareTextList: the rare hits in text order, and nothing without a vector list", () => {
    const hit = (id: number, rare: boolean) => ({ id, jobId: `j${id}`, heading: "", text: "", rare });
    const byText = [hit(1, false), hit(2, true), hit(3, false), hit(4, true)];
    expect(rareTextList([hit(9, false)], byText).map((h) => h.id)).toEqual([2, 4]);
    expect(rareTextList([], byText)).toEqual([]);
  });

  it("termWeight is ln(1 / df): rarer is heavier, unknown is the rarest, never negative", () => {
    expect(termWeight(0.0015)).toBeCloseTo(6.5, 1);
    expect(termWeight(0.082)).toBeCloseTo(2.5, 1);
    expect(termWeight(0.0015)).toBeGreaterThan(termWeight(0.029));
    expect(termWeight(null)).toBeCloseTo(Math.log(1 / MIN_DF), 9);
    expect(termWeight(0)).toBe(termWeight(null));
    expect(termWeight(1)).toBe(0);
    expect(termWeight(1.5)).toBe(0);
  });

  it("ranks chunks by Σ weight × (1 + ln occurrences), under both weightings", async () => {
    for (const terms of [
      [{ word: A, df: 0.001 }, { word: B, df: 0.05 }],
      [{ word: A, df: 0.05 }, { word: B, df: 0.001 }],
    ]) {
      const hits = await ranked(terms);
      expect(hits.length).toBeGreaterThan(10);
      for (let i = 1; i < hits.length; i++) expect(hits[i]!.score, `rank ${i + 1}`).toBeLessThanOrEqual(hits[i - 1]!.score + 1e-9);
    }
  });

  it("with one occurrence each, every chunk with the rare word comes before every chunk with only the common one", async () => {
    for (const [rare, common] of [[A, B], [B, A]] as const) {
      const hits = await ranked([{ word: rare, df: 0.001 }, { word: common, df: 0.08 }]);
      const onlyRare = hits.flatMap((h, i) => (h.counts.get(rare) === 1 && !h.counts.has(common) ? [i] : []));
      const onlyCommon = hits.flatMap((h, i) => (h.counts.get(common) === 1 && !h.counts.has(rare) ? [i] : []));
      expect(onlyRare.length, rare).toBeGreaterThan(0);
      expect(onlyCommon.length, common).toBeGreaterThan(0);
      expect(Math.max(...onlyRare), `${rare} over ${common}`).toBeLessThan(Math.min(...onlyCommon));
    }
  });

  it("a word said twice can outweigh a slightly rarer word said once (the logarithm, not presence alone)", async () => {
    // weight(A) = ln 100 = 4.6; weight(B) = ln 50 = 3.9, and 3.9 × (1 + ln 2) = 6.6 > 4.6.
    const hits = await ranked([{ word: A, df: 0.01 }, { word: B, df: 0.02 }]);
    const twiceB = hits.flatMap((h, i) => ((h.counts.get(B) ?? 0) >= 2 && !h.counts.has(A) ? [i] : []));
    const onceA = hits.flatMap((h, i) => (h.counts.get(A) === 1 && !h.counts.has(B) ? [i] : []));
    expect(twiceB.length).toBeGreaterThan(0);
    expect(onceA.length).toBeGreaterThan(0);
    expect(Math.max(...twiceB)).toBeLessThan(Math.min(...onceA));
  });
});

describe("text side: its cost is bounded by a candidate cap, not by how many chunks match (PR 5h)", () => {
  const filters = parseSearchRequest({ query: "x" }).request.filters;
  // "engin" is in a large share of the fixture's chunks, "python" and "kubernet" in a few: asserted
  // below, so a corpus change can't make these tests vacuous.
  const COMMON: TextTerm = { word: "engin", df: 0.05 };
  const MID: TextTerm = { word: "python", df: 0.02 };
  const RARE: TextTerm = { word: "kubernet", df: 0.005 };
  const CAP = 60;

  const matching = async (tsquery: string) =>
    (await db.sql<{ n: number }[]>`select count(*)::int as n from chunks where tsv @@ to_tsquery('simple', ${tsquery})`)[0]!.n;

  /** Rows the statement read from the heap: every Bitmap Heap Scan's rows, plus the ones its recheck threw away. */
  function heapRows(plan: readonly string[]): number {
    let n = 0;
    for (let i = 0; i < plan.length; i++) {
      const m = /Bitmap Heap Scan on chunks.*actual time=[\d.]+\.\.[\d.]+ rows=(\d+) loops=(\d+)/.exec(plan[i]!);
      if (!m) continue;
      n += Number(m[1]) * Number(m[2]);
      for (let j = i + 1; j < plan.length && !plan[j]!.includes("->"); j++) {
        const removed = /Rows Removed by (?:Index Recheck|Filter): (\d+)/.exec(plan[j]!);
        if (removed) n += Number(removed[1]);
      }
    }
    return n;
  }

  /** Chunks in the job-id slices' bitmaps (planTiers): every chunk of the jobs a slice covers. */
  function sliceRows(plan: readonly string[]): number {
    let n = 0;
    for (const line of plan) {
      const m = /Bitmap Index Scan on chunks_job_id_idx.*actual time=[\d.]+\.\.[\d.]+ rows=(\d+) loops=(\d+)/.exec(line);
      if (m) n += Number(m[1]) * Number(m[2]);
    }
    return n;
  }

  it("reads at most `candidates` chunks from the heap however many match", async () => {
    const terms = [COMMON, MID, RARE];
    expect(await matching("engin | python | kubernet")).toBeGreaterThan(3 * CAP);
    const plan = await explainTextTerms(db.sql, terms, filters, now(), { candidates: CAP });
    const tiers = candidateTiers(terms);
    const sizes = await db.sql.begin(async (tx) => {
      const out: (number | null)[] = [];
      for (const tier of tiers) out.push(await tierSize(tx as unknown as typeof db.sql, tier));
      return out;
    });
    // Printed with a failure: the number alone didn't say which plan ran (#69).
    const seen = `tier sizes ${sizes.join(", ")}\n${plan.join("\n")}`;
    // A sequential scan would read every chunk until the cap fills: on a tier few chunks hold, the whole table.
    expect(plan.some((l) => l.includes("Seq Scan on chunks")), seen).toBe(false);
    expect(heapRows(plan), seen).toBeGreaterThan(0);
    // The cap bounds the chunks the Limit takes, plus the sliced jobs' other chunks (#219). A slice
    // this small is read from the job-id index alone, with the tier's words as a filter, so the
    // slice's chunks without those words are read and dropped until the Limit fills. How many come
    // first is heap order, which the crawl's two workers change per build: 60 on most builds, 61 on
    // 3 in 30, and 70 (the whole slice) with the table rewritten in (job_id, hash) order. Bounded
    // by the slice's size, never by how many chunks match.
    expect(sliceRows(plan), seen).toBeLessThan(CAP);
    expect(heapRows(plan), seen).toBeLessThanOrEqual(CAP + sliceRows(plan));
    expect(await textSide(db.sql, terms, filters, now(), { candidates: CAP })).toHaveLength(CAP);
  });

  it("stops at `candidates` chunks when no tier is sliced", async () => {
    // Filters expected to pass 1% of the chunks make every tier look small enough to read whole, so
    // only the Limit is left to stop the read: in the test above, the slice hides a missing Limit.
    const terms = [COMMON, MID, RARE];
    const plan = await explainTextTerms(db.sql, terms, filters, now(), { candidates: CAP, passFraction: 0.01 });
    expect(sliceRows(plan), plan.join("\n")).toBe(0);
    expect(heapRows(plan), plan.join("\n")).toBe(CAP);
  });

  it("when the cap binds, chunks holding more of the query's words are taken first", async () => {
    const terms = [COMMON, MID, RARE];
    const both = await matching("engin & python");
    expect(both).toBeGreaterThan(0);
    expect(both).toBeLessThan(CAP);
    const hits = await textSide(db.sql, terms, filters, now(), { candidates: CAP });
    const [withBoth] = await db.sql<{ n: number }[]>`
      select count(*)::int as n from chunks
      where id = any(${hits.map((h) => h.id)}::bigint[]) and tsv @@ to_tsquery('simple', 'engin & python')`;
    // Every chunk holding two of the three words made the cut, though "engin" alone fills it many times over.
    expect(withBoth!.n).toBe(both);
  });

  it("keeps reading only the slice on a connection whose plan cache went generic (PR 5k)", async () => {
    // The service's pooled connections prepare every statement, and after five runs of one SQL text
    // Postgres may switch it to a generic plan, blind to the tsquery and to the slice's bound. For a
    // sliced tier that plan read the whole tier and filtered job ids afterwards: 147k chunks instead
    // of ~600 for a CV query on the stand-in, 8 s instead of 0.3 s. EXPLAIN always plans with the
    // values, so only the counters of a real textSide() call show it; forcing generic plans here is
    // what a pooled connection reaches by itself.
    //
    // The fixture (~1.5k chunks) is too small for the two plans to differ, so this reads a copy ×32
    // (as scripts/scale-standin.ts builds the stand-in): every word's share stays the fixture's.
    const COPIES = 32;
    const [cols] = await db.sql<{ list: string }[]>`
      select string_agg(case attname when 'id' then 'c.id + k::bigint * 100000000'
                                     when 'job_id' then 'case when k = 0 then c.job_id else md5(c.job_id::text || k)::uuid end'
                                     else 'c.' || quote_ident(attname) end, ', ' order by attnum) as list
      from pg_attribute where attrelid = 'chunks'::regclass and attnum > 0 and not attisdropped`;
    await db.sql.unsafe(`drop schema if exists scaled cascade; create schema scaled;
      create table scaled.chunks (like public.chunks);
      insert into scaled.chunks select ${cols!.list} from generate_series(0, ${COPIES - 1}) k, public.chunks c order by k, c.id;
      create unique index on scaled.chunks (job_id, hash);
      create index on scaled.chunks using gin (tsv);
      analyze scaled.chunks;`);
    // One common word: its one tier is large and its slice small, the shape of a CV query's last
    // tier ("any of 13 words": 147k chunks, slice 0.4%).
    const terms = [COMMON];
    const own = connect(db.url, { max: 1, searchPath: "scaled, public" });
    try {
      const heapBlocks = async () => {
        await own.sql`select pg_stat_force_next_flush()`;
        await own.sql`select 1`;
        await own.sql`select pg_stat_clear_snapshot()`;
        const [r] = await own.sql<{ n: string }[]>`
          select heap_blks_hit + heap_blks_read as n from pg_statio_all_tables where relid = 'scaled.chunks'::regclass`;
        return Number(r!.n);
      };
      const run = async () => {
        const before = await heapBlocks();
        const hits = await textSide(own.sql, terms, filters, now(), { candidates: CAP });
        return { ids: hits.map((h) => h.id), blocks: (await heapBlocks()) - before };
      };
      const custom = await run();
      await own.sql`set plan_cache_mode = force_generic_plan`;
      const generic = await run();
      expect(custom.ids.length).toBeGreaterThan(0);
      expect(generic.ids).toEqual(custom.ids);
      // The same plan's work, give or take the tier probes' single rows.
      expect(generic.blocks).toBeLessThanOrEqual(custom.blocks * 1.2);
    } finally {
      await own.close();
      await db.sql.unsafe("drop schema scaled cascade");
    }
  }, 60_000);
  it("below the cap, the result is exactly the uncapped one", async () => {
    const terms = [MID, RARE];
    const n = await matching("python | kubernet");
    expect(n).toBeGreaterThan(0);
    const exact = await textSide(db.sql, terms, filters, now(), { candidates: n });
    const generous = await textSide(db.sql, terms, filters, now(), { candidates: 100_000 });
    expect(exact.map((h) => h.id)).toEqual(generous.map((h) => h.id));
  });
});

describe("candidate tiers and their plan (PR 5h)", () => {
  const T = (word: string, df: number | null): TextTerm => ({ word, df });

  it("tiers go from every word to any word, rarest words deciding, and match exactly the chunks holding any word", async () => {
    const tiers = candidateTiers([T("engin", 0.05), T("kubernet", 0.005), T("python", 0.02)]);
    expect(tiers).toHaveLength(3);
    const counts = async (q: string) =>
      (await db.sql<{ n: number }[]>`select count(*)::int as n from chunks where tsv @@ to_tsquery('simple', ${q})`)[0]!.n;
    const sizes = await Promise.all(tiers.map(counts));
    // Disjoint and covering: the tiers add up to the OR of the words.
    expect(sizes.reduce((a, b) => a + b, 0)).toBe(await counts("engin | kubernet | python"));
    expect(sizes[0]).toBe(await counts("engin & kubernet & python"));
    // And the index alone sizes them the same.
    const fromIndex = await db.sql.begin((t) => Promise.all(tiers.map((tier) => tierSize(t as unknown as typeof db.sql, tier))));
    expect(fromIndex).toEqual(sizes);
  });

  it("past TIER_MAX_WORDS words, the rarest decide the tiers and every word still makes a chunk a candidate", async () => {
    const terms = Array.from({ length: TIER_MAX_WORDS + 2 }, (_, i) => T(`w${i}`, (i + 1) / 100));
    const tiers = candidateTiers(terms);
    expect(tiers).toHaveLength(TIER_MAX_WORDS);
    expect(tiers[0]).not.toContain("'w7'");
    expect(tiers.at(-1)).toContain("'w7'");
  });

  it("a quote or backslash in a word stays inside its operand", async () => {
    // The same tsquery as each word through quote_literal, the escaping the text side used before.
    const [row] = await db.sql<{ ours: string; theirs: string }[]>`
      select to_tsquery('simple', ${candidateTiers([T("it's", 0.01), T("a | !b", 0.02)])[0]!})::text as ours,
             to_tsquery('simple', quote_literal(${"it's"}) || ' & ' || quote_literal(${"a | !b"}))::text as theirs`;
    expect(row!.ours).toBe(row!.theirs);
    expect(row!.ours).not.toMatch(/[|!]/);
  });

  it("plan: tiers that fit are read whole, the first that doesn't is sliced to fill the cap, the rest unread", () => {
    expect(planTiers(["a", "b", "c"], [10, 20, 30], 100).map((p) => p.slice)).toEqual([1, 1, 1]);
    const plan = planTiers(["a", "b", "c", "d"], [10, 0, 1_000, 5_000], 100);
    expect(plan.map((p) => p.tsquery)).toEqual(["a", "c"]);
    expect(plan[1]!.slice).toBeCloseTo((90 * SLICE_HEADROOM) / 1_000, 9);
  });

  it("plan: the filters' pass rate shrinks what each tier is expected to hold", () => {
    expect(planTiers(["a", "b"], [100, 800], 100, 0.1).map((p) => p.slice)).toEqual([1, 1]);
    expect(planTiers(["a", "b"], [100, 1_000], 100, 0.5)[1]!.slice).toBeCloseTo((50 * SLICE_HEADROOM) / 500, 9);
  });

  it("jobIdBelow: the lowest share of the id space", () => {
    expect(jobIdBelow(0)).toBe("00000000-0000-0000-0000-000000000000");
    expect(jobIdBelow(0.5)).toBe("80000000-0000-0000-0000-000000000000");
    expect(jobIdBelow(1)).toBe("ffffffff-0000-0000-0000-000000000000");
  });
});

describe("text mode, no keys: exact-term needles", () => {
  it.each(NEEDLES.filter((n) => n.group === "exact-term").map((n) => [n.id, n] as const))(
    "%s: every answer at the top",
    async (id, needle) => {
      // About words, not age: E3's one answer is an ad older than 180 days, which PR 5q ranks one
      // place lower (search-stale.test.ts), so for E3 alone the demotion is off.
      const variant = id === "E3" ? { staleFactor: 1 } : undefined;
      const r = await search({ sql: db.sql, embedder: null, now, variant }, { query: EXACT_QUERIES[id]!, mode: "text" });
      expect(r.mode).toEqual({ requested: "text", used: "text", degraded: null });
      const n = needle.answers.length;
      // Ranks 1..n: the answers, and only they, fill the top of the list.
      expect(ranksOf(r, needle.answers)).toEqual(Array.from({ length: n }, (_, i) => i + 1));
    },
  );
});

// Each filter needle as the filter set a person (or PR 9's parser) would send.
const FILTER_REQUESTS: Record<string, NonNullable<SearchRequestInput["filters"]>> = {
  F1: { workplace: ["remote"], regions: ["EU"], functions: ["engineering"], seniority: ["senior"], salaryMinEur: 120_000 },
  F2: { workplace: ["hybrid"], countries: ["GB"], functions: ["data"], salaryMinEur: 95_000 },
  F3: { workplace: ["onsite"], countries: ["US"], functions: ["engineering"], seniority: ["intern", "junior"] },
  F4: { workplace: ["remote"], regions: ["Worldwide"], functions: ["design"] },
  F5: { workplace: ["hybrid"], countries: ["DE"], functions: ["sales"] },
};

async function sqlAnswerSets(filters: NonNullable<SearchRequestInput["filters"]>) {
  const { request } = parseSearchRequest({ query: "x", filters });
  const f = request.filters;
  const viaChunks = await db.sql<{ id: string }[]>`
    select distinct c.job_id as id from chunks c where true ${andFilters(db.sql, f, "c", "chunks", now())}`;
  const viaJobs = await db.sql<{ id: string }[]>`select j.id from jobs j where true ${andFilters(db.sql, f, "j", "jobs", now())}`;
  const toRefs = (rows: { id: string }[]) => rows.map((r) => refOf.get(r.id) ?? r.id).sort();
  return { chunks: toRefs(viaChunks), jobs: toRefs(viaJobs) };
}

describe("filters: the SQL and the TypeScript normalisers agree", () => {
  it.each(NEEDLES.filter((n) => n.group === "filter").map((n) => [n.id, n] as const))(
    "%s: SQL returns exactly the needle's answer set",
    async (id, needle) => {
      const fromTs = corpus.filter((j) => needle.filter!(j.normalised.row)).map((j) => j.ref).sort();
      expect(fromTs).toEqual([...needle.answers].sort());
      const fromSql = await sqlAnswerSets(FILTER_REQUESTS[id]!);
      expect(fromSql.chunks).toEqual(fromTs);
      expect(fromSql.jobs).toEqual(fromTs);
    },
  );

  it("a region filter for EU returns a job tagged only with country ES", async () => {
    const ref = "pebblestack/senior-backend-kotlin";
    const job = corpus.find((j) => j.ref === ref)!.normalised.row;
    expect(job.countries).toContain("ES");
    expect(job.regions).not.toContain("EU");
    expect((await sqlAnswerSets({ regions: ["EU"] })).jobs).toContain(ref);
    const r = await run({ query: "Kotlin backend", mode: "text", filters: { regions: ["EU"] } });
    expect(refs(r)).toContain(ref);
  });

  it("a country filter also matches region tags that contain it, through SQL as in TypeScript", async () => {
    const { request } = parseSearchRequest({ query: "x", filters: { countries: ["PT"] } });
    const expanded = expandLocationFilter(request.filters.countries, request.filters.regions);
    const fromTs = corpus.filter((j) => passesLocation(j.normalised.row, expanded)).map((j) => j.ref).sort();
    const euTaggedOnly = corpus.filter((j) => j.normalised.row.regions.includes("EU") && !j.normalised.row.countries.includes("PT"));
    expect(euTaggedOnly.length).toBeGreaterThan(0);
    for (const j of euTaggedOnly) expect(fromTs).toContain(j.ref);
    expect((await sqlAnswerSets({ countries: ["PT"] })).jobs).toEqual(fromTs);
    expect((await sqlAnswerSets({ countries: ["US"] })).jobs).toEqual(
      corpus.filter((j) => passesLocation(j.normalised.row, expandLocationFilter(["US"], []))).map((j) => j.ref).sort(),
    );
  });

  it("posted within N days matches the TypeScript count against the corpus date", async () => {
    const cutoff = Date.parse(CORPUS_DATE) - 30 * 86_400_000;
    const fromTs = corpus.filter((j) => j.normalised.row.publishedAt && j.normalised.row.publishedAt.getTime() >= cutoff).map((j) => j.ref).sort();
    expect(fromTs.length).toBeGreaterThan(0);
    expect((await sqlAnswerSets({ postedWithinDays: 30 })).jobs).toEqual(fromTs);
  });

  it("salary floor: no-salary jobs are out unless the toggle is on", async () => {
    const withSalary = corpus.filter((j) => (j.normalised.row.salaryMaxEur ?? -1) >= 100_000).length;
    const noSalary = corpus.filter((j) => j.normalised.row.salaryMaxEur === null).length;
    expect((await sqlAnswerSets({ salaryMinEur: 100_000 })).jobs).toHaveLength(withSalary);
    expect((await sqlAnswerSets({ salaryMinEur: 100_000, includeNoSalary: true })).jobs).toHaveLength(withSalary + noSalary);
  });

  it("workplace remote excludes unknown workplace unless the toggle is on", async () => {
    const remote = corpus.filter((j) => j.normalised.row.workplace === "remote").length;
    const unknown = corpus.filter((j) => j.normalised.row.workplace === null).length;
    expect(unknown).toBeGreaterThan(0);
    expect((await sqlAnswerSets({ workplace: ["remote"] })).jobs).toHaveLength(remote);
    expect((await sqlAnswerSets({ workplace: ["remote"], includeUnknownWorkplace: true })).jobs).toHaveLength(remote + unknown);
  });

  it("includeUnknownLocation adds the remote jobs that name no place, and only those (PR 5ag)", async () => {
    const placeless = (j: (typeof corpus)[number]) => j.normalised.row.regions.length === 0 && j.normalised.row.countries.length === 0;
    const added = corpus.filter((j) => placeless(j) && j.normalised.row.workplace === "remote").map((j) => j.ref);
    expect(added.length).toBeGreaterThan(0);

    const plain = (await sqlAnswerSets({ countries: ["PT"] })).jobs;
    const both = [...plain, ...added].sort();
    expect(await sqlAnswerSets({ countries: ["PT"], includeUnknownLocation: true })).toEqual({ chunks: both, jobs: both });
    // With another filter it is still and-ed: the `or` is inside the location condition's brackets.
    const hybrid = await sqlAnswerSets({ countries: ["PT"], includeUnknownLocation: true, workplace: ["hybrid"] });
    expect(hybrid).toEqual(await sqlAnswerSets({ countries: ["PT"], workplace: ["hybrid"] }));
    // Without a location filter it changes nothing.
    expect(await sqlAnswerSets({ includeUnknownLocation: true })).toEqual(await sqlAnswerSets({}));
  });

  // The fixture corpus has no place-less job that isn't remote, nor one with only one of the two tags
  // that fails the filter: rows written here, through the same SQL.
  it.each([
    ["remote, no tags", "remote", [], [], true],
    ["on-site, no tags", "onsite", [], [], false],
    ["hybrid, no tags", "hybrid", [], [], false],
    ["workplace not said, no tags", null, [], [], false],
    ["remote, another country", "remote", ["US"], [], false],
    ["remote, another region", "remote", [], ["APAC"], false],
    ["on-site, in the country", "onsite", ["PT"], [], true],
    ["remote, a region holding the country", "remote", [], ["EU"], true],
  ] as const)("includeUnknownLocation for a PT filter: %s", async (_label, workplace, countries, regions, passes) => {
    const { request } = parseSearchRequest({ query: "x", filters: { countries: ["PT"], includeUnknownLocation: true } });
    const rows = await db.sql`
      select 1 from (select ${workplace}::text as workplace, ${[...countries]}::text[] as countries, ${[...regions]}::text[] as regions) c
      where true ${andFilters(db.sql, request.filters, "c", "chunks", now())}`;
    expect(rows.length === 1).toBe(passes);
  });

  it("with includeUnknownLocation off, the location filter's SQL is the text it was before PR 5ag", async () => {
    const text = async (filters: object) => {
      const { request } = parseSearchRequest({ query: "x", filters });
      return (await db.sql`select 1 from chunks c where true ${andFilters(db.sql, request.filters, "c", "chunks", now())}`.describe()).string;
    };
    const before = `select 1 from chunks c where true and ("c".regions && $1::text[] or "c".countries && $2::text[])`;
    expect(await text({ countries: ["PT"] })).toBe(before);
    expect(await text({ countries: ["PT"], includeUnknownLocation: false })).toBe(before);
    expect(await text({ countries: ["PT"], includeUnknownLocation: true })).not.toBe(before);
    expect(await text({ includeUnknownLocation: true })).toBe("select 1 from chunks c where true ");
  });

  it("employment type and company, read from jobs, match the TypeScript rows", async () => {
    const contract = corpus.filter((j) => j.normalised.row.employmentType === "Contract").map((j) => j.ref).sort();
    expect(contract.length).toBeGreaterThan(0);
    expect(await sqlAnswerSets({ employmentTypes: ["Contract"] })).toEqual({ chunks: contract, jobs: contract });
    const windrow = corpus.filter((j) => j.ref.startsWith("windrow/")).map((j) => j.ref).sort();
    expect(await sqlAnswerSets({ companies: ["windrow"] })).toEqual({ chunks: windrow, jobs: windrow });
  });
});

describe("hostile input", () => {
  it("reaches SQL only as bound parameters, and changes nothing", async () => {
    const before = await db.sql<{ n: number }[]>`select (select count(*) from jobs)::int + (select count(*) from chunks)::int as n`;
    const hostile = {
      query: `'); drop table jobs; -- & | ! <-> :* "quoted"`,
      mode: "text" as const,
      filters: {
        workplace: ["remote", "remote') or 1=1 --"],
        countries: ["PT", "PT'); delete from chunks; --"],
        companies: ["windrow", "x' or '1'='1"],
        functions: ["engineering\"; drop table chunks; --"],
      },
    };
    const r = await run(hostile);
    expect(r.filtersDropped).toHaveLength(4);
    expect(r.filters.workplace).toEqual(["remote"]);
    expect(r.filters.companies).toEqual(["windrow"]);

    // The SQL text holds placeholders only; the values travel separately.
    const { request } = parseSearchRequest(hostile);
    const described = await db.sql`select 1 from chunks c where true ${andFilters(db.sql, request.filters, "c", "chunks", now())}`.describe();
    expect(described.string).toMatch(/\$1/);
    expect(described.string).not.toMatch(/drop|delete|windrow|remote|'1'/i);

    const after = await db.sql<{ n: number }[]>`select (select count(*) from jobs)::int + (select count(*) from chunks)::int as n`;
    expect(after[0]!.n).toBe(before[0]!.n);
  });
});

describe("control characters in the query", () => {
  it("are replaced by spaces before Postgres sees them (a NUL would fail the UTF-8 check)", async () => {
    const r = await run({ query: "OCaml\u0000\u0007 compiler\u001b", mode: "text" });
    expect(r.query).toBe("OCaml compiler");
    expect(r.jobs[0]!.textRank).toBe(1);
  });
});

describe("grouping and copies", () => {
  it("14 copies of one ad (trundlepike) occupy one card, which lists every copy", async () => {
    const r = await run({ query: "delivery driver cargo bike van", mode: "text" });
    const drivers = r.jobs.filter((j) => j.company.slug === "trundlepike" && j.title.startsWith("Delivery Driver"));
    expect(drivers).toHaveLength(1);
    expect(drivers[0]!.copies).toHaveLength(14);
    expect(new Set(drivers[0]!.copies.map((c) => c.jobUrl)).size).toBe(14);
    expect(r.counts.jobsRetrieved).toBeGreaterThan(r.counts.cards);
  });

  it("no two cards share a dedupe_key, for any query", async () => {
    for (const query of ["hub shift lead", "customer support", "delivery", "engineer"]) {
      const r = await run({ query, mode: "text" });
      const keys = corpus.filter((j) => r.jobs.some((c) => c.jobId === j.normalised.row.id)).map((j) => j.normalised.row.dedupeKey);
      expect(new Set(keys).size, query).toBe(keys.length);
    }
  });

  it("copies that fail the filters are not listed on the card", async () => {
    // The 8 Hub Shift Lead copies were posted on different dates: a date filter keeps only some.
    const all = await run({ query: "hub shift lead", mode: "text" });
    expect(all.jobs.find((j) => j.title === "Hub Shift Lead")!.copies).toHaveLength(8);
    const cutoff = Date.parse(CORPUS_DATE) - 60 * 86_400_000;
    const recent = corpus.filter((j) => j.normalised.row.title === "Hub Shift Lead" && j.normalised.row.publishedAt!.getTime() >= cutoff);
    expect(recent.length).toBeGreaterThan(0);
    expect(recent.length).toBeLessThan(8);
    const r = await run({ query: "hub shift lead", mode: "text", filters: { postedWithinDays: 60 } });
    const card = r.jobs.find((j) => j.title === "Hub Shift Lead")!;
    expect(card.copies.map((c) => c.jobId).sort()).toEqual(recent.map((j) => j.normalised.row.id).sort());
  });

  it("near-copies with slightly different text are NOT collapsed (dedupe_key is exact)", async () => {
    const r = await run({ query: "Customer Support Associate", mode: "text", filters: { companies: ["trundlepike"] } });
    expect(r.jobs.filter((j) => j.title === "Customer Support Associate")).toHaveLength(4);
  });

  it("each card carries what the panel shows", async () => {
    const r = await run({ query: "OCaml compiler", mode: "text", filters: { workplace: ["remote"] } });
    const card = r.jobs[0]!;
    expect(card).toMatchObject({ workplace: "remote", vectorRank: null });
    expect(card.textRank).toBe(1);
    expect(card.bestChunk.section).not.toBe("");
    expect(card.bestChunk.text.length).toBeGreaterThan(0);
    expect(card.company.name.length).toBeGreaterThan(0);
    expect(card.copies[0]!.jobUrl).toBe(card.jobUrl);
    expect(card.score).toBeCloseTo(1 / 61);
    expect(r.counts.jobsPassingFilters).toBe(corpus.filter((j) => j.normalised.row.workplace === "remote").length);
    expect(r.terms.kept.map((t) => t.word)).toEqual(["compil", "ocaml"]);
    expect(Object.keys(r.timings)).toEqual(expect.arrayContaining(["terms", "count", "text", "fuse", "details", "total"]));
  });

  it("drops terms over MAX_DF and reports their document frequency", async () => {
    const r = await run({ query: "experience with OCaml", mode: "text" });
    expect(r.terms.dropped.map((t) => t.word)).toContain("experi");
    expect(r.terms.dropped.every((t) => t.df! > 0.1)).toBe(true);
    expect(r.terms.kept.map((t) => t.word)).toContain("ocaml");
  });

  it("keeps every term when all are over MAX_DF, rather than searching for nothing", async () => {
    const r = await run({ query: "experience", mode: "text" });
    expect(r.terms.allCommon).toBe(true);
    expect(r.jobs.length).toBeGreaterThan(0);
  });
});

describe("common words inside a small filtered set (PR 5d)", () => {
  // Gold query F01, word for word: the filters pass exactly the F1 needle's two jobs, both right.
  const F01 = { query: "senior software engineer", mode: "text" as const, filters: FILTER_REQUESTS.F1! };
  const F1 = NEEDLES.find((n) => n.id === "F1")!;

  it("F01: text mode returns both right jobs, though 'senior' and 'engineer' are common in the corpus", async () => {
    const r = await run(F01);
    expect(r.counts.jobsPassingFilters).toBe(2);
    expect(r.terms.kept.map((t) => t.word)).toEqual(["softwar"]);
    expect(r.terms.dropped.map((t) => t.word).sort()).toEqual(["engin", "senior"]);
    expect(ranksOf(r, F1.answers)).toEqual([1, 2]);
    // What the panel shows: the dropped words were searched in a second pass, and why.
    expect(r.terms.retried).toEqual({ firstPassHits: 0, firstPassJobs: 0, jobsPassingFilters: 2 });
  });

  it("what the second pass adds ranks after everything the kept words found", async () => {
    // Pebblestack: under RETRY_MAX_FILTERED_JOBS jobs; "kotlin" is in some of them, "engineer" is
    // over MAX_DF. Asserted, so a corpus change can't make this vacuous.
    const input = { query: "kotlin engineer", mode: "text" as const, filters: { companies: ["pebblestack"] } };
    const r = await run(input);
    expect(r.terms.dropped.map((t) => t.word)).toEqual(["engin"]);
    expect(r.terms.retried!.firstPassJobs).toBeGreaterThan(0);
    expect(r.terms.retried!.firstPassJobs).toBeLessThan(r.counts.jobsPassingFilters);
    const { request } = parseSearchRequest(input);
    const first = await textSide(db.sql, [{ word: "kotlin", df: null }], request.filters, now());
    const firstJobs = [...new Set(first.map((h) => h.jobId))];
    expect(r.jobs.length).toBeGreaterThan(firstJobs.length);
    expect(new Set(r.jobs.slice(0, firstJobs.length).map((j) => j.jobId))).toEqual(new Set(firstJobs));
    expect(r.text.hits).toBeGreaterThan(first.length);
    // Every first-pass chunk keeps its first-pass rank (re-ranking all words would move them), and
    // every added chunk ranks below them all.
    const firstRank = new Map(first.map((h, i) => [h.id, i + 1]));
    const shown = r.jobs.flatMap((j) => j.matchedChunks!);
    expect(shown.some((c) => !firstRank.has(c.id))).toBe(true);
    for (const c of shown) {
      if (firstRank.has(c.id)) expect(c.textRank, `chunk ${c.id}`).toBe(firstRank.get(c.id));
      else expect(c.textRank!).toBeGreaterThan(first.length);
    }
  });

  it("without filters nothing changes: a kept word matching nothing still returns nothing", async () => {
    const r = await run({ query: "senior zzqxv engineer", mode: "text" });
    expect(r.terms.dropped.length).toBeGreaterThan(0);
    expect(r.terms.retried).toBeNull();
    expect(r.jobs).toHaveLength(0);
  });

  it("a broad filter (over RETRY_MAX_FILTERED_JOBS jobs) keeps today's behaviour", async () => {
    const r = await run({ query: "senior zzqxv engineer", mode: "text", filters: { workplace: ["remote"] } });
    expect(r.counts.jobsPassingFilters).toBeGreaterThan(RETRY_MAX_FILTERED_JOBS);
    expect(r.terms.retried).toBeNull();
    expect(r.jobs).toHaveLength(0);
  });

  it("no second pass when the kept words already found every filtered job (F02)", async () => {
    const r = await run({ query: "data scientist", mode: "text", filters: FILTER_REQUESTS.F2! });
    expect(r.terms.dropped.map((t) => t.word)).toEqual(["data"]);
    expect(r.counts.jobsPassingFilters).toBe(2);
    expect(r.terms.retried).toBeNull();
  });
});

describe("shouldRetryDropped", () => {
  const base: RetryInput = { used: "text", filtered: true, droppedWords: 2, jobsPassingFilters: 2, firstPassHits: 0, firstPassJobs: 0 };

  it("retries F01's case", () => {
    expect(shouldRetryDropped(base)).toBe(true);
  });

  it.each([
    ["hybrid", { used: "hybrid" }],
    ["vector", { used: "vector" }],
    ["no filters", { filtered: false }],
    ["nothing dropped", { droppedWords: 0 }],
    ["a filter over the cap", { jobsPassingFilters: RETRY_MAX_FILTERED_JOBS + 1 }],
    ["every filtered job already found", { jobsPassingFilters: 3, firstPassJobs: 3, firstPassHits: 9 }],
    ["the first pass filled the depth", { jobsPassingFilters: 40, firstPassJobs: 20, firstPassHits: 200 }],
  ] satisfies [string, Partial<RetryInput>][])("not with %s", (_label, change) => {
    expect(shouldRetryDropped({ ...base, ...change })).toBe(false);
  });

  it("at the cap exactly, it still retries", () => {
    expect(shouldRetryDropped({ ...base, jobsPassingFilters: RETRY_MAX_FILTERED_JOBS, firstPassJobs: RETRY_MAX_FILTERED_JOBS - 1, firstPassHits: 5 })).toBe(true);
  });

  it("appendNew keeps the first list's order, skips repeats, and stops at the depth", () => {
    const hit = (id: number): ChunkHit => ({ id, jobId: `j${id}` });
    expect(appendNew([hit(3), hit(1)], [hit(1), hit(2), hit(3), hit(4)]).map((h) => h.id)).toEqual([3, 1, 2, 4]);
    const many = Array.from({ length: 250 }, (_, i) => hit(i + 1));
    expect(appendNew([hit(1000)], many)).toHaveLength(200);
  });
});

describe("matched passages on the card (PR 5c)", () => {
  // "senior backend python" in text mode: on the fixtures its top jobs match 7–11 chunks each, past
  // the cap, and others match 1 (asserted below, so a corpus change can't make this vacuous).
  const QUERY = { query: "senior backend python", mode: "text" as const };

  it("lists up to MATCHED_CHUNKS_MAX chunks, while chunksMatched stays the true count", async () => {
    const r = await run(QUERY);
    expect(r.jobs.some((j) => j.chunksMatched > MATCHED_CHUNKS_MAX)).toBe(true);
    expect(r.jobs.some((j) => j.chunksMatched < MATCHED_CHUNKS_MAX)).toBe(true);
    for (const j of r.jobs) expect(j.matchedChunks).toHaveLength(Math.min(j.chunksMatched, MATCHED_CHUNKS_MAX));
  });

  it("puts them best first: the best chunk leads, scores fall, text ranks rise", async () => {
    const r = await run(QUERY);
    for (const j of r.jobs) {
      const m = j.matchedChunks!;
      const { score, ...first } = m[0]!;
      expect(first).toEqual(j.bestChunk);
      expect(score).toBe(j.score);
      // Text mode: a chunk's score is 1/(60 + its text rank), so scores are distinct and strictly fall.
      for (let i = 1; i < m.length; i++) {
        expect(m[i]!.score).toBeLessThan(m[i - 1]!.score);
        expect(m[i]!.textRank!).toBeGreaterThan(m[i - 1]!.textRank!);
      }
    }
  });

  it("each chunk carries its own ranks and score, from the card's own job", async () => {
    const r = await run(QUERY);
    const ids = r.jobs.flatMap((j) => j.matchedChunks!.map((c) => c.id));
    const rows = await db.sql<{ id: string; job_id: string; heading: string; text: string }[]>`
      select id, job_id, heading, text from chunks where id = any(${ids}::bigint[])`;
    const byId = new Map(rows.map((c) => [Number(c.id), c]));
    for (const j of r.jobs) {
      for (const c of j.matchedChunks!) {
        expect(byId.get(c.id)).toMatchObject({ job_id: j.jobId, heading: c.heading, text: c.text });
        expect(c.section).toBe(sectionOf(c.heading));
        // Text mode: no vector rank anywhere, a text rank everywhere, and the RRF score of that rank.
        expect(c.vectorRank).toBeNull();
        expect(c.textRank).not.toBeNull();
        expect(c.score).toBeCloseTo(1 / (60 + c.textRank!), 12);
      }
    }
  });

  it("chunksTotal is the job's chunk count in the corpus, not the matched ones", async () => {
    const r = await run(QUERY);
    const rows = await db.sql<{ job_id: string; n: number }[]>`
      select job_id, count(*)::int as n from chunks where job_id = any(${r.jobs.map((j) => j.jobId)}::uuid[]) group by job_id`;
    const total = new Map(rows.map((t) => [t.job_id, t.n]));
    for (const j of r.jobs) {
      expect(j.chunksTotal).toBe(total.get(j.jobId));
      expect(j.chunksTotal!).toBeGreaterThanOrEqual(j.chunksMatched);
    }
    expect(r.jobs.some((j) => j.chunksTotal! > j.chunksMatched)).toBe(true);
  });

  it("the card carries the job's department and location tags, for the filter lines", async () => {
    const r = await run({ query: "Kotlin backend", mode: "text", filters: { regions: ["EU"] } });
    for (const j of r.jobs) {
      const row = corpus.find((c) => c.normalised.row.id === j.jobId)!.normalised.row;
      expect(j).toMatchObject({ department: row.department, countries: row.countries, regions: row.regions });
    }
    const pebble = r.jobs.find((j) => refOf.get(j.jobId) === "pebblestack/senior-backend-kotlin")!;
    expect(pebble.countries).toContain("ES"); // why it passed EU: a member country, no EU tag
    expect(pebble.regions).not.toContain("EU");
  });

  it("20 cards stay far below the client's 2 MB response cap", async () => {
    for (const query of ["senior backend python", "engineer", "customer support"]) {
      const r = await run({ query, mode: "text", limit: 20 });
      expect(r.jobs).toHaveLength(20);
      expect(Buffer.byteLength(JSON.stringify(r))).toBeLessThan(200_000);
    }
  });
});

describe("degraded modes", () => {
  it("text mode works with no embedder and says nothing is degraded", async () => {
    const r = await run({ query: "NEBOSH", mode: "text" }, null);
    expect(r.mode).toEqual({ requested: "text", used: "text", degraded: null });
    expect(r.embedding.source).toBe("none");
  });

  it("hybrid with no embedder runs text-only and says so", async () => {
    const r = await run({ query: "NEBOSH" }, null);
    expect(r.mode.used).toBe("text");
    expect(r.mode.degraded?.reason).toBe("no-embedder");
  });

  it("hybrid with a failing embedder returns the text results and says why, as a kind", async () => {
    const failing: QueryEmbedder = async () => {
      throw new VoyageError("Voyage 503: upstream says no", "http", 503);
    };
    const text = await run({ query: "NEBOSH", mode: "text" });
    const r = await run({ query: "NEBOSH" }, failing);
    expect(r.mode).toEqual({ requested: "hybrid", used: "text", degraded: { reason: "embedder-failed", detail: "provider_error" } });
    expect(r.jobs.map((j) => j.jobId)).toEqual(text.jobs.map((j) => j.jobId));
  });

  it("an embedder returning the wrong dimension counts as a failure: bad_embedding", async () => {
    const r = await run({ query: "NEBOSH", noCache: true }, async () => ({ embedding: [1, 2, 3], tokens: 3 }));
    expect(r.mode.degraded).toEqual({ reason: "embedder-failed", detail: "bad_embedding" });
  });

  it.each([
    ["a 429", new VoyageError("Voyage 429: MARKER-prov-5e1 slow down", "rate_limited", 429), "rate_limited"],
    ["a network error", new VoyageError("MARKER-prov-5e1 getaddrinfo", "network"), "provider_error"],
    ["a timeout", Object.assign(new Error("MARKER-prov-5e1 aborted"), { name: "TimeoutError" }), "timeout"],
    ["any other error", new TypeError("MARKER-prov-5e1 cannot read x"), "internal"],
  ] as const)("%s → %s, and the provider's message is nowhere in the result", async (_label, error, kind) => {
    const r = await run({ query: "NEBOSH", noCache: true }, async () => {
      throw error;
    });
    expect(r.mode.degraded).toEqual({ reason: "embedder-failed", detail: kind });
    expect(JSON.stringify(r)).not.toContain("MARKER");
  });

  it("no embedder: not_configured", async () => {
    const r = await run({ query: "NEBOSH" }, null);
    expect(r.mode.degraded).toEqual({ reason: "no-embedder", detail: "not_configured" });
  });
});

describe("vector side, on stand-in vectors", () => {
  // Remote design jobs open worldwide: 2 jobs, under 1% of the corpus' chunks (asserted below).
  const RARE = FILTER_REQUESTS.F4!;
  let target: { id: number; jobId: string; vector: number[] };

  beforeAll(async () => {
    await fillStandInVectors(db.sql);
    const [row] = await db.sql<{ id: string; job_id: string }[]>`
      select c.id, c.job_id from chunks c where c.job_id = ${idOf.get("paperlantern/compiler-engineer")!} order by c.position limit 1`;
    target = { id: Number(row!.id), jobId: row!.job_id, vector: await chunkVector(db.sql, Number(row!.id)) };
  }, 60_000);

  const pointing = (v: number[], calls: string[] = []): QueryEmbedder => async (text) => {
    calls.push(text);
    return { embedding: voyageAnswer(v), tokens: 7 };
  };

  it("vector mode puts the chunk nearest to the query embedding first", async () => {
    const r = await run({ query: "anything", mode: "vector", noCache: true }, pointing(near(target.vector, 1)));
    expect(r.mode.used).toBe("vector");
    expect(r.jobs[0]!.jobId).toBe(target.jobId);
    expect(r.jobs[0]!.bestChunk).toMatchObject({ id: target.id, vectorRank: 1, textRank: null });
    expect(r.vector).toMatchObject({ path: "hnsw", candidates: null, hits: 200 });
  });

  it("hybrid fuses both lists and reports both ranks", async () => {
    const r = await run({ query: "OCaml compiler", noCache: true }, pointing(near(target.vector, 2)));
    expect(r.mode).toEqual({ requested: "hybrid", used: "hybrid", degraded: null });
    const card = r.jobs.find((j) => j.jobId === target.jobId)!;
    expect(card.vectorRank).toBe(1);
    expect(card.textRank).not.toBeNull();
    expect(r.jobs[0]!.jobId).toBe(target.jobId);
  });

  it("hybrid: a chunk with a rare query word gets a third RRF term, at its rank among the rare text hits (PR 5g)", async () => {
    const input = { query: "kotlin developer", vectorPath: "exact", noCache: true } as const;
    const r = await run(input, pointing(near(target.vector, 9)));
    expect(r.mode.used).toBe("hybrid");
    const { request } = parseSearchRequest(input);
    const terms = await queryTerms(db.sql, request.query);
    // Asserted, so a corpus change can't make this vacuous: "kotlin" is rare, and not every hit has it.
    expect(terms.kept.find((t) => t.word === "kotlin")!.df!).toBeLessThan(RARE_DF);
    const byText = await textSide(db.sql, terms.kept, request.filters, now());
    const rare = byText.filter((h) => h.rare);
    expect(rare.length).toBeGreaterThan(0);
    expect(rare.length).toBeLessThan(byText.length);
    const rareRank = new Map(rare.map((h, i) => [h.id, i + 1]));
    const term = (rank: number | null | undefined) => (rank ? 1 / (60 + rank) : 0);
    let boosted = 0;
    for (const card of r.jobs) {
      const c = card.bestChunk;
      const extra = term(rareRank.get(c.id));
      if (extra > 0) boosted++;
      expect(card.score, card.title).toBeCloseTo(term(c.vectorRank) + term(c.textRank) + extra, 12);
    }
    expect(boosted).toBeGreaterThan(0);
  });

  it("hybrid: each matched chunk's ranks are its positions in the two raw lists, not swapped", async () => {
    const embedding = near(target.vector, 6);
    const input = { query: "OCaml compiler", vectorPath: "exact", noCache: true } as const;
    const r = await run(input, pointing(embedding));
    const { request } = parseSearchRequest(input);
    const terms = await queryTerms(db.sql, request.query);
    const byText = (await textSide(db.sql, terms.kept, request.filters, now())).map((c) => c.id);
    const byVector = (await vectorSide(db.sql, embedding, request.filters, now(), "exact")).map((c) => c.id);
    const rankIn = (list: number[], id: number) => (list.indexOf(id) < 0 ? null : list.indexOf(id) + 1);
    let both = 0;
    for (const j of r.jobs) {
      for (const c of j.matchedChunks!) {
        expect([c.vectorRank, c.textRank]).toEqual([rankIn(byVector, c.id), rankIn(byText, c.id)]);
        if (c.vectorRank !== null && c.textRank !== null) both++;
      }
    }
    expect(both).toBeGreaterThan(0); // some chunk is in both lists, so a swap would show
    const card = r.jobs.find((j) => j.jobId === target.jobId)!;
    // The nearest chunk is on its job's card at vector rank 1, but not always first there: a chunk
    // at vector rank 3 and text rank 1 has the higher fused score (issue #31). Fused order is what
    // the card promises.
    expect(card.matchedChunks!.find((c) => c.id === target.id)).toMatchObject({ vectorRank: 1 });
    for (const j of r.jobs) {
      const scores = j.matchedChunks!.map((c) => c.score);
      expect(scores).toEqual([...scores].sort((a, b) => b - a));
    }
  });

  it("with HNSW forced and a filter matching < 1% of chunks, returns every matching row, as the exact scan does", async () => {
    const { request } = parseSearchRequest({ query: "x", filters: RARE });
    const [total] = await db.sql<{ n: number }[]>`select count(*)::int as n from chunks where embedding is not null`;
    const candidates = await countCandidates(db.sql, request.filters, now());
    expect(candidates).toBeGreaterThan(0);
    expect(candidates / total!.n).toBeLessThan(0.01);

    const q = near(target.vector, 3); // a query far from every candidate: the hard case
    const hnsw = await vectorSide(db.sql, q, request.filters, now(), "hnsw");
    const exact = await vectorSide(db.sql, q, request.filters, now(), "exact");
    expect(hnsw).toHaveLength(candidates);
    expect(hnsw.map((h) => h.id)).toEqual(exact.map((h) => h.id));

    const hnswPlan = (await explainVectorSide(db.sql, q, request.filters, now(), "hnsw")).join("\n");
    const exactPlan = (await explainVectorSide(db.sql, q, request.filters, now(), "exact")).join("\n");
    expect(hnswPlan).toMatch(/Index Scan using chunks_embedding_hnsw_idx/);
    expect(exactPlan).not.toMatch(/chunks_embedding_hnsw_idx/);
  });

  it("without strict_order, the same forced HNSW query loses rows (the vagas PR 4 case)", async () => {
    const { request } = parseSearchRequest({ query: "x", filters: RARE });
    const candidates = await countCandidates(db.sql, request.filters, now());
    const q = near(target.vector, 3);
    const rows = await db.sql.begin(async (tx) => {
      // The default: hnsw.iterative_scan off, ef_search 40. Only the sort is disabled, to force the index.
      await tx`select set_config('enable_sort', 'off', true)`;
      return tx`
        select c.id from chunks c
        where c.embedding is not null ${andFilters(db.sql, request.filters, "c", "chunks", now())}
        order by c.embedding <=> ${`[${q.join(",")}]`}::halfvec limit 200`;
    });
    expect(rows.length).toBeLessThan(candidates);
  });

  it("a result is plain JSON: it survives a JSON round trip and still parses with the schema", async () => {
    const inputs: SearchRequestInput[] = [
      { query: "OCaml compiler", noCache: true, filters: { workplace: ["remote"], postedWithinDays: 3_650 } },
      { query: "hub shift lead", mode: "text", filters: { salaryMinEur: 1, includeNoSalary: true } },
      { query: "zzzz-no-such-word", mode: "text" },
    ];
    for (const input of inputs) {
      // The service validates the request it receives with the exported schema.
      expect(searchRequestSchema.safeParse(JSON.parse(JSON.stringify(input))).success).toBe(true);
      const r = await run(input, pointing(near(target.vector, 4)));
      const wire = JSON.parse(JSON.stringify(r)) as unknown;
      expect(wire).toEqual(r);
      for (const j of r.jobs) expect(j.matchedChunks!.length * j.chunksTotal!).toBeGreaterThan(0);
      expect(searchResultSchema.parse(wire)).toEqual(r);
    }
  });

  // Pins the ranking against the definition (spec §7), recomputed here from the two raw chunk lists
  // with nothing from group.ts: RRF over chunks, a job at its first (best) chunk, one card per
  // dedupe_key at its best job, then (PR 5q) a card whose every retrieved copy is older than 180
  // days at 0.9 of its score. Whatever the card carries (PR 5c added the matched passages), the
  // same query must return the same jobs in the same order. Passed on main before PR 5c too.
  it.each([
    ["text", { query: "senior backend python", mode: "text" }],
    ["text", { query: "customer support", mode: "text" }],
    ["text", { query: "delivery driver cargo bike van", mode: "text" }],
    ["text", { query: "engineer", mode: "text", filters: { workplace: ["remote"] } }],
    ["hybrid", { query: "senior backend python", vectorPath: "exact" }],
    ["hybrid", { query: "hub shift lead", vectorPath: "exact" }],
    ["hybrid", { query: "data analyst sql", vectorPath: "exact", filters: { regions: ["EU"] } }],
  ] satisfies [string, SearchRequestInput][])("ranking is RRF → best chunk → collapse copies (%s: %j)", async (_mode, input) => {
    const embedding = near(target.vector, 5);
    const r = await run({ ...input, noCache: true, limit: 20 }, pointing(embedding));
    const { request } = parseSearchRequest(input);
    const terms = await queryTerms(db.sql, request.query);
    const byText = await textSide(db.sql, terms.kept, request.filters, now());
    const byVector = request.mode === "text" ? [] : await vectorSide(db.sql, embedding, request.filters, now(), "exact");
    const fused = rrf<ChunkHit>([byVector, byText]);
    const scoreOf = new Map<string, number>();
    for (const f of fused) if (!scoreOf.has(f.item.jobId)) scoreOf.set(f.item.jobId, f.score);
    const jobsInOrder = [...scoreOf.keys()];
    const keys = await db.sql<{ id: string; dedupe_key: string; published_at: Date }[]>`select id, dedupe_key, published_at from jobs where id = any(${jobsInOrder}::uuid[])`;
    const keyOf = new Map(keys.map((k) => [k.id, k.dedupe_key]));
    const old = new Set(keys.filter((k) => now().getTime() - new Date(k.published_at).getTime() > 180 * 86_400_000).map((k) => k.id));
    const copiesOf = Map.groupBy(jobsInOrder, (id) => keyOf.get(id)!);
    const seen = new Set<string>();
    const expected = jobsInOrder
      .filter((id) => !seen.has(keyOf.get(id)!) && !!seen.add(keyOf.get(id)!))
      .map((id) => ({ id, s: scoreOf.get(id)! * (copiesOf.get(keyOf.get(id)!)!.every((c) => old.has(c)) ? 0.9 : 1) }))
      .sort((a, b) => b.s - a.s)
      .map((c) => c.id)
      .slice(0, 20);
    expect(expected.length).toBeGreaterThan(3);
    expect(r.jobs.map((j) => j.jobId)).toEqual(expected);
  });

  it("hybrid never runs the PR 5d second pass: the vector side's exact scan covers a small filter", async () => {
    const r = await run({ query: "senior software engineer", noCache: true, filters: FILTER_REQUESTS.F1 }, pointing(near(target.vector, 7)));
    expect(r.mode.used).toBe("hybrid");
    expect(r.terms.dropped.length).toBeGreaterThan(0);
    expect(r.terms.retried).toBeNull();
    expect(r.text.hits).toBe(0);
    expect(r.vector.path).toBe("exact");
    expect(r.jobs.length).toBe(2);
  });

  describe("closeness: is anything close to the words? (PR 5m, issue #68)", () => {
    // A random direction: on stand-in vectors (random too) its best cosine is a few σ of 1/√256 ≈ 0.06.
    const far = standInVector(987_654);
    const NONSENSE = "zxqv flurb glorp wibblequat";
    const cosine = (a: readonly number[], b: readonly number[]) =>
      a.reduce((s, x, i) => s + x * b[i]!, 0) / (Math.hypot(...a) * Math.hypot(...b));

    it("flags a query whose words are in no chunk and whose nearest chunk is far", async () => {
      const r = await run({ query: NONSENSE, noCache: true }, pointing(far));
      expect(r.text.hits).toBe(0);
      expect(r.closeness!.bestSimilarity!).toBeLessThan(NOTHING_CLOSE_SIMILARITY);
      expect(r.closeness).toMatchObject({ nothingClose: true, textMatched: false });
      // Results stay: a false positive must never hide the jobs.
      expect(r.jobs.length).toBeGreaterThan(0);
    });

    it("bestSimilarity is the cosine similarity of the nearest chunk to the query", async () => {
      const q = near(target.vector, 11);
      const r = await run({ query: NONSENSE, noCache: true, vectorPath: "exact" }, pointing(q));
      // Stored vectors are float16: close, not equal.
      expect(r.closeness!.bestSimilarity!).toBeCloseTo(cosine(q, target.vector), 2);
      expect(r.closeness!.bestSimilarity!).toBeGreaterThan(0.9);
      expect(r.closeness!.nothingClose).toBe(false);
    });

    it("does not flag a typo'd query when one of its words is in the corpus, however far the vector", async () => {
      const r = await run({ query: "bakend enginer berlin", noCache: true }, pointing(far));
      expect(r.closeness!.bestSimilarity!).toBeLessThan(NOTHING_CLOSE_SIMILARITY);
      expect(r.closeness).toMatchObject({ nothingClose: false, textMatched: true });
    });

    it("counts a word the filters hide as matched: the words are in the corpus, the filters chose the jobs", async () => {
      // The PR 5d case above: the kept words find none of the filtered jobs.
      const r = await run({ query: "senior software engineer", noCache: true, filters: FILTER_REQUESTS.F1 }, pointing(far));
      expect(r.text.hits).toBe(0);
      expect(r.closeness).toMatchObject({ nothingClose: false, textMatched: true });
    });

    it("never flags without a vector (text mode) or without words (stop words only)", async () => {
      const text = await run({ query: NONSENSE, mode: "text" });
      expect(text.closeness).toEqual({ nothingClose: false, bestSimilarity: null, textMatched: false });
      const stop = await run({ query: "the of and", noCache: true }, pointing(far));
      expect(stop.terms.kept.length + stop.terms.dropped.length).toBe(0);
      expect(stop.closeness!.nothingClose).toBe(false);
    });
  });

  it("auto picks the exact scan below the candidate threshold and HNSW without filters", async () => {
    const filtered = await run({ query: "x", mode: "vector", noCache: true, filters: FILTER_REQUESTS.F5 }, pointing(target.vector));
    expect(filtered.vector.path).toBe("exact");
    expect(filtered.vector.candidates).toBeGreaterThan(0);
    const unfiltered = await run({ query: "x", mode: "vector", noCache: true }, pointing(target.vector));
    expect(unfiltered.vector.path).toBe("hnsw");
  });
});

describe("query cache", () => {
  const embedderCounting = (calls: string[]): QueryEmbedder => async (text) => {
    calls.push(text);
    return { embedding: Array.from({ length: 512 }, (_, i) => (i === 0 ? 1 : 0)), tokens: 5 };
  };

  it("the second identical query makes 0 embedder calls", async () => {
    const calls: string[] = [];
    const first = await run({ query: "staff  platform engineer " }, embedderCounting(calls));
    const second = await run({ query: " staff platform   engineer" }, embedderCounting(calls));
    expect(calls).toEqual(["staff platform engineer"]);
    expect(first.embedding).toEqual({ source: "embedder", tokens: 5 });
    expect(second.embedding).toEqual({ source: "cache", tokens: 0 });
    const [row] = await db.sql<{ model: string; text: string; created_at: string; is_date: boolean }[]>`
      select model, text, created_at::text, pg_typeof(created_at)::text = 'date' as is_date
      from query_cache where hash = ${queryHash("staff platform engineer")}`;
    expect(row).toMatchObject({ model: "voyage-4@512", text: "staff platform engineer", is_date: true });
    expect(row!.created_at).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });

  it("a noCache query reads nothing and writes nothing", async () => {
    const calls: string[] = [];
    await run({ query: "cv derived profile query" }, embedderCounting(calls)); // cached normally...
    const [before] = await db.sql<{ n: number }[]>`select count(*)::int as n from query_cache`;
    const r = await run({ query: "cv derived profile query", noCache: true }, embedderCounting(calls)); // ...but not read
    const r2 = await run({ query: "another cv derived query", noCache: true }, embedderCounting(calls)); // ...nor written
    const [after] = await db.sql<{ n: number }[]>`select count(*)::int as n from query_cache`;
    expect(calls).toHaveLength(3);
    expect(r.embedding.source).toBe("embedder");
    expect(r2.embedding.source).toBe("embedder");
    expect(after!.n).toBe(before!.n);
    const [none] = await db.sql<{ n: number }[]>`select count(*)::int as n from query_cache where hash = ${queryHash("another cv derived query")}`;
    expect(none!.n).toBe(0);
  });

  it("a row holding only a parse (PR 9) gets its embedding added", async () => {
    const text = "remote rust jobs";
    await db.sql`insert into query_cache (hash, model, text, parsed) values (${queryHash(text)}, 'voyage-4@512', ${text}, '{"filters":{}}')`;
    const calls: string[] = [];
    await run({ query: text }, embedderCounting(calls));
    await run({ query: text }, embedderCounting(calls));
    expect(calls).toHaveLength(1);
    const [row] = await db.sql<{ has: boolean; parsed: unknown }[]>`select embedding is not null as has, parsed from query_cache where hash = ${queryHash(text)}`;
    expect(row).toEqual({ has: true, parsed: { filters: {} } });
  });
});

describe("the fields the search screens show (PR 5e)", () => {
  const termsOf = (r: SearchResult) => [...r.terms.kept, ...r.terms.dropped];
  const term = (r: SearchResult, word: string) => {
    const t = termsOf(r).find((x) => x.word === word);
    if (!t) throw new Error(`no term ${word} in ${JSON.stringify(termsOf(r).map((x) => x.word))}`);
    return t;
  };
  const storedChunkCount = async () => (await db.sql<{ n: number }[]>`select chunk_count as n from corpus_stats`)[0]!.n;

  describe("corpus", () => {
    it("with no filter, corpus.jobs is jobsPassingFilters, and both are every job", async () => {
      const r = await run({ query: "OCaml", mode: "text" });
      expect(r.corpus!.jobs).toBe(r.counts.jobsPassingFilters);
      expect(r.corpus!.jobs).toBe(corpus.length);
    });

    it("with filters, corpus.jobs stays every job while jobsPassingFilters narrows", async () => {
      const r = await run({ query: "OCaml", mode: "text", filters: { workplace: ["remote"], salaryMinEur: 50_000 } });
      expect(r.corpus!.jobs).toBe(corpus.length);
      expect(r.counts.jobsPassingFilters).toBeLessThan(corpus.length);
      const c = await run({ query: "OCaml", mode: "text", filters: { companies: ["windrow"] } });
      expect(c.corpus!.jobs).toBe(corpus.length);
      expect(c.counts.jobsPassingFilters).toBe(corpus.filter((j) => j.ref.startsWith("windrow/")).length);
    });

    it("corpus.chunks is the count df is computed over, also for a query of stop words only", async () => {
      const stored = await storedChunkCount();
      expect(stored).toBeGreaterThan(0);
      const r = await run({ query: "experience with OCaml", mode: "text" });
      expect(r.corpus!.chunks).toBe(stored);
      // df is chunks / corpus.chunks for every term: the panel's two columns agree.
      for (const t of termsOf(r)) expect(t.df).toBeCloseTo(t.chunks! / stored, 12);
      const stop = await run({ query: "the and of", mode: "text" });
      expect(termsOf(stop)).toEqual([]);
      expect(stop.corpus!.chunks).toBe(stored);
    });
  });

  describe("terms: chunks and typed", () => {
    it("chunks is the stored ndoc of each stem, and 0 for a word in no chunk", async () => {
      const r = await run({ query: "experience with OCaml zzqxvnotaword", mode: "text" });
      const stored = await db.sql<{ word: string; ndoc: number }[]>`select word, ndoc from term_stats where word = any(${termsOf(r).map((t) => t.word)})`;
      const ndoc = new Map(stored.map((s) => [s.word, s.ndoc]));
      expect(ndoc.get("experi")).toBeGreaterThan(0);
      expect(ndoc.get("ocaml")).toBeGreaterThan(0);
      for (const t of termsOf(r)) expect(t.chunks, t.word).toBe(ndoc.get(t.word) ?? 0);
      const missing = term(r, "zzqxvnotaword");
      expect(missing.df).toBeNull();
      expect(missing.chunks).toBe(0);
    });

    it("two forms of one stem, capitals and punctuation: the stem keeps both words as typed, lower-cased, in order", async () => {
      const r = await run({ query: "Engineers, engineering the OCaml!", mode: "text" });
      expect(term(r, "engin").typed).toEqual(["engineers", "engineering"]);
      expect(term(r, "ocaml").typed).toEqual(["ocaml"]);
      const reversed = await run({ query: "engineering Engineers", mode: "text" });
      expect(term(reversed, "engin").typed).toEqual(["engineering", "engineers"]);
    });

    it("a stop word gives no term and is in no term's typed list; a repeat is listed once", async () => {
      const r = await run({ query: "the OCaml and the ocaml OCAML", mode: "text" });
      expect(termsOf(r).map((t) => t.word)).toEqual(["ocaml"]);
      expect(term(r, "ocaml").typed).toEqual(["ocaml"]);
      for (const t of termsOf(r)) expect(t.typed).not.toContain("the");
    });

    it("a dropped word carries its typed form too, and so does every word when all are common", async () => {
      const r = await run({ query: "Experience with OCaml", mode: "text" });
      expect(r.terms.dropped.map((t) => t.word)).toContain("experi");
      expect(r.terms.dropped.find((t) => t.word === "experi")!.typed).toEqual(["experience"]);
      const all = await run({ query: "Experiences experience", mode: "text" });
      expect(all.terms.allCommon).toBe(true);
      expect(all.terms.kept.find((t) => t.word === "experi")!.typed).toEqual(["experiences", "experience"]);
    });

    // The stems themselves must not move (ranking reads them), and `typed` must say what ts_debug,
    // Postgres' own token-by-token account of to_tsvector, says. Hyphenated words, URLs, numbers
    // and non-ASCII letters are where a shortcut would differ.
    it.each([
      "senior software engineer",
      "Engineers, engineering the state-of-the-art OCaml!",
      "full-stack Full stack developer",
      "C++ node.js v1.2 example.com/jobs 50k€ Señor",
      "front-end/back-end e-mail co-founder",
      "SOC 2 HL7 FHIR",
    ])("stems are to_tsvector's and typed matches ts_debug: %s", async (query) => {
      const r = await run({ query, mode: "text" });
      const [row] = await db.sql<{ stems: string[] }[]>`select tsvector_to_array(to_tsvector('english', ${query})) as stems`;
      expect(termsOf(r).map((t) => t.word).sort()).toEqual([...row!.stems].sort());
      const debug = await db.sql<{ lex: string; typed: string[] }[]>`
        with tokens as (
          select l.lex, lower(d.token) as token, min(d.ord) as pos
          from ts_debug('english', ${query}) with ordinality as d(alias, description, token, dictionaries, dictionary, lexemes, ord)
          cross join unnest(d.lexemes) as l(lex)
          group by 1, 2
        )
        select lex, array_agg(token order by pos) as typed from tokens group by lex`;
      const expected = new Map(debug.map((d) => [d.lex, d.typed]));
      for (const t of termsOf(r)) expect(t.typed, t.word).toEqual(expected.get(t.word));
    });

    it("a hyphenated word gives each part its own typed form, not the whole word", async () => {
      const r = await run({ query: "full-stack", mode: "text" });
      expect(term(r, "full-stack").typed).toEqual(["full-stack"]);
      expect(term(r, "full").typed).toEqual(["full"]);
      expect(term(r, "stack").typed).toEqual(["stack"]);
    });
  });

  describe("counts.jobsNoSalary", () => {
    const others = { workplace: ["remote"] as string[] };
    const passesOthers = (j: (typeof corpus)[number]) => j.normalised.row.workplace === "remote";

    it("is what turning includeNoSalary on adds to jobsPassingFilters, under the other filters", async () => {
      const off = await run({ query: "engineer", mode: "text", filters: { ...others, salaryMinEur: 100_000 } });
      const on = await run({ query: "engineer", mode: "text", filters: { ...others, salaryMinEur: 100_000, includeNoSalary: true } });
      const expected = corpus.filter((j) => passesOthers(j) && j.normalised.row.salaryMaxEur === null).length;
      // Non-zero, and smaller than the corpus-wide figure, so neither half of the rule is vacuous.
      expect(expected).toBeGreaterThan(0);
      expect(expected).toBeLessThan(corpus.filter((j) => j.normalised.row.salaryMaxEur === null).length);
      expect(off.counts.jobsNoSalary).toBe(expected);
      expect(on.counts.jobsPassingFilters).toBe(off.counts.jobsPassingFilters + off.counts.jobsNoSalary!);
    });

    it.each([
      ["no floor", { salaryMinEur: null, includeNoSalary: false }],
      ["no floor, toggle on", { salaryMinEur: null, includeNoSalary: true }],
      ["a floor with the toggle on", { salaryMinEur: 100_000, includeNoSalary: true }],
    ] as const)("is null with %s", async (_name, salary) => {
      const r = await run({ query: "engineer", mode: "text", filters: { ...others, ...salary } });
      expect(r.counts.jobsNoSalary).toBeNull();
    });
  });

  describe("copies: their own date and apply link", () => {
    it("each copy carries its own row's publishedAt and applyUrl; the card's own copy is first", async () => {
      const r = await run({ query: "hub shift lead", mode: "text" });
      const card = r.jobs.find((j) => j.title === "Hub Shift Lead")!;
      expect(card.copies).toHaveLength(8);
      // The connection returns timestamps as strings (src/lib/db/client.ts swaps the parsers).
      const rows = await db.sql<{ id: string; published_at: string; apply_url: string }[]>`
        select id, published_at, apply_url from jobs where id = any(${card.copies.map((c) => c.jobId)}::uuid[])`;
      const byId = new Map(rows.map((x) => [x.id, x]));
      // The copies differ in both, so a copy showing another's value (or the card's) is caught.
      expect(new Set(rows.map((x) => new Date(x.published_at).toISOString())).size).toBeGreaterThan(1);
      expect(new Set(rows.map((x) => x.apply_url)).size).toBe(8);
      for (const c of card.copies) {
        const row = byId.get(c.jobId)!;
        expect(c.publishedAt, c.jobId).toBe(new Date(row.published_at).toISOString());
        expect(c.applyUrl, c.jobId).toBe(row.apply_url);
      }
      expect(card.copies[0]).toEqual({ jobId: card.jobId, location: card.location, jobUrl: card.jobUrl, publishedAt: card.publishedAt, applyUrl: card.applyUrl });
    });
  });
});

describe("the result contract across separate deploys (PR 5b)", () => {
  it("unknown keys, top-level and nested, are stripped rather than rejected", async () => {
    const r = await run({ query: "OCaml", mode: "text" });
    const wire = JSON.parse(JSON.stringify(r)) as Record<string, unknown> & { jobs: Record<string, unknown>[]; timings: Record<string, unknown> };
    wire.newTopLevel = { anything: 1 };
    wire.jobs[0]!.newNested = "x";
    (wire.jobs[0]!.bestChunk as Record<string, unknown>).deeper = true;
    wire.timings.rerank = 3.2;
    const parsed = searchResultSchema.parse(wire);
    expect(parsed).toEqual(r);
    expect("newTopLevel" in parsed).toBe(false);
    expect("newNested" in parsed.jobs[0]!).toBe(false);
    expect("deeper" in parsed.jobs[0]!.bestChunk).toBe(false);
    expect("rerank" in parsed.timings).toBe(false);
  });

  it("a result from a service older than PR 5c (no passages, totals, department or tags) still parses", async () => {
    const r = await run({ query: "OCaml", mode: "text" });
    const wire = JSON.parse(JSON.stringify(r)) as { jobs: Record<string, unknown>[] };
    for (const j of wire.jobs) for (const k of ["matchedChunks", "chunksTotal", "department", "countries", "regions"]) delete j[k];
    const parsed = searchResultSchema.parse(wire);
    expect(parsed.jobs[0]!.matchedChunks).toBeUndefined();
    expect(parsed.jobs[0]!.bestChunk).toEqual(r.jobs[0]!.bestChunk);
  });

  it("a result from a service older than PR 5d (no terms.retried) still parses, and the new one round-trips", async () => {
    const r = await run({ query: "senior software engineer", mode: "text", filters: FILTER_REQUESTS.F1 });
    expect(r.terms.retried).not.toBeNull();
    const wire = JSON.parse(JSON.stringify(r)) as { terms: Record<string, unknown> };
    expect(searchResultSchema.parse(wire)).toEqual(r);
    delete wire.terms.retried;
    expect(searchResultSchema.parse(wire).terms.retried).toBeUndefined();
  });

  it("a result from a service older than PR 5e (no corpus, jobsNoSalary, term chunks or typed, copy dates or links) still parses", async () => {
    const r = await run({ query: "hub shift lead", mode: "text", filters: { salaryMinEur: 10_000 } });
    expect(r.counts.jobsNoSalary).not.toBeNull();
    const wire = JSON.parse(JSON.stringify(r)) as {
      corpus?: unknown;
      counts: Record<string, unknown>;
      terms: { kept: Record<string, unknown>[]; dropped: Record<string, unknown>[] };
      jobs: { copies: Record<string, unknown>[] }[];
    };
    expect(searchResultSchema.parse(wire)).toEqual(r);
    delete wire.corpus;
    delete wire.counts.jobsNoSalary;
    for (const t of [...wire.terms.kept, ...wire.terms.dropped]) for (const k of ["chunks", "typed"]) delete t[k];
    for (const j of wire.jobs) for (const c of j.copies) for (const k of ["publishedAt", "applyUrl"]) delete c[k];
    const parsed = searchResultSchema.parse(wire);
    expect(parsed.corpus).toBeUndefined();
    expect(parsed.counts.jobsNoSalary).toBeUndefined();
    expect(parsed.terms.kept[0]!.typed).toBeUndefined();
    expect(parsed.jobs[0]!.copies[0]!.applyUrl).toBeUndefined();
    expect(parsed.jobs[0]!.copies[0]!.jobUrl).toBe(r.jobs[0]!.copies[0]!.jobUrl);
  });

  it("closeness (PR 5m): an old service's result parses in a new app, a new result parses in an old app", async () => {
    const r = await run({ query: "zxqv flurb glorp wibblequat", mode: "text" });
    expect(r.closeness).toBeDefined();
    const wire = JSON.parse(JSON.stringify(r)) as Record<string, unknown>;
    expect(searchResultSchema.parse(wire)).toEqual(r);
    // Old service, new app: no closeness at all.
    const old = { ...wire };
    delete old.closeness;
    expect(searchResultSchema.parse(old).closeness).toBeUndefined();
    // New service, old app: the app's schema has no closeness and strips it.
    const oldApp = searchResultSchema.omit({ closeness: true });
    const parsed = oldApp.parse(wire);
    expect("closeness" in parsed).toBe(false);
    expect(parsed.jobs).toEqual(r.jobs);
  });
});

describe("an aborted signal (the search service's deadline, PR 5b)", () => {
  it("stops search() before it starts the next stage", async () => {
    const controller = new AbortController();
    controller.abort();
    await expect(search({ sql: db.sql, now, signal: controller.signal }, { query: "OCaml", mode: "text" })).rejects.toThrow(/abort/i);
  });
});

describe("eval variants of the text side and grouping (PR 6b)", () => {
  const plain = (r: SearchResult) => r.jobs.map((j) => [j.jobId, j.score]);

  it("the defaults are today's search: no variant and the default variant give the same cards", async () => {
    const q = { query: "senior software engineer remote", mode: "text" as const };
    const none = await search({ sql: db.sql, now }, q);
    const defaults = await search({ sql: db.sql, now, variant: { text: "chunk-df", grouping: "best-chunk" } }, q);
    expect(plain(defaults)).toEqual(plain(none));
  });

  it("job-df: a word's frequency is the share of jobs holding it, counted independently", async () => {
    const query = "software engineer kubernetes";
    const byJob = await termsAndCorpus(db.sql, query, "job");
    const byChunk = await termsAndCorpus(db.sql, query, "chunk");
    const all = [...byJob.terms.kept, ...byJob.terms.dropped];
    const n = (await db.sql<{ n: number }[]>`select count(distinct job_id)::int as n from chunks`)[0]!.n;
    for (const t of all) {
      const k = (
        await db.sql<{ k: number }[]>`
          select count(distinct job_id)::int as k from chunks where tsv @@ to_tsquery('simple', quote_literal(${t.word}))`
      )[0]!.k;
      expect(t.df).toBeCloseTo(k / n, 12);
    }
    // The chunk count shown on the panel does not change, only the share.
    const chunkCounts = (x: typeof byJob) => Object.fromEntries([...x.terms.kept, ...x.terms.dropped].map((t) => [t.word, t.chunks]));
    expect(chunkCounts(byJob)).toEqual(chunkCounts(byChunk));
    expect(byJob.chunks).toBe(byChunk.chunks);
  });

  it("all-then-any: chunks of jobs holding every word come first, then the any-word chunks", async () => {
    const terms = await queryTerms(db.sql, "data engineer remote");
    const all = [...terms.kept, ...terms.dropped];
    expect(all.length).toBeGreaterThan(1);
    const hits = await textSideAllThenAny(db.sql, all, terms.kept, parseSearchRequest({ query: "x" }).request.filters, now());
    const fullJobs = new Set(
      (
        await db.sql<{ job_id: string }[]>`
          select c.job_id from chunks c join unnest(${all.map((t) => t.word)}::text[]) as w(word)
            on c.tsv @@ to_tsquery('simple', quote_literal(w.word))
          group by c.job_id having count(distinct w.word) = ${all.length}`
      ).map((r) => r.job_id),
    );
    expect(fullJobs.size).toBeGreaterThan(0);
    const firstOther = hits.findIndex((h) => !fullJobs.has(h.jobId));
    // Every hit before the first other job is from a job holding every word, and none after it is
    // missing from the any-word list's order: a prefix of full-match jobs, then the rest.
    const prefix = firstOther === -1 ? hits : hits.slice(0, firstOther);
    expect(prefix.length).toBeGreaterThan(0);
    expect(prefix.every((h) => fullJobs.has(h.jobId))).toBe(true);
    expect(new Set(hits.map((h) => h.id)).size).toBe(hits.length);
    expect(hits.length).toBeLessThanOrEqual(200);
  });

  it("the variants reach search(): each changes what text mode ranks, and says nothing on the result", async () => {
    const q = { query: "data engineer remote", mode: "text" as const };
    const base = await search({ sql: db.sql, now }, q);
    const allAny = await search({ sql: db.sql, now, variant: { text: "all-then-any" } }, q);
    const top3 = await search({ sql: db.sql, now, variant: { grouping: "top3-sum" } }, q);
    expect(searchResultSchema.safeParse(allAny).success).toBe(true);
    expect(plain(allAny)).not.toEqual(plain(base));
    expect(plain(top3)).not.toEqual(plain(base));
  });
});
