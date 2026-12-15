// The committed example and which example is shown (PRD 006, issue #70). PR 10j.

import { mkdtempSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { jobView, layout } from "../../ui/match-view";
import { isFresh, outcomeOf, packStrings, parseExample, pickExample, unpackStrings, type ExampleFile, type Packed } from "./example";
import fallback from "./fallback.json";
import { jsonOrNull, loadExample } from "./load";

const FALLBACK_FILE = path.join(__dirname, "fallback.json");
const committed = parseExample(fallback)!;

/** A "today" file as the daily run would write it, made from the fallback's content. */
const todayFile = (madeAt: string, over: Partial<ExampleFile> = {}): ExampleFile => ({ ...committed, kind: "today", jobsAreReal: true, madeAt, ...over });

const NOW = new Date("2026-12-15T09:30:00.000Z");

describe("the committed fallback (src/lib/match/example/fallback.json)", () => {
  it("parses: a fallback on invented jobs, made from the synthetic CV fixture", () => {
    expect(committed).not.toBeNull();
    expect(committed.kind).toBe("fallback");
    expect(committed.jobsAreReal).toBe(false);
    expect(committed.cv.text).toBe(readFileSync(path.join(process.cwd(), "fixtures", "cv", "backend-payments.txt"), "utf8"));
  });

  it("is under the 100 KB budget", () => {
    expect(statSync(FALLBACK_FILE).size).toBeLessThan(100 * 1024);
  });

  it("shows at least 3 jobs that fit, each with a reason that cites a passage (PRD 006 acceptance)", () => {
    const m = outcomeOf(committed);
    const cards = layout(m).cards.map((j) => jobView(j, m.jobs));
    const cited = cards.filter((v) => v.reasons.some((r) => r.sources.some((s) => s.text !== "")));
    expect(cited.length).toBeGreaterThanOrEqual(3);
  });

  it("holds only invented job addresses (example.com), none of a real board", () => {
    const urls = outcomeOf(committed).jobs.flatMap((j) => [j.job.jobUrl, j.job.applyUrl, ...j.job.copies.flatMap((c) => [c.jobUrl, c.applyUrl ?? ""])]).filter(Boolean);
    expect(urls.length).toBeGreaterThan(0);
    for (const u of urls) expect(new URL(u).hostname).toBe("jobs.example.com");
  });
});

describe("packStrings / unpackStrings", () => {
  it("round-trips, and stores a long repeated string once", () => {
    const long = "a passage long enough to be packed, repeated twice";
    const doc = { a: long, b: [long, "short", { c: long }], n: 1, z: null, t: true };
    const p = packStrings(doc);
    expect(p.strings).toEqual([long]);
    expect(JSON.stringify(p)).not.toContain(`${long}","short`);
    expect(unpackStrings(p)).toEqual(doc);
  });

  it("the committed file is packed, and unpacks to a valid example", () => {
    expect(Object.keys(fallback).sort()).toEqual(["doc", "strings"]);
    expect(parseExample(unpackStrings(fallback as Packed))).toEqual(committed);
  });

  it("a reference out of the table makes the file unreadable, not half-shown", () => {
    const broken: Packed = { strings: [], doc: (fallback as Packed).doc };
    expect(parseExample(broken)).toBeNull();
    expect(() => pickExample(null, broken, NOW)).toThrow(/pnpm match:example/);
  });
});

describe("isFresh: today or yesterday, UTC", () => {
  it.each([
    ["2026-12-15T00:00:00.000Z", true],
    ["2026-12-15T09:29:59.000Z", true],
    ["2026-12-14T00:00:00.000Z", true],
    ["2026-12-13T23:59:59.999Z", false],
    ["2026-12-15T09:30:00.001Z", false],
  ])("%s → %s", (madeAt, fresh) => {
    expect(isFresh(madeAt, NOW)).toBe(fresh);
  });
});

describe("pickExample: today's when fresh, else the fallback", () => {
  it("a fresh today file is used", () => {
    const t = todayFile("2026-12-15T06:10:00.000Z");
    expect(pickExample(t, fallback, NOW)).toEqual(t);
  });

  it("yesterday's is still used", () => {
    expect(pickExample(todayFile("2026-12-14T06:10:00.000Z"), fallback, NOW).kind).toBe("today");
  });

  it("a packed today file is read as well", () => {
    expect(pickExample(packStrings(todayFile("2026-12-15T06:10:00.000Z")), fallback, NOW).kind).toBe("today");
  });

  it.each<[string, unknown]>([
    ["missing", null],
    ["stale (two days old)", todayFile("2026-12-13T06:10:00.000Z")],
    ["from the future", todayFile("2026-12-16T06:10:00.000Z")],
    ["not of kind today", todayFile("2026-12-15T06:10:00.000Z", { kind: "fallback" })],
    ["invalid (a field the schema does not know)", { ...todayFile("2026-12-15T06:10:00.000Z"), extra: 1 }],
    ["invalid (not a matched outcome)", { ...todayFile("2026-12-15T06:10:00.000Z"), outcome: { status: "failed", step: "internal", message: "x" } }],
    ["not an object", "today"],
  ])("%s → the fallback", (_name, today) => {
    expect(pickExample(today, fallback, NOW)).toEqual(committed);
  });
});

describe("load.ts", () => {
  const dir = mkdtempSync(path.join(tmpdir(), "match-example-"));

  const readJson = (file: string) => jsonOrNull(() => readFileSync(file, "utf8"));

  it("jsonOrNull: null when the file is missing or not JSON, the JSON otherwise", () => {
    expect(readJson(path.join(dir, "none.json"))).toBeNull();
    const bad = path.join(dir, "bad.json");
    writeFileSync(bad, "{ not json");
    expect(readJson(bad)).toBeNull();
    const good = path.join(dir, "good.json");
    writeFileSync(good, JSON.stringify(todayFile("2026-12-15T06:10:00.000Z")));
    expect(readJson(good)).toMatchObject({ kind: "today" });
  });

  it("loadExample: today's file from disk when fresh, the fallback when it is not there", () => {
    const good = path.join(dir, "today.json");
    writeFileSync(good, JSON.stringify(todayFile("2026-12-15T06:10:00.000Z")));
    expect(loadExample(NOW, () => readJson(good)).kind).toBe("today");
    expect(loadExample(NOW, () => readJson(path.join(dir, "absent.json"))).kind).toBe("fallback");
    // The default path holds no file in this repo: the fallback.
    expect(loadExample(NOW).kind).toBe("fallback");
  });
});
