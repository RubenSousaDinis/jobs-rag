// The result's layout and the slot table's rows (design 10 handoff 3.10 to 3.14, section 7), as pure
// functions of a wire outcome. PR 10d. The synthetic outcomes are the route's test states.

import { describe, expect, it } from "vitest";
import type { WireOutcomeLine } from "../llm/match/wire";
import { matchTestLines, type MatchTestState } from "./server/match-test-states";
import { answeredParts, captionOf, droppedLine, givenLine, jobView, layout, placesView, resultAsText, resultHeading, resultLead, resultNote, spendLine, validMarks, type Matched } from "./match-view";

const NOW = new Date("2026-12-13T14:48:00.000Z");
const matched = (s: MatchTestState) => {
  const o = (matchTestLines(s, NOW).at(-1)!.line as WireOutcomeLine).outcome;
  if (o.status !== "matched") throw new Error(`${s} is not matched`);
  return o as Matched;
};

describe("layout and the heading (3.10)", () => {
  it("the ordinary result: strong, possible, stretch, then the section without a verdict", () => {
    const m = matched("result");
    const l = layout(m);
    expect(l.cards.map((j) => j.job.jobId)).toEqual(["ql-ledger", "cr-python", "fh-feeds", "pm-billing", "om-design"]);
    expect(l.notFits.map((j) => j.job.jobId)).toEqual(["ks-platform", "nw-mobile"]);
    expect(l.noSection).toEqual([{ job: m.jobs[6], unreached: false }]);
    expect(resultHeading(8, l)).toBe("4 of 8 jobs fit your CV");
    expect(resultNote(m, l, 199)).toEqual(["3 search phrases drafted from your CV", "199 jobs searched · hybrid · 8 kept, at most 2 per company", "8 sent to the model · 4 fit · 2 not · 1 without a verdict · 1 not mentioned"]);
  });

  it("#179: a search that didn't answer is said on the first line; all answered (or a saved line without counts) says nothing more", () => {
    const m = matched("result");
    const l = layout(m);
    expect(resultNote({ ...m, searches: { asked: 3, answered: 2, retried: 1 } }, l, 199)[0]).toBe("3 search phrases drafted from your CV · 2 answered, 1 did not after a retry");
    expect(resultNote({ ...m, searches: { asked: 3, answered: 3, retried: 2 } }, l, 199)[0]).toBe("3 search phrases drafted from your CV");
    expect(resultNote({ ...m, searches: undefined }, l, 199)[0]).toBe("3 search phrases drafted from your CV");
  });

  it("PR 10r: a place that limited the search is in the lead, and a short list is not filled up", () => {
    expect(resultLead(8, false, "your CV", true)).toBe("A model read the 8 open jobs closest to your CV inside the place filter.");
    expect(resultLead(8, true, "your CV", true)).toBe("A model read the 8 open jobs closest to your CV inside your filters and the place filter.");
    expect(resultLead(3, false, "your CV", true)).toBe("The search found 3 open jobs close to your CV inside the place filter, and a model read each. No job that failed the filter was added.");
  });

  it("15 · fewer than 8, 16 · one, inside filters", () => {
    expect(resultLead(5, false)).toBe("The search found 5 open jobs close to your CV, and a model read each.");
    expect(resultLead(1, true)).toBe("The search found one open job close to your CV inside your filters, and a model read it.");
    expect(resultLead(8, true)).toBe("A model read the 8 open jobs closest to your CV inside your filters.");
  });

  it("27 · cut: the job it was cut in, and the ones not reached", () => {
    const l = layout(matched("cut"));
    expect(l.unreached).toBe(3);
    // The fifth job's section is the last one written.
    expect(l.cutIn).toBe("cr-python");
  });
});

describe("one job's sources (3.12)", () => {
  it("numbers by first appearance, per job; the facts are their own source", () => {
    const v = jobView(matched("result").jobs[0]!, matched("result").jobs);
    expect(v.reasons.map((r) => r.spans.flatMap((s) => s.numbers))).toEqual([[1], [2], [3, 4]]);
    expect(v.gaps[0]!.spans[0]!.numbers).toEqual([1]);
    const facts = v.reasons[2]!.sources.find((s) => s.facts)!;
    expect(facts.where).toBe("job facts, written by this site");
    expect(facts.caption).toBe("Written by this site from the job’s fields: title, company, location, workplace, pay. Not the employer’s wording.");
  });

  it("29 · another job's ad: row and caption", () => {
    const m = matched("worst");
    const v = jobView(m.jobs[1]!, m.jobs);
    const other = v.reasons[3]!.sources.find((s) => s.caption.startsWith("From a different"))!;
    expect(other.where.startsWith("another job’s ad: ")).toBe(true);
    expect(other.caption).toBe(`From a different job’s ad: ${m.jobs[2]!.job.title}, ${m.jobs[2]!.job.company.name}. Not this job’s ad.`);
  });

  it("33 · read on its facts alone; otherwise passages out of the ad's total", () => {
    const j = matched("result").jobs[0]!;
    expect(givenLine(j)).toBe("read by the model: job facts + 3 of the ad’s 10 passages");
    expect(givenLine({ ...j, excerpts: [] })).toBe("read by the model: job facts only");
  });
});

describe("the closing block (3.14)", () => {
  it("22 · the fallback, and the parser's word for a model the API did not name", () => {
    expect(answeredParts(matched("fallback"))).toEqual({ model: "claude-opus-5", declined: ["claude-opus-5-5"] });
    expect(answeredParts(matched("worst"))!.declined[1]).toBe("another model");
  });
  it("the spend, and the worst-case booking", () => {
    expect(spendLine(matched("result").spend)).toBe("2 model calls · $0.0943, paid by this site");
    expect(spendLine(matched("worst").spend)).toBe("2 model calls · at most $0.4151, paid by this site · booked at the worst case: the model that answered has no price in this site’s table");
  });
  it("32 · dropped parts, each only above 0", () => {
    expect(droppedLine(matched("cut"))).toBe("dropped from the answer: 2 citations that matched nothing this site sent · 1 section for a job not sent, or sent once and answered twice");
    expect(droppedLine(matched("result"))).toBeNull();
  });
  it("the text copy: heading, then each job with its lines and passages", () => {
    const text = resultAsText(matched("one"), "The one job found fits your CV");
    expect(text.split("\n").slice(0, 4)).toEqual(["The one job found fits your CV", "", "Strong fit: Senior Backend Engineer, Ledger, Quarrylane", "https://jobs.example.com/ql-ledger"]);
    expect(text).toContain("- You have seven years of backend work in Python and Django; the ad asks for six or more, with Django in production [1].");
    expect(text).toContain("[1] From the ad, under “You’ll need”");
  });
});

describe("PRD 005: pairs and the cited sentence (#match-pairs, #match-sentences)", () => {
  const ql = () => {
    const m = matched("pairs");
    return jobView(m.jobs[0]!, m.jobs);
  };

  it("a labelled reason keeps its two sides, with the Job side's number; an unlabelled one is a paragraph", () => {
    const v = ql();
    expect(v.reasons.map((r) => r.pair !== null)).toEqual([true, true, false]);
    const p = v.reasons[0]!.pair!;
    expect(p.cv).toEqual([{ text: "Seven years of backend work in Python and Django, on PostgreSQL.", numbers: [] }]);
    expect(p.job[0]!.numbers).toEqual([1]);
    // The whole line still carries the labels, for the paragraph and the text copy.
    expect(v.reasons[0]!.spans.map((s) => s.text).join("")).toMatch(/^CV: Seven years.* Job: Six or more/);
  });

  it("sentences: the passage whole, its cited parts marked, and the caption says so", () => {
    const src = ql().reasons[0]!.sources[0]!;
    expect(src.marks.map((m) => src.text.slice(m.start, m.end))).toEqual(["Six or more years of backend engineering, mostly in Python", "Real production experience of Django and PostgreSQL"]);
    expect(src.text).toContain("You have owned a money-moving system end to end");
    expect(captionOf(src)).toBe("From the ad, under “You’ll need”. The model cited the marked part.");
  });

  it("whole: the passage unmarked, and no word of a mark", () => {
    const src = ql().reasons[1]!.sources[0]!;
    expect(src.marks).toEqual([]);
    expect(src.unlocated).toBe(false);
    expect(captionOf(src)).toBe("From the ad, under “The job”");
  });

  it("unlocated: the sentence alone, unmarked, never placed in the passage", () => {
    const src = ql().gaps[0]!.sources[0]!;
    expect(src).toMatchObject({ text: "You have owned a money-moving system, end to end.", marks: [], unlocated: true, n: 1 });
    expect(captionOf(src)).toBe("From the ad, under “You’ll need”");
  });

  it("marks the page can't trust are dropped, never moved; overlapping ones join; all of it is no mark", () => {
    expect(validMarks([{ start: 5, end: 9 }, { start: 0, end: 3 }], 10)).toEqual([{ start: 0, end: 3 }, { start: 5, end: 9 }]);
    expect(validMarks([{ start: 0, end: 4 }, { start: 3, end: 6 }], 10)).toEqual([{ start: 0, end: 6 }]);
    expect(validMarks([{ start: 4, end: 4 }, { start: 8, end: 12 }, { start: -1, end: 2 }], 10)).toEqual([]);
    expect(validMarks([{ start: 0, end: 10 }], 10)).toEqual([]);
  });

  it("the text copy keeps the caption's words about the mark", () => {
    expect(resultAsText(matched("pairs"), "h")).toContain("[1] From the ad, under “You’ll need”. The model cited the marked part.");
  });
});

describe("PR 10r: every place an ad lists, on its card", () => {
  const PT = { from: "cv", country: "PT", unplacedIncluded: true } as const;
  const base = matched("result").jobs[0]!.job;
  const at = (location: string, countries: string[] | undefined, regions: string[] | undefined, copies: string[] = []) => ({ ...base, location, countries, regions, copies: [location, ...copies].map((l, i) => ({ ...base.copies[0]!, jobId: `c${i}`, location: l })) });

  it("the visitor's country first, wherever the ad has it, then a count, with every place kept", () => {
    const v = placesView(at("Vilnius, Lithuania", ["LT", "DE", "ES", "PL", "IT", "PT"], []), PT)!;
    expect(v.shown).toEqual(["Portugal", "Lithuania", "Germany"]);
    expect(v.more).toBe(3);
    expect(v.all).toEqual(["Portugal", "Lithuania", "Germany", "Spain", "Poland", "Italy"]);
    expect(v.main).toBe("Vilnius, Lithuania");
  });
  it("a region that includes the visitor's country comes before the others", () => {
    expect(placesView(at("Berlin, Germany", ["DE", "US"], ["EU"]), PT)!.shown).toEqual(["The European Union", "Germany", "United States"]);
  });
  it("four places fit without a button; the city of a local job stays", () => {
    expect(placesView(at("Porto, Portugal", ["PT", "ES", "FR", "IT"], []), PT)).toEqual({ shown: ["Portugal", "Spain", "France", "Italy"], more: 0, all: ["Portugal", "Spain", "France", "Italy"], main: "Porto, Portugal", unplaced: false });
    expect(placesView(at("Lisbon, Portugal", ["PT"], []), PT)).toMatchObject({ shown: ["Lisbon, Portugal"], more: 0, main: null });
    expect(placesView(at("Lisbon", ["PT"], []), PT)).toMatchObject({ shown: ["Portugal"], main: "Lisbon" });
  });
  it("“Anywhere in France” is not anywhere in the world, whatever its tag says", () => {
    expect(placesView(at("Anywhere in France", ["FR"], ["Worldwide"]), PT)!.all).toEqual(["Anywhere in France"]);
  });
  it("only an ad whose location names nowhere is unplaced: a town this site doesn't know is a place", () => {
    expect(placesView(at("Remote", [], []), PT)!.unplaced).toBe(true);
    expect(placesView(at("Tilisoara", [], []), PT)!.unplaced).toBe(false);
    expect(placesView(at("Remote", undefined, undefined), PT)!.unplaced).toBe(false);
  });
  it("one ad posted for several locations: its own first, then the others", () => {
    expect(placesView(at("Lisbon, Portugal", ["PT"], [], ["Madrid, Spain", "Lisbon, Portugal"]), PT)!.all).toEqual(["Lisbon, Portugal", "Madrid, Spain"]);
  });
  it("a copy in the visitor's country is never behind “more”", () => {
    const v = placesView(at("Warsaw, Poland", ["PL"], [], ["Berlin, Germany", "Paris, France", "Rome, Italy", "Remote - Europe", "Lisbon, Portugal"]), PT)!;
    expect(v.shown).toEqual(["Lisbon, Portugal", "Remote - Europe", "Warsaw, Poland"]);
    expect(v.all).toHaveLength(6);
  });
  it("“Anywhere in France” posted as a copy ranks as France, not as anywhere", () => {
    expect(placesView(at("Warsaw, Poland", ["PL"], [], ["Anywhere in France", "Worldwide"]), PT)!.all).toEqual(["Worldwide", "Warsaw, Poland", "Anywhere in France"]);
  });
  it("a main location this site can't place isn't given a secondary location's country", () => {
    expect(placesView(at("Schaan", ["PT"], []), PT)).toMatchObject({ shown: ["Portugal"], main: "Schaan" });
    expect(placesView(at("Remote", ["PT"], []), PT)).toMatchObject({ shown: ["Portugal"], main: null });
  });
  it("“Remote” with a copy that names a town isn't unplaced; with only “Remote” copies it is", () => {
    expect(placesView(at("Remote", [], [], ["Lisbon"]), PT)!.unplaced).toBe(false);
    expect(placesView(at("Remote", [], [], ["Fully remote"]), PT)!.unplaced).toBe(true);
  });
  it("an ad 10q keeps with a word like “anywhere”: its own words, never “anywhere in the world”", () => {
    expect(placesView(at("US - Anywhere", ["US"], ["Worldwide", "US"]), PT)!.all).toEqual(["US - Anywhere"]);
    expect(placesView(at("Anywhere in Iberia", [], ["Worldwide"]), PT)!.all).toEqual(["Anywhere in Iberia"]);
  });
  it("an outcome without a place: null, the card as it was", () => {
    expect(placesView(at("Vilnius, Lithuania", ["LT", "PT"], []), undefined)).toBeNull();
  });
});
