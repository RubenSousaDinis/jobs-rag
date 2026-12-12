import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { ashbyBoardSchema, type AshbyJob } from "../ashby/schema";
import { EUR_RATES } from "./fx";
import { normaliseJob } from "./job";

function board(slug: string): AshbyJob[] {
  const raw = readFileSync(path.join(process.cwd(), "fixtures/synthetic", `${slug}.json`), "utf8");
  return ashbyBoardSchema.parse(JSON.parse(raw)).jobs;
}

const quill = board("quillfeather");
const vale = board("vale-de-lumen");

describe("normaliseJob", () => {
  it("maps a full remote EU job to the jobs row", () => {
    const n = normaliseJob(quill[0]!, "quillfeather");
    expect(n.row).toEqual({
      id: "6bb6183f-fb24-41f1-9008-3e1bec424177",
      companySlug: "quillfeather",
      title: "Senior Backend Engineer",
      department: "Engineering",
      team: "Platform",
      function: "engineering",
      seniority: "senior",
      employmentType: "FullTime",
      location: "Remote - European Union",
      countries: ["DE", "PT"],
      regions: ["EU"],
      workplace: "remote",
      salaryMinEur: 90_000,
      salaryMaxEur: 120_000,
      compSummary: "€90K – €120K • Offers Equity",
      publishedAt: new Date("2026-11-20T09:15:00.000Z"),
      jobUrl: "https://jobs.ashbyhq.com/Quillfeather/6bb6183f-fb24-41f1-9008-3e1bec424177",
      applyUrl: "https://jobs.ashbyhq.com/Quillfeather/6bb6183f-fb24-41f1-9008-3e1bec424177/application",
      lang: "en",
      contentHash: expect.stringMatching(/^[0-9a-f]{64}$/),
      dedupeKey: expect.stringMatching(/^[0-9a-f]{64}$/),
    });
    expect(n.companyName).toBe("Quillfeather");
    expect(n.isListed).toBe(true);
    expect(n.descriptionHtml).toContain("<h2>About the role</h2>");
    expect(n.descriptionPlain).toContain("About the role");
  });

  it("converts hourly GBP pay to yearly euros", () => {
    const { row } = normaliseJob(quill[2]!, "quillfeather");
    expect(row.salaryMinEur).toBe(Math.round((15 * 2_080) / EUR_RATES.GBP!));
    expect(row.salaryMaxEur).toBe(Math.round((18 * 2_080) / EUR_RATES.GBP!));
    expect(row).toMatchObject({ workplace: "onsite", countries: ["GB"], regions: ["UK"], function: "customer" });
  });

  it("takes remote from isRemote when workplaceType is missing", () => {
    const { row } = normaliseJob(quill[3]!, "quillfeather");
    expect(row).toMatchObject({ workplace: "remote", countries: ["US"], regions: ["US"], seniority: "staff", function: "data" });
    // Weekly USD pay; the one-time bonus is not salary.
    expect(row.salaryMaxEur).toBe(Math.round((3_500 * 52) / EUR_RATES.USD!));
  });

  it("passes unlisted jobs through, flagged, for the crawl to skip", () => {
    const n = normaliseJob(quill[4]!, "quillfeather");
    expect(n.isListed).toBe(false);
    expect(n.row).toMatchObject({ workplace: null, salaryMinEur: null, compSummary: null, employmentType: "Contract" });
  });

  it("handles a non-English intern ad with an encoded company name", () => {
    const n = normaliseJob(vale[0]!, "vale-de-lumen");
    expect(n.companyName).toBe("Vale de Lumen");
    expect(n.row).toMatchObject({ lang: "pt", seniority: "intern", function: "engineering", team: null, salaryMinEur: 14_400 });
  });

  it("reads regions and countries from secondary locations, with no address at all", () => {
    const { row } = normaliseJob(vale[1]!, "vale-de-lumen");
    expect(row).toMatchObject({ regions: ["Worldwide"], countries: ["CA"], workplace: "remote", seniority: "executive", function: "sales" });
  });

  it("gives multi-location copies one dedupe key and different content hashes", () => {
    const a = normaliseJob(vale[1]!, "vale-de-lumen").row;
    const b = normaliseJob(vale[2]!, "vale-de-lumen").row;
    expect(a.dedupeKey).toBe(b.dedupeKey);
    expect(a.contentHash).not.toBe(b.contentHash);
  });

  it("is deterministic", () => {
    expect(normaliseJob(quill[0]!, "quillfeather")).toEqual(normaliseJob(quill[0]!, "quillfeather"));
  });

  it("changes the content hash when the description or a stored column changes", () => {
    const base = normaliseJob(quill[0]!, "quillfeather").row.contentHash;
    const edited = normaliseJob({ ...quill[0]!, descriptionHtml: "<p>changed</p>" }, "quillfeather").row.contentHash;
    const moved = normaliseJob({ ...quill[0]!, workplaceType: "Hybrid" }, "quillfeather").row.contentHash;
    expect(edited).not.toBe(base);
    expect(moved).not.toBe(base);
  });

  it("returns null for an unparseable publishedAt instead of an invalid Date", () => {
    expect(normaliseJob({ ...quill[0]!, publishedAt: "yesterday" }, "quillfeather").row.publishedAt).toBeNull();
  });
});
