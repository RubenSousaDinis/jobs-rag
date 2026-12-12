// The whole path (HTML → markdown → chunks → planned chunks) on the five synthetic ads. PR 4a.
import { describe, expect, it } from "vitest";
import { MAX_CHARS } from "./chunk";
import { htmlToMarkdown } from "./html-to-markdown";
import { headingPrefix, planJob } from "./plan";
import { FIXTURE_ADS } from "./test-fixtures/ads";

const byName = (prefix: string) => FIXTURE_ADS.find((a) => a.name.startsWith(prefix))!;
const plan = (prefix: string) => {
  const ad = byName(prefix);
  return planJob({ jobId: ad.jobId, facts: ad.facts, descriptionHtml: ad.html });
};
const sections = (prefix: string) => [...new Set(plan(prefix).map((c) => c.heading.split(" › ").slice(1).join(" › ")))];

describe.each(FIXTURE_ADS)("every synthetic ad: $name", (ad) => {
  const chunks = planJob({ jobId: ad.jobId, facts: ad.facts, descriptionHtml: ad.html });

  it("has exactly one facts chunk, first", () => {
    expect(chunks.filter((c) => c.heading.endsWith("› Facts"))).toHaveLength(1);
    expect(chunks[0]!.heading).toBe(`${headingPrefix(ad.facts)} › Facts`);
  });

  it("starts every heading with `Company — Title`", () => {
    for (const c of chunks) expect(c.heading.startsWith(headingPrefix(ad.facts))).toBe(true);
  });

  it(`keeps every chunk within ${MAX_CHARS} characters, with no HTML and no heading line inside`, () => {
    for (const c of chunks) {
      expect(c.text.length).toBeLessThanOrEqual(MAX_CHARS);
      expect(c.text).not.toMatch(/<\/?[a-z][^>]*>/i);
      // A heading line inside a chunk's text would mean the chunk crossed a section.
      expect(c.text).not.toMatch(/^#{1,6} /m);
    }
  });

  it("loses no words of the description", () => {
    const words = (s: string) => new Set(s.replace(/[*#|>-]/g, " ").split(/\s+/).filter(Boolean));
    const md = htmlToMarkdown(ad.html);
    const covered = words(chunks.map((c) => `${c.heading} ${c.text}`).join(" "));
    for (const w of words(md)) expect(covered.has(w), w).toBe(true);
  });
});

describe("synthetic ads, one shape each", () => {
  it("bold-only lines become sections", () => {
    expect(sections("bold")).toEqual(["Facts", "", "About the role", "What you'll do", "What we're looking for", "Nice to have", "Benefits"]);
  });

  it("nested lists keep their indentation inside one chunk", () => {
    const resp = plan("nested").find((c) => c.heading.endsWith("› Responsibilities"))!;
    expect(resp.text).toContain("- Ranking\n  - Train and evaluate learning-to-rank models.");
    expect(resp.text).toContain("    - recall at k");
    expect(resp.text).toContain("  1. Keep the indexing pipeline under one hour.");
    expect(sections("nested")).toContain("Requirements › How we work");
  });

  it("an ad with no headings is one section under the bare prefix", () => {
    expect(sections("no headings")).toEqual(["Facts", ""]);
  });

  it("the very long ad is at least as long as the longest real one and splits into many chunks", () => {
    const ad = byName("very long");
    expect(ad.html.replace(/<[^>]+>/g, "").length).toBeGreaterThanOrEqual(59_243);
    expect(plan("very long").length).toBeGreaterThan(40);
  });

  it("the non-English ad keeps its accents and its own section names", () => {
    expect(sections("non-English")).toEqual(["Facts", "", "O que vais fazer", "O que procuramos", "Benefícios"]);
    expect(plan("non-English").map((c) => c.text).join(" ")).toContain("telemóveis");
  });
});
