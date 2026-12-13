// The words the search screens use for filter values. PR 7; handoff 3.2.
//
// Pure and free of server imports: the chips and the filter editor are client components, so this
// file ends up in the browser bundle. It must never import from src/lib/rag/search.ts, the database
// client or the search client.

import { COUNTRY_NAMES } from "../normalise/countries";
import { EMPLOYMENT_TYPES, FUNCTIONS, REGIONS, SENIORITIES, WORKPLACES } from "../normalise/enums";

export const WORKPLACE_LABELS: Readonly<Record<(typeof WORKPLACES)[number], string>> = {
  remote: "Remote",
  hybrid: "Hybrid",
  onsite: "On-site",
};

export const EMPLOYMENT_LABELS: Readonly<Record<(typeof EMPLOYMENT_TYPES)[number], string>> = {
  FullTime: "Full-time",
  PartTime: "Part-time",
  Contract: "Contract",
  Intern: "Internship",
  Temporary: "Temporary",
};

const capitalise = (s: string) => (s ? s[0]!.toUpperCase() + s.slice(1) : s);

export function functionLabel(value: string): string {
  return value === "data" ? "Data and ML" : capitalise(value);
}

export function seniorityLabel(value: string): string {
  return capitalise(value);
}

/** `€100k+`; a floor that is not a round thousand prints in full: `€99,500+`. */
export function salaryLabel(eur: number): string {
  return eur % 1000 === 0 ? `€${(eur / 1000).toLocaleString("en")}k+` : `€${eur.toLocaleString("en")}+`;
}

export function postedLabel(days: number): string {
  return `Last ${days.toLocaleString("en")} days`;
}

/** The posted-within choices of the editor (handoff 3.3). */
export const POSTED_CHOICES = [7, 30, 90] as const;

export const COUNTRY_CODES_BY_NAME: readonly string[] = Object.keys(COUNTRY_NAMES).sort((a, b) =>
  COUNTRY_NAMES[a]!.localeCompare(COUNTRY_NAMES[b]!, "en"),
);

export { COUNTRY_NAMES, EMPLOYMENT_TYPES, FUNCTIONS, REGIONS, SENIORITIES, WORKPLACES };
