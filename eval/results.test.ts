// The saved rows' reader and the save gate (eval/results.ts, appendResults). PR 12a; design 12,
// handoff 5.2. No database: the round trip through a real run is in run.test.ts.

import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { assertSavable, metricsFromRanks, parseResultRows, readResultRows, RESULTS_JSON } from "./results";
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
