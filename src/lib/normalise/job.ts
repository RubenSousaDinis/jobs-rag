// One Ashby job → the row PR 3 inserts into `jobs`, plus what the row doesn't store. PR 2a;
// lesson 01.
//
// Pure: no clock, no network, no database. The same job always gives the same row and the same
// hashes, which is what lets the crawl skip unchanged jobs.

import type { AshbyJob } from "../ashby/schema";
import type { jobs } from "../db/schema";
import { normaliseFunction } from "./function";
import { companyNameFromJobUrl, dedupeKey, sha256Of } from "./identity";
import { detectLang } from "./lang";
import { normaliseLocation } from "./location";
import { normaliseSalary } from "./salary";
import { normaliseSeniority } from "./seniority";
import { normaliseWorkplace } from "./workplace";

/**
 * A `jobs` insert with every column the normaliser owns. `first_seen_at` and `last_seen_at` are
 * the crawl's (database defaults), so they are left out.
 */
export type JobRow = Required<Omit<typeof jobs.$inferInsert, "firstSeenAt" | "lastSeenAt">>;

export interface NormalisedJob {
  row: JobRow;
  /** For `companies.name`: the API has no company name field. */
  companyName: string | null;
  /** Unlisted jobs are never indexed (spec §5.3); the crawl filters on this. */
  isListed: boolean;
  /** Not stored on `jobs`: the text lives once, in `chunks` (spec §4). Chunking (PR 4) reads it. */
  descriptionHtml: string;
  descriptionPlain: string;
}

function parseDate(value: string | null | undefined): Date | null {
  if (!value) return null;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
}

function emptyToNull(value: string | null | undefined): string | null {
  const trimmed = value?.trim();
  return trimmed ? trimmed : null;
}

export function normaliseJob(job: AshbyJob, companySlug: string): NormalisedJob {
  const descriptionHtml = job.descriptionHtml ?? "";
  const descriptionPlain = job.descriptionPlain ?? "";
  const secondary = (job.secondaryLocations ?? []).map((s) => ({
    location: s.location,
    addressCountry: s.address?.postalAddress?.addressCountry ?? null,
  }));

  const { countries, regions } = normaliseLocation({
    location: job.location,
    addressCountry: job.address?.postalAddress?.addressCountry ?? null,
    secondary,
  });
  const { salaryMinEur, salaryMaxEur } = normaliseSalary(job.compensation?.summaryComponents);
  const department = emptyToNull(job.department);
  const team = emptyToNull(job.team);

  // Everything except the hashes, in a fixed order, so `contentHash` can cover it.
  const fields = {
    id: job.id,
    companySlug,
    title: job.title.trim(),
    department,
    team,
    function: normaliseFunction({ title: job.title, department, team }),
    seniority: normaliseSeniority(job.title),
    employmentType: emptyToNull(job.employmentType),
    location: job.location.trim(),
    countries,
    regions,
    workplace: normaliseWorkplace({
      workplaceType: job.workplaceType,
      isRemote: job.isRemote,
      locations: [job.location, ...secondary.map((s) => s.location)],
    }),
    salaryMinEur,
    salaryMaxEur,
    compSummary: emptyToNull(job.compensation?.compensationTierSummary),
    publishedAt: parseDate(job.publishedAt),
    jobUrl: job.jobUrl,
    applyUrl: job.applyUrl,
    lang: detectLang(`${job.title}\n${descriptionPlain}`),
  };

  // spec §4: title + description + the metadata above. Derived columns are included on purpose:
  // when a normalisation rule changes, the hash changes and the crawl rewrites the row.
  const contentHash = sha256Of([
    fields.title,
    descriptionHtml,
    ...Object.entries(fields).map(([key, value]) => [key, value instanceof Date ? value.toISOString() : value]),
  ]);

  return {
    row: { ...fields, contentHash, dedupeKey: dedupeKey(companySlug, job.title, descriptionPlain) },
    companyName: companyNameFromJobUrl(job.jobUrl),
    isListed: job.isListed,
    descriptionHtml,
    descriptionPlain,
  };
}
