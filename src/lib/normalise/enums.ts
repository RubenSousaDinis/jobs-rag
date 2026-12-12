// The closed value sets the normalisers produce and the search filters accept. PR 2a; lesson 01.
//
// One list per filter, exported as `const` arrays so the query-to-filters schema (PR 9, spec §8)
// reuses them instead of retyping them. If a list changes here, the filter schema changes with it.

export const SENIORITIES = [
  "intern",
  "junior",
  "mid",
  "senior",
  "staff",
  "principal",
  "lead",
  "manager",
  "director",
  "executive",
] as const;
export type Seniority = (typeof SENIORITIES)[number];

// spec §5.4: 14 categories. `data` is spec's "data/ML" (analytics, data engineering, ML, research
// scientists). `other` is the honest answer when no rule matches.
export const FUNCTIONS = [
  "engineering",
  "data",
  "product",
  "design",
  "sales",
  "marketing",
  "customer",
  "operations",
  "finance",
  "people",
  "legal",
  "healthcare",
  "retail",
  "other",
] as const;
export type JobFunction = (typeof FUNCTIONS)[number];

export const REGIONS = ["EU", "Europe", "EMEA", "UK", "US", "Americas", "APAC", "Worldwide"] as const;
export type Region = (typeof REGIONS)[number];

// The `jobs.workplace` check constraint holds the same three values (src/lib/db/schema.ts).
export const WORKPLACES = ["remote", "hybrid", "onsite"] as const;
export type Workplace = (typeof WORKPLACES)[number];

// Ashby's own `employmentType` values, stored as published.
export const EMPLOYMENT_TYPES = ["FullTime", "PartTime", "Contract", "Intern", "Temporary"] as const;
export type EmploymentType = (typeof EMPLOYMENT_TYPES)[number];
