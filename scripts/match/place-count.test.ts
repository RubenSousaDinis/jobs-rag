// The saved real answers to the invented place ads (fixtures/match/place-*.json), read by today's
// parser: no model, no database. PR 10o, issue #8. The numbers are the lesson's table.

import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import type { MatchResponse } from "../../src/lib/llm/match/response";
import { PLACE_SETS, type PlaceSet } from "./place-ads";
import { placeRows, placeTotals } from "./place-count";

function read(version: "before" | "lost" | "final") {
  const answers = JSON.parse(readFileSync(path.join(process.cwd(), "fixtures", "match", `place-${version}.json`), "utf8")) as { set: PlaceSet; response: MatchResponse }[];
  const all = answers.map((a) => placeRows(a.set, a.response));
  const rows = all.flatMap((a) => a.rows);
  return { rows, totals: placeTotals(rows, all.reduce((n, a) => n + a.movedGaps, 0)) };
}

describe("PR 10o: what real answers say about a job's place", () => {
  it("before: every work permit the CV doesn't mention is a gap; a met place never is (#8's line did not reproduce)", () => {
    expect(read("before").totals).toEqual({
      jobs: 40,
      gapLines: 19,
      metPlaceAsGap: { chances: 26, lines: 0 },
      permit: { jobs: 4, asGap: 4, onLocationLine: 0 },
      elsewhere: { jobs: 2, asGap: 0, onLocationLine: 0, verdicts: ["no_fit", "no_fit"] },
      ruledOut: { jobs: 5, noFit: 5 },
      seniorVerdicts: ["no_fit"],
      movedGaps: 0,
    });
  });

  it("the version that lost: the permit is said nowhere", () => {
    expect(read("lost").totals).toMatchObject({ jobs: 40, gapLines: 22, permit: { jobs: 4, asGap: 0, onLocationLine: 0 } });
  });

  it("final: the permit is on the Location line, and a job in another city goes from no fit to stretch", () => {
    expect(read("final").totals).toEqual({
      jobs: 24,
      gapLines: 13,
      metPlaceAsGap: { chances: 17, lines: 0 },
      permit: { jobs: 2, asGap: 0, onLocationLine: 2 },
      elsewhere: { jobs: 1, asGap: 0, onLocationLine: 1, verdicts: ["stretch"] },
      ruledOut: { jobs: 3, noFit: 3 },
      seniorVerdicts: ["stretch"],
      movedGaps: 0,
    });
  });

  it("a job that excludes the CV's place is no fit in every version, and says the place", () => {
    for (const version of ["before", "lost", "final"] as const) {
      const out = read(version).rows.filter((r) => r.truth === "ruled_out");
      expect(out.length).toBeGreaterThan(0);
      expect(out.every((r) => r.verdict === "no_fit" && r.assessment?.parsed === true && r.assessment.notes.some((n) => /Montréal/.test(n.text)))).toBe(true);
    }
  });

  it("a real gap that cites only the facts, because it is about the job's title, is still a gap", () => {
    expect(read("lost").rows.some((r) => r.title === "Game Designer, Systems" && r.assessment?.parsed === true && r.assessment.gaps.some((g) => g.text.startsWith("The CV shows programming roles, not a systems design role")))).toBe(true);
  });

  it("the place sentences the counter looks for are in the ads, word for word", () => {
    for (const ads of Object.values(PLACE_SETS)) {
      for (const ad of ads) for (const s of ad.placeSentences) expect(ad.passages.some((p) => p.text.includes(s))).toBe(true);
    }
  });
});
