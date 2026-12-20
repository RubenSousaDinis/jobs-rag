// The saved rows' reader and the save gate (eval/results.ts, appendResults). PR 12a; design 12,
// handoff 5.2. No database: the round trip through a real run is in run.test.ts.

import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { assertSavable, metricsFromRanks, parseResultRows, pooledMetrics, readResultRows, RESULTS_JSON } from "./results";
import { appendResults } from "./run";
import type { ResultRow, SavedExample } from "./score";

const committed = readResultRows();

/** A valid new row, built by hand: two queries, three answers. */
const row = (over: Partial<ResultRow> = {}): ResultRow => ({
  date: "2026-12-13",
  commit: "abc1234",
  corpus: "fixture",
  mode: "text",
  gold: { file: "eval/gold-fixture.ts", version: "v1", queries: 2, answers: 3 },
  vectors: "none",
  k: 10,
  depth: 20,
  recallAtK: 2 / 3,
  hitAtK: 1,
  mrr: 0.75,
  perGroupRecall: { meaning: 0.5, "exact-term": 0, filter: 0, cv: 1 },
  perQuery: [
    { id: "Q1", ranks: [2, null], returned: 20 },
    { id: "Q2", ranks: [1], returned: 7 },
  ],
  corpusStats: { jobs: 199, boards: 19 },
  ...over,
});

const example: SavedExample = {
  id: "Q1",
  cards: [
    { rank: 1, title: "Invented Role", company: "Invented Co", right: false },
    { rank: 2, title: "Another Invented Role", company: "Invented Co", right: true },
  ],
  missing: [{ title: "A Third Invented Role", company: "Invented Co", rank: null }],
};

describe("reading eval/results.json", () => {
  it("the two rows saved before PR 12a read, with none of the new fields", () => {
    const old = committed.filter((r) => r.commit === "db524d0" || r.commit === "4482ec4");
    expect(old.map((r) => [r.commit, r.corpus, r.mode, r.recallAtK])).toEqual([
      ["db524d0", "fixture", "text", 0.9473684210526315],
      ["4482ec4", "fixture", "text", 0.9824561403508771],
    ]);
    for (const r of old) expect([r.perQuery, r.example, r.corpusStats]).toEqual([undefined, undefined, undefined]);
  });

  it("a corpus or mode this code does not know reads as saved, as a string", () => {
    const [r] = parseResultRows([{ ...row(), corpus: "elsewhere", mode: "rerank" }]);
    expect([r?.corpus, r?.mode]).toEqual(["elsewhere", "rerank"]);
  });

  it.each([
    ["a missing metric", { recallAtK: undefined }, /row 1 is malformed: recallAtK/],
    ["a share above 1", { mrr: 1.5 }, /row 1 is malformed: mrr/],
    ["a rank beyond the cards returned", { perQuery: [{ id: "Q1", ranks: [21], returned: 20 }, { id: "Q2", ranks: [1], returned: 1 }] }, /row 1 is malformed: perQuery\.0/],
    ["a rank of 0", { perQuery: [{ id: "Q1", ranks: [0], returned: 20 }, { id: "Q2", ranks: [1], returned: 1 }] }, /row 1 is malformed: perQuery\.0\.ranks\.0/],
    ["fewer perQuery entries than gold queries", { perQuery: [{ id: "Q1", ranks: [1], returned: 1 }] }, /row 1 is malformed: perQuery: 1 entries for 2 gold queries/],
    ["a date in another format", { date: "13 Dec 2026" }, /row 1 is malformed: date/],
  ])("a malformed row is an error naming its index, never dropped: %s", (_name, over, message) => {
    expect(() => parseResultRows([row(), { ...row(), ...over }])).toThrow(message);
  });

  it("a file that is not an array of rows is an error", () => {
    expect(() => parseResultRows({ rows: [] })).toThrow(/expected an array of rows/);
  });

  it("an empty array is no rows; an absent file is an error (it is committed)", () => {
    expect(parseResultRows([])).toEqual([]);
    expect(() => readResultRows(path.join(tmpdir(), "ai12a-no-such-results.json"))).toThrow(/ENOENT/);
  });

  it("the committed file reads, and every row that has ranks reproduces its own three numbers from them", () => {
    expect(RESULTS_JSON).toBe(path.join("eval", "results.json"));
    for (const r of committed.filter((x) => x.perQuery !== undefined)) {
      const m = metricsFromRanks(r.perQuery!, r.k);
      expect([m.recallAtK, m.hitAtK, m.mrr], r.commit).toEqual([r.recallAtK, r.hitAtK, r.mrr]);
    }
  });
});

describe("the worked example is saved for the fixture corpus only (its titles would be real ads' on any other)", () => {
  it("no committed row of another corpus has an example", () => {
    expect(committed.filter((r) => r.corpus !== "fixture" && r.example !== undefined)).toEqual([]);
  });

  it("the reader refuses a row of another corpus with an example, naming the row", () => {
    expect(() => parseResultRows([row(), row({ corpus: "snapshot", example })])).toThrow(/row 1 is malformed: example: example is saved for the fixture corpus only/);
    expect(() => parseResultRows([{ ...row(), corpus: "elsewhere", example }])).toThrow(/row 0 is malformed: example/);
    expect(parseResultRows([row({ example })])[0]?.example).toEqual(example);
  });

  describe("appendResults onto a results file", () => {
    let dir: string;
    let files: { json: string; md: string };
    beforeEach(async () => {
      dir = await mkdtemp(path.join(tmpdir(), "ai12a-save-"));
      files = { json: path.join(dir, "results.json"), md: path.join(dir, "results.md") };
      await writeFile(files.json, `${JSON.stringify([row()], null, 2)}\n`);
    });
    afterEach(async () => {
      await rm(dir, { recursive: true });
    });

    it("writes a pooled row's markdown line with its headline, and no recall figure", async () => {
      const pooled = row({ corpus: "snapshot", mode: "hybrid", vectors: "v", pooled: { round: "slim", mode: "hybrid", top: 5, dimensions: 256 } });
      await appendResults([pooled], files);
      const line = (await readFile(files.md, "utf8")).trim().split("\n").at(-1)!;
      // Q1: one right card in its top 5 (rank 2): 1 of 5; Q2: rank 1, 7 returned: 1 of 5. (1/5 + 1/5) / 2.
      expect(line).toContain("right in top 5 20.0% · hit@5 100.0% · 2 questions · 256 dims");
      expect(line).toContain("| 0.750 |");
      expect(line).not.toContain("66.7%");
      expect(line).toContain("— (pooled)");
    });

    it("refuses a snapshot row with an example, and writes nothing", async () => {
      const before = await readFile(files.json, "utf8");
      await expect(appendResults([row({ corpus: "snapshot", example })], files)).rejects.toThrow(/refusing to save the snapshot text row: example: example is saved for the fixture corpus only/);
      expect(await readFile(files.json, "utf8")).toBe(before);
      await expect(readFile(files.md, "utf8")).rejects.toThrow(/ENOENT/);
    });

    it("a fixture row with an example is saved, the old row written back as it was", async () => {
      const before = await readFile(files.json, "utf8");
      await appendResults([row({ commit: "def5678", example })], files);
      const after = await readFile(files.json, "utf8");
      const saved = JSON.parse(after) as unknown[];
      expect(JSON.stringify(saved[0], null, 2)).toBe(JSON.stringify((JSON.parse(before) as unknown[])[0], null, 2));
      expect(parseResultRows(saved).map((r) => [r.commit, r.example?.id])).toEqual([["abc1234", undefined], ["def5678", "Q1"]]);
    });

    it("an old row's key this code does not know survives a save (a saved row is never edited)", async () => {
      await writeFile(files.json, `${JSON.stringify([{ ...row(), notesFromTheFuture: { by: "a later version" } }], null, 2)}\n`);
      const before = await readFile(files.json, "utf8");
      await appendResults([row({ commit: "def5678" })], files);
      const saved = JSON.parse(await readFile(files.json, "utf8")) as Record<string, unknown>[];
      expect(saved[0]?.notesFromTheFuture).toEqual({ by: "a later version" });
      expect(JSON.stringify(saved[0], null, 2)).toBe(JSON.stringify((JSON.parse(before) as unknown[])[0], null, 2));
    });

    it("a save onto a file with a malformed row throws, naming the row, and leaves both files as they were", async () => {
      await writeFile(files.json, `${JSON.stringify([row(), { ...row(), mrr: "high" }], null, 2)}\n`);
      const before = await readFile(files.json, "utf8");
      await expect(appendResults([row({ commit: "def5678" })], files)).rejects.toThrow(/row 1 is malformed: mrr/);
      expect(await readFile(files.json, "utf8")).toBe(before);
      await expect(readFile(files.md, "utf8")).rejects.toThrow(/ENOENT/);
    });
  });
});

describe("the save gate is strict where the reader is open", () => {
  it.each([
    ["an unknown corpus", { corpus: "elsewhere" }, /corpus/],
    ["an unknown mode", { mode: "rerank" }, /mode/],
  ])("refuses %s", (_name, over, message) => {
    expect(() => assertSavable({ ...row(), ...over } as unknown as ResultRow)).toThrow(message);
  });

  it("accepts a snapshot row without an example", () => {
    expect(() => assertSavable(row({ corpus: "snapshot", corpusStats: { jobs: 5012, boards: 300, capturedOn: "2026-12-20" } }))).not.toThrow();
  });
});

describe("metricsFromRanks", () => {
  it("follows summarise's rules: recall per answer, hit and MRR per query, MRR past k", () => {
    const m = metricsFromRanks(
      [
        { id: "A", ranks: [3, 4, 8], returned: 20 }, // all three in the top 10, first at 3
        { id: "B", ranks: [14], returned: 20 }, // missed by recall and hit, 1/14 for MRR
        { id: "C", ranks: [null, 2], returned: 5 },
      ],
      10,
    );
    expect(m.recallAtK).toBe(4 / 6);
    expect(m.hitAtK).toBe(2 / 3);
    expect(m.mrr).toBeCloseTo((1 / 3 + 1 / 14 + 1 / 2) / 3, 15);
    expect(metricsFromRanks([], 10)).toEqual({ recallAtK: 0, hitAtK: 0, mrr: 0 });
  });

  it("a right answer at rank exactly k counts for recall and hit; at k + 1 it does not", () => {
    expect(metricsFromRanks([{ id: "A", ranks: [10], returned: 20 }], 10)).toEqual({ recallAtK: 1, hitAtK: 1, mrr: 1 / 10 });
    expect(metricsFromRanks([{ id: "A", ranks: [11], returned: 20 }], 10)).toEqual({ recallAtK: 0, hitAtK: 0, mrr: 1 / 11 });
  });
});

// The real row's headline (PR 6d, #72): only the pooled run's top 5 was graded, so it leads with
// what that can measure. Expected values worked by hand from the ranks, not by the function's rules.
describe("pooledMetrics: right in the top 5, hit@5 and MRR from the saved ranks", () => {
  const questions = [
    // Right cards at ranks 1 and 4 of 20 shown: 2 of the top 5 right, first right at 1.
    { id: "A", ranks: [4, 1], returned: 20 },
    // Graded right but outside the top 5 (rank 7): 0 of 5, no hit, yet MRR sees it as 1/7.
    { id: "B", ranks: [7], returned: 20 },
    // No right answer at all (every graded card was 0): 0 of 5, no hit, reciprocal rank 0.
    { id: "C", ranks: [], returned: 20 },
    // The search returned a single job, and it was right: 1 of the 1 shown, not 1 of 5.
    { id: "D", ranks: [1], returned: 1 },
  ];

  it("averages, per question, the share of the cards shown in the top 5 that were graded right", () => {
    const m = pooledMetrics(questions);
    // (2/5 + 0 + 0 + 1/1) / 4 = 1.4 / 4
    expect(m.rightInTop).toBeCloseTo(0.35, 12);
    expect(m.right).toBe(3);
    expect(m.shown).toBe(16);
  });

  it("counts a question as a hit only with a right card in the top 5, and MRR over every returned card", () => {
    const m = pooledMetrics(questions);
    expect(m.hitAtTop).toBeCloseTo(2 / 4, 12);
    // (1 + 1/7 + 0 + 1) / 4
    expect(m.mrr).toBeCloseTo((2 + 1 / 7) / 4, 12);
    expect(m.questions).toBe(4);
  });

  it("keeps a question with no right answer in the count instead of leaving it out", () => {
    const without = pooledMetrics(questions.filter((q) => q.id !== "C"));
    expect(pooledMetrics(questions).rightInTop).toBeLessThan(without.rightInTop);
    expect(pooledMetrics([{ id: "C", ranks: [], returned: 20 }])).toEqual({ questions: 1, shown: 5, right: 0, rightInTop: 0, hitAtTop: 0, mrr: 0, unjudged: null, ceiling: null });
  });

  it("scores a question with nothing returned as 0, never as a division by zero", () => {
    expect(pooledMetrics([{ id: "E", ranks: [], returned: 0 }])).toEqual({ questions: 1, shown: 0, right: 0, rightInTop: 0, hitAtTop: 0, mrr: 0, unjudged: null, ceiling: null });
    expect(pooledMetrics([])).toEqual({ questions: 0, shown: 0, right: 0, rightInTop: 0, hitAtTop: 0, mrr: 0, unjudged: null, ceiling: null });
  });
});

describe("a pooled row (the real snapshot's, PR 6d)", () => {
  const pooled = row({ corpus: "snapshot", pooled: { round: "slim", mode: "hybrid", top: 5, dimensions: 256 } });

  it("is saved and read back with its marker", () => {
    expect(() => assertSavable(pooled)).not.toThrow();
    expect(parseResultRows([pooled])[0]!.pooled).toEqual({ round: "slim", mode: "hybrid", top: 5, dimensions: 256 });
  });

  it("is refused without per-question ranks: its headline is computed from them", () => {
    const bare = { ...pooled, perQuery: undefined };
    expect(() => assertSavable(bare)).toThrow(/pooled.*perQuery/);
    expect(() => parseResultRows([bare])).toThrow(/row 0 is malformed: pooled/);
  });

  it("leaves the rows saved before it readable: the marker is optional", () => {
    expect(committed.length).toBeGreaterThan(0);
    expect(committed.every((r) => r.pooled === undefined || r.corpus === "snapshot")).toBe(true);
  });
});

// CTO review round 1 (PR 191): the grades were made on another search than the saved one, so the row
// carries how many of its shown cards were never graded, and the page gives the floor and the ceiling.
describe("pooledMetrics with ungraded cards: the floor and the ceiling", () => {
  const withUngraded = [
    { id: "A", ranks: [4, 1], returned: 20, unjudged: 2 }, // 2 right, 2 ungraded of 5: floor 2/5, ceiling 4/5
    { id: "C", ranks: [], returned: 20, unjudged: 1 }, //      0 right, 1 ungraded of 5: floor 0, ceiling 1/5
    { id: "D", ranks: [1], returned: 1, unjudged: 0 }, //      1 of 1
  ];

  it("counts the ungraded cards and the share if every one of them were right", () => {
    const m = pooledMetrics(withUngraded);
    expect(m.rightInTop).toBeCloseTo((2 / 5 + 0 + 1) / 3, 12);
    expect(m.unjudged).toBe(3);
    expect(m.ceiling).toBeCloseTo((4 / 5 + 1 / 5 + 1) / 3, 12);
  });

  it("has no ceiling when a question's ungraded count was not saved (rows before the review)", () => {
    const m = pooledMetrics([{ id: "A", ranks: [1], returned: 20 }]);
    expect(m.unjudged).toBeNull();
    expect(m.ceiling).toBeNull();
  });

  it("refuses a pooled row whose right and ungraded cards are more than it showed", () => {
    const bad = row({
      corpus: "snapshot",
      pooled: { round: "slim", mode: "hybrid", top: 5, dimensions: 256, gradedDimensions: 512 },
      perQuery: [
        { id: "Q1", ranks: [2, null], returned: 20, unjudged: 5 },
        { id: "Q2", ranks: [1], returned: 7, unjudged: 0 },
      ],
    });
    expect(() => assertSavable(bad)).toThrow(/Q1: 1 right and 5 ungraded in a top 5 of 5/);
    const good = { ...bad, perQuery: [{ id: "Q1", ranks: [2, null], returned: 20, unjudged: 4 }, { id: "Q2", ranks: [1], returned: 7, unjudged: 0 }] };
    expect(() => assertSavable(good)).not.toThrow();
    expect(parseResultRows([good])[0]!.pooled!.gradedDimensions).toBe(512);
  });
});
