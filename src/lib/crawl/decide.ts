// What the crawl does with one board's response, decided before any write. PR 3; lesson 01;
// spec §5.3 (diffing), §5.5 (failures and deletes).
//
// Pure: the inputs are the stored state and the response, the output is a plan. The database code
// in store.ts only carries plans out, so every rule below is tested without Postgres.

import type { FetchBoardResult } from "../ashby/client";
import type { PageStatus } from "../ashby/hosted-page";
import type { NormalisedJob } from "../normalise/job";
import { diff, planJob, type ExistingChunk, type JobPlan, type PlannedChunk } from "../rag/plan";
import type { JobFacts, Workplace } from "../rag/facts";

/** spec §5.5: a board is `dead` on the third consecutive run that answers `404`, never the first. */
export const DEAD_AFTER_404S = 3;

/** spec §5.5: a run that would delete more than this share of all jobs deletes nothing. */
export const MAX_DELETE_SHARE = 0.2;

/** spec §5.5: this many boards skipped in a row (fetch errors) aborts the run. */
export const MAX_CONSECUTIVE_SKIPS = 10;

export type CompanyStatus = "live" | "dead" | "blocked";

export interface CompanyState {
  slug: string;
  status: CompanyStatus;
  name: string | null;
  etag: string | null;
  consecutiveFailures: number;
  /** Runs whose believed page check was 404 since the page's last 200 (`decidePages`). */
  page404Streak: number;
}

/** What one fetch result does to the company row, before looking at any job. */
export type BoardOutcome =
  | { kind: "not_modified"; etag: string | null }
  | { kind: "ok"; etag: string | null }
  | { kind: "not_found"; consecutiveFailures: number; markDead: boolean; deleteAllJobs: boolean }
  | { kind: "error"; error: string };

export function decideOutcome(company: CompanyState, result: FetchBoardResult): BoardOutcome {
  switch (result.status) {
    case "not_modified":
      return { kind: "not_modified", etag: result.etag };
    case "ok":
      return { kind: "ok", etag: result.etag };
    case "not_found": {
      const consecutiveFailures = company.consecutiveFailures + 1;
      const dead = consecutiveFailures >= DEAD_AFTER_404S;
      return { kind: "not_found", consecutiveFailures, markDead: dead, deleteAllJobs: dead };
    }
    case "error":
      return { kind: "error", error: result.error ?? "unknown error" };
  }
}

export interface StoredJob {
  id: string;
  contentHash: string;
}

export interface JobsDiff {
  /** Listed jobs with an id the database doesn't have. */
  inserts: NormalisedJob[];
  /** Listed jobs whose content hash changed (or all known jobs, when `replanAll`). */
  changed: NormalisedJob[];
  /** Ids of listed jobs with the same content hash: only `last_seen_at` moves. */
  unchanged: string[];
  /** Stored ids that are not among the listed jobs: gone, or now unlisted (spec §5.3). */
  deletes: string[];
}

/**
 * The listed jobs of a `200` against the board's stored jobs.
 *
 * Unlisted jobs (`isListed: false`) are dropped first, so a stored job that becomes unlisted is
 * deleted exactly like one that disappeared: the employer chose direct-link only.
 * `replanAll` (the company's display name changed, so every chunk heading did) routes known jobs
 * through `changed` even when their hash is the same.
 */
export function diffJobs(jobs: readonly NormalisedJob[], stored: readonly StoredJob[], replanAll = false): JobsDiff {
  const storedHash = new Map(stored.map((s) => [s.id, s.contentHash]));
  const seen = new Set<string>();
  const out: JobsDiff = { inserts: [], changed: [], unchanged: [], deletes: [] };
  for (const job of jobs) {
    if (!job.isListed) continue;
    // A board listing the same id twice is a board bug; the first copy wins.
    if (seen.has(job.row.id)) continue;
    seen.add(job.row.id);
    const hash = storedHash.get(job.row.id);
    if (hash === undefined) out.inserts.push(job);
    else if (hash !== job.row.contentHash || replanAll) out.changed.push(job);
    else out.unchanged.push(job.row.id);
  }
  for (const s of stored) if (!seen.has(s.id)) out.deletes.push(s.id);
  return out;
}

/** The facts chunk's input (PR 4a's JobFacts) from a normalised row and the board's name. */
export function jobFacts(job: NormalisedJob, company: string): JobFacts {
  const { row } = job;
  return {
    company,
    title: row.title,
    location: row.location,
    workplace: (row.workplace as Workplace | null) ?? null,
    salaryMinEur: row.salaryMinEur,
    salaryMaxEur: row.salaryMaxEur,
    compSummary: row.compSummary,
    employmentType: row.employmentType,
  };
}

/** A job's chunks as they should be now: the facts chunk, then the description's (PR 4a). */
export function planJobChunks(job: NormalisedJob, company: string): PlannedChunk[] {
  return planJob({ jobId: job.row.id, facts: jobFacts(job, company), descriptionHtml: job.descriptionHtml });
}

export interface BoardChunkPlan {
  /** Per new or changed job: what to insert, move and delete in `chunks`. */
  jobs: { job: NormalisedJob; plan: JobPlan }[];
  /**
   * Chunks to send to the embedder, one per distinct hash: two new copies of the same ad on one
   * board share their description chunks, and are embedded once.
   */
  toEmbed: PlannedChunk[];
  /** Inserted chunks that copy a vector already stored for the same (hash, model) (spec §6). */
  reused: number;
  chunksToInsert: number;
  chunksToDelete: number;
}

/**
 * Chunk plans for the board's new and changed jobs, from their `planJobChunks` output.
 *
 * `existing` holds each changed job's current chunk rows. `embedded` holds the hashes that already
 * have a vector for `model` anywhere in `chunks`: those inserts copy it instead of being embedded.
 */
export function planBoardChunks(
  planned: readonly { job: NormalisedJob; chunks: PlannedChunk[] }[],
  existing: ReadonlyMap<string, ExistingChunk[]>,
  model: string,
  embedded: ReadonlySet<string>,
): BoardChunkPlan {
  const out: BoardChunkPlan = { jobs: [], toEmbed: [], reused: 0, chunksToInsert: 0, chunksToDelete: 0 };
  const queued = new Set<string>();
  for (const { job, chunks } of planned) {
    const plan = diff(chunks, existing.get(job.row.id) ?? [], model, embedded);
    out.jobs.push({ job, plan });
    out.chunksToInsert += plan.toInsert.length;
    out.chunksToDelete += plan.toDelete.length;
    out.reused += plan.toInsert.length - plan.toEmbed.length;
    for (const chunk of plan.toEmbed) {
      if (queued.has(chunk.hash)) continue;
      queued.add(chunk.hash);
      out.toEmbed.push(chunk);
    }
  }
  return out;
}

/** The company row's new values after a board's fetch. */
export interface CompanyWrite {
  name: string | null;
  etag: string | null;
  status: CompanyStatus;
  consecutiveFailures: number;
  /** Sets `last_ok_at`: the board answered, with or without changes. */
  ok: boolean;
}

/**
 * The company row after a fetch.
 *
 * `deferEtag`: a `200` whose board has jobs to delete keeps the *old* ETag until the deletions are
 * applied. Otherwise a run whose deletions are held back (the 20% guard, a crash) would store the
 * new ETag, the next run would get a `304`, and those deletions would never be seen again.
 * The run stores the new ETag together with the deletions (store.ts `applyDeletions`).
 *
 * A `304` also resets the 404 streak and revives a `dead` board: it proves the board exists.
 * An `error` changes nothing but the crawl time: a 5xx says nothing about whether the board exists.
 */
export function nextCompanyState(
  company: CompanyState,
  outcome: BoardOutcome,
  opts: { name?: string | null; deferEtag?: boolean } = {},
): CompanyWrite {
  const keep = { name: company.name, etag: company.etag, status: company.status, consecutiveFailures: company.consecutiveFailures };
  switch (outcome.kind) {
    case "not_modified":
      return { ...keep, etag: outcome.etag ?? company.etag, status: "live", consecutiveFailures: 0, ok: true };
    case "ok":
      return {
        name: opts.name ?? company.name,
        etag: opts.deferEtag ? company.etag : outcome.etag,
        status: "live",
        consecutiveFailures: 0,
        ok: true,
      };
    case "not_found":
      return {
        ...keep,
        status: outcome.markDead ? "dead" : company.status,
        consecutiveFailures: outcome.consecutiveFailures,
        ok: false,
      };
    case "error":
      return { ...keep, ok: false };
  }
}

export interface GuardResult {
  ok: boolean;
  share: number;
}

/**
 * spec §5.5: evaluated once, on the whole run's deletions, before any delete is applied.
 * `totalJobs` is the job count when the run started. More than MAX_DELETE_SHARE trips it.
 */
export function deletionGuard(toDelete: number, totalJobs: number, maxShare: number = MAX_DELETE_SHARE): GuardResult {
  if (toDelete === 0) return { ok: true, share: 0 };
  // Deletions can only target stored jobs, so totalJobs = 0 with deletions is a bug: refuse.
  if (totalJobs <= 0) return { ok: false, share: Number.POSITIVE_INFINITY };
  const share = toDelete / totalJobs;
  return { ok: share <= maxShare, share };
}

// ---------------------------------------------------------------------------------------------
// Boards with no hosted page (PR 11f, spec §5.5). Decided once per run, on every board's check.
// ---------------------------------------------------------------------------------------------

/**
 * A board's jobs are removed on the second 404 with no 200 in between. It counts runs, not days:
 * unknown and disbelieved answers in between don't reset it, and the rerun after a killed run counts.
 */
export const REMOVE_AFTER_PAGE_404S = 2;

/**
 * 404s that would hold back more than this share of the boards that answered (200 or 404), or of
 * those boards' stored jobs, are not believed. Measured 2026-12-24 (scripts/measure-hosted-pages.ts): 1.33% of the jobs and 1.53%
 * of the boards, so the first run fits more than three times over. The share of boards is the only
 * signal while the corpus is empty.
 */
export const MAX_PAGE_404_SHARE = 0.05;

/**
 * A run of this many boards or fewer (`--boards acme`) says nothing about Ashby's routing: one 404
 * is most of it. It skips the share of boards, and its jobs are compared with the whole corpus.
 */
export const SMALL_RUN_BOARDS = 10;

export interface BoardPage {
  slug: string;
  /** The stored `page_404_streak`. */
  streak: number;
  page: PageStatus;
  storedJobs: number;
}

/**
 * - `fetch`: ask the API, as every crawl did before the checks existed.
 * - `keep`: first 404. No API request this run, and the stored jobs stay as they are.
 * - `remove`: second 404. Delete the stored jobs and clear the ETag. No API request.
 * - `out`: 404 at its last clear answer with nothing stored, because an earlier run removed its jobs
 *   or it was never fetched. No API request until a 200.
 */
export type PageAction = "fetch" | "keep" | "remove" | "out";

export interface PageDecision {
  /** False when too much would go at once: then no 404 of this run counts. */
  believed: boolean;
  /** Stored jobs, and boards, that this run's 404s would hold back or remove. */
  jobsAtRisk: number;
  boardsAtRisk: number;
  /** What the two are a share of. */
  jobsCompared: number;
  boardsCompared: number;
  boards: { slug: string; action: PageAction; streak: number }[];
}

/**
 * What the page checks mean, once all of them are in.
 *
 * The guard looks at first 404s as well as second ones. If Ashby changes its routing, every page is
 * a 404 on day one, when nothing is due for removal yet: a guard on removals alone would believe
 * it, skip every API request, and freeze the corpus for a day. Not believed means `unknown`: the
 * streaks stay where they are and the boards are crawled as usual.
 *
 * Only boards that answered are compared: when the checks stop early, a 404 rate of 100% must not
 * look small next to all the boards never asked.
 *
 * A board that is already out comes back only on a 200. An `unknown` there must not fetch it: one
 * timeout would store, embed and show its dead links for a day.
 */
export function decidePages(boards: readonly BoardPage[], totalJobs: number): PageDecision {
  const isOut = (b: BoardPage) => b.page !== "present" && b.streak > 0 && b.storedJobs === 0;
  const atRisk = boards.filter((b) => b.page === "missing" && !isOut(b));
  const jobsAtRisk = atRisk.reduce((sum, b) => sum + b.storedJobs, 0);
  const smallRun = boards.length <= SMALL_RUN_BOARDS;
  const answered = boards.filter((b) => b.page !== "unknown");
  const jobsCompared = smallRun ? totalJobs : answered.reduce((sum, b) => sum + b.storedJobs, 0);
  const believed =
    deletionGuard(jobsAtRisk, jobsCompared, MAX_PAGE_404_SHARE).ok &&
    (smallRun || atRisk.length <= answered.length * MAX_PAGE_404_SHARE);

  return {
    believed,
    jobsAtRisk,
    boardsAtRisk: atRisk.length,
    jobsCompared,
    boardsCompared: answered.length,
    boards: boards.map((b) => {
      if (b.page === "present") return { slug: b.slug, action: "fetch", streak: 0 };
      const streak = b.page === "missing" && believed ? b.streak + 1 : b.streak;
      if (isOut(b)) return { slug: b.slug, action: "out", streak };
      if (b.page === "unknown" || !believed) return { slug: b.slug, action: "fetch", streak };
      return { slug: b.slug, action: streak >= REMOVE_AFTER_PAGE_404S ? "remove" : "keep", streak };
    }),
  };
}
