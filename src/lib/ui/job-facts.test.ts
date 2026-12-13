// The facts passage this site writes is never quoted as the ad (handoff 0, item 8). PR 7, review 1.

import { describe, expect, it } from "vitest";
import { FACTS_SECTION, factsText } from "../rag/facts";
import type { JobCard } from "../rag/search-schema";
import { makeCard, makeResult, NOW } from "../../test/search-fixtures";
import { asLegacy } from "./server/test-states";
import { isFactsPassage, quotedPassage } from "./job-facts";
import { noteView } from "./note";

const base = makeCard();
const FACTS_TEXT = factsText({ title: base.title, company: base.company.name, location: base.location, workplace: "remote", salaryMinEur: 105_000, salaryMaxEur: 130_000, employmentType: "FullTime" });
const facts = { id: 99, section: FACTS_SECTION, heading: FACTS_SECTION, text: FACTS_TEXT, vectorRank: 1, textRank: 2 };
const adPassage = base.matchedChunks![1]!;

/** A card whose best passage is the facts; `others` are the other matched passages, in order. */
function factsBest(others: JobCard["matchedChunks"] = [adPassage]): JobCard {
  return makeCard({
    bestChunk: facts,
    matchedChunks: [{ ...facts, score: 1 / 61 + 1 / 62 }, ...(others ?? [])],
    vectorRank: 1,
    textRank: 1,
    score: 1 / 61 + 1 / 62,
  });
}

describe("isFactsPassage", () => {
  it("is the facts: the section and the opening sentence factsText writes for this card", () => {
    expect(FACTS_TEXT.startsWith(`${base.title} is a job at ${base.company.name}.`)).toBe(true);
    expect(isFactsPassage(base, facts)).toBe(true);
  });

  it("an ad's own heading called Facts is still the ad", () => {
    expect(isFactsPassage(base, { section: FACTS_SECTION, text: "- Founded in a garage\n- Forty people across two offices" })).toBe(false);
  });

  it("the facts sentence under another section is the ad quoting itself, not the facts", () => {
    expect(isFactsPassage(base, { section: "About us", text: FACTS_TEXT })).toBe(false);
  });

  it("another job's facts are not this card's", () => {
    expect(isFactsPassage(makeCard({ title: "Data Analyst" }), facts)).toBe(false);
  });
});

describe("the card's quote", () => {
  it("the best passage when it is the ad's", () => {
    expect(quotedPassage(base)).toBe(base.bestChunk);
  });

  it("best is the facts: the first matched passage that is not, with its own section", () => {
    const second = { ...adPassage, id: 13, section: "Benefits", text: "Thirty days off." };
    expect(quotedPassage(factsBest([adPassage, second]))).toMatchObject({ section: "The job", text: adPassage.text });
  });

  it("the facts are the only match: no quote", () => {
    expect(quotedPassage(factsBest([]))).toBeNull();
  });

  it("an older service without matchedChunks: no quote", () => {
    const legacy = asLegacy(makeResult({ jobs: [factsBest()] })).jobs[0]!;
    expect(legacy.matchedChunks).toBeUndefined();
    expect(quotedPassage(legacy)).toBeNull();
  });
});

describe("the note on a facts card", () => {
  it("keeps the real ranks and sum, and names the best passage as this site's facts", () => {
    const card = factsBest();
    const v = noteView(card, 1, makeResult({ jobs: [card] }), NOW);
    expect(v.sum).toBe(`1/(60+1) + 1/(60+2) = ${card.score.toFixed(4)} → 1st`);
    expect(v.meaning).toBe("passage #1 of 200");
    expect(v.best).toBe("job facts, written by this site · 2 of 9 matched");
    expect(v.passages.map((p) => [p.section, p.facts])).toEqual([
      ["job facts, written by this site", true],
      ["“The job”", false],
    ]);
  });

  it("an ad's Facts heading keeps its section in the note", () => {
    const ad = { ...adPassage, section: FACTS_SECTION, text: "- Founded in a garage" };
    const card = makeCard({ bestChunk: { ...ad }, matchedChunks: [{ ...ad, score: base.score }] });
    const v = noteView(card, 1, makeResult({ jobs: [card] }), NOW);
    expect(v.best).toBe("“Facts” · 2 of 9 matched");
    expect(v.passages[0]).toMatchObject({ section: "“Facts”", facts: false });
  });
});
