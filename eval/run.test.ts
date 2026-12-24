// The fixture eval against a real Postgres: the CI gate, the database guard, and the vector path on
// stand-in vectors. PR 6a. No keys, no network.

import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { CORPUS_DATE } from "../scripts/corpus/generate";
import { fixtureSlugs } from "../src/lib/crawl/file-fetch";
import { connect } from "../src/lib/db/client";
import { resolveDatabaseUrl } from "../src/lib/db/config";
import type { TestDatabase } from "../src/lib/db/test-support/db";
import { exportFixtureVectors } from "../src/lib/rag/fixture-vectors";
import { queryHash } from "../src/lib/rag/query-cache";
import { EMBEDDING_REQUEST_DIMENSIONS } from "../src/lib/embedding-config";
import { CORPUS_DIR, fillStandInVectors, standInVector } from "../src/lib/rag/test-support/corpus";
import { GOLD_FIXTURE } from "./gold-fixture";
import { metricsFromRanks } from "./results";
import {
  answerJobs,
  appendResults,
  assertThrowaway,
  cardIds,
  encodeQueryVectors,
  fixtureCorpusStats,
  fixtureDatabase,
  formatRun,
  GOLD_FIXTURE_FILE,
  jobsPassingFilters,
  prepareVectors,
  queryVectorPaths,
  readResults,
  runFixtureEval,
  savedExample,
  savedQueries,
  throwawayProblem,
  topCard,
} from "./run";
import type { SearchResult } from "../src/lib/rag/search";
import { baselineFor, EXAMPLE_ID, gateFails, goldVersion, K, resultRow, scoreQuery } from "./score";

describe("cardIds", () => {
  it("a card carries its own job id first, then its copies' (once each), so a gold copy is found at the card", () => {
    const job = { jobId: "a1", copies: [{ jobId: "a1" }, { jobId: "a2" }, { jobId: "a3" }] } as unknown as SearchResult["jobs"][number];
    expect(cardIds(job)).toEqual(["a1", "a2", "a3"]);
    expect(scoreQuery({ id: "Q", group: "meaning", answers: ["a3"] }, [["x"], cardIds(job)]).ranks).toEqual([2]);
  });
});

describe("topCard", () => {
  // No fixture gold query has an answer carried only by a collapsed copy in its top 10 (text mode,
  // checked by replacing `cardIds` with the card's own id: every database test still passed), so
  // the case is pinned here.
  const job = {
    jobId: "a1",
    title: "Invented Role",
    company: { slug: "invented", name: "Invented Co" },
    copies: [{ jobId: "a1" }, { jobId: "a2" }],
  } as unknown as SearchResult["jobs"][number];

  it("a card is right when a collapsed copy carries the answer, as scoring counts it", () => {
    expect(topCard(job, ["a2"])).toEqual({ jobId: "a1", title: "Invented Role", company: "invented", companyName: "Invented Co", right: true });
    expect(scoreQuery({ id: "Q", group: "meaning", answers: ["a2"] }, [cardIds(job)]).ranks).toEqual([1]);
  });

  it("a card carrying no answer is not right", () => {
    expect(topCard(job, ["b1"]).right).toBe(false);
  });
});

describe("the database guard", () => {
  it.each([
    ["jobsrag", /jobsrag database/],
    ["postgres", /only jobsrag_test_\* databases/],
    ["jobsrag_prod", /only jobsrag_test_\* databases/],
    ["jobsrag_test_", /only jobsrag_test_\* databases/],
    ["jobsrag_test_x; drop database jobsrag", /only jobsrag_test_\* databases/],
    [undefined, /no database name/],
  ])("refuses %s", (name, message) => {
    expect(throwawayProblem(name)).toMatch(message);
  });

  it("accepts a test database name", () => {
    expect(throwawayProblem("jobsrag_test_eval_0a1b2c3d")).toBeNull();
  });

  it("refuses a live connection to the database DATABASE_URL names (jobsrag locally and in CI), by asking the server", async () => {
    // Read-only: `select current_database()` and nothing else.
    const handle = connect(resolveDatabaseUrl(process.env), { max: 1 });
    try {
      const [row] = await handle.sql<{ name: string }[]>`select current_database() as name`;
      expect(row?.name.startsWith("jobsrag_test_")).toBe(false);
      await expect(assertThrowaway(handle.sql)).rejects.toThrow(/refusing to run the eval/);
    } finally {
      await handle.close();
    }
  });
});

describe("text mode on the fixture corpus (the CI gate)", () => {
  let db: TestDatabase;
  beforeAll(async () => {
    db = await fixtureDatabase("evalgate");
  }, 120_000);
  afterAll(async () => {
    await db?.drop();
  });

  it("the run happened in a throwaway database", async () => {
    expect(await assertThrowaway(db.sql)).toMatch(/^jobsrag_test_evalgate_/);
  });

  it("recall@10 is not below the committed baseline for this gold version", async () => {
    const run = await runFixtureEval(db.sql, GOLD_FIXTURE, "text", null);
    const version = goldVersion(GOLD_FIXTURE_FILE);
    const baseline = baselineFor(await readResults(), "fixture", "text", version);
    // A changed gold set has no baseline yet: save one (`pnpm eval --corpus fixture --mode text --save`) in the same PR.
    expect(baseline, `no saved fixture text row for gold version ${version} in eval/results.json`).not.toBeNull();
    const failed = run.queries.filter((r) => r.score.recall < 1).map((r) => `${r.query.id} ${r.score.ranks.join(",")}`);
    expect(
      gateFails(run.summary.recallAtK, baseline!.recallAtK),
      `fixture text recall@10 fell from ${baseline!.recallAtK} to ${run.summary.recallAtK}; queries below 1: ${failed.join("; ")}`,
    ).toBe(false);
    // Not gated, but a rise means the baseline row is stale: say so in the log.
    if (run.summary.recallAtK > baseline!.recallAtK + 1e-9) console.warn(`fixture text recall@10 rose to ${run.summary.recallAtK}: save a new row`);
  });

  it("round trip: a run saved with its ranks reads back, and the ranks alone give recall, hit and MRR as saved", async () => {
    const run = await runFixtureEval(db.sql, GOLD_FIXTURE, "text", null);
    const answers = await answerJobs(db.sql, GOLD_FIXTURE);
    const corpusStats = await fixtureCorpusStats(db.sql);
    // The home page's count (design 12, handoff 5.2): 199 listed jobs at the 19 companies with one.
    expect(corpusStats).toEqual({ jobs: 199, boards: 19 });
    const built = resultRow(
      { date: "2026-12-13", commit: "test", corpus: "fixture", mode: "text", vectors: "none", goldFile: GOLD_FIXTURE_FILE, goldVersion: goldVersion(GOLD_FIXTURE_FILE) },
      run.summary,
      { perQuery: savedQueries(run), example: savedExample(run, answers), corpusStats },
    );
    const out = await mkdtemp(path.join(tmpdir(), "ai12a-roundtrip-"));
    const files = { json: path.join(out, "results.json"), md: path.join(out, "results.md") };
    try {
      await appendResults([built], files);
      const [saved] = await readResults(files.json);
      expect(saved!.perQuery!.map((q) => q.id)).toEqual(GOLD_FIXTURE.map((q) => q.id));
      const m = metricsFromRanks(saved!.perQuery!, saved!.k);
      // Exact: the same integers summed in the same order as summarise, through JSON and back.
      expect([m.recallAtK, m.hitAtK, m.mrr]).toEqual([saved!.recallAtK, saved!.hitAtK, saved!.mrr]);
      expect([saved!.recallAtK, saved!.hitAtK, saved!.mrr]).toEqual([run.summary.recallAtK, run.summary.hitAtK, run.summary.mrr]);

      // The worked example: the first k cards of M05, marked right exactly where its ranks say.
      const ex = saved!.example!;
      const m05 = saved!.perQuery!.find((q) => q.id === EXAMPLE_ID)!;
      expect(ex.id).toBe(EXAMPLE_ID);
      expect(ex.cards.map((c) => c.rank)).toEqual(Array.from({ length: Math.min(K, m05.returned) }, (_, i) => i + 1));
      const inTop = m05.ranks.filter((r): r is number => r !== null && r <= K).sort((a, b) => a - b);
      expect(ex.cards.filter((c) => c.right).map((c) => c.rank)).toEqual(inTop);
      expect(ex.missing.map((x) => x.rank)).toEqual(m05.ranks.filter((r) => r === null || r > K));

      // The counts travel on the saved row, not only out of fixtureCorpusStats.
      expect(saved!.corpusStats).toEqual({ jobs: 199, boards: 19 });

      // `returned` is what the search returned, not DEPTH: M06 gets 17 cards, F01 (filtered) 2.
      const returned = new Map(saved!.perQuery!.map((q) => [q.id, q.returned]));
      expect([returned.get("M06"), returned.get("F01"), returned.get("M05")]).toEqual([17, 2, 20]);
    } finally {
      await rm(out, { recursive: true });
    }
  });

  it("the worked example lists every right answer outside the first k: beyond k, and not returned at all", async () => {
    const run = await runFixtureEval(db.sql, GOLD_FIXTURE.filter((g) => g.id === "M05" || g.id === "M10"), "text", null);
    const answers = await answerJobs(db.sql, GOLD_FIXTURE);
    // M05's answers are at 2, 3 and 10 (PR 5q moved older ads down past them): at k = 3 the cards
    // hold ranks 2 and 3 and the third is missing, beyond k.
    const m05 = savedExample(run, answers, "M05", 3);
    expect(m05.cards.map((c) => [c.rank, c.right])).toEqual([[1, false], [2, true], [3, true]]);
    expect(m05.missing.map((x) => x.rank)).toEqual([10]);
    // M10's one answer is not returned: missing, with rank null and its title from the corpus.
    const m10 = savedExample(run, answers, "M10");
    const m10Answer = GOLD_FIXTURE.find((g) => g.id === "M10")!.answers[0]!;
    expect(m10.missing).toEqual([{ title: answers.get(m10Answer)!.title, company: answers.get(m10Answer)!.companyName, rank: null }]);
    expect(m10.cards.some((c) => c.right)).toBe(false);
  });

  it("in every query, the cards marked right are exactly the ranks scoring found in the top k", async () => {
    const run = await runFixtureEval(db.sql, GOLD_FIXTURE, "text", null);
    for (const r of run.queries) {
      const inTop = [...new Set(r.score.ranks.filter((x): x is number => x !== null && x <= K))].sort((a, b) => a - b);
      expect(r.top.flatMap((c, i) => (c.right ? [i + 1] : [])), r.query.id).toEqual(inTop);
    }
  });

  it("every filter-heavy query's answers are exactly the jobs its filters pass, by the search's SQL", async () => {
    for (const q of GOLD_FIXTURE.filter((g) => g.group === "filter")) {
      expect(await jobsPassingFilters(db.sql, q), q.id).toEqual([...q.answers].sort());
    }
  });

  it("ranking old ads lower takes no right answer posted in the last 180 days out of the top 5 (PRD 008)", async () => {
    const off = await runFixtureEval(db.sql, GOLD_FIXTURE, "text", null, { staleFactor: 1 });
    const on = await runFixtureEval(db.sql, GOLD_FIXTURE, "text", null);
    const answers = await answerJobs(db.sql, GOLD_FIXTURE);
    const cutoff = Date.parse(CORPUS_DATE) - 180 * 86_400_000;
    const recentInTop5 = (run: typeof on) =>
      run.queries.flatMap((r) =>
        r.query.answers.filter((id, i) => {
          const at = answers.get(id)!.publishedAt;
          const rank = r.score.ranks[i] ?? null;
          return rank !== null && rank <= 5 && (at === null || at.getTime() >= cutoff);
        }).map((id) => `${r.query.id} ${id}`),
      );
    const before = recentInTop5(off);
    expect(before.length).toBeGreaterThan(30);
    expect(recentInTop5(on)).toEqual(expect.arrayContaining(before));
    // The rule did something, so the check above is not vacuous.
    expect(on.queries.map((r) => r.score.ranks)).not.toEqual(off.queries.map((r) => r.score.ranks));
  });

  it("the per-query output names each answer's rank or 'not in top 10'", async () => {
    const run = await runFixtureEval(db.sql, GOLD_FIXTURE.filter((g) => g.id === "E02" || g.id === "M10"), "text", null);
    const lines = formatRun(run, new Map(), K).join("\n");
    expect(lines).toMatch(/✓ E02 \[exact-term\] Zig\n {4}rank 1 /);
    expect(lines).toMatch(/M10[\s\S]*not in top 10/);
  });

  it("vector mode with no embedder refuses to score a degraded run instead of recording text as vector", async () => {
    await expect(runFixtureEval(db.sql, GOLD_FIXTURE.slice(0, 1), "vector", null)).rejects.toThrow(/asked for vector, search ran text \(no-embedder/);
  });

  it("with no committed vectors, prepareVectors says so in one line and loads nothing", async () => {
    const empty = await mkdtemp(path.join(tmpdir(), "pr6a-novectors-"));
    try {
      const ready = await prepareVectors(db.sql, GOLD_FIXTURE, empty);
      expect(ready).toEqual({ ok: false, reason: expect.stringMatching(/^no fixture vectors yet \(.*chunks\.voyage-4@512\.json, PR 4c\)$/) });
      const [row] = await db.sql<{ n: number }[]>`select count(*)::int as n from chunks where embedding is not null`;
      expect(row?.n).toBe(0);
    } finally {
      await rm(empty, { recursive: true });
    }
  });
});

describe("vector and hybrid modes, the day fixture vectors are committed (stand-in vectors, test only)", () => {
  let db: TestDatabase;
  let dir: string;
  beforeAll(async () => {
    db = await fixtureDatabase("evalvec");
    dir = await mkdtemp(path.join(tmpdir(), "pr6a-vectors-"));
    // Make the two committed files as PR 4c and 6b will, but from meaningless stand-in vectors: the
    // chunk file through the real exporter, the query file through encodeQueryVectors. Then empty
    // the database's vectors, so prepareVectors has to load them from the files.
    await fillStandInVectors(db.sql);
    await exportFixtureVectors(db.sql, dir, await fixtureSlugs(CORPUS_DIR));
    const { vectors, manifest } = encodeQueryVectors(GOLD_FIXTURE.map((q) => ({ query: q.query, vector: standInVector(parseInt(queryHash(q.query).slice(0, 8), 16), EMBEDDING_REQUEST_DIMENSIONS) })));
    const files = queryVectorPaths(dir);
    await writeFile(files.vectors, vectors);
    await writeFile(files.manifest, manifest);
    await db.sql`update chunks set embedding = null`;
  }, 120_000);
  afterAll(async () => {
    await db?.drop();
    if (dir) await rm(dir, { recursive: true });
  });

  it("loads both files, scores vector and hybrid, and labels the row with the files it used", async () => {
    const ready = await prepareVectors(db.sql, GOLD_FIXTURE, dir);
    if (!ready.ok) throw new Error(ready.reason);
    expect(ready.chunks).toBeGreaterThan(1000);
    expect(ready.label).toMatch(/^voyage-4@512 chunks:[0-9a-f]{12} queries:[0-9a-f]{12}$/);
    for (const mode of ["vector", "hybrid"] as const) {
      const run = await runFixtureEval(db.sql, GOLD_FIXTURE, mode, ready.embedder);
      expect(run.queries).toHaveLength(GOLD_FIXTURE.length);
      for (const x of [run.summary.recallAtK, run.summary.hitAtK, run.summary.mrr]) {
        expect(x).toBeGreaterThanOrEqual(0);
        expect(x).toBeLessThanOrEqual(1);
      }
      // The numbers are meaningless (random vectors); only the path is under test, never the ranking.
    }
  });

  it("a gold query missing from the query file fails loudly", async () => {
    const extra = { ...GOLD_FIXTURE[0]!, id: "X99", query: "a query nobody embedded" };
    await expect(prepareVectors(db.sql, [...GOLD_FIXTURE, extra], dir)).rejects.toThrow(/no query vector for X99/);
  });

  it("a row measured on stand-in vectors is refused by --save, and nothing is written", async () => {
    const out = await mkdtemp(path.join(tmpdir(), "pr6a-save-"));
    const files = { json: path.join(out, "results.json"), md: path.join(out, "results.md") };
    try {
      const run = await runFixtureEval(db.sql, GOLD_FIXTURE.slice(0, 2), "text", null);
      const row = resultRow({ date: "2026-12-13", commit: "test", corpus: "fixture", mode: "vector", vectors: "stand-in (test)", goldFile: GOLD_FIXTURE_FILE, goldVersion: "test" }, run.summary);
      await expect(appendResults([row], files)).rejects.toThrow(/stand-in/);
      await expect(readFile(files.json, "utf8")).rejects.toThrow(/ENOENT/);
      // A real row appends to both files.
      await appendResults([{ ...row, mode: "text", vectors: "none" }], files);
      await appendResults([{ ...row, mode: "text", vectors: "none", commit: "second" }], files);
      expect((await readResults(files.json)).map((r) => r.commit)).toEqual(["test", "second"]);
      expect((await readFile(files.md, "utf8")).split("\n").filter((l) => l.startsWith("| 2026"))).toHaveLength(2);
    } finally {
      await rm(out, { recursive: true });
    }
  });
});
