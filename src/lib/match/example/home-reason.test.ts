// The home page's example reason (design 14 handoff 5.2, 5.3; tests 1 and 2 of section 11). PR 7c.
//
// No database: "today" comes through loadExample's injected reader, as a synthetic file built from
// fixtures/match/example-before-10q.json: an example with the shape a row stored before PR 10q has (no
// place), which must still be read, and with a possible fit that has a cited reason.

import { beforeEach, describe, expect, it, vi } from "vitest";
import { parseExample, type ExampleFile } from "./example";
import fallback from "./fallback.json";
import storedBefore from "../../../../fixtures/match/example-before-10q.json";
import { cachedHomeReason, cutPassage, HOME_FALLBACK_TTL_MS, HOME_REASON_TTL_MS, homeReason, PASSAGE_CHARS, pickReason, resetHomeReasonCache } from "./home-reason";

const committed = parseExample(fallback)!;
const before = parseExample(storedBefore)!;
const NOW = new Date("2026-12-15T09:30:00.000Z");
const today = (over: Partial<ExampleFile> = {}): ExampleFile => ({ ...before, kind: "today", jobsAreReal: true, madeAt: "2026-12-15T06:00:00.000Z", ...over });
type Outcome = Extract<ExampleFile["outcome"], { status: "matched" }>;
const outcome = before.outcome as Outcome;
const withJobs = (jobs: Outcome["jobs"]): ExampleFile => today({ outcome: { ...outcome, jobs } });

describe("pickReason on the committed fallback", () => {
  const r = pickReason(committed);

  it("finds a reason: the build fails here, never the visitor", () => {
    expect(r).not.toBeNull();
  });

  it("the Job line is a sentence of the ad's passage, word for word, and it is the one marked", () => {
    expect(r!.passage).toContain(r!.sentence);
    expect(r!.passage.slice(r!.mark.start, r!.mark.end)).toBe(r!.sentence);
    expect(r!.sentence.trim().length).toBeGreaterThan(0);
  });

  it("the passage shown is the sentence's paragraph and the ones after it, up to PASSAGE_CHARS, cut at blank lines only", () => {
    expect(r!.passage).toBe(
      "Three or more years building backend systems in Python, with Django in production\n\nExperience integrating with flaky third-party APIs, and opinions about retries, backoff and idempotency\n\nComfort with PostgreSQL and with messy data that arrives late, twice, or in the wrong currency",
    );
    expect(r!.cut).toEqual({ before: false, after: true });
  });

  it("cutPassage keeps the sentence's paragraph whole, however long, and marks what it left out", () => {
    const long = "x".repeat(PASSAGE_CHARS + 50);
    const text = `intro\n\nbefore. ${long} the sentence.\n\nafter`;
    const start = text.indexOf("the sentence.");
    const c = cutPassage(text, { start, end: start + "the sentence.".length });
    expect(c.text).toBe(`before. ${long} the sentence.`);
    expect(c.text.slice(c.mark.start, c.mark.end)).toBe("the sentence.");
    expect(c.cut).toEqual({ before: true, after: true });
  });

  it("cutPassage drops the ad's list and heading markers at line starts, and the mark still covers the same words", () => {
    const text = "## You'll need\n- Python, in production.\n* A ledger you ran.\n1. Kotlin is a plus.\nA - inside stays.";
    const start = text.indexOf("A ledger you ran.");
    const c = cutPassage(text, { start, end: start + "A ledger you ran.".length });
    expect(c.text).toBe("You'll need\nPython, in production.\nA ledger you ran.\nKotlin is a plus.\nA - inside stays.");
    expect(c.text.slice(c.mark.start, c.mark.end)).toBe("A ledger you ran.");
  });

  it("comes from a citation of this job's own ad, without the site's facts sentence", () => {
    const job = (committed.outcome as Outcome).jobs.find((j) => j.job.jobId === r!.jobId)!;
    const a = job.assessment;
    expect(a?.parsed === true && a.verdict).toBe("strong");
    const line = a?.parsed === true ? a.reasons.find((l) => l.pair?.cv.text === r!.cv) : undefined;
    expect(line).toBeDefined();
    const citations = line!.pair!.job.spans.flatMap((s) => s.citations);
    expect(citations.some((c) => c.includesFacts === false && c.sameJobAsSection === true)).toBe(true);
  });

  it("is the fallback: no link to an ad that does not exist", () => {
    expect(r!.real).toBe(false);
    expect(r!.jobUrl).toBeNull();
  });
});

type Job = Outcome["jobs"][number];
const byTitle = (t: string): Job => outcome.jobs.find((j) => j.job.title === t)!;
// Three jobs of that example whose reasons all qualify (checked in the first test below).
const LEDGER = byTitle("Senior Backend Engineer, Ledger"); // strong
const FEEDS = byTitle("Backend Engineer, Bank Feeds"); // strong
const PLATFORM = byTitle("Senior Platform Engineer"); // possible
const as = (j: Job, verdict: "strong" | "possible" | "stretch"): Job => (j.assessment?.parsed === true ? { ...j, assessment: { ...j.assessment, verdict } } : j);
const unpaired = (j: Job): Job => (j.assessment?.parsed === true ? { ...j, assessment: { ...j.assessment, reasons: j.assessment.reasons.map((l) => ({ ...l, pair: null })) } } : j);

describe("pickReason's rule: the first strong fit with a cited reason, else the first possible one (CPO, #139)", () => {
  it("the fixtures: each of the three jobs yields a reason on its own, with its own verdict", () => {
    expect(pickReason(withJobs([LEDGER]))).toMatchObject({ jobId: LEDGER.job.jobId, verdict: "strong" });
    expect(pickReason(withJobs([FEEDS]))).toMatchObject({ jobId: FEEDS.job.jobId, verdict: "strong" });
    expect(pickReason(withJobs([PLATFORM]))).toMatchObject({ jobId: PLATFORM.job.jobId, verdict: "possible" });
  });

  it("a strong fit wins over a possible one listed before it", () => {
    expect(pickReason(withJobs([PLATFORM, FEEDS]))).toMatchObject({ jobId: FEEDS.job.jobId, verdict: "strong" });
  });

  it("when no strong fit has a qualifying reason, the first possible one that has", () => {
    expect(pickReason(withJobs([unpaired(LEDGER), PLATFORM, as(FEEDS, "possible")]))).toMatchObject({ jobId: PLATFORM.job.jobId, verdict: "possible", title: "Senior Platform Engineer" });
  });

  it("skips a possible fit without a qualifying reason", () => {
    expect(pickReason(withJobs([unpaired(PLATFORM), as(LEDGER, "possible")]))).toMatchObject({ jobId: LEDGER.job.jobId, verdict: "possible" });
  });

  it("never a stretch, however well cited", () => {
    expect(pickReason(withJobs([as(LEDGER, "stretch"), as(FEEDS, "stretch")]))).toBeNull();
  });

  it("skips a reason without a CV / Job pair", () => {
    const jobs = outcome.jobs.map((j) => (j.assessment?.parsed === true ? { ...j, assessment: { ...j.assessment, reasons: j.assessment.reasons.map((l) => ({ ...l, pair: null })) } } : j));
    expect(pickReason(withJobs(jobs))).toBeNull();
  });

  it("skips a citation that includes the facts sentence or another job's ad", () => {
    const jobs = outcome.jobs.map((j) =>
      j.assessment?.parsed === true
        ? {
            ...j,
            assessment: {
              ...j.assessment,
              reasons: j.assessment.reasons.map((l) =>
                l.pair ? { ...l, pair: { ...l.pair, job: { ...l.pair.job, spans: l.pair.job.spans.map((s) => ({ ...s, citations: s.citations.map((c) => ({ ...c, includesFacts: true })) })) } } } : l,
              ),
            },
          }
        : j,
    );
    expect(pickReason(withJobs(jobs))).toBeNull();
  });

  it("today on jobs that are not real is not real: the invented caption, no link (the honesty guard)", () => {
    const r = pickReason(today({ jobsAreReal: false }));
    expect(r!.real).toBe(false);
    expect(r!.jobUrl).toBeNull();
  });

  it("today with real jobs links the ad, over https only", () => {
    const r = pickReason(today());
    expect(r!.real).toBe(true);
    const job = outcome.jobs.find((j) => j.job.jobId === r!.jobId)!;
    expect(r!.jobUrl).toBe(new URL(job.job.jobUrl).href);
  });
});

describe("homeReason: today first, else the fallback", () => {
  it("today's example when it has a reason", async () => {
    const r = await homeReason(NOW, async () => today());
    expect(r.real).toBe(true);
  });

  it("today with only a possible fit: today's reason, labelled possible", async () => {
    const r = await homeReason(NOW, async () => withJobs([unpaired(LEDGER), PLATFORM]));
    expect(r).toMatchObject({ real: true, source: "today", jobId: PLATFORM.job.jobId, verdict: "possible" });
  });

  it("today with no strong or possible fit that qualifies: the fallback's reason, as the fallback", async () => {
    const r = await homeReason(NOW, async () => withJobs([as(LEDGER, "stretch"), unpaired(PLATFORM), unpaired(FEEDS)]));
    expect(r).toEqual(pickReason(committed));
    expect(r.real).toBe(false);
    expect(r.verdict).toBe("strong");
  });

  it("today with no pair: the fallback", async () => {
    const jobs = outcome.jobs.map((j) => (j.assessment?.parsed === true ? { ...j, assessment: { ...j.assessment, reasons: j.assessment.reasons.map((l) => ({ ...l, pair: null })) } } : j));
    expect(await homeReason(NOW, async () => withJobs(jobs))).toEqual(pickReason(committed));
  });

  it("no today (the read failed): the fallback", async () => {
    expect(
      await homeReason(NOW, async () => {
        throw new Error("down");
      }),
    ).toEqual(pickReason(committed));
  });
});

describe("cachedHomeReason: today's reason for an hour, the fallback for five minutes", () => {
  beforeEach(() => resetHomeReasonCache());
  const at = (ms: number) => new Date(NOW.getTime() + ms);

  it("a fallback (a failed, slow or empty read) is read again after five minutes, so today's can replace it", async () => {
    const read = vi.fn(async (): Promise<unknown> => null);
    expect((await cachedHomeReason(at(0), read)).source).toBe("fallback");
    await cachedHomeReason(at(HOME_FALLBACK_TTL_MS - 1), read);
    expect(read).toHaveBeenCalledTimes(1);
    read.mockImplementation(async () => today());
    const r = await cachedHomeReason(at(HOME_FALLBACK_TTL_MS), read);
    expect(read).toHaveBeenCalledTimes(2);
    expect(r.source).toBe("today");
  });

  it("today's reason is kept for the hour", async () => {
    const read = vi.fn(async (): Promise<unknown> => today());
    await cachedHomeReason(at(0), read);
    await cachedHomeReason(at(HOME_REASON_TTL_MS - 1), read);
    expect(read).toHaveBeenCalledTimes(1);
    await cachedHomeReason(at(HOME_REASON_TTL_MS), read);
    expect(read).toHaveBeenCalledTimes(2);
  });
});
