// Published pay → euros per year, for the salary filter. PR 2a; lesson 01.
//
// Only Ashby's structured `summaryComponents` are read, never the free-text summary: the numbers
// there are typed (`minValue`, `maxValue`, `currencyCode`, `interval`). Sample mix (spec §5.4,
// measured): 370 USD, 33 GBP, 4 EUR; 297 yearly, 65 hourly, 41 weekly.

import type { AshbyCompensationComponent } from "../ashby/schema";
import { toEur } from "./fx";

/**
 * Pay periods in a working year. Hour × 2,080 is 40 h × 52 weeks. "1 DAY" is not in spec §5.4;
 * 260 working days is the same convention. "1 TIME" (sign-on bonus) and "NONE" are not pay.
 */
export const PERIODS_PER_YEAR: Readonly<Record<string, number>> = {
  "1 YEAR": 1,
  "1 MONTH": 12,
  "1 WEEK": 52,
  "1 DAY": 260,
  "1 HOUR": 2_080,
};

/**
 * Yearly euro amounts outside this range are a data-entry slip (a yearly salary typed as "85"),
 * not a salary, and would poison the filter. Such a component is ignored.
 */
export const PLAUSIBLE_EUR_PER_YEAR = { min: 1_000, max: 5_000_000 } as const;

export interface SalaryEur {
  salaryMinEur: number | null;
  salaryMaxEur: number | null;
}

const NO_SALARY: SalaryEur = { salaryMinEur: null, salaryMaxEur: null };

function yearlyEur(value: number | null | undefined, perYear: number, currency: string): number | null {
  if (value === null || value === undefined || !Number.isFinite(value) || value <= 0) return null;
  const eur = toEur(value * perYear, currency);
  if (eur === null) return null;
  if (eur < PLAUSIBLE_EUR_PER_YEAR.min || eur > PLAUSIBLE_EUR_PER_YEAR.max) return null;
  return eur;
}

/**
 * The widest yearly euro range across the `Salary` components (a job with a US and a UK band gets
 * the lowest minimum and the highest maximum). A side that isn't published stays null.
 */
export function normaliseSalary(
  components: readonly AshbyCompensationComponent[] | null | undefined,
): SalaryEur {
  if (!components) return NO_SALARY;

  let min: number | null = null;
  let max: number | null = null;
  for (const c of components) {
    if (c.compensationType !== "Salary" || !c.currencyCode || !c.interval) continue;
    const perYear = PERIODS_PER_YEAR[c.interval];
    if (perYear === undefined) continue;

    let lo = yearlyEur(c.minValue, perYear, c.currencyCode);
    let hi = yearlyEur(c.maxValue, perYear, c.currencyCode);
    if (lo !== null && hi !== null && lo > hi) [lo, hi] = [hi, lo];
    if (lo !== null) min = min === null ? lo : Math.min(min, lo);
    if (hi !== null) max = max === null ? hi : Math.max(max, hi);
  }

  return {
    salaryMinEur: min === null ? null : Math.round(min),
    salaryMaxEur: max === null ? null : Math.round(max),
  };
}
