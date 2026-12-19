// The address of a search: `/search?q=<query>&f=<filters>[&sort=newest]`. PR 7; handoff section 4,
// "The address". PR 7f adds `sort` (PRD 008): absent means Most relevant, so older links still read.
//
// The address is the only place a search's state lives: a results page loaded from it, with or
// without JavaScript, runs the same search. So the format is fixed and written by hand:
//
//   f = key:value[,value] pairs joined by ";", keys in this order:
//       wp workplace · wpu (1 = include unknown workplace) · c countries · reg regions ·
//       pay salary floor in whole euros · payu (1 = include no-salary jobs) · fn functions ·
//       sen seniority · days posted within · emp employment types · co company slugs
//
// `URLSearchParams` would percent-encode ":", ";" and ",", which are legal in a query string, so the
// filter part is written by hand and only `q` goes through form encoding (handoff 0, item 5). Values
// are put in their closed list's order, so one search has one address.
//
// Validation is not done here. A value this file does not know is passed through as it is, and the
// search drops it and reports it (`filtersDropped`, state 13); a key it does not know is ignored.
// The one exception is a number that is not a whole number (`pay:abc`): it goes to the search as the
// string it is, which the search answers with `invalid_input` (state 14).
//
// Pure, no server imports: the chips and the search box (client components) build addresses too.

import { COUNTRY_NAMES, EMPLOYMENT_TYPES, FUNCTIONS, REGIONS, SENIORITIES, WORKPLACES } from "./labels";
import type { SortOrder } from "./order";

export interface AddressFilters {
  workplace: string[];
  includeUnknownWorkplace: boolean;
  countries: string[];
  regions: string[];
  /** Whole euros a year; a string when the address held something that is not a whole number. */
  salaryMinEur: number | string | null;
  includeNoSalary: boolean;
  functions: string[];
  seniority: string[];
  postedWithinDays: number | string | null;
  employmentTypes: string[];
  companies: string[];
}

export interface Address {
  /** Trimmed, whitespace collapsed; "" when the address has none. */
  q: string;
  filters: AddressFilters;
  /** The order the cards are shown in; the search itself is the same either way. */
  sort: SortOrder;
}

export const EMPTY_FILTERS: AddressFilters = Object.freeze({
  workplace: [],
  includeUnknownWorkplace: false,
  countries: [],
  regions: [],
  salaryMinEur: null,
  includeNoSalary: false,
  functions: [],
  seniority: [],
  postedWithinDays: null,
  employmentTypes: [],
  companies: [],
}) as AddressFilters;

type ListField = "workplace" | "countries" | "regions" | "functions" | "seniority" | "employmentTypes" | "companies";
type NumberField = "salaryMinEur" | "postedWithinDays";
type FlagField = "includeUnknownWorkplace" | "includeNoSalary";

/** The fixed key order of `f`, and what each key holds. */
export const ADDRESS_KEYS: readonly (
  | { key: string; field: ListField; kind: "list" }
  | { key: string; field: NumberField; kind: "number" }
  | { key: string; field: FlagField; kind: "flag" }
)[] = [
  { key: "wp", field: "workplace", kind: "list" },
  { key: "wpu", field: "includeUnknownWorkplace", kind: "flag" },
  { key: "c", field: "countries", kind: "list" },
  { key: "reg", field: "regions", kind: "list" },
  { key: "pay", field: "salaryMinEur", kind: "number" },
  { key: "payu", field: "includeNoSalary", kind: "flag" },
  { key: "fn", field: "functions", kind: "list" },
  { key: "sen", field: "seniority", kind: "list" },
  { key: "days", field: "postedWithinDays", kind: "number" },
  { key: "emp", field: "employmentTypes", kind: "list" },
  { key: "co", field: "companies", kind: "list" },
];

const ORDER: Partial<Record<ListField, readonly string[]>> = {
  workplace: WORKPLACES,
  countries: Object.keys(COUNTRY_NAMES).sort(),
  regions: REGIONS,
  functions: FUNCTIONS,
  seniority: SENIORITIES,
  employmentTypes: EMPLOYMENT_TYPES,
};

/** De-duplicated; known values in their closed list's order, then unknown ones as they came. */
export function canonicalList(field: ListField, values: readonly string[]): string[] {
  const unique = [...new Set(values)];
  const order = ORDER[field];
  if (!order) return unique;
  const known = unique.filter((v) => order.includes(v)).sort((a, b) => order.indexOf(a) - order.indexOf(b));
  return [...known, ...unique.filter((v) => !order.includes(v))];
}

export function normaliseQueryText(text: string): string {
  return text.replace(/\s+/g, " ").trim();
}

function first(value: string | string[] | undefined): string | undefined {
  return Array.isArray(value) ? value[0] : value;
}

function parseNumber(raw: string): number | string {
  return /^\d{1,9}$/.test(raw) ? Number(raw) : raw;
}

/** Reads `f` (already URL-decoded, as Next passes it). Unknown keys are ignored. */
export function parseFilters(f: string | undefined): AddressFilters {
  const out: AddressFilters = { ...EMPTY_FILTERS, workplace: [], countries: [], regions: [], functions: [], seniority: [], employmentTypes: [], companies: [] };
  if (!f) return out;
  for (const pair of f.split(";")) {
    const colon = pair.indexOf(":");
    if (colon <= 0) continue;
    const key = pair.slice(0, colon).trim();
    const raw = pair.slice(colon + 1);
    const spec = ADDRESS_KEYS.find((k) => k.key === key);
    if (!spec) continue;
    const values = raw
      .split(",")
      .map((v) => v.trim())
      .filter((v) => v !== "");
    if (values.length === 0) continue;
    if (spec.kind === "list") out[spec.field] = canonicalList(spec.field, [...out[spec.field], ...values]);
    else if (spec.kind === "number") out[spec.field] = parseNumber(values[0]!);
    else out[spec.field] = values[0] === "1";
  }
  return out;
}

export function parseAddress(params: Readonly<Record<string, string | string[] | undefined>>): Address {
  return { q: normaliseQueryText(first(params.q) ?? ""), filters: parseFilters(first(params.f)), sort: parseSort(first(params.sort)) };
}

/** Only `newest` is a sort; anything else, or nothing, is Most relevant. */
export function parseSort(raw: string | undefined): SortOrder {
  return raw === "newest" ? "newest" : "relevant";
}

// Characters that would end a value or the parameter, or be read as a space; nothing else is touched,
// so the address stays readable.
const encodeValue = (v: string) => v.replace(/[%&#+\s;,:=?]/g, (c) => encodeURIComponent(c));

/** `f`'s value for these filters, or "" when no filter is on. */
export function formatFilters(filters: AddressFilters): string {
  const pairs: string[] = [];
  for (const spec of ADDRESS_KEYS) {
    if (spec.kind === "list") {
      const values = canonicalList(spec.field, filters[spec.field]);
      if (values.length > 0) pairs.push(`${spec.key}:${values.map(encodeValue).join(",")}`);
    } else if (spec.kind === "number") {
      const value = filters[spec.field];
      if (value !== null && value !== "") pairs.push(`${spec.key}:${encodeValue(String(value))}`);
    } else if (filters[spec.field]) {
      pairs.push(`${spec.key}:1`);
    }
  }
  return pairs.join(";");
}

/**
 * The address of a search. `q` is form-encoded (`+` for a space); `f` is written by hand.
 *
 * From PR 9 (design 10 handoff, section 4) an address without `f` means "read the sentence with the
 * model". So a change made by hand, once sentences are read, keeps `f` even when no filter is on
 * (`byHand`: `f=`): without it, switching the last chip off would read the sentence again and switch
 * it back on. PR 7's rule (no `f` when no filter is on) holds where no sentence is read.
 */
export function searchHref(q: string, filters: AddressFilters = EMPTY_FILTERS, opts: { byHand?: boolean; sort?: SortOrder } = {}): string {
  const query = new URLSearchParams({ q: normaliseQueryText(q) }).toString();
  const f = formatFilters(filters);
  return `/search?${query}${f || opts.byHand ? `&f=${f}` : ""}${opts.sort === "newest" ? "&sort=newest" : ""}`;
}

/** A sentence to read: the address with `q` alone, and the sort (design 10 handoff, section 4). */
export function readingHref(q: string, sort: SortOrder = "relevant"): string {
  return searchHref(q, EMPTY_FILTERS, { sort });
}

/**
 * The same address with another sort. searchHref writes `sort` last and alone, so swapping it as text
 * keeps `f` byte for byte (re-reading it through URLSearchParams would percent-encode its : ; ,).
 */
export function withSort(href: string, sort: SortOrder): string {
  const bare = href.replace(/&sort=[^&#]*/g, "");
  return sort === "newest" ? `${bare}&sort=newest` : bare;
}

/** True when the address carries `f`, even empty: the filters were set by hand. */
export function hasFilterParam(params: Readonly<Record<string, string | string[] | undefined>>): boolean {
  return params.f !== undefined;
}

/**
 * The request's filters. A number the address could not read goes as the string it is, so the
 * search, not this page, decides it is invalid (the type says number because the wire format does).
 */
export function requestFilters(f: AddressFilters) {
  return {
    workplace: f.workplace,
    includeUnknownWorkplace: f.includeUnknownWorkplace,
    countries: f.countries,
    regions: f.regions,
    functions: f.functions,
    seniority: f.seniority,
    employmentTypes: f.employmentTypes,
    companies: f.companies,
    salaryMinEur: f.salaryMinEur as number | null,
    includeNoSalary: f.includeNoSalary,
    postedWithinDays: f.postedWithinDays as number | null,
  };
}
