import { describe, expect, it } from "vitest";
import { LIMITS, slotsFor, windowStartMs } from "./rules";

describe("LIMITS", () => {
  it("matches spec §11 and the CTO's search limit", () => {
    expect(LIMITS).toEqual({
      parse: [
        { scope: "ip", seconds: 3_600, max: 30 },
        { scope: "global", seconds: 86_400, max: 1_500 },
      ],
      cv_match: [
        { scope: "ip", seconds: 86_400, max: 3 },
        { scope: "global", seconds: 86_400, max: 30 },
      ],
      search: [
        { scope: "ip", seconds: 3_600, max: 120 },
        { scope: "global", seconds: 86_400, max: 20_000 },
      ],
    });
  });
});

describe("windowStartMs", () => {
  const t = (iso: string) => Date.parse(iso);
  it.each([
    ["hour, mid-window", "2026-12-12T10:37:12.345Z", 3_600, "2026-12-12T10:00:00.000Z"],
    ["hour, on the boundary", "2026-12-12T11:00:00.000Z", 3_600, "2026-12-12T11:00:00.000Z"],
    ["hour, 1 ms before", "2026-12-12T10:59:59.999Z", 3_600, "2026-12-12T10:00:00.000Z"],
    ["day starts at 00:00 UTC", "2026-12-12T23:59:59.999Z", 86_400, "2026-12-12T00:00:00.000Z"],
  ])("%s", (_name, now, seconds, start) => {
    expect(new Date(windowStartMs(t(now), seconds)).toISOString()).toBe(start);
  });
});

describe("slotsFor", () => {
  it("builds one key per rule, sorted, with the window length in the key", () => {
    const slots = slotsFor("parse", "abc", Date.parse("2026-12-12T10:37:00Z"));
    expect(slots.map((s) => s.key)).toEqual(["parse:3600s:ip:abc", "parse:86400s:global"]);
    expect(slots[0]!.start.toISOString()).toBe("2026-12-12T10:00:00.000Z");
    expect(slots[0]!.end.toISOString()).toBe("2026-12-12T11:00:00.000Z");
    expect(slots[1]!.end.toISOString()).toBe("2026-12-13T00:00:00.000Z");
  });

  it("keeps actions apart", () => {
    const now = Date.parse("2026-12-12T10:00:00Z");
    const keys = new Set([...slotsFor("parse", "x", now), ...slotsFor("cv_match", "x", now), ...slotsFor("search", "x", now)].map((s) => s.key));
    expect(keys.size).toBe(6);
  });
});
