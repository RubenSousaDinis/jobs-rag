import { describe, expect, it } from "vitest";
import type { SearchResult } from "../src/lib/rag/search";
import { formatPassages } from "./search-format";

type Card = SearchResult["jobs"][number];
const chunk = (id: number, vectorRank: number | null, textRank: number | null, score: number, section = "Requirements") => ({
  id,
  section,
  heading: `Acme — Role › ${section}`,
  text: `  passage ${id}\n  with   spaces  `,
  vectorRank,
  textRank,
  score,
});
const card = (over: Partial<Card>): Card =>
  ({ chunksMatched: 2, chunksTotal: 9, matchedChunks: [chunk(1, 3, 1, 0.0323), chunk(2, null, 4, 0.0156, "")], ...over }) as Card;

describe("formatPassages", () => {
  it("prints the count of the total, then each passage best first with its ranks and score", () => {
    expect(formatPassages(card({}))).toEqual([
      "        2 of 9 chunks matched   vec txt  score",
      "        best   3   1  0.0323  [Requirements] passage 1 with spaces",
      "               -   4  0.0156  [(no section)] passage 2 with spaces",
    ]);
  });

  it("says when the list was cut, and copes with a service older than PR 5c", () => {
    expect(formatPassages(card({ chunksMatched: 11, chunksTotal: 14 }))[0]).toContain("11 of 14 chunks matched, best 2 shown");
    expect(formatPassages(card({ chunksMatched: 3, chunksTotal: undefined, matchedChunks: undefined }))).toEqual([
      "        3 chunks matched, best 0 shown   vec txt  score",
    ]);
  });

  it("cuts long text to the width", () => {
    const long = card({ chunksMatched: 1, matchedChunks: [{ ...chunk(1, 1, 1, 0.03), text: "x".repeat(200) }] });
    expect(formatPassages(long, 20)[1]!.endsWith(`${"x".repeat(19)}…`)).toBe(true);
  });
});
