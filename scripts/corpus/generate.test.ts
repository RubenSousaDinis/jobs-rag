// The generator's pieces: markup styles, plain text, pay summaries, ids and dates. PR 2b.
import { describe, expect, it } from "vitest";
import { ageFromUnit, buildCompensation, derivedUuid, money, publishedAt } from "./generate";
import { htmlToPlain, renderHtml } from "./render";
import type { Style } from "./types";

const base: Style = { headings: "h2", boldInHeadings: false, lists: "li", paragraphAttr: false, spacer: false };
const md = "## What you'll do\n\nShip **fast** & *carefully*.\n\n- One\n  - Nested\n- Two";

describe("renderHtml", () => {
  it("renders headings, inline marks, escapes and nested lists", () => {
    expect(renderHtml(md, base)).toBe(
      "<h2>What you'll do</h2><p>Ship <strong>fast</strong> &amp; <em>carefully</em>.</p><ul><li>One<ul><li>Nested</li></ul></li><li>Two</li></ul>",
    );
  });

  it("follows the company's habits: bold-only titles, <li><p>, editor attributes, spacers", () => {
    const html = renderHtml(`${md}\n\n## Next`, { headings: "bold", boldInHeadings: false, lists: "li-p", paragraphAttr: true, spacer: true });
    expect(html).toContain('<p style="min-height:1.5em"><strong>What you\'ll do</strong></p>');
    expect(html).toContain('<li><p style="min-height:1.5em">One</p><ul style="min-height:1.5em">');
    expect(html).toContain('<p style="min-height:1.5em"></p><p style="min-height:1.5em"><strong>Next</strong></p>');
  });

  it("types lists as bullet lines in one paragraph when the style says so", () => {
    expect(renderHtml("- One\n- Two", { ...base, lists: "typed" })).toBe("<p>• One<br>• Two</p>");
  });

  it("can drop headings altogether", () => {
    expect(renderHtml("## Title\n\nText.", { ...base, headings: "plain" })).toBe("<p>Title</p><p>Text.</p>");
  });
});

describe("htmlToPlain", () => {
  it("separates blocks with a blank line and writes list items as ' - item', as the API does", () => {
    expect(htmlToPlain(renderHtml(md, base))).toBe("What you'll do\n\nShip fast & carefully.\n\n - One\n\n   - Nested\n\n - Two");
  });
});

describe("compensation", () => {
  it("formats summaries like the API", () => {
    expect(money(105_000, "EUR")).toBe("€105K");
    expect(money(195_500, "GBP")).toBe("£195.5K");
    expect(money(14.5, "EUR")).toBe("€14.50");
    expect(money(1_150, "GBP")).toBe("£1,150");
    const c = buildCompensation("id", { tiers: [{ title: "US", currency: "USD", min: 21, max: 24, interval: "1 HOUR" }] });
    expect(c.compensationTierSummary).toBe("$21 – $24 per hour");
  });

  it("marks several bands, OTE and extras, and keeps one Salary summary component", () => {
    const c = buildCompensation("id", {
      tiers: [
        { title: "UK", currency: "GBP", min: 60_000, max: 80_000, ote: true },
        { title: "UK senior", currency: "GBP", min: 70_000, max: 90_000, ote: true },
      ],
      commission: true,
      equity: true,
    });
    expect(c.compensationTierSummary).toBe("OTE £60K – £90K • Offers Equity • Offers Commission • Multiple Ranges");
    expect(c.summaryComponents.filter((s) => s.compensationType === "Salary")).toHaveLength(1);
    expect(c.compensationTiers).toHaveLength(2);
  });

  it("publishes nothing as the empty object real boards send", () => {
    expect(buildCompensation("id", undefined)).toEqual({
      compensationTierSummary: null,
      scrapeableCompensationSalarySummary: null,
      compensationTiers: [],
      summaryComponents: [],
    });
  });
});

describe("ids and dates", () => {
  it("derives the same UUID from the same parts, a different one otherwise", () => {
    expect(derivedUuid("a", "b")).toBe(derivedUuid("a", "b"));
    expect(derivedUuid("a", "b")).not.toBe(derivedUuid("a", "c"));
    expect(derivedUuid("a", "b")).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
  });

  it("maps the unit interval onto the real age quantiles", () => {
    expect(ageFromUnit(0)).toBe(0);
    expect(ageFromUnit(0.33)).toBeCloseTo(30);
    expect(ageFromUnit(0.5)).toBeCloseTo(58);
    expect(ageFromUnit(0.88)).toBeCloseTo(180);
  });

  it("writes publishedAt in the API's format, an explicit age in whole days before the corpus date", () => {
    const at = publishedAt("some-id", 240);
    expect(at).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}\+00:00$/);
    const days = (Date.parse("2026-12-10T00:00:00.000Z") - Date.parse(at)) / 86_400_000;
    expect(days).toBeGreaterThan(240);
    expect(days).toBeLessThan(241);
  });
});
