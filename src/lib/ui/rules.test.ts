// The rules the browser's code applies to the search's data: M13 (excerpt), M6 (underline),
// M9 (euro line), the age text, safe links, and the machine's note adding up. PR 7.

import { describe, expect, it } from "vitest";
import { makeCard, makeResult, NOW, withFilters } from "../../test/search-fixtures";
import { asDegraded, asLegacy } from "./server/test-states";
import { SEARCH_DEPTH } from "./constants";
import { cleanLines, cutAt, excerpt, markSegments, passageText, underlineStems } from "./excerpt";
import { ageText, daysSince, euroLine, ms, ordinal, safeHref } from "./format";
import { lanePosition, noteView, rrfScore } from "./note";

describe("M6 · underline", () => {
  it("keeps stems of three letters or more, lower-cased, longest first", () => {
    expect(underlineStems(["Go", "python", "API", "backend", "python"])).toEqual(["backend", "python", "api"]);
  });

  it("marks a word that starts with a stem, and joins back to the text", () => {
    const stems = underlineStems(["engin", "python"]);
    const text = "Engineers write Python; engineering is fun. Pythonic? Reengineer.";
    const segs = markSegments(text, stems);
    expect(segs.filter((s) => typeof s !== "string")).toEqual([{ mark: "Engineers" }, { mark: "Python" }, { mark: "engineering" }, { mark: "Pythonic" }]);
    expect(segs.map((s) => (typeof s === "string" ? s : s.mark)).join("")).toBe(text);
  });

  it("marks nothing without stems", () => {
    expect(markSegments("plain", [])).toEqual(["plain"]);
    expect(markSegments("", ["abc"])).toEqual([]);
  });
});

describe("M13 · excerpt", () => {
  it("drops empty lines and table rows, strips list and heading marks", () => {
    expect(cleanLines("## About\n\n- one\n* two\n• three\n1. four\n12) five\n| a | b |\n   \n#tag")).toEqual(["About", "one", "two", "three", "four", "five", "tag"]);
  });

  it("takes the first line with a marked word, else the first line", () => {
    expect(excerpt("Intro line.\n- Python every day", ["python"]).text).toBe("Python every day");
    expect(excerpt("Intro line.\n- Go every day", ["python"]).text).toBe("Intro line.");
    expect(excerpt("\n\n", ["python"])).toEqual({ text: "", cut: false });
  });

  it("cuts past 280 at the last sentence end, keeping its full stop", () => {
    const s = "Short sentence about Python. ";
    const line = s.repeat(12);
    const out = excerpt(line, ["python"]);
    expect(out.cut).toBe(true);
    expect(out.text.endsWith(". …")).toBe(true);
    expect(out.text.length).toBeLessThanOrEqual(282);
  });

  it("else at the last space, without trailing punctuation", () => {
    const line = `Python ${"word, ".repeat(60)}`;
    const out = cutAt(line, 280);
    expect(out.text.endsWith("word…")).toBe(true);
    expect(out.text.length).toBeLessThanOrEqual(281);
  });

  it("else hard at the limit (a run with no space)", () => {
    expect(cutAt("x".repeat(400), 280)).toEqual({ text: `${"x".repeat(280)}…`, cut: true });
    expect(cutAt("short", 280)).toEqual({ text: "short", cut: false });
  });

  it("starts at the marked word's sentence when the plain cut would lose it (PR 7's change)", () => {
    const filler = "This sentence is filler and has no searched word in it at all. ";
    const line = `${filler.repeat(5)}You will write Kotlin daily. ${filler}`;
    const out = excerpt(line, ["kotlin"]);
    expect(out.text.startsWith("… You will write Kotlin daily.")).toBe(true);
    expect(markSegments(out.text, ["kotlin"]).some((s) => typeof s !== "string")).toBe(true);
    expect(out.text.length).toBeLessThanOrEqual(282);
  });

  it("starts a few words before the marked word when its sentence is itself too long", () => {
    const line = `${"long ".repeat(80)}Kotlin ${"tail ".repeat(40)}`;
    const out = excerpt(line, ["kotlin"]);
    expect(out.text.startsWith("… long")).toBe(true);
    expect(out.text).toContain("Kotlin");
  });

  it("passage text: cleaned lines, one per line, cut at 600", () => {
    expect(passageText("- a\n\n- b")).toBe("a\nb");
    expect(passageText("word ".repeat(200)).length).toBeLessThanOrEqual(601);
  });
});

describe("M9 · euro line", () => {
  it.each([
    [{ published: "€105K – €130K", minEur: 105_000, maxEur: 130_000 }, null],
    [{ published: "$150K – $190K", minEur: 138_000, maxEur: 175_000 }, "≈ €138k – €175k a year"],
    [{ published: "£80K", minEur: 93_400, maxEur: 93_400 }, "≈ €93k a year"],
    [{ published: "€60 per hour", minEur: 115_000, maxEur: 125_000 }, "≈ €115k – €125k a year"],
    [{ published: "€5,000 per month", minEur: null, maxEur: 60_000 }, "≈ up to €60k a year"],
    [{ published: "From $100K", minEur: 92_000, maxEur: null }, "≈ from €92k a year"],
    [{ published: null, minEur: null, maxEur: 70_000 }, "≈ up to €70k a year"],
    [{ published: "Competitive", minEur: null, maxEur: null }, null],
    [{ published: null, minEur: null, maxEur: null }, null],
  ])("%j → %s", (salary, expected) => {
    expect(euroLine(salary)).toBe(expected);
  });
});

describe("age and numbers", () => {
  it.each([
    [0, "today"],
    [1, "yesterday"],
    [2, "2 days ago"],
    [59, "59 days ago"],
    [60, "2 months ago"],
    [364, "12 months ago"],
    [365, "over a year ago"],
  ])("%i days → %s", (days, text) => {
    expect(ageText(days)).toBe(text);
  });

  it("counts whole days, never negative", () => {
    expect(daysSince("2026-12-02T09:00:00.000Z", NOW)).toBe(11);
    expect(daysSince("2026-12-14T00:00:00.000Z", NOW)).toBe(0);
  });

  it("ordinals and milliseconds", () => {
    expect([1, 2, 3, 4, 11, 12, 13, 21, 22, 23, 101, 111].map(ordinal)).toEqual(["1st", "2nd", "3rd", "4th", "11th", "12th", "13th", "21st", "22nd", "23rd", "101st", "111th"]);
    expect([ms(2.14), ms(9.96), ms(27.4), ms(1234.5)]).toEqual(["2.1 ms", "10.0 ms", "27 ms", "1,235 ms"]);
  });
});

describe("safe links", () => {
  it.each(["javascript:alert(1)", "JAVASCRIPT:alert(1)", " javascript:alert(1)", "data:text/html,<script>alert(1)</script>", "http://jobs.example.com/x", "//jobs.example.com/x", "/relative", "not a url", "", null, undefined])(
    "%j renders no link",
    (url) => {
      expect(safeHref(url)).toBeNull();
    },
  );

  it("https passes, normalised", () => {
    expect(safeHref("https://jobs.example.com/a b")).toBe("https://jobs.example.com/a%20b");
  });
});

describe("the machine's note", () => {
  it("lanes sit at log(rank) ÷ log(SEARCH_DEPTH)", () => {
    expect(lanePosition(1)).toBe(0);
    expect(lanePosition(SEARCH_DEPTH)).toBe(1);
    expect(lanePosition(SEARCH_DEPTH * 3)).toBe(1);
    expect(lanePosition(Math.round(Math.sqrt(SEARCH_DEPTH)))).toBeCloseTo(0.5, 1);
    expect(lanePosition(null)).toBeNull();
  });

  it("the sum line adds up to card.score", () => {
    const card = makeCard();
    const v = noteView(card, 3, makeResult({ jobs: [card] }), NOW);
    expect(v.sum).toBe(`1/(60+3) + 1/(60+1) = ${card.score.toFixed(4)} → 3rd`);
    expect(rrfScore(card.bestChunk.vectorRank, card.bestChunk.textRank)).toBeCloseTo(card.score, 12);
    expect(v.meaning).toBe("passage #3 of 200");
    expect(v.words).toBe("passage #1 of 87");
    expect(v.best).toBe("“You’ll need” · 2 of 9 matched");
    expect(v.wide).toBe("All 2 matched passages");
  });

  it("a missing rank is 0 in the sum, and the line says why", () => {
    const card = makeCard({ bestChunk: { ...makeCard().bestChunk, textRank: null }, textRank: 4, score: 1 / 63 });
    const v = noteView(card, 1, makeResult({ jobs: [card] }), NOW);
    expect(v.sum).toBe("1/(60+3) + 0 = 0.0159 → 1st");
    expect(rrfScore(3, null)).toBeCloseTo(card.score, 12);
    expect(v.words).toBe("this passage: not found; another passage of this job is #4");
    const none = makeCard({ bestChunk: { ...makeCard().bestChunk, textRank: null }, textRank: null, score: 1 / 63 });
    expect(noteView(none, 1, makeResult({ jobs: [none] }), NOW).words).toBe("not found: no passage says “python” or “backend”");
    expect(noteView(none, 1, asLegacy(makeResult({ jobs: [none] })), NOW).words).toBe("not found: none of this job’s passages has your words");
    expect(noteView(none, 1, makeResult({ jobs: [none], text: { hits: 200 } }), NOW).words).toBe("not in the top 200");
  });

  it("words only: meaning unavailable and no meaning lane", () => {
    const v = noteView(makeCard(), 1, asDegraded(makeResult(), "timeout"), NOW);
    expect(v.meaning).toBe("unavailable for this search");
    expect(v.vectorLane).toBeNull();
    expect(v.sum.startsWith("0 + 1/(60+1)")).toBe(true);
  });

  it("the best passage at the top of the ad, without chunksTotal, and cut lists", () => {
    const card = makeCard({ bestChunk: { ...makeCard().bestChunk, section: "" }, chunksMatched: 12, chunksTotal: 20 });
    const v = noteView(card, 1, makeResult({ jobs: [card] }), NOW);
    expect(v.best).toBe("top of the ad · 12 of 20 matched");
    expect(v.wide).toBe("The best 2 of 12 matched passages");
    const legacy = asLegacy(makeResult({ jobs: [makeCard({ chunksMatched: 1 })] }));
    const lv = noteView(legacy.jobs[0]!, 1, legacy, NOW);
    expect(lv.best).toBe("“You’ll need” · 1 matched");
    expect(lv.wide).toBe("All 1 matched passage");
    expect(lv.passages).toHaveLength(1);
  });

  it("the function check names where the function was read: the title first, the department only when the title decides nothing (PR 5n)", () => {
    const f = withFilters({ functions: ["engineering"] });
    const why = (over: Parameters<typeof makeCard>[0]) => noteView(makeCard(over), 1, makeResult({ filters: f }), NOW).checks[0]!.why;
    // Shaped like the #68 results: an engineering title under a department that also says engineering.
    expect(why({ title: "Full-Stack Developer - Code Reviewer (Remote)", department: "Software Engineering" })).toBe("function: engineering, read from the title");
    expect(why({ title: "Ledger Specialist", department: "Platform Engineering" })).toBe("function: engineering, from the department “Platform Engineering”");
    expect(why({ title: "Ledger Specialist", department: null })).toBe("function: engineering");
  });

  it("filter checks say what each filter matched on", () => {
    const f = withFilters({ workplace: ["remote"], regions: ["EU"], salaryMinEur: 100_000, functions: ["engineering"], seniority: ["senior"], postedWithinDays: 30, employmentTypes: ["FullTime"], companies: ["quarrylane"] });
    const v = noteView(makeCard(), 1, makeResult({ filters: f }), NOW);
    expect(v.checks).toEqual([
      { label: "Remote", why: "workplace: Remote" },
      { label: "EU", why: "region tag: EU" },
      { label: "€100k+", why: "top of the range €130k ≥ €100k" },
      { label: "Engineering", why: "function: engineering, read from the title" },
      { label: "Senior", why: "seniority: senior, read from the title" },
      { label: "Last 30 days", why: "posted 11 days ago" },
      { label: "Full-time", why: "employment type: Full-time" },
      { label: "quarrylane", why: "company: Quarrylane" },
    ]);
    // Without countries and regions on the card (an older service) the location row is left out.
    expect(noteView(asLegacy(makeResult({ filters: f })).jobs[0]!, 1, asLegacy(makeResult({ filters: f })), NOW).checks.map((c) => c.label)).not.toContain("EU");
  });

  it("location checks: Worldwide, and a country inside the filter's region", () => {
    const f = withFilters({ regions: ["EU"] });
    expect(noteView(makeCard({ regions: ["Worldwide"] }), 1, makeResult({ filters: f }), NOW).checks[0]!.why).toBe("region tag: Worldwide, which passes every location filter");
    expect(noteView(makeCard({ regions: [], countries: ["PT"] }), 1, makeResult({ filters: f }), NOW).checks[0]!.why).toBe("country tag: PT, in the EU");
  });
});
