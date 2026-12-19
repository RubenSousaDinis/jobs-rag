// When a card says it was posted (PRD 008, flow 4): a date up to 90 days, words and muted after. PR 7f.

import { describe, expect, it } from "vitest";
import { postedLabel } from "./posted";

const NOW = new Date("2026-12-19T12:00:00Z");
const daysAgo = (d: number, extraMs = 0) => new Date(NOW.getTime() - d * 86_400_000 - extraMs).toISOString();

describe("postedLabel", () => {
  it("shows the posted date, not an age, for an ad posted today", () => {
    expect(postedLabel("2026-12-19T08:30:00.000Z", NOW)).toEqual({ text: "Posted 19 Dec", old: false });
  });

  it("shows the date at exactly 90 days old", () => {
    expect(postedLabel(daysAgo(90), NOW)).toEqual({ text: "Posted 20 Sep", old: false });
  });

  it("still shows the date a few hours short of 91 days", () => {
    expect(postedLabel(daysAgo(90, 23 * 3_600_000), NOW)).toEqual({ text: "Posted 19 Sep", old: false });
  });

  it("switches to the age in words, marked old, from 91 days", () => {
    expect(postedLabel(daysAgo(91), NOW)).toEqual({ text: "Posted 3 months ago", old: true });
  });

  it("says months for an ad from eight months ago", () => {
    expect(postedLabel("2026-04-20T10:00:00.000Z", NOW)).toEqual({ text: "Posted 8 months ago", old: true });
  });

  it("says over a year ago past a year", () => {
    expect(postedLabel("2025-10-01T10:00:00.000Z", NOW)).toEqual({ text: "Posted over a year ago", old: true });
  });

  it("names the day in UTC, whatever the server's zone", () => {
    expect(postedLabel("2026-12-12T23:30:00.000Z", NOW)!.text).toBe("Posted 12 Dec");
  });

  it("says nothing without a date", () => {
    expect(postedLabel(null, NOW)).toBeNull();
  });
});
