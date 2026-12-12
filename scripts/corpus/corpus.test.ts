// The synthetic corpus in fixtures/corpus/: reproducible, valid, and as awkward as promised. PR 2b.
// No network, no database, no keys.

import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { ashbyBoardSchema, parseBoard } from "../../src/lib/ashby/schema";
import { AWKWARD_CASES, caseBoards } from "./cases";
import { checkCorpus } from "./checks";
import { COMPANIES } from "./companies";
import { CORPUS_DATE, generateCorpus } from "./generate";
import { notesMarkdown } from "./notes";

const CORPUS_DIR = path.join(process.cwd(), "fixtures", "corpus");
const committed = new Map(
  readdirSync(CORPUS_DIR)
    .filter((f) => f.endsWith(".json"))
    .map((f) => [f, readFileSync(path.join(CORPUS_DIR, f), "utf8")]),
);
const generated = generateCorpus(COMPANIES);
const boards = caseBoards(committed);
const jobs = boards.flatMap((b) => b.jobs);

describe("reproduction", () => {
  it("the generator reproduces every committed board byte for byte, and nothing else is there", () => {
    expect([...committed.keys()].sort()).toEqual([...generated.keys()].sort());
    for (const [name, text] of generated) expect(committed.get(name), name).toBe(text);
  });

  it("NOTES.md is what the generator writes", () => {
    expect(readFileSync(path.join(CORPUS_DIR, "NOTES.md"), "utf8")).toBe(notesMarkdown(COMPANIES));
  });

  it("generating twice gives the same bytes (no clock, no randomness)", () => {
    expect(generateCorpus(COMPANIES)).toEqual(generated);
  });
});

describe("schema and identity", () => {
  it.each([...committed.keys()])("%s parses with ashbyBoardSchema, 0 jobs dropped", (name) => {
    const body: unknown = JSON.parse(committed.get(name)!);
    expect(ashbyBoardSchema.safeParse(body).success).toBe(true);
    const parsed = parseBoard(body);
    expect(parsed.ok && parsed.dropped).toEqual([]);
  });

  it("every job id is a valid UUID and unique across the corpus", () => {
    const ids = jobs.map((j) => j.job.id);
    for (const id of ids) expect(id).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it("has about 200 jobs across about 20 invented companies", () => {
    expect(boards).toHaveLength(20);
    expect(jobs).toHaveLength(200);
  });

  it("links point at jobs.example.com in the real path shape", () => {
    for (const j of jobs) {
      const url = new URL(j.job.jobUrl);
      expect(url.host).toBe("jobs.example.com");
      expect(url.pathname).toMatch(new RegExp(`^/[^/]+/${j.job.id}$`));
      expect(j.job.applyUrl).toBe(`${j.job.jobUrl}/application`);
    }
  });

  it("most company segments are lowercase slugs, a few are capitalised names", () => {
    const segments = new Set(jobs.map((j) => new URL(j.job.jobUrl).pathname.split("/")[1]!));
    const capitalised = [...segments].filter((s) => /[A-Z]/.test(s));
    expect(capitalised.length).toBeGreaterThanOrEqual(2);
    expect(capitalised.length).toBeLessThanOrEqual(segments.size / 4);
  });

  it("every publishedAt is within 500 days before the corpus date", () => {
    const corpus = Date.parse(CORPUS_DATE);
    for (const j of jobs) {
      const t = Date.parse(j.job.publishedAt!);
      expect(t).toBeLessThanOrEqual(corpus);
      expect(corpus - t).toBeLessThan(500 * 86_400_000);
    }
  });

  it("stays within about 2 MB committed", () => {
    const bytes = readdirSync(CORPUS_DIR).reduce((n, f) => n + statSync(path.join(CORPUS_DIR, f)).size, 0);
    expect(bytes).toBeLessThanOrEqual(2_200_000);
  });
});

describe("awkward cases, on purpose", () => {
  it.each(AWKWARD_CASES.map((c) => [c.label, c] as const))("%s", (_label, c) => {
    expect(c.pick(jobs, boards).length).toBeGreaterThanOrEqual(c.min);
  });

  it("the near-identical company has 30 ads, mostly multi-location copies", () => {
    const big = boards.filter((b) => b.jobs.length === 30);
    expect(big).toHaveLength(1);
    const keys = new Map<string, number>();
    for (const j of big[0]!.jobs) keys.set(j.n.row.dedupeKey, (keys.get(j.n.row.dedupeKey) ?? 0) + 1);
    const copies = [...keys.values()].filter((n) => n > 1).reduce((a, b) => a + b, 0);
    expect(copies).toBeGreaterThanOrEqual(20);
    // Copies differ in location only.
    const largest = big[0]!.jobs.filter((j) => keys.get(j.n.row.dedupeKey) === Math.max(...keys.values()));
    expect(new Set(largest.map((j) => j.job.location)).size).toBe(largest.length);
  });
});

describe("shape close to the real sample (spec §13)", () => {
  const listed = jobs.filter((j) => j.job.isListed);
  const share = (f: (j: (typeof jobs)[number]) => boolean) => listed.filter(f).length / listed.length;
  const lengths = listed.map((j) => j.n.descriptionPlain.length).sort((a, b) => a - b);

  it("median description length near the real 4,400 characters, with a tail", () => {
    const median = lengths[Math.floor(lengths.length / 2)]!;
    expect(median).toBeGreaterThan(3_600);
    expect(median).toBeLessThan(5_200);
    expect(lengths.at(-1)!).toBeGreaterThan(20_000);
  });

  it("salary, workplace and seniority shares in the real range", () => {
    expect(share((j) => j.n.row.salaryMaxEur !== null)).toBeGreaterThan(0.4);
    expect(share((j) => j.n.row.salaryMaxEur !== null)).toBeLessThan(0.7);
    expect(share((j) => j.n.row.workplace === null)).toBeGreaterThan(0.08);
    expect(share((j) => j.n.row.workplace === null)).toBeLessThan(0.3);
    expect(share((j) => j.n.row.seniority === null)).toBeGreaterThan(0.45);
    expect(share((j) => j.n.row.seniority === null)).toBeLessThan(0.75);
  });
});

describe("rules and needles", () => {
  it("no shared sentences outside about/benefits, no real names, links on example.com, every needle holds", () => {
    expect(checkCorpus(COMPANIES)).toEqual([]);
  });
});
