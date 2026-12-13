// One chip per filter value, in the order of handoff 3.2: workplace, country, region, salary,
// function, seniority, posted, employment type, company. PR 7.
//
// A chip is identified by its address key and value (`wp:remote`, `pay:100000`), so an off chip
// (client state) can be matched against the filters the next search ran with.

import { canonicalList, type AddressFilters } from "./address";
import {
  COUNTRY_NAMES,
  EMPLOYMENT_LABELS,
  WORKPLACE_LABELS,
  functionLabel,
  postedLabel,
  salaryLabel,
  seniorityLabel,
} from "./labels";

export type ChipField = "workplace" | "countries" | "regions" | "salaryMinEur" | "functions" | "seniority" | "postedWithinDays" | "employmentTypes" | "companies";

export interface Chip {
  id: string;
  field: ChipField;
  value: string | number;
  label: string;
  /** "Workplace: Remote": the chip's accessible name. */
  ariaLabel: string;
}

const LIST_CHIPS: readonly { field: Exclude<ChipField, "salaryMinEur" | "postedWithinDays">; key: string; prefix: string; label: (v: string) => string }[] = [
  { field: "workplace", key: "wp", prefix: "Workplace", label: (v) => WORKPLACE_LABELS[v as keyof typeof WORKPLACE_LABELS] ?? v },
  { field: "countries", key: "c", prefix: "Country", label: (v) => COUNTRY_NAMES[v] ?? v },
  { field: "regions", key: "reg", prefix: "Region", label: (v) => v },
];
const LATER_CHIPS: typeof LIST_CHIPS = [
  { field: "functions", key: "fn", prefix: "Function", label: functionLabel },
  { field: "seniority", key: "sen", prefix: "Seniority", label: seniorityLabel },
];
const LAST_CHIPS: typeof LIST_CHIPS = [
  { field: "employmentTypes", key: "emp", prefix: "Employment type", label: (v) => EMPLOYMENT_LABELS[v as keyof typeof EMPLOYMENT_LABELS] ?? v },
  // M10: the search has no company name for a slug, so the chip shows the slug.
  { field: "companies", key: "co", prefix: "Company", label: (v) => v },
];

function listChips(filters: AddressFilters, specs: typeof LIST_CHIPS): Chip[] {
  return specs.flatMap((s) =>
    canonicalList(s.field, filters[s.field]).map((v) => {
      const label = s.label(v);
      return { id: `${s.key}:${v}`, field: s.field, value: v, label, ariaLabel: `${s.prefix}: ${label}` };
    }),
  );
}

export function chipsOf(filters: AddressFilters): Chip[] {
  const out = listChips(filters, LIST_CHIPS);
  if (typeof filters.salaryMinEur === "number") {
    const label = salaryLabel(filters.salaryMinEur);
    out.push({ id: `pay:${filters.salaryMinEur}`, field: "salaryMinEur", value: filters.salaryMinEur, label, ariaLabel: `Salary: ${label}` });
  }
  out.push(...listChips(filters, LATER_CHIPS));
  if (typeof filters.postedWithinDays === "number") {
    const label = postedLabel(filters.postedWithinDays);
    out.push({ id: `days:${filters.postedWithinDays}`, field: "postedWithinDays", value: filters.postedWithinDays, label, ariaLabel: `Posted: ${label}` });
  }
  out.push(...listChips(filters, LAST_CHIPS));
  return out;
}

export function withoutChip(filters: AddressFilters, chip: Pick<Chip, "field" | "value">): AddressFilters {
  if (chip.field === "salaryMinEur") return { ...filters, salaryMinEur: null };
  if (chip.field === "postedWithinDays") return { ...filters, postedWithinDays: null };
  return { ...filters, [chip.field]: filters[chip.field].filter((v) => v !== chip.value) };
}

export function withChip(filters: AddressFilters, chip: Pick<Chip, "field" | "value">): AddressFilters {
  if (chip.field === "salaryMinEur" || chip.field === "postedWithinDays") return { ...filters, [chip.field]: chip.value };
  const field = chip.field;
  return { ...filters, [field]: canonicalList(field, [...filters[field], String(chip.value)]) };
}

export function hasChip(filters: AddressFilters, chip: Pick<Chip, "field" | "value">): boolean {
  if (chip.field === "salaryMinEur" || chip.field === "postedWithinDays") return filters[chip.field] === chip.value;
  return filters[chip.field].includes(String(chip.value));
}

/** No chip at all: every filter off. The two "include" toggles stay as they are. */
export function withoutAllChips(filters: AddressFilters): AddressFilters {
  return {
    ...filters,
    workplace: [],
    countries: [],
    regions: [],
    salaryMinEur: null,
    functions: [],
    seniority: [],
    postedWithinDays: null,
    employmentTypes: [],
    companies: [],
  };
}

/**
 * The chip row: the chips that are on, and the off chips the visitor switched off, each in its own
 * place (the canonical order), so switching one back shows what it removed.
 */
export function chipRow(on: AddressFilters, off: readonly Chip[]): (Chip & { on: boolean })[] {
  const onChips = chipsOf(on);
  const ids = new Set(onChips.map((c) => c.id));
  // A single-valued filter (salary, posted) shows one chip: a new value replaces the old off one.
  const offChips = off.filter((c) => !ids.has(c.id) && !((c.field === "salaryMinEur" || c.field === "postedWithinDays") && on[c.field] !== null));
  let merged = on;
  for (const c of offChips) merged = withChip(merged, c);
  return chipsOf(merged).map((c) => ({ ...c, on: ids.has(c.id) }));
}
