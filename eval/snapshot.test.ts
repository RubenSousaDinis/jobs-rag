// The frozen snapshot, on the fixture corpus in a throwaway database. PR 6b. Stand-in vectors: they
// prove that vectors are copied and searched, never how well anything ranks.

import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { CORPUS_DATE } from "../scripts/corpus/generate";
import { connect, type DbHandle } from "../src/lib/db/client";
import { createTestDatabase, snapshot, type TestDatabase } from "../src/lib/db/test-support/db";
import { embedQuery, type QueryEmbedder } from "../src/lib/rag/query-cache";
import { search, type SearchResult } from "../src/lib/rag/search";
import { chunkVector, fillStandInVectors, loadFixtureCorpus, voyageAnswer } from "../src/lib/rag/test-support/corpus";
import type { RealGoldQuery } from "./gold-real";
import { cacheOnlyEmbedder, missingQueryVectors, scorableGold, searchedText, snapshotCorpusStats, snapshotNow, unjudgedInTop } from "./real";
import { assertSavable, parseResultRows } from "./results";
import { runGoldEval, savedQueries } from "./run";
import { resultRow } from "./score";
import {
  assertSnapshotReady,
  buildManifest,
  encodeManifest,
  evalCounts,
  freezeSnapshot,
  manifestJobUrl,
  parseManifest,
  snapshotConnection,
  SnapshotExistsError,
  URL_PATTERN,
  type Manifest,
} from "./snapshot";

let db: TestDatabase;
let evalDb: DbHandle;
let manifest: Manifest;
const now = () => new Date(CORPUS_DATE);

/** A fingerprint of every live table the freeze reads or could touch. */
async function liveFingerprint() {
  const out = await snapshot(db.sql);
  for (const t of ["term_stats", "corpus_stats", "query_cache"]) {
    const [r] = await db.sql<{ fp: string }[]>`select md5(coalesce(string_agg(x::text, '|' order by x::text), '')) as fp from ${db.sql(t)} x`;
    out[t] = r!.fp;
  }
  return out;
}

beforeAll(async () => {
  db = await createTestDatabase("snapshot");
  await loadFixtureCorpus(db.sql);
  await fillStandInVectors(db.sql);
  evalDb = snapshotConnection(db.url, 2);
}, 180_000);

afterAll(async () => {
  await evalDb?.close();
  await db?.drop();
});

describe("freezeSnapshot", () => {
  it("refuses to search before a snapshot exists, instead of falling through to the live tables", async () => {
    await expect(assertSnapshotReady(evalDb.sql)).rejects.toThrow(/companies → public|missing/);
  });

  it("copies every job and chunk with its vector into schema eval, and writes nothing else", async () => {
    const before = await liveFingerprint();
    const r = await freezeSnapshot(db.sql, { capturedOn: "2026-12-15" });
    manifest = r.manifest;
    expect(await liveFingerprint()).toEqual(before);

    const [live] = await db.sql<{ jobs: number; chunks: number; vectors: number; terms: number }[]>`
      select (select count(*)::int from jobs) as jobs, (select count(*)::int from chunks) as chunks,
             (select count(embedding)::int from chunks) as vectors, (select count(*)::int from term_stats) as terms`;
    expect(r.jobs).toBe(live!.jobs);
    expect(r.chunks).toBe(live!.chunks);
    expect(r.chunksWithVector).toBe(live!.vectors);
    expect(r.terms).toBe(live!.terms);
    // The same rows, column for column (tsv is generated from the same text).
    const [diff] = await db.sql<{ n: number }[]>`
      select count(*)::int as n from (
        (select id, job_id, heading, text, embedding::text, tsv::text from chunks
         except select id, job_id, heading, text, embedding::text, tsv::text from eval.chunks)
        union all
        (select id, job_id, heading, text, embedding::text, tsv::text from eval.chunks
         except select id, job_id, heading, text, embedding::text, tsv::text from chunks)) d`;
    expect(diff!.n).toBe(0);
    expect(await assertSnapshotReady(evalDb.sql)).toEqual({ jobs: r.jobs, chunks: r.chunks, chunksWithVector: r.chunksWithVector });
  });

  it("refuses to freeze again, and changes nothing when it refuses", async () => {
    const before = await evalCounts(db.sql);
    await expect(freezeSnapshot(db.sql, { capturedOn: "2026-12-16" })).rejects.toBeInstanceOf(SnapshotExistsError);
    expect(await evalCounts(db.sql)).toEqual(before);
  });

  it("the production search on the snapshot gives exactly what it gives on the live tables", async () => {
    const queries = ["senior backend engineer kubernetes", "reduce food waste in supermarkets", "data engineer remote"];
    const plain = (r: SearchResult) => r.jobs.map((j) => [j.jobId, j.score, (j.matchedChunks ?? []).map((c) => c.id)]);
    const anyChunk = (await db.sql<{ id: string }[]>`select id from chunks order by id limit 1`)[0]!.id;
    const v = voyageAnswer(await chunkVector(db.sql, Number(anyChunk)));
    const embedder: QueryEmbedder = async () => ({ embedding: v, tokens: 0 });
    for (const query of queries) {
      for (const mode of ["text", "hybrid"] as const) {
        // The exact vector path (PR 1g): HNSW is approximate and the two tables' graphs are built
        // in different orders, so at 256 dimensions on random stand-in vectors they returned
        // different neighbours. Exact runs the same statement and compares the data, not the graphs.
        const live = await search({ sql: db.sql, embedder, now }, { query, mode, noCache: true, vectorPath: "exact" });
        const frozen = await search({ sql: evalDb.sql, embedder, now }, { query, mode, noCache: true, vectorPath: "exact" });
        expect(frozen.mode.used).toBe(mode);
        expect(plain(frozen)).toEqual(plain(live));
      }
    }
  });

  it("caches query vectors in eval.query_cache, never in the live one", async () => {
    const embedder: QueryEmbedder = async () => ({ embedding: voyageAnswer(await chunkVector(db.sql, 1)), tokens: 7 });
    const first = await embedQuery(evalDb.sql, embedder, "a query only the eval asks");
    const second = await embedQuery(evalDb.sql, embedder, "a query only the eval asks");
    expect([first.source, second.source]).toEqual(["embedder", "cache"]);
    const [n] = await db.sql<{ live: number; frozen: number }[]>`
      select (select count(*)::int from public.query_cache) as live, (select count(*)::int from eval.query_cache) as frozen`;
    expect(n).toEqual({ live: 0, frozen: 1 });
  });
});

describe("scoring the real gold set on the snapshot", () => {
  const gold: RealGoldQuery[] = [
    { id: "E01", group: "exact-term", query: "kubernetes", intent: "x" },
    { id: "M01", group: "meaning", query: "reduce food waste in supermarkets", intent: "x" },
  ];

  it("reads query vectors only from eval.query_cache, and refuses a vector run without them", async () => {
    expect(await missingQueryVectors(evalDb.sql, gold)).toEqual(["E01", "M01"]);
    const labelled = await evalDb.sql<{ id: string }[]>`select id from jobs order by id limit 2`;
    const scorable = await scorableGold(evalDb.sql, gold, new Map([["E01", [labelled[0]!.id]], ["M01", [labelled[1]!.id]]]));
    await expect(runGoldEval(evalDb.sql, scorable, "hybrid", cacheOnlyEmbedder, { now: snapshotNow("2026-12-15"), noCache: false })).rejects.toThrow(/asked for hybrid, search ran text/);
    // Seeded (as pnpm eval:seed-queries does, here with a stand-in vector): the same run goes through, keyless.
    const v = voyageAnswer(await chunkVector(db.sql, 1));
    for (const q of gold) await embedQuery(evalDb.sql, async () => ({ embedding: v, tokens: 0 }), searchedText(q));
    expect(await missingQueryVectors(evalDb.sql, gold)).toEqual([]);
    const run = await runGoldEval(evalDb.sql, scorable, "hybrid", cacheOnlyEmbedder, { now: snapshotNow("2026-12-15"), noCache: false });
    expect(run.queries).toHaveLength(2);
  });

  it("keeps one labelled copy per ad, and saves a snapshot row the results parser accepts", async () => {
    const [dup] = await evalDb.sql<{ ids: string[] }[]>`
      select array_agg(id::text order by id) as ids from jobs group by dedupe_key having count(*) > 1 limit 1`;
    const scorable = await scorableGold(evalDb.sql, gold, new Map([["E01", dup!.ids], ["M01", [dup!.ids[0]!]]]));
    expect(scorable[0]!.answers).toHaveLength(1);
    const run = await runGoldEval(evalDb.sql, scorable, "text", null, { now: snapshotNow("2026-12-15"), noCache: false, variant: { text: "all-then-any", grouping: "top3-sum" } });
    const stats = await snapshotCorpusStats(evalDb.sql, "2026-12-15");
    const row = resultRow(
      { date: "2026-12-15", commit: "test", corpus: "snapshot", mode: "text", vectors: "none", goldFile: "eval/gold-real.ts+eval/gold-real-labels.json", goldVersion: "v" },
      run.summary,
      { perQuery: savedQueries(run), corpusStats: stats },
    );
    expect(() => assertSavable(row)).not.toThrow();
    expect(parseResultRows([row])[0]!.corpusStats).toEqual({ jobs: stats.jobs, boards: stats.boards, capturedOn: "2026-12-15" });
  });

  it("refuses labels that point outside the snapshot", async () => {
    await expect(scorableGold(evalDb.sql, gold, new Map([["E01", ["00000000-0000-4000-8000-000000000000"]]]))).rejects.toThrow(/not in the snapshot/);
  });
});

describe("rebuilding from the manifest", () => {
  it("copies the jobs still the same, and counts the edited and the gone", async () => {
    // A fresh source: the same fixture corpus, one ad edited and one deleted after capture.
    const src = await createTestDatabase("snapshot_src");
    try {
      await loadFixtureCorpus(src.sql);
      const ids = manifest.boards.flatMap((b) => b.jobs.map((j) => j[0]));
      await src.sql`update jobs set content_hash = 'edited' || content_hash where id = ${ids[0]!}`;
      await src.sql`delete from jobs where id = ${ids[1]!}`;
      const r = await freezeSnapshot(src.sql, { capturedOn: manifest.capturedOn, only: manifest });
      expect(r.changed).toBe(1);
      expect(r.gone).toBe(1);
      expect(r.jobs).toBe(manifest.counts.jobs - 2);
      const [{ n }] = (await src.sql<{ n: number }[]>`select count(*)::int as n from eval.jobs where id = any(${[ids[0]!, ids[1]!]}::uuid[])`) as unknown as [{ n: number }];
      expect(n).toBe(0);
    } finally {
      await src.drop();
    }
  }, 120_000);
});

describe("the manifest", () => {
  const rows = [
    { id: "00000000-0000-4000-8000-000000000002", company_slug: "aven", job_url: "https://jobs.ashbyhq.com/Aven/00000000-0000-4000-8000-000000000002", content_hash: "a".repeat(64) },
    { id: "00000000-0000-4000-8000-000000000001", company_slug: "aven", job_url: "https://jobs.ashbyhq.com/Aven/00000000-0000-4000-8000-000000000001", content_hash: "b".repeat(64) },
    { id: "00000000-0000-4000-8000-000000000003", company_slug: "pleo", job_url: "https://careers.example.com/x", content_hash: "c".repeat(64) },
  ];

  it("keeps ids, short hashes and URLs, and round-trips through its text", () => {
    const m = buildManifest(rows, "2026-12-15", { total: 10, withVector: 9 });
    expect(m.boards.map((b) => [b.slug, b.board])).toEqual([["aven", "Aven"], ["pleo", undefined]]);
    expect(m.boards[0]!.jobs.map((j) => j[0].slice(-1))).toEqual(["1", "2"]);
    for (const b of m.boards) for (const j of b.jobs) expect(manifestJobUrl(m, b, j)).toBe(rows.find((r) => r.id === j[0])!.job_url);
    expect(m.boards[1]!.jobs[0]).toHaveLength(3);
    expect(m.boards[0]!.jobs[0]![1]).toBe("b".repeat(16));
    expect(parseManifest(encodeManifest(m))).toEqual(m);
    expect(m.urlPattern).toBe(URL_PATTERN);
  });

  it("holds no ad text: no title, no heading, no body", () => {
    const text = encodeManifest(manifest);
    expect(text).not.toMatch(/"title"|"heading"|"text"/);
    expect(parseManifest(text).counts.jobs).toBe(manifest.counts.jobs);
  });

  it("refuses a manifest whose counts do not match its jobs", () => {
    const m = buildManifest(rows, "2026-12-15", { total: 1, withVector: 1 });
    expect(() => parseManifest(encodeManifest({ ...m, counts: { ...m.counts, jobs: 4 } }))).toThrow(/lists 3 jobs/);
  });
});

it("a plain connection is not a snapshot connection", async () => {
  const plainConn = connect(db.url, { max: 1 });
  try {
    await expect(assertSnapshotReady(plainConn.sql)).rejects.toThrow(/jobs → public/);
  } finally {
    await plainConn.close();
  }
});

it("counts the cards in a run's top k that no label covers, through any copy", async () => {
  const [dup] = await evalDb.sql<{ ids: string[] }[]>`
    select array_agg(id::text order by id) as ids from jobs group by dedupe_key having count(*) > 1 limit 1`;
  const other = (await evalDb.sql<{ id: string }[]>`select id from jobs where id <> all(${dup!.ids}::uuid[]) limit 1`)[0]!.id;
  const runQueries = [{ query: { id: "M01" }, top: [{ jobId: dup!.ids[0]! }, { jobId: other }] }];
  // Labelled through the other copy: the first card is judged, the second is not.
  expect(await unjudgedInTop(evalDb.sql, runQueries, [{ q: "M01", job: dup!.ids[1]! }], 10)).toEqual({ cards: 2, unjudged: 1, byQuery: new Map([["M01", 1]]) });
  expect(await unjudgedInTop(evalDb.sql, runQueries, [{ q: "E01", job: other }], 10)).toEqual({ cards: 2, unjudged: 2, byQuery: new Map([["M01", 2]]) });
});
