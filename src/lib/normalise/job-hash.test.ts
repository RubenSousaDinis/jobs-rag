// content_hash covers every derived column. PR 2c; spec §5.3.
//
// `pnpm crawl --refetch` relies on this: a normaliser fix reaches a stored job only if the job's
// content_hash changes with the fix, because an equal hash means "unchanged, only touch
// last_seen_at". So each rule here is swapped for one that answers differently while the Ashby job
// stays byte-identical, and the hash must move every time.

import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it, vi } from "vitest";
import { ashbyBoardSchema } from "../ashby/schema";
import { normaliseJob } from "./job";

type Rule = "location" | "function" | "seniority" | "workplace" | "salary" | "lang";
const changed = vi.hoisted(() => ({ rule: null as string | null }));

vi.mock("./location", async (importActual) => {
  const actual = await importActual<typeof import("./location")>();
  return {
    ...actual,
    normaliseLocation: (input: Parameters<typeof actual.normaliseLocation>[0]) => {
      const tags = actual.normaliseLocation(input);
      return changed.rule === "location" ? { ...tags, countries: [...tags.countries, "ZZ"] } : tags;
    },
  };
});
vi.mock("./function", async (importActual) => {
  const actual = await importActual<typeof import("./function")>();
  return { ...actual, normaliseFunction: (i: never) => (changed.rule === "function" ? "other" : actual.normaliseFunction(i)) };
});
vi.mock("./seniority", async (importActual) => {
  const actual = await importActual<typeof import("./seniority")>();
  return { ...actual, normaliseSeniority: (t: string) => (changed.rule === "seniority" ? "intern" : actual.normaliseSeniority(t)) };
});
vi.mock("./workplace", async (importActual) => {
  const actual = await importActual<typeof import("./workplace")>();
  return { ...actual, normaliseWorkplace: (i: never) => (changed.rule === "workplace" ? "onsite" : actual.normaliseWorkplace(i)) };
});
vi.mock("./salary", async (importActual) => {
  const actual = await importActual<typeof import("./salary")>();
  return {
    ...actual,
    normaliseSalary: (c: never) => {
      const s = actual.normaliseSalary(c);
      return changed.rule === "salary" ? { ...s, salaryMaxEur: (s.salaryMaxEur ?? 0) + 1 } : s;
    },
  };
});
vi.mock("./lang", async (importActual) => {
  const actual = await importActual<typeof import("./lang")>();
  return { ...actual, detectLang: (t: string) => (changed.rule === "lang" ? "xx" : actual.detectLang(t)) };
});

const raw = readFileSync(path.join(process.cwd(), "fixtures/synthetic", "quillfeather.json"), "utf8");
const ashbyJob = ashbyBoardSchema.parse(JSON.parse(raw)).jobs[0]!;

describe("content_hash covers every derived column", () => {
  const base = normaliseJob(ashbyJob, "quillfeather").row;

  it.each<[Rule, keyof typeof base]>([
    ["location", "countries"],
    ["function", "function"],
    ["seniority", "seniority"],
    ["workplace", "workplace"],
    ["salary", "salaryMaxEur"],
    ["lang", "lang"],
  ])("a changed %s rule changes %s and the hash, for the same Ashby job", (rule, column) => {
    changed.rule = rule;
    try {
      const row = normaliseJob(ashbyJob, "quillfeather").row;
      expect(row[column]).not.toEqual(base[column]);
      expect(row.contentHash).not.toBe(base.contentHash);
      // dedupe_key is from company, title and description only: a rule change never moves it.
      expect(row.dedupeKey).toBe(base.dedupeKey);
    } finally {
      changed.rule = null;
    }
  });
});
