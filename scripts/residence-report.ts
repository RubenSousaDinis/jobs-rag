// `pnpm residence:report`: how many ads get a residence passage, and what the rules cost (PR 5ag,
// #106; docs/lessons/5ag-the-sentence-that-says-where.md).
//
//   1. Coverage: jobs with a passage, by strength, for remote jobs and for the others.
//   2. Speed: readResidencePassages for eight ids at a time, every remote job once.
//   3. Worst case: the most a request can hold (8 jobs × 32 passages × 1,500 characters) filled with
//      text built to make the rules work hard; total time, and the longest single passage, which is
//      how long the event loop can be kept from anything else.
//
// `--sample <path>` also writes one ad per company, 20 with a passage and 20 without, for a hand
// check: real ad text, so the path must be outside the repository. `--seed <n>` picks others.
// `--others` samples the jobs that aren't remote. Reads only; calls no API.

import { writeFileSync } from "node:fs";
import path from "node:path";
import { connect } from "../src/lib/db/client";
import { resolveDatabaseUrl } from "../src/lib/db/config";
import { MAX_CHARS } from "../src/lib/rag/chunk";
import { pickResidencePassage, residenceStrength } from "../src/lib/rag/residence";
import { MAX_CHUNKS_PER_JOB, MAX_RESIDENCE_JOBS, readResidencePassages } from "../src/lib/rag/residence-passages";
import { seedOf } from "../src/lib/rag/test-support/corpus";
import { splitSentences } from "../src/lib/llm/match/sentences";

const HOSTILE = [
  "only ", "only in ", "only for people ", "only hire ", "must be ", "must be in ", "must be based in the ", "must live and ", "remote ", "remote, ", "remote but and is ",
  "role based ", "role based in ", "role is remote and based in ", "open to candidates ", "candidates in ", "not open to candidates in ", "hire in ", "work anywhere in ", "based ", "x-based ",
  "eligible to work in ", "US only ", "you're based in ", "United States ", "( ", "—", ", ", "only in.\n", "remote in a.\n", "based in a.\n", "role based in a.\n", "Work anywhere.\n",
];

const flag = (name: string) => (process.argv.includes(name) ? process.argv[process.argv.indexOf(name) + 1] : undefined);
const ms = (n: number) => `${n.toFixed(1)} ms`;
const at = (xs: number[], q: number) => xs[Math.min(xs.length - 1, Math.floor(q * xs.length))]!;

interface Row { job: string; company: string; name: string; title: string; remote: boolean; id: number; heading: string; text: string }

async function main() {
  const out = flag("--sample");
  if (out && !path.relative(process.cwd(), path.resolve(out)).startsWith("..")) throw new Error("--sample holds real ad text: give a path outside the repository");
  const db = connect(resolveDatabaseUrl(process.env));
  try {
    const rows = await db.sql<Row[]>`
      select j.id as job, j.company_slug as company, co.name, j.title, j.workplace is not distinct from 'remote' as remote, c.id::int, c.heading, c.text
      from jobs j join companies co on co.slug = j.company_slug join chunks c on c.job_id = j.id
      order by j.id, c.position, c.id`;
    const jobs = [...Map.groupBy(rows, (r) => r.job).values()];
    const judged = [];
    for (const chunks of jobs) {
      const passage = await pickResidencePassage({ title: chunks[0]!.title, company: { name: chunks[0]!.name } }, chunks);
      const sentences = passage ? splitSentences(passage.text).map((s) => passage.text.slice(s.start, s.end)) : [];
      const strength = Math.max(0, ...sentences.map(residenceStrength));
      judged.push({ chunks, strength, sentence: sentences.find((s) => residenceStrength(s) === strength) ?? null });
    }
    for (const remote of [true, false]) {
      const group = judged.filter((j) => j.chunks[0]!.remote === remote);
      const n = (s: number) => group.filter((j) => j.strength === s).length;
      console.log(`${remote ? "remote" : "other"} jobs: ${group.length}; with a passage ${group.length - n(0)} (restriction or exclusion ${n(3)}, open ${n(2)}, weaker ${n(1)})`);
    }

    const ids = judged.filter((j) => j.chunks[0]!.remote).map((j) => j.chunks[0]!.job);
    const times: number[] = [];
    for (let i = 0; i + MAX_RESIDENCE_JOBS <= ids.length; i += MAX_RESIDENCE_JOBS) {
      const t = performance.now();
      await readResidencePassages(db.sql, { jobIds: ids.slice(i, i + MAX_RESIDENCE_JOBS) });
      times.push(performance.now() - t);
    }
    times.sort((a, b) => a - b);
    if (times.length > 0) console.log(`eight ids, ${times.length} batches: median ${ms(at(times, 0.5))}, p95 ${ms(at(times, 0.95))}, slowest ${ms(times.at(-1)!)}`);

    if (out) {
      const seed = flag("--seed") ?? "1";
      const pool = judged.filter((j) => j.chunks[0]!.remote !== process.argv.includes("--others"));
      const shuffled = pool.map((j) => ({ j, k: seedOf(seed + j.chunks[0]!.job) })).sort((a, b) => a.k - b.k).map((x) => x.j);
      const pick = (hit: boolean) => [...new Map(shuffled.filter((j) => j.strength > 0 === hit).map((j) => [j.chunks[0]!.company, j])).values()].slice(0, 20);
      writeFileSync(out, JSON.stringify([...pick(true), ...pick(false)].map((j) => ({ strength: j.strength, sentence: j.sentence, chunks: j.chunks.map((c) => ({ heading: c.heading, text: c.text })) }))));
      console.log(`sample written: ${out}`);
    }
  } finally {
    await db.close();
  }

  const job = { title: "Engineer", company: { name: "Acme" } };
  const worst = [];
  for (const unit of HOSTILE) {
    const text = unit.repeat(MAX_CHARS).slice(0, MAX_CHARS);
    const chunks = Array.from({ length: MAX_CHUNKS_PER_JOB }, (_, id) => ({ id, heading: "Acme — Engineer › About", text }));
    let longest = 0;
    let last = performance.now();
    const t0 = last;
    for (let i = 0; i < MAX_RESIDENCE_JOBS; i++) {
      await pickResidencePassage(job, chunks, async () => {
        longest = Math.max(longest, performance.now() - last);
        await new Promise((r) => setImmediate(r));
        last = performance.now();
        return true;
      });
    }
    worst.push({ unit, total: performance.now() - t0, longest });
  }
  worst.sort((a, b) => b.total - a.total);
  console.log(`worst case, 8 × ${MAX_CHUNKS_PER_JOB} × ${MAX_CHARS} characters of:`);
  for (const w of worst.slice(0, 5)) console.log(`  ${JSON.stringify(w.unit)}: total ${ms(w.total)}, longest turn ${ms(w.longest)}`);
}

await main();
