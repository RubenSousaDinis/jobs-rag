// Counts, in answers to the invented ads of place-ads.ts, the gap lines that are about the job's
// place. PR 10o. Pure: match-measure.ts prints it for live runs and for the saved answers.
//
// A line is about place when a citation of it covers one of the ad's place sentences, or when it
// cites this site's facts block and quotes the job's location field. An uncited line, and one that
// cites the facts without quoting the location, can't be counted this way: both are tagged in the
// printout, to be read by hand.

import { parseAnswer, type JobAssessment, type MatchLine } from "../../src/lib/llm/match/parse-answer";
import type { MatchResponse } from "../../src/lib/llm/match/response";
import { PLACE_SETS, placeJobs, type PlaceSet, type PlaceTruth } from "./place-ads";

export interface PlaceRow {
  title: string;
  truth: PlaceTruth;
  verdict: string;
  gaps: number;
  placeGaps: string[];
  uncitedGaps: number;
  assessment: JobAssessment | null;
}

const citesFacts = (line: MatchLine) => line.spans.some((s) => s.citations.some((c) => c.includesFacts));

export function isPlaceLine(line: MatchLine, ad: { location: string; placeSentences: readonly string[] }): boolean {
  if (citesFacts(line) && line.text.includes(ad.location)) return true;
  return ad.placeSentences.some((p) => line.spans.some((s) => s.citations.some((c) => c.citedText.includes(p))));
}

export function placeRows(set: PlaceSet, response: MatchResponse): { rows: PlaceRow[]; movedGaps: number } {
  const read = parseAnswer(response, placeJobs(set));
  if (!read.ok) throw new Error(`the answer did not parse: ${read.reason}`);
  const rows = PLACE_SETS[set].map((ad, i) => {
    const a = read.answer.assessments[i] ?? null;
    const gaps = a?.parsed ? a.gaps : [];
    return {
      title: ad.title,
      truth: ad.truth,
      verdict: a === null ? "no section" : a.parsed ? a.verdict : "unparsed",
      gaps: gaps.length,
      placeGaps: gaps.filter((g) => isPlaceLine(g, ad)).map((g) => g.text),
      uncitedGaps: gaps.filter((g) => g.uncited).length,
      assessment: a,
    };
  });
  return { rows, movedGaps: read.answer.movedGaps };
}

/** Wrong place gaps: the CV meets the place, or the ad or the CV says nothing about it. */
export const wrongPlaceGaps = (r: PlaceRow) => (r.truth === "met" || r.truth === "not_stated" ? r.placeGaps.length : 0);

export function describePlaceRows({ rows, movedGaps }: ReturnType<typeof placeRows>): string[] {
  const sum = (f: (r: PlaceRow) => number) => rows.reduce((n, r) => n + f(r), 0);
  const out: string[] = [];
  for (const r of rows) {
    out.push(`  [${r.truth}] ${r.title}: ${r.verdict}, ${r.gaps} gaps, ${r.placeGaps.length} about place`);
    if (!r.assessment?.parsed) continue;
    for (const g of r.assessment.gaps) out.push(`      G${r.placeGaps.includes(g.text) ? " PLACE" : ""}${citesFacts(g) ? " (cites the facts)" : ""}${g.uncited ? " (uncited)" : ""}: ${g.text}`);
    for (const n of r.assessment.notes) out.push(`      N: ${n.text}`);
  }
  const ruledOut = rows.filter((r) => r.truth === "ruled_out");
  out.push(
    `  total: ${sum((r) => r.gaps)} gap lines, ${sum((r) => r.placeGaps.length)} about place, ${sum(wrongPlaceGaps)} of them wrong, ${sum((r) => r.uncitedGaps)} uncited, ${movedGaps} moved out of the gaps by the parser; ruled-out jobs called no fit: ${ruledOut.filter((r) => r.verdict === "no_fit").length} of ${ruledOut.length}`,
  );
  return out;
}
