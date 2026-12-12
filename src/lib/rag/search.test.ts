// Search against the fixture corpus in a real Postgres (own database, dropped afterwards). PR 5.
// No keys, no network: text mode is real; the vector side runs on stand-in vectors (seeded random,
// meaningless), which prove plans, filters and row counts, never ranking quality.

import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { corpusJobs } from "../../../scripts/corpus/checks";
import { COMPANIES } from "../../../scripts/corpus/companies";
import { CORPUS_DATE } from "../../../scripts/corpus/generate";
import { NEEDLES } from "../../../scripts/corpus/needles";
import { expandLocationFilter, passesLocation } from "../normalise/regions";
import { createTestDatabase, type TestDatabase } from "../db/test-support/db";
import { andFilters, parseSearchRequest, type SearchRequestInput } from "./filters";
import { queryHash, type QueryEmbedder } from "./query-cache";
import { VoyageError } from "./voyage";
import { countCandidates, explainVectorSide, search, vectorSide, type SearchResult } from "./search";
import { searchRequestSchema, searchResultSchema } from "./search-schema";
import { chunkVector, fillStandInVectors, loadFixtureCorpus, near } from "./test-support/corpus";

let db: TestDatabase;
const now = () => new Date(CORPUS_DATE);
const corpus = corpusJobs(COMPANIES).filter((j) => j.normalised.isListed);
const idOf = new Map(corpus.map((j) => [j.ref, j.normalised.row.id]));
const refOf = new Map(corpus.map((j) => [j.normalised.row.id, j.ref]));

beforeAll(async () => {
  db = await createTestDatabase("search");
  await loadFixtureCorpus(db.sql);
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

describe("text mode, no keys: exact-term needles", () => {
  it.each(NEEDLES.filter((n) => n.group === "exact-term").map((n) => [n.id, n] as const))(
    "%s: every answer at the top",
    async (id, needle) => {
      const r = await run({ query: EXACT_QUERIES[id]!, mode: "text" });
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
    return { embedding: v, tokens: 7 };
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
      expect(searchResultSchema.parse(wire)).toEqual(r);
    }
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
});

describe("an aborted signal (the search service's deadline, PR 5b)", () => {
  it("stops search() before it starts the next stage", async () => {
    const controller = new AbortController();
    controller.abort();
    await expect(search({ sql: db.sql, now, signal: controller.signal }, { query: "OCaml", mode: "text" })).rejects.toThrow(/abort/i);
  });
});
