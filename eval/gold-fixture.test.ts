// The fixture gold set is well formed and points at real, listed jobs. PR 6a. No database, no search:
// this checks the labels, not how well anything retrieves them.

import { describe, expect, it } from "vitest";
import { corpusJobs } from "../scripts/corpus/checks";
import { COMPANIES } from "../scripts/corpus/companies";
import { NEEDLES } from "../scripts/corpus/needles";
import { MAX_QUERY_CHARS, parseSearchRequest } from "../src/lib/rag/filters";
import { GOLD_FIXTURE } from "./gold-fixture";

const corpus = corpusJobs(COMPANIES);
const byId = new Map(corpus.map((j) => [j.normalised.row.id, j]));
const idOfRef = new Map(corpus.map((j) => [j.ref, j.normalised.row.id]));

describe("fixture gold set", () => {
  it("has 24 to 30 queries with unique ids, in all four groups of spec §10", () => {
    expect(GOLD_FIXTURE.length).toBeGreaterThanOrEqual(24);
    expect(GOLD_FIXTURE.length).toBeLessThanOrEqual(30);
    expect(new Set(GOLD_FIXTURE.map((q) => q.id)).size).toBe(GOLD_FIXTURE.length);
    const groups = new Map<string, number>();
    for (const q of GOLD_FIXTURE) groups.set(q.group, (groups.get(q.group) ?? 0) + 1);
    expect(Object.fromEntries(groups)).toEqual({ meaning: 10, "exact-term": 8, filter: 6, cv: 6 });
  });

  it.each(GOLD_FIXTURE.map((q) => [q.id, q] as const))("%s: every answer is a listed job of the corpus", (_id, q) => {
    expect(q.answers.length).toBeGreaterThan(0);
    expect(new Set(q.answers).size).toBe(q.answers.length);
    for (const id of q.answers) {
      const job = byId.get(id);
      expect(job, `${id} is not a job of the corpus`).toBeDefined();
      expect(job!.normalised.isListed, `${id} is unlisted`).toBe(true);
    }
  });

  it.each(GOLD_FIXTURE.map((q) => [q.id, q] as const))("%s: at most one answer per dedupe_key", (_id, q) => {
    // Copies collapse into one card (search.ts), so two copies in one query's answers would both be
    // "found" by one card. The scoring counts a card for every id it carries; listing one id per
    // copy group keeps a card worth one answer.
    const keys = q.answers.map((id) => byId.get(id)!.normalised.row.dedupeKey);
    expect(new Set(keys).size).toBe(keys.length);
  });

  it.each(GOLD_FIXTURE.map((q) => [q.id, q] as const))("%s: search() accepts the request as written", (_id, q) => {
    expect(q.query.length).toBeLessThanOrEqual(MAX_QUERY_CHARS);
    const { dropped } = parseSearchRequest({ query: q.query, filters: q.filters });
    expect(dropped).toEqual([]);
    expect(q.filters !== undefined).toBe(q.group === "filter");
  });

  it.each(GOLD_FIXTURE.filter((q) => q.needle).map((q) => [q.id, q] as const))("%s: keeps every planted answer of its needle", (_id, q) => {
    const needle = NEEDLES.find((n) => n.id === q.needle);
    expect(needle, `no needle ${q.needle}`).toBeDefined();
    for (const ref of needle!.answers) expect(q.answers).toContain(idOfRef.get(ref));
    // A filter needle's answers are exactly the jobs its predicate passes (corpus test), and the
    // filters here are that predicate: no more answers, no fewer.
    if (needle!.group === "filter") expect([...q.answers].sort()).toEqual(needle!.answers.map((r) => idOfRef.get(r)).sort());
  });
});
