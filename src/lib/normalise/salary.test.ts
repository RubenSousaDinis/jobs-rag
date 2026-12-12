import { describe, expect, it } from "vitest";
import type { AshbyCompensationComponent } from "../ashby/schema";
import { EUR_RATES, FX_SOURCE, toEur } from "./fx";
import { normaliseSalary } from "./salary";

const salary = (
  interval: string,
  currencyCode: string | null,
  minValue: number | null,
  maxValue: number | null,
): AshbyCompensationComponent => ({ compensationType: "Salary", interval, currencyCode, minValue, maxValue });

const usd = (n: number) => Math.round(n / EUR_RATES.USD!);
const gbp = (n: number) => Math.round(n / EUR_RATES.GBP!);

describe("normaliseSalary", () => {
  it.each<[string, AshbyCompensationComponent[] | null, number | null, number | null]>([
    ["yearly EUR is unchanged", [salary("1 YEAR", "EUR", 90_000, 120_000)], 90_000, 120_000],
    ["yearly USD converts at the table rate", [salary("1 YEAR", "USD", 150_000, 200_000)], usd(150_000), usd(200_000)],
    ["hourly × 2,080", [salary("1 HOUR", "USD", 50, 60)], usd(50 * 2_080), usd(60 * 2_080)],
    ["weekly × 52", [salary("1 WEEK", "GBP", 1_000, 1_200)], gbp(52_000), gbp(62_400)],
    ["monthly × 12", [salary("1 MONTH", "EUR", 5_000, 6_000)], 60_000, 72_000],
    ["daily × 260", [salary("1 DAY", "EUR", 400, 500)], 104_000, 130_000],
    ["one-time components are ignored", [salary("1 TIME", "USD", 10_000, 10_000)], null, null],
    ["non-salary components are ignored", [{ compensationType: "Bonus", interval: "1 YEAR", currencyCode: "EUR", minValue: 5_000, maxValue: 10_000 }], null, null],
    ["equity with no numbers is ignored", [{ compensationType: "EquityPercentage", interval: "NONE", currencyCode: null, minValue: null, maxValue: null }], null, null],
    ["an unknown currency gives null", [salary("1 YEAR", "XYZ", 100_000, 120_000)], null, null],
    ["a missing currency gives null", [salary("1 YEAR", null, 100_000, 120_000)], null, null],
    ["an unknown interval gives null", [salary("2 YEARS", "EUR", 100_000, 120_000)], null, null],
    ["only a minimum keeps the maximum null", [salary("1 YEAR", "EUR", 80_000, null)], 80_000, null],
    ["only a maximum keeps the minimum null", [salary("1 YEAR", "EUR", null, 80_000)], null, 80_000],
    ["swapped min and max are put in order", [salary("1 YEAR", "EUR", 120_000, 90_000)], 90_000, 120_000],
    ["an implausibly small yearly value is ignored", [salary("1 YEAR", "EUR", 85, 95)], null, null],
    ["zero is not a salary", [salary("1 YEAR", "EUR", 0, 0)], null, null],
    [
      "two bands give the widest range",
      [salary("1 YEAR", "EUR", 90_000, 110_000), salary("1 YEAR", "GBP", 80_000, 120_000)],
      // £80k ≈ €95.8k, so the EUR band's €90k is the lowest minimum.
      90_000,
      gbp(120_000),
    ],
    [
      "salary next to bonus and equity",
      [
        { compensationType: "Bonus", interval: "1 YEAR", currencyCode: "EUR", minValue: null, maxValue: null },
        salary("1 YEAR", "EUR", 150_000, 250_000),
      ],
      150_000,
      250_000,
    ],
    ["no components", [], null, null],
    ["no compensation at all", null, null, null],
  ])("%s", (_name, components, min, max) => {
    expect(normaliseSalary(components)).toEqual({ salaryMinEur: min, salaryMaxEur: max });
  });
});

describe("FX table", () => {
  it("states its date and source", () => {
    expect(FX_SOURCE.date).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(FX_SOURCE.source).toMatch(/European Central Bank/);
  });

  it("covers the currencies of the measured sample (spec §5.4)", () => {
    for (const code of ["USD", "GBP", "EUR", "CAD", "AUD", "JPY", "CHF"]) expect(EUR_RATES[code]).toBeGreaterThan(0);
  });

  it("is case-insensitive and null for unknown currencies", () => {
    expect(toEur(100, "eur")).toBe(100);
    expect(toEur(100, "XYZ")).toBeNull();
  });
});
