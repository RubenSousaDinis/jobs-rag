// Scoring: table-driven, edge cases included. PR 6a.

import { describe, expect, it } from "vitest";
import {
  baselineFor,
  DEPTH,
  gateFails,
  GoldSetError,
  K,
  markdownRow,
  resultRow,
  scoreQuery,
  summarise,
  type Card,
  type ResultRow,
  type Scorable,
} from "./score";

const q = (answers: string[], group: Scorable["group"] = "meaning", id = "Q"): Scorable => ({ id, group, answers });
/** One card per id, no copies. */
const cards = (...ids: string[]): Card[] => ids.map((id) => [id]);
/** n filler cards that match nothing. */
const filler = (n: number, prefix = "x"): Card[] => Array.from({ length: n }, (_, i) => [`${prefix}${i}`]);

describe("scoreQuery", () => {
  it.each([
    // name, answers, cards, ranks, found, recall, hit, rr
    ["first card is the answer", ["a"], cards("a", "x", "y"), [1], 1, 1, true, 1],
    ["answer at rank 3", ["a"], cards("x", "y", "a"), [3], 1, 1, true, 1 / 3],
    ["one of two answers found", ["a", "b"], cards("x", "a", "y"), [2, null], 1, 0.5, true, 1 / 2],
    ["both found, MRR from the first", ["a", "b"], cards("x", "b", "a"), [3, 2], 2, 1, true, 1 / 2],
    ["nothing found", ["a"], cards("x", "y"), [null], 0, 0, false, 0],
    ["empty result", ["a", "b"], [], [null, null], 0, 0, false, 0],
  ] as const)("%s", (_name, answers, list, ranks, found, recall, hit, rr) => {
    const s = scoreQuery(q([...answers]), list);
    expect(s.ranks).toEqual(ranks);
    expect(s.found).toBe(found);
    expect(s.recall).toBeCloseTo(recall, 12);
    expect(s.hit).toBe(hit);
    expect(s.reciprocalRank).toBeCloseTo(rr, 12);
  });

  it("a query with no answers is a gold-set error, not a zero", () => {
    expect(() => scoreQuery(q([]), cards("a"))).toThrow(GoldSetError);
    expect(() => scoreQuery(q([]), cards("a"))).toThrow(/Q has no answers/);
  });

  it("a query with no answers, when the caller keeps it on purpose (the slim round, PR 6d), scores 0 everywhere", () => {
    const s = scoreQuery(q([]), cards("a", "b"), K, { allowNoAnswers: true });
    expect(s).toMatchObject({ ranks: [], found: 0, answers: 0, recall: 0, hit: false, reciprocalRank: 0 });
    expect(summarise([s, scoreQuery(q(["a"]), cards("a"))])).toMatchObject({ queries: 2, answers: 1, recallAtK: 1, hitAtK: 0.5, mrr: 0.5 });
  });

  it("fewer than k cards: recall is divided by the answers, never by k or by the cards", () => {
    // 3 cards, 4 answers, 2 found: recall 2/4, not 2/10 or 2/3.
    const s = scoreQuery(q(["a", "b", "c", "d"]), cards("a", "x", "b"));
    expect(s.recall).toBe(0.5);
    expect(s.ranks).toEqual([1, 3, null, null]);
  });

  it("an answer past k is not found for recall@k or hit@k, but MRR sees it", () => {
    const list = [...filler(K), ["a"]];
    const s = scoreQuery(q(["a"]), list);
    expect(s.ranks).toEqual([K + 1]);
    expect(s.found).toBe(0);
    expect(s.recall).toBe(0);
    expect(s.hit).toBe(false);
    expect(s.reciprocalRank).toBeCloseTo(1 / (K + 1), 12);
  });

  it("an answer at exactly rank k counts", () => {
    const s = scoreQuery(q(["a"]), [...filler(K - 1), ["a"]]);
    expect(s.found).toBe(1);
    expect(s.reciprocalRank).toBeCloseTo(1 / K, 12);
  });

  it("a card stands for its copies: an answer that is a copy of the card's job is found at that card", () => {
    // Card 2 is job "a1" with its copy "a2" (same dedupe_key). The gold lists "a2".
    const s = scoreQuery(q(["a2"]), [["x"], ["a1", "a2"], ["y"]]);
    expect(s.ranks).toEqual([2]);
    expect(s.reciprocalRank).toBe(0.5);
  });

  it("an answer returned twice counts once, at its first (best) rank", () => {
    const s = scoreQuery(q(["a", "b"]), [["x"], ["a"], ["y"], ["a"]]);
    expect(s.ranks).toEqual([2, null]);
    expect(s.found).toBe(1);
    expect(s.recall).toBe(0.5);
  });

  it("one card carrying two answers finds both at its rank (the gold test forbids such answers)", () => {
    const s = scoreQuery(q(["a1", "a2"]), [["x"], ["a1", "a2"]]);
    expect(s.ranks).toEqual([2, 2]);
    expect(s.found).toBe(2);
  });

  it("k is a parameter", () => {
    expect(scoreQuery(q(["a"]), cards("x", "y", "a"), 2).found).toBe(0);
    expect(scoreQuery(q(["a"]), cards("x", "y", "a"), 3).found).toBe(1);
  });

  it("defaults: k 10, depth 20", () => {
    expect(K).toBe(10);
    expect(DEPTH).toBe(20);
  });
});

describe("summarise", () => {
  it("recall is averaged per answer; hit and MRR per query; per-group recall the same way", () => {
    const scores = [
      scoreQuery(q(["a"], "meaning", "M1"), cards("a")), // 1/1, rr 1
      scoreQuery(q(["a", "b", "c"], "meaning", "M2"), cards("x", "a")), // 1/3, rr 1/2
      scoreQuery(q(["a"], "cv", "C1"), cards("x")), // 0/1, rr 0
      scoreQuery(q(["a", "b"], "filter", "F1"), cards("b", "a")), // 2/2, rr 1
    ];
    const s = summarise(scores);
    expect(s.queries).toBe(4);
    expect(s.answers).toBe(7);
    // per answer: (1 + 1 + 0 + 2) / 7, not the mean of per-query recalls (1 + 1/3 + 0 + 1) / 4
    expect(s.recallAtK).toBeCloseTo(4 / 7, 12);
    expect(s.hitAtK).toBeCloseTo(3 / 4, 12);
    expect(s.mrr).toBeCloseTo((1 + 0.5 + 0 + 1) / 4, 12);
    expect(s.perGroup.meaning).toEqual({ queries: 2, answers: 4, recall: 2 / 4 });
    expect(s.perGroup.cv).toEqual({ queries: 1, answers: 1, recall: 0 });
    expect(s.perGroup.filter).toEqual({ queries: 1, answers: 2, recall: 1 });
    expect(s.perGroup["exact-term"]).toEqual({ queries: 0, answers: 0, recall: 0 });
  });

  it("no queries: zeros, not NaN", () => {
    const s = summarise([]);
    expect([s.recallAtK, s.hitAtK, s.mrr]).toEqual([0, 0, 0]);
  });
});

describe("rows and the gate", () => {
  const summary = summarise([scoreQuery(q(["a", "b"], "meaning"), cards("a")), scoreQuery(q(["c"], "cv"), cards("c"))]);
  const row = (over: Partial<ResultRow> = {}): ResultRow => ({
    ...resultRow({ date: "2026-12-13", commit: "abc1234", corpus: "fixture", mode: "text", vectors: "none", goldFile: "eval/gold-fixture.ts", goldVersion: "v1" }, summary),
    ...over,
  });

  it("a row carries the metrics, the gold version and per-group recall", () => {
    const r = row();
    expect(r.gold).toEqual({ file: "eval/gold-fixture.ts", version: "v1", queries: 2, answers: 3 });
    expect(r.recallAtK).toBeCloseTo(2 / 3, 12);
    expect(r.perGroupRecall).toEqual({ meaning: 0.5, "exact-term": 0, filter: 0, cv: 1 });
    expect(markdownRow(r)).toBe(
      "| 2026-12-13 | abc1234 | fixture | text | v1 | 2 | 66.7% | 100.0% | 1.000 | 50.0% | 0.0% | 0.0% | 100.0% | none |",
    );
  });

  it("the baseline is the latest row of the same corpus, mode and gold version", () => {
    const rows = [row({ recallAtK: 0.5 }), row({ mode: "hybrid", recallAtK: 0.9 }), row({ gold: { ...row().gold, version: "v0" }, recallAtK: 0.1 }), row({ recallAtK: 0.6 })];
    expect(baselineFor(rows, "fixture", "text", "v1")?.recallAtK).toBe(0.6);
    expect(baselineFor(rows, "fixture", "text", "v2")).toBeNull();
    expect(baselineFor(rows, "snapshot", "text", "v1")).toBeNull();
  });

  it.each([
    // recall, baseline, fails
    [0.6, 0.6, false],
    [0.6 + 1e-12, 0.6, false],
    [0.6 - 1e-12, 0.6, false],
    [0.7, 0.6, false],
    [0.6 - 1 / 56, 0.6, true],
    [0, 0.6, true],
  ])("recall %d against baseline %d: fails = %s", (recall, baseline, fails) => {
    expect(gateFails(recall, baseline)).toBe(fails);
  });
});
