// The wire (wire.ts) and its serialiser (serialise.ts). PR 10c. Pure: no database, no network.
//
// Every variant of MatchOutcome goes through `outcomeLine`, JSON, and back through the browser's
// schema. `VARIANTS` is keyed by every status/step the type has, so a new variant does not compile
// until it has a case here, and a field the serialiser forgets to drop fails the strict schema.

import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import type { MatchedJob, MatchLimit, MatchOutcome, MatchSpend, MatchTimings, UsedPlace } from "./match";
import { countedOf, outcomeLine, stepLine } from "./serialise";
import { card, chunk } from "./test-support";
import { matchLineSchema, outcomeLineSchema, stepEventSchema } from "./wire";

const limit: MatchLimit = { max: 3, used: 2, resetsAt: new Date("2026-12-14T00:00:00.000Z") };
const searches = { asked: 3, answered: 3, retried: 0 };
const timings: MatchTimings = { profileMs: 1_180, searchMs: 420, answerMs: 12_900, totalMs: 14_600 };
const removed = { emails: 1, phones: 1, links: 0 };
const spend: MatchSpend = {
  calls: [
    { kind: "cv_profile", model: "claude-haiku-5-5", costUsd: "0.000600", costIsWorstCase: false },
    { kind: "cv_answer", model: "claude-opus-5-5", costUsd: "0.078000", costIsWorstCase: false },
  ],
  totalUsd: "0.078600",
};
const profile = { titles: ["Synthetic Engineer"], seniority: "senior" as const, skills: ["Go"], domains: ["payments"], years: 8, languages: ["English"], country: "PT", searchQueries: ["a", "b", "c"] };
const resetsAt = new Date("2026-12-14T00:00:00.000Z");

// A labelled reason (PR 10h): the whole line in spans, the pair beside it, and a mark on the sentence.
const goCitation = {
  jobId: card(1).jobId,
  citedText: "Go.",
  blocks: [
    { kind: "ad" as const, chunkId: 11, section: "Requirements", text: "We use Go. And Postgres.", cited: { kind: "sentences" as const, marks: [{ start: 7, end: 10 }] } },
    { kind: "facts" as const, text: "Company 1 hires." },
  ],
  includesFacts: true,
  sameJobAsSection: true,
};
const line = {
  text: "CV: You have shipped Go services. Job: the ad asks for Go",
  uncited: false,
  spans: [
    { text: "CV: You have shipped Go services. Job: ", citations: [] },
    { text: "the ad asks for Go", citations: [goCitation] },
  ],
  pair: {
    cv: { text: "You have shipped Go services.", spans: [{ text: "You have shipped Go services.", citations: [] }] },
    job: { text: "the ad asks for Go", spans: [{ text: "the ad asks for Go", citations: [goCitation] }] },
  },
};

const jobs: MatchedJob[] = [
  {
    job: card(1, { department: "Engineering", countries: ["PT"], regions: ["EU"], publishedAt: "2026-12-01T00:00:00.000Z" }),
    rank: 1,
    queryRanks: [1, null, 3],
    excerpts: [{ chunkId: 11, section: "Requirements", text: "Job 1: you will build payment APIs in Go." }],
    facts: "Company 1 hires a Backend Engineer 1 in Lisbon.",
    assessment: { parsed: true, verdict: "strong", reasons: [line], gaps: [{ text: "No Kafka.", spans: [{ text: "No Kafka.", citations: [] }], uncited: true, pair: null }], notes: [] },
  },
  // A card from an older search service, without the optional fields.
  {
    job: (() => {
      const { department: _d, countries: _c, regions: _r, matchedChunks: _m, chunksTotal: _t, ...rest } = card(2, { matchedChunks: [chunk(21, "x")] });
      void [_d, _c, _r, _m, _t];
      return { ...rest, copies: rest.copies.map(({ jobId, location, jobUrl }) => ({ jobId, location, jobUrl })) };
    })(),
    rank: 2,
    queryRanks: [null, 1, null],
    excerpts: [],
    facts: "Company 2 hires.",
    assessment: { parsed: false, raw: "Some text without a verdict line." },
  },
  { job: card(3), rank: 3, queryRanks: [2, 2, 2], excerpts: [], facts: "Company 3 hires.", assessment: null },
];

type VariantKey = MatchOutcome extends infer O ? (O extends { status: infer S extends string; step: infer T extends string } ? `${S}:${T}` : O extends { status: infer S extends string } ? S : never) : never;

interface Case {
  name: string;
  outcome: MatchOutcome;
  counted: boolean;
}

const refusalMessage = "a message";

const VARIANTS: Record<VariantKey, Case[]> = {
  refused: [
    { name: "cv_empty", outcome: { status: "refused", refusal: { ok: false, reason: "cv_empty" }, message: refusalMessage, counted: false }, counted: false },
    { name: "cv_too_long", outcome: { status: "refused", refusal: { ok: false, reason: "cv_too_long", length: 15_001, maxChars: 15_000 }, message: refusalMessage, counted: false }, counted: false },
    { name: "config", outcome: { status: "refused", refusal: { ok: false, reason: "unavailable", cause: "config" }, message: refusalMessage, counted: false }, counted: false },
    { name: "database", outcome: { status: "refused", refusal: { ok: false, reason: "unavailable", cause: "database" }, message: refusalMessage, counted: false }, counted: false },
    { name: "budget before the slot", outcome: { status: "refused", refusal: { ok: false, reason: "budget_exhausted", period: "day", resetsAt }, message: refusalMessage, counted: false }, counted: false },
    { name: "budget after the slot, not given back", outcome: { status: "refused", refusal: { ok: false, reason: "budget_exhausted", period: "month", resetsAt }, message: refusalMessage, counted: true, limit }, counted: true },
    { name: "budget after the slot, given back", outcome: { status: "refused", refusal: { ok: false, reason: "budget_exhausted", period: "day", resetsAt }, message: refusalMessage, counted: false, limit: { ...limit, used: 0 } }, counted: false },
    { name: "call too big", outcome: { status: "refused", refusal: { ok: false, reason: "call_exceeds_budget", worstCaseUsd: "2.500000" }, message: refusalMessage, counted: false }, counted: false },
    { name: "address full", outcome: { status: "refused", refusal: { ok: false, reason: "rate_limited", action: "cv_match", scope: "ip", retryAt: resetsAt }, message: refusalMessage, counted: false, limit: { ...limit, used: 3 } }, counted: false },
    { name: "site full", outcome: { status: "refused", refusal: { ok: false, reason: "rate_limited", action: "cv_match", scope: "global", retryAt: resetsAt }, message: refusalMessage, counted: false }, counted: false },
  ],
  "failed:profile": [
    { name: "budget", outcome: { status: "failed", step: "profile", failure: { reason: "not_allowed", refusal: { ok: false, reason: "budget_exhausted", period: "day", resetsAt } }, message: "m", counted: false, removed, spend, limit, timings }, counted: false },
    { name: "timeout", outcome: { status: "failed", step: "profile", failure: { reason: "timeout" }, message: "m", counted: false, removed, spend: { calls: [], totalUsd: "0.000000" }, limit, timings: { profileMs: 15_000, totalMs: 15_010 } }, counted: false },
    { name: "timeout, the slot not given back", outcome: { status: "failed", step: "profile", failure: { reason: "timeout" }, message: "m", counted: true, removed, spend: { calls: [], totalUsd: "0.000000" }, limit, timings: { profileMs: 15_000, totalMs: 15_010 } }, counted: true },
    { name: "refused", outcome: { status: "failed", step: "profile", failure: { reason: "model_refused", category: null }, message: "m", counted: true, removed, spend, limit, timings }, counted: true },
    { name: "api error", outcome: { status: "failed", step: "profile", failure: { reason: "api_error", status: 529 }, message: "m", counted: false, removed, spend, limit, timings }, counted: false },
    { name: "connection", outcome: { status: "failed", step: "profile", failure: { reason: "api_error", status: null }, message: "m", counted: false, removed, spend, limit, timings }, counted: false },
    { name: "invalid", outcome: { status: "failed", step: "profile", failure: { reason: "invalid_output", detail: "schema" }, message: "m", counted: true, removed, spend, limit, timings }, counted: true },
  ],
  "failed:search": [
    { name: "unavailable", outcome: { status: "failed", step: "search", failure: { reason: "unavailable" }, message: "m", counted: false, removed, profile, searches: { asked: 3, answered: 0, retried: 3 }, spend, limit, timings }, counted: false },
    { name: "unavailable, with a place", outcome: { status: "failed", step: "search", failure: { reason: "unavailable" }, message: "m", counted: false, removed, profile, searches: { asked: 3, answered: 0, retried: 3 }, place: { from: "cv", country: "PT", unplacedIncluded: false }, spend, limit, timings }, counted: false },
    { name: "invalid input", outcome: { status: "failed", step: "search", failure: { reason: "invalid_input" }, message: "m", counted: true, removed, profile, searches: { asked: 3, answered: 0, retried: 0 }, spend, limit, timings }, counted: true },
  ],
  "failed:internal": [
    { name: "before the slot", outcome: { status: "failed", step: "internal", message: "m", counted: false }, counted: false },
    { name: "after the slot", outcome: { status: "failed", step: "internal", message: "m", counted: true, limit }, counted: true },
  ],
  no_jobs: [
    { name: "hybrid", outcome: { status: "no_jobs", message: "m", counted: true, removed, profile, searchMode: { used: "hybrid" }, searches, spend, limit, timings }, counted: true },
    { name: "the place alone, given back", outcome: { status: "no_jobs", message: "m", counted: false, removed, profile, searchMode: { used: "hybrid" }, searches, place: { from: "choice", country: "PT", unplacedIncluded: true }, spend, limit, timings }, counted: false },
    { name: "words only", outcome: { status: "no_jobs", message: "m", counted: true, removed, profile, searchMode: { used: "words_only", reason: "no-embedder" }, searches, spend, limit, timings }, counted: true },
  ],
  matched: [
    {
      name: "with reasons, after a fallback",
      outcome: {
        status: "matched",
        jobs,
        answer: { ok: true, answeredBy: "claude-opus-4-8", declined: [{ model: "claude-opus-5-5", category: "cyber" }], truncated: true, droppedSections: 1, movedGaps: 0, droppedCitations: 2 },
        removed,
        profile,
        profileDropped: ["wizard"],
        searchMode: { used: "words_only", reason: "embedder-failed" },
        searches: { asked: 3, answered: 2, retried: 1 },
        spend,
        limit,
        timings,
      },
      counted: true,
    },
    ...(
      [
        { reason: "not_allowed", refusal: { ok: false, reason: "budget_exhausted", period: "day", resetsAt } },
        { reason: "timeout" },
        { reason: "model_refused", category: "cyber" },
        { reason: "api_error", status: 500 },
        { reason: "invalid_output", detail: "no_text" },
      ] as const
    ).map((failure): Case => ({
      name: `without reasons: ${failure.reason}`,
      outcome: { status: "matched", jobs, answer: { ok: false, failure, message: "m" }, removed, profile, profileDropped: [], searchMode: { used: "hybrid" }, searches, spend, limit, timings: { profileMs: 1, searchMs: 2, answerMs: 3, totalMs: 7 } },
      counted: true,
    })),
  ],
};

const PLACES: UsedPlace[] = [
  { from: "filters", countries: ["DE"], regions: ["EU"], unplacedIncluded: false },
  { from: "cv", country: "GB", unplacedIncluded: true },
  { from: "anywhere" },
  { from: "no_country" },
];
VARIANTS.matched.push(
  ...PLACES.map((place): Case => ({
    name: `place from ${place.from}`,
    outcome: { status: "matched", jobs, answer: { ok: false, failure: { reason: "timeout" }, message: "m" }, removed, profile, profileDropped: [], searchMode: { used: "hybrid" }, searches, place, spend, limit, timings },
    counted: true,
  })),
);

const cases = Object.entries(VARIANTS).flatMap(([key, list]) => list.map((c) => [`${key} · ${c.name}`, c] as const));

describe("every outcome survives the route's serialiser and the browser's schema", () => {
  it.each(cases)("%s", (_name, c) => {
    const sent = outcomeLine(c.outcome);
    const text = JSON.stringify(sent);
    const parsed = outcomeLineSchema.parse(JSON.parse(text));
    // Nothing lost between the serialiser and the page.
    expect(parsed).toEqual(JSON.parse(text));
    expect(matchLineSchema.parse(JSON.parse(text))).toEqual(parsed);
    expect(parsed.counted).toBe(c.counted);
    // Dates are ISO strings.
    if ("limit" in c.outcome && c.outcome.limit) expect(parsed.limit).toEqual({ max: c.outcome.limit.max, used: c.outcome.limit.used, resetsAt: c.outcome.limit.resetsAt.toISOString() });
    else expect(parsed).not.toHaveProperty("limit");
    if ("timings" in c.outcome) expect(parsed.timings).toEqual(c.outcome.timings);
    else expect(parsed).not.toHaveProperty("timings");
    // Not on the wire yet (PR 15b's panel): the profile, what its validation dropped, the card internals.
    for (const absent of ['"profile":', '"profileDropped":', '"searchQueries":', '"matchedChunks":', '"bestChunk":', '"vectorRank":', '"chunksMatched":', '"ok":false,"reason"']) {
      expect(text).not.toContain(absent);
    }
  });

  it("covers every refusal reason and every failure reason the types allow", () => {
    const reasons = new Set(VARIANTS.refused.map((c) => (c.outcome.status === "refused" ? c.outcome.refusal.reason : "")));
    expect([...reasons].sort()).toEqual(["budget_exhausted", "call_exceeds_budget", "cv_empty", "cv_too_long", "rate_limited", "unavailable"]);
  });

  it("the card keeps chunksTotal (the page's \"3 of 11 passages\") and leaves it out when the search didn't send it", () => {
    const c = VARIANTS.matched[0]!.outcome;
    const sent = JSON.parse(JSON.stringify(outcomeLine(c)));
    expect(sent.outcome.jobs.map((j: { job: { chunksTotal?: number } }) => j.job.chunksTotal)).toEqual([6, undefined, 6]);
    expect(outcomeLineSchema.parse(sent).outcome).toMatchObject({ jobs: [{ job: { chunksTotal: 6 } }, {}, { job: { chunksTotal: 6 } }] });
  });

  it("dates in refusals travel as ISO strings", () => {
    const c = VARIANTS.refused.find((x) => x.name === "address full")!;
    expect(outcomeLine(c.outcome).outcome).toEqual({ status: "refused", refusal: { reason: "rate_limited", action: "cv_match", scope: "ip", retryAt: "2026-12-14T00:00:00.000Z" }, message: refusalMessage });
  });

  it("the schema is strict: a field the serialiser didn't mean to send is rejected", () => {
    const sent = JSON.parse(JSON.stringify(outcomeLine(VARIANTS.no_jobs[0]!.outcome)));
    expect(outcomeLineSchema.safeParse(sent).success).toBe(true);
    expect(outcomeLineSchema.safeParse({ ...sent, outcome: { ...sent.outcome, profile } }).success).toBe(false);
    expect(outcomeLineSchema.safeParse({ ...sent, cv: "text" }).success).toBe(false);
  });
});

describe("the cited sentence and the pair (PR 10h, the contract PR 10i renders)", () => {
  const sent = () => JSON.parse(JSON.stringify(outcomeLine(VARIANTS.matched[0]!.outcome)));
  const firstReason = (o: ReturnType<typeof sent>) => o.outcome.jobs[0].assessment.reasons[0];
  const firstAd = (o: ReturnType<typeof sent>) => firstReason(o).spans[1].citations[0].blocks[0];

  it("carries the whole passage with the mark, and the pair beside the whole line", () => {
    const o = outcomeLineSchema.parse(sent());
    const reason = firstReason(o);
    expect(reason.text.startsWith("CV: ")).toBe(true);
    expect(reason.pair).toMatchObject({ cv: { text: "You have shipped Go services." }, job: { text: "the ad asks for Go" } });
    const ad = firstAd(o);
    expect(ad.text.slice(ad.cited.marks[0].start, ad.cited.marks[0].end)).toBe("Go.");
  });

  it("takes every state of a cited block: sentences, whole, unlocated", () => {
    for (const cited of [{ kind: "whole" }, { kind: "unlocated" }, { kind: "sentences", marks: [{ start: 0, end: 2 }] }]) {
      const o = sent();
      firstAd(o).cited = cited;
      expect(outcomeLineSchema.safeParse(o).success).toBe(true);
    }
  });

  it("rejects an ad block without `cited`, a sentences state with no mark, a negative offset, a line without `pair`", () => {
    const bad: ((o: ReturnType<typeof sent>) => void)[] = [
      (o) => delete firstAd(o).cited,
      (o) => (firstAd(o).cited = { kind: "sentences", marks: [] }),
      (o) => (firstAd(o).cited = { kind: "sentences", marks: [{ start: -1, end: 2 }] }),
      (o) => (firstAd(o).cited = { kind: "guess", marks: [{ start: 0, end: 2 }] }),
      (o) => delete firstReason(o).pair,
      (o) => (firstReason(o).pair = { cv: { text: "x", spans: [] } }),
    ];
    for (const mutate of bad) {
      const o = sent();
      mutate(o);
      expect(outcomeLineSchema.safeParse(o).success).toBe(false);
    }
  });
});

describe("PR 10m (#124): a fitting job with no gaps", () => {
  it("a strong verdict with reasons and `gaps: []` crosses the wire unchanged; a missing `gaps` does not", () => {
    const o = JSON.parse(JSON.stringify(outcomeLine(VARIANTS.matched[0]!.outcome)));
    o.outcome.jobs[0].assessment.gaps = [];
    const back = outcomeLineSchema.parse(o) as typeof o;
    expect(back.outcome.jobs[0].assessment).toMatchObject({ parsed: true, verdict: "strong", gaps: [] });
    expect(back.outcome.jobs[0].assessment.reasons).toHaveLength(1);
    delete o.outcome.jobs[0].assessment.gaps;
    expect(outcomeLineSchema.safeParse(o).success).toBe(false);
  });
});

describe("counted: did this attempt use one of the day's matches?", () => {
  it.each(cases)("%s", (_name, c) => {
    expect(countedOf(c.outcome)).toBe(c.counted);
  });
});

describe("step lines", () => {
  it("carry the step, the state and, once it ended, the duration; nothing else", () => {
    expect(stepLine({ step: "profile", state: "started" })).toEqual({ type: "step", step: "profile", state: "started" });
    expect(stepLine({ step: "answer", state: "failed", ms: 60_000 })).toEqual({ type: "step", step: "answer", state: "failed", ms: 60_000 });
    for (const l of [stepLine({ step: "search", state: "done", ms: 3 }), stepLine({ step: "profile", state: "started" })]) {
      expect(stepEventSchema.parse(JSON.parse(JSON.stringify(l)))).toEqual(l);
    }
    expect(stepEventSchema.safeParse({ type: "step", step: "profile", state: "done", ms: 1, text: "x" }).success).toBe(false);
  });
});

describe("wire.ts is safe for the browser", () => {
  /** Every module wire.ts loads, following relative imports, with the bare package names it reaches. */
  function importGraph(entry: string): { files: string[]; packages: Set<string> } {
    const files: string[] = [];
    const packages = new Set<string>();
    const visit = (file: string) => {
      if (files.includes(file)) return;
      files.push(file);
      const source = readFileSync(file, "utf8");
      // Type-only imports are erased from the bundle; everything else is loaded.
      for (const m of source.matchAll(/^import\s+(type\s+)?[^;]*?from\s+"([^"]+)";/gms)) {
        if (m[1]) continue;
        const spec = m[2]!;
        if (spec.startsWith(".")) visit(path.resolve(path.dirname(file), `${spec}.ts`));
        else packages.add(spec);
      }
    };
    visit(entry);
    return { files, packages };
  }

  it("loads zod and the enums, and nothing server-only, no database code, no Node built-in", () => {
    const { files, packages } = importGraph(path.resolve(__dirname, "wire.ts"));
    expect([...packages]).toEqual(["zod"]);
    expect(files.map((f) => path.relative(path.resolve(__dirname, "../../.."), f)).sort()).toEqual(["lib/llm/match/wire.ts", "lib/normalise/enums.ts"]);
  });
});
