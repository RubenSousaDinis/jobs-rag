// For up to eight jobs, the passage of each ad that says where the person must live or may work
// from. PR 5ag; the match (PR 10q) sends it to the model and cites it like its other passages. The
// search service serves it at `POST /v1/residence`; the in-process client calls it directly.

import type { Sql } from "postgres";
import { z } from "zod";
import { SearchInputError } from "./filters";
import { sectionOf } from "./group";
import { pickResidencePassage } from "./residence";
import type { ResidencePassage } from "./search-schema";

/** The match judges eight jobs (MATCH_JOBS). */
export const MAX_RESIDENCE_JOBS = 8;
/**
 * What one job can make this read, so a request reads at most 8 × 64 rows of 4,000 characters. The
 * longest ad on the pilot has 22 chunks, and the chunker stops at 1,500 characters. A longer chunk
 * is skipped rather than cut: what is returned must be the ad's text, whole.
 */
const MAX_CHUNKS_PER_JOB = 64;
const MAX_CHUNK_CHARS = 4_000;

export const residenceRequestSchema = z.object({ jobIds: z.array(z.guid()).min(1).max(MAX_RESIDENCE_JOBS) });
export type ResidenceRequest = z.input<typeof residenceRequestSchema>;

/**
 * At most one passage per job, in the order asked; a job that is gone, or whose ad doesn't say, has
 * none. Throws a SearchInputError for a wrong shape, as search() does. One statement, by primary key
 * and `chunks_job_id_idx`. An aborted `signal` skips the rules: nobody is waiting for them.
 */
export async function readResidencePassages(sql: Sql, input: unknown, signal?: AbortSignal): Promise<ResidencePassage[]> {
  const parsed = residenceRequestSchema.safeParse(input);
  if (!parsed.success) {
    throw new SearchInputError(
      "invalid residence request",
      parsed.error.issues.map((i) => ({ path: i.path.map((p) => (typeof p === "symbol" ? String(p) : p)), message: i.message })),
      { cause: parsed.error },
    );
  }
  const ids = [...new Set(parsed.data.jobIds.map((id) => id.toLowerCase()))];
  const rows = await sql<{ job_id: string; title: string; company: string; id: string; heading: string; text: string }[]>`
    select j.id as job_id, j.title, co.name as company, c.id, c.heading, c.text
    from jobs j
    join companies co on co.slug = j.company_slug
    cross join lateral (
      select id, position, heading, text from chunks
      where job_id = j.id and length(text) <= ${MAX_CHUNK_CHARS}
      order by position, id limit ${MAX_CHUNKS_PER_JOB}
    ) c
    where j.id = any(${ids}::uuid[])
    order by j.id, c.position, c.id`;
  if (signal?.aborted) return [];

  const byJob = Map.groupBy(rows, (r) => r.job_id);
  return ids.flatMap((jobId) => {
    const chunks = byJob.get(jobId);
    if (!chunks) return [];
    const { title, company } = chunks[0]!;
    const found = pickResidencePassage({ title, company: { name: company } }, chunks.map((c) => ({ id: Number(c.id), heading: c.heading, text: c.text })));
    return found ? [{ jobId, chunkId: found.id, section: sectionOf(found.heading), text: found.text }] : [];
  });
}
