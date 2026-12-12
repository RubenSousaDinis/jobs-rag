// The shape of Ashby's public job-board response, as zod schemas. PR 2a; lesson 01.
//
// GET https://api.ashbyhq.com/posting-api/job-board/{slug}?includeCompensation=true (spec §5.2).
// Only the fields this app uses are declared; zod strips the rest. This file is a contract: the
// synthetic fixture corpus (`fixtures/corpus/`, PR 2b) must parse with `ashbyBoardSchema`.
//
// Validation is two-level on purpose. The top level (`jobs` is an array, `apiVersion` is there)
// decides whether the board is usable at all. Each job is then checked on its own, so one odd job
// is dropped and counted instead of costing the whole board (spec §5.2).

import { z } from "zod";

const postalAddressSchema = z.object({
  addressCountry: z.string().nullish(),
  addressRegion: z.string().nullish(),
  addressLocality: z.string().nullish(),
});

const addressSchema = z.object({ postalAddress: postalAddressSchema.nullish() });

export const ashbySecondaryLocationSchema = z.object({
  location: z.string(),
  address: addressSchema.nullish(),
});

export const ashbyCompensationComponentSchema = z.object({
  // "Salary", "Bonus", "EquityPercentage", "Commission", ... Only "Salary" becomes a number here.
  compensationType: z.string(),
  // "1 YEAR", "1 MONTH", "1 WEEK", "1 HOUR", "1 TIME", "NONE".
  interval: z.string().nullish(),
  currencyCode: z.string().nullish(),
  minValue: z.number().nullish(),
  maxValue: z.number().nullish(),
});

export const ashbyCompensationSchema = z.object({
  compensationTierSummary: z.string().nullish(),
  summaryComponents: z.array(ashbyCompensationComponentSchema).nullish(),
});

export const ashbyJobSchema = z.object({
  // The primary key of `jobs` is a uuid column, so a non-uuid id can't be stored: drop the job.
  id: z.guid(),
  title: z.string().min(1),
  department: z.string().nullish(),
  team: z.string().nullish(),
  employmentType: z.string().nullish(),
  location: z.string(),
  secondaryLocations: z.array(ashbySecondaryLocationSchema).nullish(),
  address: addressSchema.nullish(),
  isRemote: z.boolean().nullish(),
  // "Remote", "Hybrid", "OnSite", or absent.
  workplaceType: z.string().nullish(),
  publishedAt: z.string().nullish(),
  isListed: z.boolean(),
  jobUrl: z.string().min(1),
  applyUrl: z.string().min(1),
  descriptionHtml: z.string().nullish(),
  descriptionPlain: z.string().nullish(),
  compensation: ashbyCompensationSchema.nullish(),
});

/** The full board, every job validated. What a synthetic corpus file must satisfy. */
export const ashbyBoardSchema = z.object({
  apiVersion: z.string(),
  jobs: z.array(ashbyJobSchema),
});

/** Only the top level: decides whether the board is usable before each job is checked. */
const boardEnvelopeSchema = z.object({
  apiVersion: z.string(),
  jobs: z.array(z.unknown()),
});

export type AshbyJob = z.infer<typeof ashbyJobSchema>;
export type AshbyBoard = z.infer<typeof ashbyBoardSchema>;
export type AshbyCompensationComponent = z.infer<typeof ashbyCompensationComponentSchema>;
export type AshbySecondaryLocation = z.infer<typeof ashbySecondaryLocationSchema>;

/** A job that failed validation: where it was and why, never its content. */
export interface DroppedJob {
  index: number;
  id: string | null;
  issues: string[];
}

export type ParsedBoard =
  | { ok: true; apiVersion: string; jobs: AshbyJob[]; dropped: DroppedJob[] }
  | { ok: false; error: string };

const MAX_ISSUES_PER_JOB = 5;

function describeIssues(error: z.ZodError): string[] {
  return error.issues
    .slice(0, MAX_ISSUES_PER_JOB)
    .map((issue) => `${issue.path.join(".") || "(root)"}: ${issue.message}`);
}

/**
 * Validates a decoded response body. Never throws: an unusable top level is `{ ok: false }`, and a
 * bad job is moved to `dropped` while the rest of the board survives.
 */
export function parseBoard(body: unknown): ParsedBoard {
  const envelope = boardEnvelopeSchema.safeParse(body);
  if (!envelope.success) {
    return { ok: false, error: `invalid board: ${describeIssues(envelope.error).join("; ")}` };
  }

  const jobs: AshbyJob[] = [];
  const dropped: DroppedJob[] = [];
  envelope.data.jobs.forEach((raw, index) => {
    const parsed = ashbyJobSchema.safeParse(raw);
    if (parsed.success) {
      jobs.push(parsed.data);
      return;
    }
    const rawId = typeof raw === "object" && raw !== null ? (raw as { id?: unknown }).id : undefined;
    dropped.push({
      index,
      id: typeof rawId === "string" ? rawId : null,
      issues: describeIssues(parsed.error),
    });
  });

  return { ok: true, apiVersion: envelope.data.apiVersion, jobs, dropped };
}
