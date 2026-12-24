// The lines a crawl prints when it ends, shared by `pnpm crawl` and the daily crawl (PR 11b), so
// `docker compose logs crawler` reads the same as a crawl run by hand.

import type { Sql } from "postgres";
import { LOWER_BOUND_NOTE } from "../rag/token-ceiling";
import type { CrawlSummary, PageSummary } from "./crawl";

export interface DatabaseCounts {
  jobs: number;
  chunks: number;
  pending: number;
}

export async function readDatabaseCounts(sql: Sql): Promise<DatabaseCounts> {
  const [row] = await sql<DatabaseCounts[]>`
    select (select count(*)::int from jobs) as jobs, (select count(*)::int from chunks) as chunks,
           (select count(*)::int from chunks where embedding is null) as pending`;
  return row ?? { jobs: 0, chunks: 0, pending: 0 };
}

/** One line, in the crawl's log and again in its closing summary. */
export function describePages(p: PageSummary): string {
  return (
    `hosted pages: checked ${p.checked}, no page ${p.missing}${p.believed ? "" : " (NOT BELIEVED, over the guard)"}, unknown ${p.unknown}; ` +
    `first 404: ${p.keptBoards} boards, ${p.keptJobs} jobs kept; removed: ${p.removedBoards} boards, ${p.removedJobs} jobs; ` +
    `already out: ${p.outBoards} boards; ${(p.ms / 1000).toFixed(1)} s`
  );
}

export function crawlReportLines(summary: CrawlSummary, counts: DatabaseCounts | null, wallMs: number, dryRun: boolean): string[] {
  const statuses = new Map<string, number>();
  for (const b of summary.boards) {
    const key = b.httpStatus === null ? b.action : String(b.httpStatus);
    statuses.set(key, (statuses.get(key) ?? 0) + 1);
  }
  const c = summary.counters;
  const lines = [
    "---",
    // No row: a dry run writes none, and neither does a run refused by the lock.
    `run ${summary.runId ?? (dryRun ? "(dry run, no row)" : "(no row)")}: ${summary.status}${summary.error ? ` (${summary.error})` : ""}`,
    `boards ${c.tenants}: ok ${c.ok}, not_modified ${c.notModified}, failed ${c.failed}; ` +
      `HTTP statuses: ${[...statuses.entries()].map(([k, v]) => `${k}×${v}`).join(", ") || "-"}`,
    `jobs +${c.jobsAdded} ~${c.jobsUpdated} -${c.jobsDeleted} (planned deletions ${summary.deletionsPlanned}, ` +
      `${(summary.deleteShare * 100).toFixed(1)}% of ${summary.totalJobsAtStart}); ` +
      `chunks embedded ${c.chunksEmbedded} (${c.embedTokens} tokens), written pending ${summary.chunksPending}`,
  ];
  if (summary.pages) lines.push(describePages(summary.pages));
  if (summary.ceilingReached) lines.push(`token ceiling reached: run flagged ceiling_reached. ${LOWER_BOUND_NOTE}`);
  if (summary.embedBudgetReached) lines.push("embed budget reached: later boards were written pending; run `pnpm embed` to finish");
  lines.push(`requests ${summary.requests}${summary.pages ? ` + ${summary.pages.checked} page checks` : ""}; wall clock ${(wallMs / 1000).toFixed(1)} s`);
  if (counts) lines.push(`database now: jobs ${counts.jobs}, chunks ${counts.chunks} (${counts.pending} without a vector)`);
  return lines;
}
