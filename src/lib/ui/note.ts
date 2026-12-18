// The machine's note on one card: why it ranked where it did. PR 7; handoff 3.10, 5.3 and 6.
//
// Built from the best chunk's two ranks, not the job's (`card.vectorRank` is the job's best rank
// over any passage): only the best chunk's ranks add up to `card.score`, which is what the sum line
// promises.

import "server-only";
import type { JobCard, SearchResult } from "../rag/search-schema";
import { functionFromTitle } from "../normalise/function";
import { expandLocationFilter } from "../normalise/regions";
import type { Region } from "../normalise/enums";
import { RRF_K, SEARCH_DEPTH } from "./constants";
import { canName, termName } from "./copy";
import { FACTS_LABEL, isFactsPassage } from "./job-facts";
import { ageText, count, daysSince, ordinal, score } from "./format";
import { EMPLOYMENT_LABELS, WORKPLACE_LABELS, functionLabel, postedLabel, salaryLabel, seniorityLabel, COUNTRY_NAMES } from "./labels";

/** Where a rank's mark sits on its lane, 0–1: log(rank) ÷ log(SEARCH_DEPTH); null without a rank. */
export function lanePosition(rank: number | null): number | null {
  if (rank === null) return null;
  return Math.min(1, Math.log(rank) / Math.log(SEARCH_DEPTH));
}

/** The RRF part a rank contributes, as the sum line prints it: `1/(60+3)`, or `0` without a rank. */
const part = (rank: number | null) => (rank === null ? "0" : `1/(${RRF_K}+${rank})`);
export const rrfScore = (vectorRank: number | null, textRank: number | null) =>
  (vectorRank === null ? 0 : 1 / (RRF_K + vectorRank)) + (textRank === null ? 0 : 1 / (RRF_K + textRank));

export interface PassageView {
  section: string;
  vectorRank: number | null;
  textRank: number | null;
  score: string;
  text: string;
  best: boolean;
  /** The facts passage this site wrote: labelled as such and set in the sans face, not as the ad. */
  facts: boolean;
}

export interface CheckRow {
  label: string;
  why: string;
}

export interface NoteView {
  ordinal: string;
  textOnly: boolean;
  meaning: string;
  words: string;
  vectorLane: number | null;
  textLane: number | null;
  sum: string;
  best: string;
  /** Folded row, below 1180 px. */
  short: { meaning: number | null; words: number | null };
  /** The button's words from 1180 px. */
  wide: string;
  checks: CheckRow[];
  passages: PassageView[];
  rrf: string;
}

function rankLine(
  side: "meaning" | "words",
  chunkRank: number | null,
  jobRank: number | null,
  hits: number,
  r: SearchResult,
): string {
  if (chunkRank !== null) return `passage #${chunkRank} of ${count(hits)}`;
  if (jobRank !== null) return `this passage: not found; another passage of this job is #${jobRank}`;
  if (hits >= SEARCH_DEPTH) return `not in the top ${SEARCH_DEPTH}`;
  if (side === "meaning") return `not in the top ${SEARCH_DEPTH}`;
  const kept = r.terms.kept;
  if (kept.length === 0 || !canName(kept)) return "not found: none of this job’s passages has your words";
  return `not found: no passage says ${kept
    .slice(0, 2)
    .map((t) => `“${termName(t)}”`)
    .join(" or ")}`;
}

const sectionLabel = (s: string) => (s === "" ? "top of the ad" : `“${s}”`);

// The title decides a job's function before the department does (normalise/function.ts), so the
// note says "from the department" only when the title decided nothing. Compared with the stored
// function, not assumed: a job crawled under older rules may hold one the title no longer gives.
function functionWhy(card: JobCard): string {
  if (functionFromTitle(card.title) === card.function) return `function: ${card.function}, read from the title`;
  if (card.department) return `function: ${card.function}, from the department “${card.department}”`;
  return `function: ${card.function}`;
}

function checks(card: JobCard, r: SearchResult, now: Date): CheckRow[] {
  const f = r.filters;
  const out: CheckRow[] = [];
  if (f.workplace.length > 0) {
    out.push({
      label: f.workplace.map((w) => WORKPLACE_LABELS[w]).join(", "),
      why: card.workplace ? `workplace: ${WORKPLACE_LABELS[card.workplace]}` : "no workplace stated; included because you asked",
    });
  }
  const expanded = expandLocationFilter(f.countries, f.regions);
  if (expanded && card.regions !== undefined && card.countries !== undefined) {
    const label = [...f.countries.map((c) => COUNTRY_NAMES[c] ?? c), ...f.regions].join(", ");
    const tags = (xs: readonly string[], noun: string) => `${noun}${xs.length > 1 ? "s" : ""}: ${xs.join(", ")}`;
    let why: string;
    if (card.regions.includes("Worldwide")) why = "region tag: Worldwide, which passes every location filter";
    else {
      const regions = card.regions.filter((x) => expanded.regions.includes(x));
      const countries = card.countries.filter((x) => expanded.countries.includes(x));
      if (regions.length > 0) why = `${tags(regions, "region tag")}`;
      else if (countries.length > 0) {
        // Name the filter's region the countries belong to, when one did the matching.
        const via = f.regions.filter((reg: Region) => countries.some((c) => !f.countries.includes(c) && expandLocationFilter([], [reg])!.countries.includes(c)));
        why = `${tags(countries, "country tag")}${via.length > 0 ? `, in the ${via.join(" or ")}` : ""}`;
      } else why = tags([...card.regions, ...card.countries], "location tag");
    }
    out.push({ label, why });
  }
  if (f.salaryMinEur !== null) {
    const max = card.salary.maxEur;
    const k = (n: number) => `€${Math.round(n / 1000).toLocaleString("en")}k`;
    const approx = card.salary.published?.includes("€") ? "" : "≈ ";
    out.push({
      label: salaryLabel(f.salaryMinEur),
      why:
        max !== null
          ? `top of the range ${approx}${k(max)} ${max >= f.salaryMinEur ? "≥" : "<"} ${k(f.salaryMinEur)}`
          : f.includeNoSalary
            ? "no salary published; included because you asked"
            : "no salary published",
    });
  }
  if (f.functions.length > 0) {
    out.push({
      label: f.functions.map(functionLabel).join(", "),
      why: functionWhy(card),
    });
  }
  if (f.seniority.length > 0) {
    out.push({
      label: f.seniority.map(seniorityLabel).join(", "),
      why: card.seniority ? `seniority: ${card.seniority}, read from the title` : "no seniority read from the title",
    });
  }
  if (f.postedWithinDays !== null) {
    out.push({ label: postedLabel(f.postedWithinDays), why: card.publishedAt ? `posted ${ageText(daysSince(card.publishedAt, now))}` : "no date published" });
  }
  if (f.employmentTypes.length > 0) {
    const t = card.employmentType;
    out.push({
      label: f.employmentTypes.map((e) => EMPLOYMENT_LABELS[e]).join(", "),
      why: `employment type: ${t && t in EMPLOYMENT_LABELS ? EMPLOYMENT_LABELS[t as keyof typeof EMPLOYMENT_LABELS] : (t ?? "not stated")}`,
    });
  }
  if (f.companies.length > 0) out.push({ label: f.companies.join(", "), why: `company: ${card.company.name}` });
  return out;
}

export function noteView(card: JobCard, position: number, r: SearchResult, now: Date): NoteView {
  const textOnly = r.mode.used === "text";
  const vr = textOnly ? null : card.bestChunk.vectorRank;
  const tr = card.bestChunk.textRank;
  const nth = ordinal(position);
  const matched = card.chunksMatched;
  const list = card.matchedChunks ?? [{ ...card.bestChunk, score: card.score }];
  const shown = list.length;
  return {
    ordinal: nth,
    textOnly,
    meaning: textOnly ? "unavailable for this search" : rankLine("meaning", vr, card.vectorRank, r.vector.hits, r),
    words: rankLine("words", tr, card.textRank, r.text.hits, r),
    vectorLane: textOnly ? null : lanePosition(vr),
    textLane: lanePosition(tr),
    sum: `${part(vr)} + ${part(tr)} = ${score(card.score)} → ${nth}`,
    best: `${isFactsPassage(card, card.bestChunk) ? FACTS_LABEL : sectionLabel(card.bestChunk.section)} · ${card.chunksTotal !== undefined ? `${count(matched)} of ${count(card.chunksTotal)}` : count(matched)} matched`,
    short: { meaning: vr, words: tr },
    wide: shown < matched ? `The best ${shown} of ${count(matched)} matched passages` : `All ${count(matched)} matched passage${matched === 1 ? "" : "s"}`,
    checks: checks(card, r, now),
    passages: list.map((c, i) => ({
      section: isFactsPassage(card, c) ? FACTS_LABEL : sectionLabel(c.section),
      facts: isFactsPassage(card, c),
      vectorRank: textOnly ? null : c.vectorRank,
      textRank: c.textRank,
      score: score(c.score),
      text: c.text,
      best: i === 0,
    })),
    rrf: `Reciprocal rank fusion: each search adds 1/(${RRF_K} + rank). A job keeps the score of its best passage.`,
  };
}
