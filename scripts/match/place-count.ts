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

const LOCATION_LINE = /^location:/i;
const locationLines = (r: PlaceRow) => (r.assessment?.parsed ? r.assessment.notes.filter((n) => LOCATION_LINE.test(n.text)).length : 0);

/** The lesson's table: what a set of answers says about place, by what is true of each job. */
export function placeTotals(rows: readonly PlaceRow[], movedGaps: number) {
  const of = (t: PlaceTruth) => rows.filter((r) => r.truth === t);
  const sum = (rs: readonly PlaceRow[], f: (r: PlaceRow) => number) => rs.reduce((n, r) => n + f(r), 0);
  const placeGaps = (r: PlaceRow) => r.placeGaps.length;
  // A "no fit" section has no gaps, so only the other jobs had a chance to list one.
  const metFits = of("met").filter((r) => r.verdict !== "no_fit");
  const verdicts = (rs: readonly PlaceRow[]) => rs.map((r) => r.verdict).sort();
  return {
    jobs: rows.length,
    gapLines: sum(rows, (r) => r.gaps),
    metPlaceAsGap: { chances: metFits.length, lines: sum(metFits, placeGaps) },
    permit: { jobs: of("permit").length, asGap: sum(of("permit"), placeGaps), onLocationLine: sum(of("permit"), locationLines) },
    elsewhere: { jobs: of("elsewhere").length, asGap: sum(of("elsewhere"), placeGaps), onLocationLine: sum(of("elsewhere"), locationLines), verdicts: verdicts(of("elsewhere")) },
    ruledOut: { jobs: of("ruled_out").length, noFit: of("ruled_out").filter((r) => r.verdict === "no_fit").length },
    seniorVerdicts: verdicts(rows.filter((r) => r.title === "Senior Gameplay Programmer")),
    movedGaps,
  };
}

export function describePlaceRows(rows: readonly PlaceRow[]): string[] {
  const out: string[] = [];
  for (const r of rows) {
    out.push(`  [${r.truth}] ${r.title}: ${r.verdict}, ${r.gaps} gaps, ${r.placeGaps.length} about place`);
    if (!r.assessment?.parsed) continue;
    for (const g of r.assessment.gaps) out.push(`      G${r.placeGaps.includes(g.text) ? " PLACE" : ""}${citesFacts(g) ? " (cites the facts)" : ""}${g.uncited ? " (uncited)" : ""}: ${g.text}`);
    for (const n of r.assessment.notes) out.push(`      N: ${n.text}`);
  }
  return out;
}
