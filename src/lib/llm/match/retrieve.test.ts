// Fusion of the three CV-derived searches, and the exact request each one sends. PR 10a.

import { describe, expect, it } from "vitest";
import { FACTS_SECTION, factsText } from "../../rag/facts";
import type { SearchRequestInput } from "../../rag/filters";
import type { SearchOutcome } from "../../search/client";
import { adPassages, CARDS_PER_SEARCH, factsOf, fuseJobs, MATCH_JOBS, retrieve, searchInput } from "./retrieve";
import { card, chunk, jobId, searchResult } from "./test-support";

describe("searchInput", () => {
  it("is the derived query, noCache, the page size and the visitor's filters: nothing else", () => {
    expect(searchInput("go payments", { workplace: ["remote"] })).toEqual({ query: "go payments", noCache: true, limit: CARDS_PER_SEARCH, filters: { workplace: ["remote"] } });
    expect(searchInput("go payments", undefined)).toEqual({ query: "go payments", noCache: true, limit: CARDS_PER_SEARCH });
  });
});

describe("fuseJobs", () => {
  it("ranks a job found by several queries above one found by a single query (RRF)", () => {
    const a = card(1);
    const b = card(2);
    const c = card(3);
    const jobs = fuseJobs([[a, b], [c, b], [b]]);
    expect(jobs.map((j) => j.card.jobId)).toEqual([jobId(2), jobId(1), jobId(3)]);
    expect(jobs[0]!.queryRanks).toEqual([2, 2, 1]);
    expect(jobs.map((j) => j.rank)).toEqual([1, 2, 3]);
  });

  it("keeps one entry per job", () => {
    const a = card(1);
    expect(fuseJobs([[a], [a], [a]])).toHaveLength(1);
  });

  it(`keeps at most 2 jobs per company and at most ${MATCH_JOBS} jobs`, () => {
    const acme = { slug: "acme", name: "Acme" };
    const many = Array.from({ length: 12 }, (_, i) => card(i + 1, i < 4 ? { company: acme } : {}));
    const jobs = fuseJobs([many, [], []]);
    expect(jobs).toHaveLength(MATCH_JOBS);
    expect(jobs.filter((j) => j.card.company.slug === "acme").map((j) => j.card.jobId)).toEqual([jobId(1), jobId(2)]);
    // The capped company's third and fourth jobs give their places to the next ones.
    expect(jobs.map((j) => j.card.jobId)).toEqual([1, 2, 5, 6, 7, 8, 9, 10].map(jobId));
  });

  it("is empty for empty lists", () => {
    expect(fuseJobs([[], [], []])).toEqual([]);
  });
});

describe("the passages sent per job", () => {
  it("are the 3 best passages of the ad, without the facts passage or repeats", () => {
    const base = card(1);
    const facts = chunk(99, factsText({ company: base.company.name, title: base.title }), FACTS_SECTION);
    const c = card(1, {
      matchedChunks: [facts, chunk(11, "Go."), chunk(11, "Go."), chunk(12, "SQL."), chunk(13, "Kafka."), chunk(14, "Rust.")],
    });
    expect(adPassages(c).map((p) => p.chunkId)).toEqual([11, 12, 13]);
  });

  it("an ad heading called Facts is still the ad", () => {
    const c = card(1, { matchedChunks: [chunk(11, "Facts about the team: we ship weekly.", FACTS_SECTION)] });
    expect(adPassages(c).map((p) => p.chunkId)).toEqual([11]);
  });

  it("fall back to the best chunk when an older service sends no matchedChunks", () => {
    const c = card(1);
    const old = { ...c, matchedChunks: undefined, bestChunk: chunk(7, "Ad text.") };
    expect(adPassages(old)).toEqual([{ chunkId: 7, section: "Requirements", text: "Ad text." }]);
  });

  it("the facts passage is rebuilt from the card with the chunker's own function", () => {
    const c = card(1, { salary: { published: "€70K – €90K", minEur: 70_000, maxEur: 90_000 } });
    expect(factsOf(c)).toBe(
      "Backend Engineer 1 is a job at Company 1. The location is Lisbon, Portugal. The job is remote. The salary is €70,000 to €90,000 a year. The published compensation is €70K – €90K. The employment type is full-time.",
    );
  });
});

describe("retrieve", () => {
  const ok = (q: string, cards = [card(1)], degraded: Parameters<typeof searchResult>[2] = null): SearchOutcome => ({ ok: true, result: searchResult(q, cards, degraded) });

  it("sends the three queries, each with exactly searchInput's payload", async () => {
    const seen: SearchRequestInput[] = [];
    const r = await retrieve({ search: async (input) => (seen.push(input), ok(input.query)) }, ["q1", "q2", "q3"], { countries: ["PT"] });
    expect(seen).toEqual(["q1", "q2", "q3"].map((q) => ({ query: q, noCache: true, limit: CARDS_PER_SEARCH, filters: { countries: ["PT"] } })));
    expect(r).toMatchObject({ ok: true, mode: { used: "hybrid" }, jobsPassingFilters: 100 });
  });

  it("reports words only when any search ran without the meaning side", async () => {
    const r = await retrieve(
      { search: async (input) => (input.query === "q2" ? ok("q2", [card(2)], { reason: "embedder-failed", detail: "rate_limited" }) : ok(input.query)) },
      ["q1", "q2", "q3"],
      undefined,
    );
    expect(r).toMatchObject({ ok: true, mode: { used: "words_only", reason: "embedder-failed" } });
  });

  it("one invalid input search fails the step, unretried", async () => {
    const failure: SearchOutcome = { ok: false, reason: "invalid_input", issues: [] };
    const asked: string[] = [];
    const r = await retrieve({ search: async (input) => (asked.push(input.query), input.query === "q3" ? failure : ok(input.query)) }, ["q1", "q2", "q3"], undefined);
    expect(r).toEqual({ ok: false, reason: "invalid_input", searches: { asked: 3, answered: 2, retried: 0 } });
    expect(asked).toEqual(["q1", "q2", "q3"]);
  });

  it("one search unavailable twice: retried once, the other two fused, the counts say so (#179)", async () => {
    const down: SearchOutcome = { ok: false, reason: "unavailable", cause: "search_service", detail: "timeout" };
    const asked: string[] = [];
    const r = await retrieve({ search: async (input) => (asked.push(input.query), input.query === "q3" ? down : ok(input.query)) }, ["q1", "q2", "q3"], undefined);
    expect(asked).toEqual(["q1", "q2", "q3", "q3"]);
    expect(r).toMatchObject({ ok: true, searches: { asked: 3, answered: 2, retried: 1 } });
  });
});
