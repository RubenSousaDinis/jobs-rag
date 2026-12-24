// The saved real answers to the invented place ads (fixtures/match/place-answers.json), read by
// today's parser: no model, no database. PR 10o, issue #8. The counts are the lesson's table.

import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import type { MatchResponse } from "../../src/lib/llm/match/response";
import { PLACE_SETS, type PlaceSet } from "./place-ads";
import { placeRows, wrongPlaceGaps } from "./place-count";

const answers = JSON.parse(readFileSync(path.join(process.cwd(), "fixtures", "match", "place-answers.json"), "utf8")) as { set: PlaceSet; label: string; response: MatchResponse }[];
const rowsOf = (when: "before" | "after") => answers.filter((a) => a.label.startsWith(when)).flatMap((a) => placeRows(a.set, a.response).rows);
const count = (when: "before" | "after") => {
  const rows = rowsOf(when);
  return { jobs: rows.length, gaps: rows.reduce((n, r) => n + r.gaps, 0), place: rows.reduce((n, r) => n + r.placeGaps.length, 0), wrong: rows.reduce((n, r) => n + wrongPlaceGaps(r), 0) };
};

describe("PR 10o: gap lines about place, in real answers", () => {
  it("before the place rule: 4 of 19 gap lines, all wrong, all about the right to work", () => {
    expect(count("before")).toEqual({ jobs: 40, gaps: 19, place: 4, wrong: 4 });
    expect(rowsOf("before").flatMap((r) => r.placeGaps).every((t) => /right to work|eligible to work/i.test(t))).toBe(true);
  });

  it("after it: none of 22", () => {
    expect(count("after")).toEqual({ jobs: 40, gaps: 22, place: 0, wrong: 0 });
  });

  it("before and after, a job that excludes the CV's place is no fit, and says the place", () => {
    for (const when of ["before", "after"] as const) {
      const out = rowsOf(when).filter((r) => r.truth === "ruled_out");
      expect(out.length).toBe(5);
      expect(out.map((r) => r.verdict)).toEqual(out.map(() => "no_fit"));
      expect(out.every((r) => r.assessment?.parsed === true && r.assessment.notes.some((n) => /Montréal/.test(n.text)))).toBe(true);
    }
  });

  it("after: a job in another city that excludes nobody keeps its verdict and says where it is", () => {
    const berlin = rowsOf("after").filter((r) => r.truth === "elsewhere");
    expect(berlin).toHaveLength(2);
    for (const r of berlin) expect(r.assessment?.parsed === true && r.assessment.notes.some((n) => /^Location: .*Berlin/.test(n.text))).toBe(true);
  });

  it("a real gap that cites only the facts, because it is about the job's title, is still a gap", () => {
    expect(rowsOf("after").some((r) => r.title === "Game Designer, Systems" && r.assessment?.parsed === true && r.assessment.gaps.some((g) => g.text.startsWith("The CV shows programming roles, not a systems design role")))).toBe(true);
  });

  it("the place sentences the counter looks for are in the ads, word for word", () => {
    for (const ads of Object.values(PLACE_SETS)) {
      for (const ad of ads) for (const s of ad.placeSentences) expect(ad.passages.some((p) => p.text.includes(s))).toBe(true);
    }
  });
});
