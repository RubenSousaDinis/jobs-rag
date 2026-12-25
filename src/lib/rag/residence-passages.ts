// For up to eight jobs, the passage of each ad that says where the person must live or may work
// from. PR 5ag (#106), lesson docs/lessons/5ag-the-sentence-that-says-where.md. The match (PR 10q) sends it to the model and cites it like its other passages. The
// search service serves it at `POST /v1/residence`; the in-process client calls it directly.

import { setImmediate as nextTurn } from "node:timers/promises";
import type { Sql } from "postgres";
import { z } from "zod";
import { MAX_CHARS } from "./chunk";
import { SearchInputError } from "./filters";
import { sectionOf } from "./group";
import { pickResidencePassage } from "./residence";
import type { ResidencePassage } from "./search-schema";

/** The match judges eight jobs (MATCH_JOBS). */
export const MAX_RESIDENCE_JOBS = 8;
/**
 * What one request can make this read and the rules work through: 8 jobs × 32 passages × 1,500
 * characters, so 384,000 characters at most. The longest ad on the pilot has 22 passages, and 1,500
 * is where the chunker stops. A longer passage is skipped rather than cut: what is returned must be
 * the ad's text, whole. Postgres still sorts all of a job's passages to find the first 32.
 */
export const MAX_CHUNKS_PER_JOB = 32;

export const residenceRequestSchema = z.object({ jobIds: z.array(z.guid()).min(1).max(MAX_RESIDENCE_JOBS) });
export type ResidenceRequest = z.input<typeof residenceRequestSchema>;

/**
 * At most one passage per job, in the order asked; a job that is gone, or whose ad doesn't say, has
 * none. Throws a SearchInputError for a wrong shape, as search() does. One statement, by primary key
 * and `chunks_job_id_idx`. The rules are synchronous, so the event loop gets a turn before each passage:
 * health and other requests keep answering, and an aborted `signal` (the service's deadline) stops the
 * work at the next passage, with an empty answer nobody is waiting for.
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
      where job_id = j.id and length(text) <= ${MAX_CHARS}
      order by position, id limit ${MAX_CHUNKS_PER_JOB}
    ) c
    where j.id = any(${ids}::uuid[])
    order by j.id, c.position, c.id`;
  const byJob = Map.groupBy(rows, (r) => r.job_id);
  const next = async () => {
    await nextTurn();
    return !signal?.aborted;
  };
  const out: ResidencePassage[] = [];
  for (const jobId of ids) {
    const chunks = byJob.get(jobId);
    if (!chunks) continue;
    const { title, company } = chunks[0]!;
    const found = await pickResidencePassage(
      { title, company: { name: company } },
      chunks.map((c) => ({ id: Number(c.id), heading: c.heading, text: c.text })),
      next,
    );
    if (signal?.aborted) return [];
    if (found) out.push({ jobId, chunkId: found.id, section: sectionOf(found.heading), text: found.text });
  }
  return out;
}
