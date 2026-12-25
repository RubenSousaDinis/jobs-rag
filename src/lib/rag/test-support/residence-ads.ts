// Invented ads for the residence passages, written straight into a test database. PR 5ag (#106),
// lesson docs/lessons/5ag-the-sentence-that-says-where.md.

import type { Sql } from "postgres";

export const RESIDENCE_COMPANY = "residence-test";
const id = (n: number) => `5a600000-0000-4000-8000-${String(n).padStart(12, "0")}`;

export const RESIDENCE_JOBS = {
  /** Two passages say it: the second one, stricter, is the answer. */
  strict: id(1),
  /** Says it once, and its stored text has marks and line breaks that must come back untouched. */
  open: id(2),
  /** Only lookalikes: offices, customers. */
  silent: id(3),
  /** Two passages equally strong: the first in the ad, which has the higher chunk id. */
  tie: id(4),
  /** One passage that says nothing; the test of the caps adds the rest. */
  long: id(5),
  /** Never written. */
  gone: id(99),
} as const;

export const STRICT_TEXT = "What you need:\n\n- Five years of sailing\n- You must be based in **Portugal**";
export const OPEN_TEXT = "Remote   within the EU.\n\n*We’d love to hear from you*  ";

export async function addResidenceChunk(sql: Sql, jobId: string, position: number, text: string, section = "About"): Promise<void> {
  await sql`
    insert into chunks (job_id, position, heading, text, hash, model, function, workplace)
    values (${jobId}, ${position}, ${`Residence Test — Sailor › ${section}`}, ${text}, ${`${jobId}-${position}`}, 'none', 'other', 'remote')`;
}

export async function addResidenceAds(sql: Sql): Promise<void> {
  await sql`insert into companies (slug, name, source) values (${RESIDENCE_COMPANY}, 'Residence Test', 'seed')`;
  const ads: [string, [number, string, string][]][] = [
    [RESIDENCE_JOBS.strict, [[0, "Facts", "Sailor is a job at Residence Test. The location is Remote."], [1, "About", "Open to candidates in Europe."], [2, "Requirements › Must have", STRICT_TEXT]]],
    [RESIDENCE_JOBS.open, [[1, "About", OPEN_TEXT]]],
    [RESIDENCE_JOBS.silent, [[1, "About", "Our offices are in Berlin. We have customers in 30 countries."]]],
    [RESIDENCE_JOBS.long, [[1, "About", "We build ships."]]],
    // Inserted last to first, so the ad's order is not the ids' order.
    [RESIDENCE_JOBS.tie, [[2, "Later", "UK only."], [1, "First", "EU only."]]],
  ];
  for (const [jobId, chunks] of ads) {
    await sql`
      insert into jobs (id, company_slug, title, function, location, workplace, job_url, apply_url, content_hash, dedupe_key)
      values (${jobId}, ${RESIDENCE_COMPANY}, 'Sailor', 'other', 'Remote', 'remote', 'https://example.test/j', 'https://example.test/a', ${jobId}, ${jobId})`;
    for (const [position, section, text] of chunks) await addResidenceChunk(sql, jobId, position, text, section);
  }
}

export async function removeResidenceAds(sql: Sql): Promise<void> {
  await sql`delete from jobs where company_slug = ${RESIDENCE_COMPANY}`;
  await sql`delete from companies where slug = ${RESIDENCE_COMPANY}`;
}
