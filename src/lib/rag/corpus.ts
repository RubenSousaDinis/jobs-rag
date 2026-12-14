// What the home page says about the corpus, without a search (PR 5e; design 07, handoff M1):
// "199 jobs at 19 companies · updated 10 Dec 2026, 06:10 UTC". The search service serves it at
// `GET /v1/corpus`, cached; the app's in-process client calls it directly.

import type { Sql } from "postgres";
import { RUN_KIND_SQL } from "../crawl/store";
import type { Corpus } from "./search-schema";

/**
 * One statement, so the numbers come from one snapshot.
 *   - jobs: every job, the population a search's `corpus.jobs` counts;
 *   - companies: companies with at least one job (a board with none is not "a company with jobs");
 *   - chunks: `corpus_stats.chunk_count`, the count a search's `df` and `corpus.chunks` use, so the
 *     home page and the results page never disagree;
 *   - lastCrawlAt: when the last crawl with status `ok` finished. A `failed` or `aborted` run ended
 *     too, but it stopped part-way or applied no deletions, so "updated" would claim a refresh that
 *     didn't happen; health (`/v1/health`) reports the last run whatever its status. Crawl rows only
 *     (PR 11b): a `pnpm embed` run that ended `ok` refreshed vectors, not the job list.
 */
export async function readCorpus(sql: Sql): Promise<Corpus> {
  const [row] = await sql<{ jobs: number; companies: number; chunks: number | null; last_crawl_at: Date | string | null }[]>`
    select (select count(*)::int from jobs) as jobs,
           (select count(distinct company_slug)::int from jobs) as companies,
           (select chunk_count from corpus_stats where id = 1) as chunks,
           (select max(finished_at) from crawl_runs where status = 'ok' and ${sql.unsafe(RUN_KIND_SQL)} = 'crawl') as last_crawl_at`;
  return {
    jobs: row?.jobs ?? 0,
    companies: row?.companies ?? 0,
    chunks: row?.chunks ?? 0,
    lastCrawlAt: row?.last_crawl_at == null ? null : new Date(row.last_crawl_at).toISOString(),
  };
}
