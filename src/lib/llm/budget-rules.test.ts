import { describe, expect, it } from "vitest";
import { BUDGET_CAPS, decideReservation, failedCallMicros, periodsAt } from "./budget-rules";

describe("decideReservation ($2/day, $40/month)", () => {
  const caps = BUDGET_CAPS;
  it.each([
    ["empty ledger", 0, 0, 100_000, { ok: true }],
    ["lands exactly on the daily cap", 1_900_000, 1_900_000, 100_000, { ok: true }],
    ["one micro-dollar over the daily cap", 1_900_001, 1_900_001, 100_000, { ok: false, reason: "budget_exhausted", period: "day" }],
    ["day spent, month fine", 2_000_000, 10_000_000, 1, { ok: false, reason: "budget_exhausted", period: "day" }],
    ["month spent, day fine", 0, 40_000_000, 1, { ok: false, reason: "budget_exhausted", period: "month" }],
    ["both spent: month wins", 2_000_000, 40_000_000, 1, { ok: false, reason: "budget_exhausted", period: "month" }],
    ["lands exactly on the monthly cap", 0, 39_900_000, 100_000, { ok: true }],
    ["a call bigger than a day", 0, 0, 2_000_001, { ok: false, reason: "call_exceeds_budget" }],
  ] as const)("%s", (_name, day, month, reserve, expected) => {
    expect(decideReservation({ spentDayMicros: day, spentMonthMicros: month, reserveMicros: reserve, caps })).toEqual(expected);
  });
});

describe("periodsAt", () => {
  it("returns the UTC day and month, ends exclusive", () => {
    const p = periodsAt(Date.UTC(2026, 11, 31, 23, 59, 59, 999));
    expect(p.dayStart.toISOString()).toBe("2026-12-31T00:00:00.000Z");
    expect(p.dayEnd.toISOString()).toBe("2027-01-01T00:00:00.000Z");
    expect(p.monthStart.toISOString()).toBe("2026-12-01T00:00:00.000Z");
    expect(p.monthEnd.toISOString()).toBe("2027-01-01T00:00:00.000Z");
  });

  it("handles February in a leap year", () => {
    const p = periodsAt(Date.UTC(2028, 1, 29, 12));
    expect(p.dayEnd.toISOString()).toBe("2028-03-01T00:00:00.000Z");
    expect(p.monthEnd.toISOString()).toBe("2028-03-01T00:00:00.000Z");
  });
});

describe("failedCallMicros", () => {
  it.each([
    ["400 bad request: assumed not billed (PR 9 verifies)", { status: 400 }, 0],
    ["429 rate limited: assumed not billed (PR 9 verifies)", { status: 429 }, 0],
    ["529 overloaded: assumed not billed (PR 9 verifies)", { status: 529 }, 0],
    ["timeout (no status): worst case", new Error("Request timed out."), 5_000],
    ["abort: worst case", Object.assign(new Error("aborted"), { name: "AbortError" }), 5_000],
    ["status as a string: worst case", { status: "500" }, 5_000],
    ["not an object: worst case", "boom", 5_000],
    ["null: worst case", null, 5_000],
  ])("%s", (_name, error, expected) => {
    expect(failedCallMicros(error, 5_000)).toBe(expected);
  });
});
