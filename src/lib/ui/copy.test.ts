// Every state's words, held to handoff section 6 letter for letter. PR 7.
// Each case runs with the optional fields present and, where the words change, absent (asLegacy).

import { describe, expect, it } from "vitest";
import type { Refusal } from "../limits/refusal";
import { makeCard, makeResult, withFilters } from "../../test/search-fixtures";
import { asDegraded, asLegacy } from "./server/test-states";
import { countLine, emptyState, fusionText, INVALID_WORDS, machineLines, noSalaryToggleLabel, notice, searchNoteLines, timingRows, UNAVAILABLE_WORDS, wordTable } from "./copy";

const F = withFilters({ workplace: ["remote"], regions: ["EU"], salaryMinEur: 100_000, functions: ["engineering"] });
const line = (r: ReturnType<typeof makeResult>) => {
  const l = countLine(r);
  return `${l.strong}${l.rest}`;
};

describe("2 · the count line", () => {
  it("no filters, results", () => {
    const r = makeResult({ jobs: [makeCard(), makeCard()], counts: { jobsPassingFilters: 4191, jobsRetrieved: 2, cards: 2, jobsNoSalary: null } });
    expect(line(r)).toBe("2 best matches of 4,191 jobs. No filters on.");
    expect(countLine(r).strong).toBe("2 best matches");
  });

  it("no filters, more cards than shown: no \"Showing the best\", the strong part says it", () => {
    const r = makeResult({ jobs: [makeCard(), makeCard()], counts: { jobsPassingFilters: 199, jobsRetrieved: 141, cards: 121, jobsNoSalary: null } });
    expect(line(r)).toBe("2 best matches of 199 jobs. No filters on.");
  });

  it("no filters, one result", () => {
    expect(line(makeResult({ counts: { jobsPassingFilters: 4191, jobsRetrieved: 1, cards: 1, jobsNoSalary: null } }))).toBe("1 best match of 4,191 jobs. No filters on.");
  });

  it("no filters, none", () => {
    expect(line(makeResult({ jobs: [], counts: { jobsPassingFilters: 4191, jobsRetrieved: 0, cards: 0, jobsNoSalary: null } }))).toBe("No matches in 4,191 jobs. No filters on.");
  });

  it("filters, with the corpus total (M2) and without it", () => {
    const r = makeResult({ filters: F, counts: { jobsPassingFilters: 1214, jobsRetrieved: 1, cards: 1, jobsNoSalary: null }, corpus: { jobs: 4191, chunks: 33625 } });
    expect(line(r)).toBe("1,214 of 4,191 jobs pass your filters.");
    expect(countLine(r).strong).toBe("1,214 of 4,191 jobs");
    expect(line(asLegacy(r))).toBe("1,214 jobs pass your filters.");
  });

  it("filters, singular", () => {
    const r = makeResult({ filters: F, counts: { jobsPassingFilters: 1, jobsRetrieved: 1, cards: 1, jobsNoSalary: null } });
    expect(line(r)).toBe("1 of 199 jobs passes your filters.");
    expect(line(asLegacy(r))).toBe("1 job passes your filters.");
  });

  it("words only, when the word search found fewer than pass", () => {
    const r = asDegraded(makeResult({ filters: F, counts: { jobsPassingFilters: 1214, jobsRetrieved: 37, cards: 37, jobsNoSalary: null } }), "timeout");
    expect(line(r)).toBe("1,214 of 199 jobs pass your filters; the word search found 37. Showing the best 1.");
  });

  it("showing the best n", () => {
    const r = makeResult({ filters: F, counts: { jobsPassingFilters: 1214, jobsRetrieved: 120, cards: 90, jobsNoSalary: null } });
    expect(line(r)).toBe("1,214 of 199 jobs pass your filters. Showing the best 1.");
  });

  it("no published salary (M3), singular and plural, and nothing when absent or 0", () => {
    const base = { jobsPassingFilters: 10, jobsRetrieved: 1, cards: 1 };
    expect(countLine(makeResult({ filters: F, counts: { ...base, jobsNoSalary: 1 } })).noSalary).toBe(" 1 more has no published salary.");
    expect(countLine(makeResult({ filters: F, counts: { ...base, jobsNoSalary: 1203 } })).noSalary).toBe(" 1,203 more have no published salary.");
    expect(countLine(makeResult({ filters: F, counts: { ...base, jobsNoSalary: 0 } })).noSalary).toBeNull();
    expect(countLine(makeResult({ filters: F, counts: { ...base, jobsNoSalary: null } })).noSalary).toBeNull();
    expect(countLine(asLegacy(makeResult({ filters: F, counts: { ...base, jobsNoSalary: 5 } }))).noSalary).toBeNull();
    expect(noSalaryToggleLabel(makeResult({ counts: { ...base, jobsNoSalary: 1203 } }))).toBe("Include no-salary jobs (1,203)");
    expect(noSalaryToggleLabel(asLegacy(makeResult({ counts: { ...base, jobsNoSalary: 3 } })))).toBe("Include no-salary jobs");
  });
});

describe("the search's margin note", () => {
  it("hybrid, then the time, then the dropped words by name (M5) or by count", () => {
    const r = makeResult();
    expect(searchNoteLines(r, false)).toEqual(["hybrid · 200 passages by meaning, 87 by words", "27 ms · filters set by hand", "too common for the word search: “engineer”"]);
    expect(searchNoteLines(asLegacy(r), false)[2]).toBe("1 of your words is too common for the word search");
    const two = makeResult({ terms: { ...r.terms, dropped: [...r.terms.dropped, { word: "senior", df: 0.2, chunks: 300, typed: ["senior"] }] } });
    expect(searchNoteLines(two, false)[2]).toBe("too common for the word search: “engineer”, “senior”");
    expect(searchNoteLines(asLegacy(two), false)[2]).toBe("2 of your words are too common for the word search");
  });

  it("words only: unavailable, or paused", () => {
    const r = asDegraded(makeResult(), "timeout");
    expect(searchNoteLines(r, false)[0]).toBe("words only · search by meaning unavailable");
    expect(searchNoteLines(r, true)[0]).toBe("words only · search by meaning paused");
  });

  it("no too-common line when the dropped words were searched anyway", () => {
    const r = makeResult({ terms: { ...makeResult().terms, retried: { firstPassHits: 0, firstPassJobs: 0, jobsPassingFilters: 2 } } });
    expect(searchNoteLines(r, false)).toHaveLength(2);
  });
});

describe("7 · search by meaning unavailable: six reasons", () => {
  it.each([
    ["not_configured", "No embedding provider is set up on this deployment.", false],
    ["timeout", "The embedding provider took longer than 2 seconds to answer.", true],
    ["rate_limited", "The embedding provider’s rate limit was reached.", true],
    ["provider_error", "The embedding provider answered with an error.", true],
    ["bad_embedding", "The embedding provider sent an answer that could not be used.", true],
    ["internal", "Something failed on our side before the search by meaning could run.", true],
  ] as const)("%s", (detail, why, retry) => {
    expect(notice(asDegraded(makeResult(), detail), null)).toEqual({
      heading: "Search by meaning is unavailable.",
      sentence: "These results come from word matching only, so jobs that say it in other words are missing.",
      why,
      retry,
    });
  });

  it("a detail this page does not know gets the internal line", () => {
    const r = makeResult({ mode: { requested: "hybrid", used: "text", degraded: { reason: "embedder-failed", detail: "something_new" as never } } });
    expect(notice(r, null)?.why).toBe("Something failed on our side before the search by meaning could run.");
  });

  it("no notice for a healthy search", () => {
    expect(notice(makeResult(), null)).toBeNull();
  });
});

describe("8 · paused by the limit", () => {
  const sentence = "These results come from word matching only, so jobs that say it in other words are missing.";
  it.each<[string, Refusal, string, boolean]>([
    [
      "per address",
      { ok: false, reason: "rate_limited", action: "search", scope: "ip", retryAt: new Date("2026-12-13T14:00:00Z") },
      "This address has run more than 120 searches this hour. Search by meaning is back at 14:00 UTC.",
      false,
    ],
    [
      "site-wide",
      { ok: false, reason: "rate_limited", action: "search", scope: "global", retryAt: new Date("2026-12-14T00:00:00Z") },
      "The site has reached today’s limit of 20,000 searches by meaning. It is back at 00:00 UTC.",
      false,
    ],
    ["the counter down", { ok: false, reason: "unavailable", cause: "database" }, "The counter behind the search limit could not be reached, so search by meaning is off for now.", true],
    ["the counter not configured", { ok: false, reason: "unavailable", cause: "config" }, "The counter behind the search limit could not be reached, so search by meaning is off for now.", true],
  ])("%s", (_name, refusal, why, retry) => {
    expect(notice(makeResult({ mode: { requested: "text", used: "text", degraded: null } }), refusal)).toEqual({ heading: "Search by meaning is paused.", sentence, why, retry });
  });

  it("paused wins over a degraded result", () => {
    const r = asDegraded(makeResult(), "timeout");
    expect(notice(r, { ok: false, reason: "unavailable", cause: "database" })?.heading).toBe("Search by meaning is paused.");
  });
});

describe("machine lines, in order 10, 11, 12, 13", () => {
  const terms = makeResult().terms;

  it("10 · one dropped word searched anyway, named and counted", () => {
    const r = makeResult({ terms: { ...terms, retried: { firstPassHits: 0, firstPassJobs: 0, jobsPassingFilters: 2 } } });
    expect(machineLines(r)).toEqual([
      "“engineer” is too common to search by default: it is in over 10% of all passages. Your filters pass only 2 jobs and the other words found none of them, so this word was searched too.",
    ]);
    const legacy = asLegacy(r);
    // asLegacy strips `retried` with the rest of PR 5d; put it back to test the M5 wording alone.
    const untyped = { ...legacy, terms: { ...legacy.terms, retried: r.terms.retried } };
    expect(machineLines(untyped)[0]).toBe(
      "1 of your words is too common to search by default: it is in over 10% of all passages. Your filters pass only 2 jobs and the other words found none of them, so this word was searched too.",
    );
  });

  it("10 · the handoff's example, two words, and one job", () => {
    const dropped = [
      { word: "senior", df: 0.2, chunks: 300, typed: ["senior"] },
      { word: "engin", df: 0.24, chunks: 391, typed: ["engineer"] },
    ];
    const r = makeResult({ terms: { ...terms, dropped, retried: { firstPassHits: 0, firstPassJobs: 0, jobsPassingFilters: 2 } } });
    expect(machineLines(r)[0]).toBe(
      "“senior” and “engineer” are too common to search by default: each is in over 10% of all passages. Your filters pass only 2 jobs and the other words found none of them, so these words were searched too.",
    );
    const one = makeResult({ terms: { ...terms, dropped, retried: { firstPassHits: 1, firstPassJobs: 1, jobsPassingFilters: 1 } } });
    expect(machineLines(one)[0]).toContain("Your filters pass only 1 job and the other words found 1 of them");
    const untyped = makeResult({ terms: { ...terms, dropped: dropped.map(({ word, df }) => ({ word, df })), retried: { firstPassHits: 0, firstPassJobs: 0, jobsPassingFilters: 2 } } });
    expect(machineLines(untyped)[0]).toMatch(/^2 of your words are too common to search by default: each is in over 10%/);
  });

  it("an empty `typed` falls back to the stem", () => {
    const r = makeResult({ terms: { ...terms, dropped: [{ word: "engin", df: 0.24, chunks: 391, typed: [] }], retried: { firstPassHits: 0, firstPassJobs: 0, jobsPassingFilters: 2 } } });
    expect(machineLines(r)[0]).toMatch(/^“engin” is too common/);
    expect(searchNoteLines({ ...r, terms: { ...r.terms, retried: null } }, false)[2]).toBe("too common for the word search: “engin”");
  });

  it("11 · every word common", () => {
    expect(machineLines(makeResult({ terms: { ...terms, allCommon: true } }))).toEqual([
      "Every word here is common: each is in over 10% of all passages. The word search kept them all, so expect loose matches by words.",
    ]);
  });

  it("12 · copies collapsed, both versions", () => {
    expect(machineLines(makeResult({ counts: { jobsPassingFilters: 199, jobsRetrieved: 141, cards: 121, jobsNoSalary: null }, jobs: Array.from({ length: 121 }, () => makeCard()) }))).toEqual([
      "141 ads matched, shown as 121 results: the same ad posted in several places is one result.",
    ]);
    expect(machineLines(makeResult({ counts: { jobsPassingFilters: 199, jobsRetrieved: 141, cards: 121, jobsNoSalary: null } }))).toEqual([
      "141 ads matched and count as 121 results: the same ad posted in several places is one result.",
    ]);
  });

  it("13 · ignored values, one and several, parsed not printed raw", () => {
    expect(machineLines(makeResult({ filtersDropped: ['workplace: "moon"'] }))).toEqual(["Ignored: workplace “moon”. It is not a filter this site knows."]);
    expect(machineLines(makeResult({ filtersDropped: ['workplace: "moon"', 'seniority: "wizard"'] }))).toEqual([
      "Ignored: workplace “moon”, seniority “wizard”. They are not filters this site knows.",
    ]);
    expect(machineLines(makeResult({ filtersDropped: ['employmentTypes: "Gig"', 'countries: "XX"', 'regions: "Mars"', 'functions: "x"', 'companies: "y"'] }))[0]).toBe(
      "Ignored: employment type “Gig”, country “XX”, region “Mars”, function “x”, company “y”. They are not filters this site knows.",
    );
  });

  it("10 to 12 hide without results; 13 always shows; the order holds", () => {
    const all = {
      terms: { ...terms, allCommon: true, retried: { firstPassHits: 0, firstPassJobs: 0, jobsPassingFilters: 2 } },
      counts: { jobsPassingFilters: 2, jobsRetrieved: 3, cards: 1, jobsNoSalary: null },
      filtersDropped: ['workplace: "moon"'],
    };
    expect(machineLines(makeResult(all)).map((l) => l.slice(0, 12))).toEqual(["“engineer” i", "Every word h", "3 ads matche", "Ignored: wor"]);
    expect(machineLines(makeResult({ ...all, jobs: [] }))).toEqual(["Ignored: workplace “moon”. It is not a filter this site knows."]);
  });
});

describe("4, 5, 6 · the empty states", () => {
  const none = (over: Parameters<typeof makeResult>[0]) => emptyState(makeResult({ jobs: [], ...over }))!;

  it("4 · no job passes the filters, with every way out in order", () => {
    const e = none({ filters: F, counts: { jobsPassingFilters: 0, jobsRetrieved: 0, cards: 0, jobsNoSalary: null } });
    expect(e.heading).toBe("No jobs pass these filters.");
    expect(e.text).toBe("Rewording will not help: the filters removed every job before the search ran.");
    expect(e.ways.map((w) => w.label)).toEqual([
      "Include jobs with no published salary",
      "Switch off “Remote”",
      "Switch off “EU”",
      "Switch off “€100k+”",
      "Switch off “Engineering”",
      "Switch off every filter",
    ]);
  });

  it("4 · no salary way when no-salary jobs are already in, no clear-all with one chip", () => {
    const e = none({ filters: withFilters({ salaryMinEur: 200_000, includeNoSalary: true }), counts: { jobsPassingFilters: 0, jobsRetrieved: 0, cards: 0, jobsNoSalary: null } });
    expect(e.ways.map((w) => w.label)).toEqual(["Switch off “€200k+”"]);
  });

  it("5 · nothing inside the filters, plural, singular, and words only", () => {
    const counts = (n: number) => ({ jobsPassingFilters: n, jobsRetrieved: 0, cards: 0, jobsNoSalary: null });
    const e = none({ filters: F, counts: counts(12) });
    expect(e.heading).toBe("None of the 12 jobs your filters pass has these words.");
    expect(e.text).toBe("Try other words, or switch a filter off.");
    expect(none({ filters: F, counts: counts(1) }).heading).toBe("The 1 job your filters pass does not have these words.");
    expect(emptyState(asDegraded(makeResult({ jobs: [], filters: F, counts: counts(1214) }), "not_configured"))!.text).toBe(
      "Search by meaning would look past the exact words, but it is unavailable right now. Try other words, or switch a filter off.",
    );
  });

  it("6 · nothing, no filters, and words only; no buttons", () => {
    const e = none({ counts: { jobsPassingFilters: 199, jobsRetrieved: 0, cards: 0, jobsNoSalary: null } });
    expect(e).toEqual({ heading: "No ad has these words.", text: "Check the spelling, or say it another way.", ways: [] });
    expect(emptyState(asDegraded(makeResult({ jobs: [] }), "timeout"))!.text).toBe(
      "Search by meaning would look past the exact words, but it is unavailable right now. Check the spelling, or say it another way.",
    );
  });

  it("null with results", () => {
    expect(emptyState(makeResult())).toBeNull();
  });
});

describe("14, 15 · fixed words", () => {
  it("invalid input", () => {
    expect(INVALID_WORDS).toEqual({
      empty: "Type a few words to search for. Filters narrow the jobs down; your words rank them.",
      too_long: "That search is longer than 2,000 characters. Shorten it and search again.",
      rejected: "This search could not be run as written. Change it and search again.",
    });
  });

  it("search unavailable", () => {
    expect(UNAVAILABLE_WORDS).toEqual({
      heading: "Search is unavailable right now.",
      text: "The search service did not answer. Nothing is wrong with your search: it is kept in the address bar, so you can try again in a minute.",
    });
  });
});

describe("the panel", () => {
  it("9 · the word table: words as typed, passages, the paragraph with the corpus size (M4)", () => {
    const t = wordTable(makeResult());
    expect(t.heading).toBe("word");
    expect(t.showPassages).toBe(true);
    expect(t.rows).toEqual([
      { word: "python", passages: 49, share: 0.031, fate: "kept" },
      { word: "backend", passages: 94, share: 0.059, fate: "kept" },
      { word: "engineer", passages: 391, share: 0.246, fate: "dropped" },
    ]);
    expect(t.text).toBe("A word found in more than 10% of the 1,592 passages is dropped. It matches almost everything, and Postgres full-text search cannot discount it.");
  });

  it("9 · the word table without the PR 5c to 5e fields", () => {
    const t = wordTable(asLegacy(makeResult()));
    expect(t.heading).toBe("word stem");
    expect(t.showPassages).toBe(false);
    expect(t.rows.map((r) => [r.word, r.passages])).toEqual([
      ["python", null],
      ["backend", null],
      ["engin", null],
    ]);
    expect(t.text).toBe("A word found in more than 10% of all passages is dropped. It matches almost everything, and Postgres full-text search cannot discount it.");
  });

  it("10 · second pass rows and the added sentence", () => {
    const t = wordTable(makeResult({ terms: { ...makeResult().terms, retried: { firstPassHits: 0, firstPassJobs: 0, jobsPassingFilters: 2 } } }));
    expect(t.rows.at(-1)!.fate).toBe("second pass");
    expect(t.text).toMatch(/ Inside a small set of filtered jobs the dropped words are searched after all, in a second pass that ranks after the first\.$/);
  });

  it("11 · no word can be searched", () => {
    const t = wordTable(makeResult({ terms: { kept: [], dropped: [], allCommon: false, retried: null } }));
    expect(t.empty).toBe(true);
    expect(t.text).toBe("No word here can be searched by words: the word search ignores words like “the” and “of”.");
  });

  it("fusion, both modes", () => {
    expect(fusionText(makeResult(), "relevant")).toBe(
      "Both searches run inside your filters: 200 passages ranked by meaning, 87 by words. A passage scores 1/(60 + rank) in each list, added. A job keeps its best passage’s score, and copies of one ad collapse into one card. An ad ranks by its score × 0.9 when every copy we found was posted more than 180 days ago; the score shown is unchanged.",
    );
    expect(fusionText(asDegraded(makeResult(), "timeout"), "relevant")).toBe("Word search only. Search by meaning did not run, so nothing was fused: a passage scores 1/(60 + its rank by words). An ad ranks by its score × 0.9 when every copy we found was posted more than 180 days ago; the score shown is unchanged.");
  });

  it("fusion: the old-ads sentence uses the service's own numbers, and a service without the rule gets no sentence (PR 5q)", () => {
    const words = (r: ReturnType<typeof makeResult>) => fusionText(r, "relevant");
    expect(words(makeResult({ staleRule: { afterDays: 90, factor: 0.5 } }))).toContain("ranks by its score × 0.5 when every copy we found was posted more than 90 days ago;");
    for (const r of [makeResult(), asDegraded(makeResult(), "timeout")]) {
      expect(words(r)).toContain("180 days ago");
      // Newest is in date order: no score ranks it.
      expect(fusionText(r, "newest")).not.toContain("days ago");
      expect(words(asLegacy(r))).not.toContain("days ago");
      expect(words(asLegacy(r))).toMatch(/(one card|by words\))\.$/);
    }
  });

  it("timings: the stages present, in order, with their notes and widths against the slowest", () => {
    const rows = timingRows(makeResult());
    expect(rows.map((r) => r.stage)).toEqual(["embed", "terms", "count", "vector", "text", "fuse", "details"]);
    expect(rows[0]).toEqual({ stage: "embed", ms: 338, note: "voyage-4, 256 dimensions · 6 tokens", width: 1 });
    expect(rows.find((r) => r.stage === "vector")!.note).toBe("HNSW index, top 200 passages");
    expect(rows.find((r) => r.stage === "details")!.note).toBe("loads the 1 cards and their copies");
    const exact = timingRows(makeResult({ vector: { path: "exact", candidates: 812, hits: 200 }, timings: { candidates: 1.1, total: 3 } }));
    expect(exact.map((r) => [r.stage, r.note])).toEqual([["candidates", "812 passages inside the filters: few enough for an exact scan"]]);
    expect(timingRows(asDegraded(makeResult({ terms: { ...makeResult().terms, retried: { firstPassHits: 0, firstPassJobs: 0, jobsPassingFilters: 2 } } }), "timeout")).map((r) => r.note)).toEqual([
      "failed: no query vector, so no search by meaning",
      "how common each word is",
      "jobs passing the filters",
      "HNSW index, top 200 passages",
      "two passes: the kept words, then all of them",
      "one list only, then one result per job",
      "loads the 1 cards and their copies",
    ]);
  });
});
