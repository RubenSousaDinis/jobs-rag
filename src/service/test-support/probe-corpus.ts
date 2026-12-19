// A tiny synthetic corpus for the search probe (PR 11e): one company, three jobs, a few chunks each,
// with stand-in vectors. Synthetic text only (spec §20), never a real job ad. Refuses the shared
// `jobsrag` database, as fillStandInVectors does.

import type { Sql } from "postgres";
import { standInVector } from "../../lib/rag/test-support/corpus";
import { rebuildTermStats } from "../../lib/rag/term-stats";

const JOBS = [
  { title: "Synthetic Backend Engineer", fn: "engineering", lines: ["Writes python services for a synthetic ledger", "Runs postgres and kubernetes", "Remote within the synthetic union"] },
  { title: "Synthetic Data Analyst", fn: "data", lines: ["Builds dashboards from synthetic sales tables", "Knows sql and spreadsheets", "Hybrid office in a made-up city"] },
  { title: "Synthetic Support Lead", fn: "operations", lines: ["Leads a support desk for fictional customers", "Writes help articles", "Onsite in a placeholder town"] },
];

/** Inserts the corpus and rebuilds term statistics. Returns the number of chunks written. */
export async function seedProbeCorpus(sql: Sql): Promise<number> {
  const [db] = await sql<{ name: string }[]>`select current_database() as name`;
  if (db?.name === "jobsrag") throw new Error("refusing to seed the probe corpus into jobsrag");
  await sql`insert into companies (slug, name, source) values ('synthetic-co', 'Synthetic Co', 'seed') on conflict do nothing`;
  let chunks = 0;
  for (const [j, job] of JOBS.entries()) {
    const id = `00000000-0000-4000-8000-${String(j + 1).padStart(12, "0")}`;
    await sql`
      insert into jobs (id, company_slug, title, function, location, job_url, apply_url, content_hash, dedupe_key)
      values (${id}, 'synthetic-co', ${job.title}, ${job.fn}, 'Nowhere', ${`https://example.invalid/${j}`},
              ${`https://example.invalid/${j}/apply`}, ${`h${j}`}, ${`d${j}`})`;
    for (const [p, text] of job.lines.entries()) {
      const vector = `[${standInVector(j * 10 + p + 1).join(",")}]`;
      await sql`
        insert into chunks (job_id, position, heading, text, hash, model, embedding, function)
        values (${id}, ${p}, ${`Synthetic Co — ${job.title}`}, ${text}, ${`c${j}-${p}`}, 'stand-in', ${vector}::halfvec, ${job.fn})`;
      chunks++;
    }
  }
  await rebuildTermStats(sql);
  return chunks;
}
