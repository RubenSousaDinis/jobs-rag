// How much the normalisers recover from real boards, beside spec §13's sample. PR 2a; lesson 01.
//
//   pnpm tsx scripts/coverage-real.ts            counts and percentages only (safe to paste)
//   pnpm tsx scripts/coverage-real.ts --list X   also lists the titles/locations behind X, for
//                                                tuning rules locally: X is one of
//                                                no-country, no-workplace, no-seniority, other,
//                                                not-en, salary-missed. Never paste that list.
//
// Reads fixtures/real/*.json (git-ignored, see scripts/fetch-real-sample.ts). No network.

import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import { parseBoard } from "../src/lib/ashby/schema";
import { normaliseJob, type NormalisedJob } from "../src/lib/normalise/job";

const REAL_DIR = path.join(process.cwd(), "fixtures", "real");

const pct = (n: number, d: number) => (d === 0 ? "n/a" : `${((100 * n) / d).toFixed(1)}%`);

async function main(): Promise<void> {
  const listIdx = process.argv.indexOf("--list");
  const list = listIdx >= 0 ? process.argv[listIdx + 1] : undefined;

  const files = (await readdir(REAL_DIR)).filter((f) => f.endsWith(".json")).sort();
  const jobs: { slug: string; n: NormalisedJob; hasSalaryComponent: boolean }[] = [];
  let boards = 0;
  let emptyBoards = 0;
  let invalidBoards = 0;
  let dropped = 0;
  let unlisted = 0;

  for (const file of files) {
    const slug = file.replace(/\.json$/, "");
    const parsed = parseBoard(JSON.parse(await readFile(path.join(REAL_DIR, file), "utf8")));
    boards += 1;
    if (!parsed.ok) {
      invalidBoards += 1;
      continue;
    }
    dropped += parsed.dropped.length;
    if (parsed.jobs.length === 0) emptyBoards += 1;
    for (const job of parsed.jobs) {
      if (!job.isListed) {
        unlisted += 1;
        continue;
      }
      const hasSalaryComponent = (job.compensation?.summaryComponents ?? []).some(
        (c) => c.compensationType === "Salary" && (c.minValue != null || c.maxValue != null),
      );
      jobs.push({ slug, n: normaliseJob(job, slug), hasSalaryComponent });
    }
  }

  const total = jobs.length;
  const count = (pred: (j: (typeof jobs)[number]) => boolean) => jobs.filter(pred).length;
  const salary = count((j) => j.n.row.salaryMinEur !== null || j.n.row.salaryMaxEur !== null);
  const country = count((j) => j.n.row.countries.length > 0);
  const region = count((j) => j.n.row.regions.length > 0);
  const workplaceNull = count((j) => j.n.row.workplace === null);
  const seniorityNull = count((j) => j.n.row.seniority === null);
  const notEn = count((j) => j.n.row.lang !== "en");
  const langNull = count((j) => j.n.row.lang === null);
  const dedupe = new Set(jobs.map((j) => j.n.row.dedupeKey)).size;

  console.log(`boards: ${boards} (0 jobs: ${emptyBoards}, invalid top level: ${invalidBoards})`);
  console.log(`jobs (listed, valid): ${total}; unlisted: ${unlisted}; schema-invalid dropped: ${dropped}`);
  console.log(`numeric salary range parsed: ${salary} (${pct(salary, total)})`);
  console.log(`  of jobs with a numeric Salary component: ${salary} / ${count((j) => j.hasSalaryComponent)}`);
  console.log(`>= 1 country: ${country} (${pct(country, total)})`);
  console.log(`>= 1 region: ${region} (${pct(region, total)})`);
  console.log(`workplace null: ${workplaceNull} (${pct(workplaceNull, total)})`);
  console.log(`seniority null: ${seniorityNull} (${pct(seniorityNull, total)})`);
  console.log(`lang not English: ${notEn} (${pct(notEn, total)}), of which undetected: ${langNull}`);
  console.log(`distinct dedupe keys: ${dedupe} of ${total}`);

  const tally = (key: (j: (typeof jobs)[number]) => string) => {
    const m = new Map<string, number>();
    for (const j of jobs) m.set(key(j), (m.get(key(j)) ?? 0) + 1);
    return [...m.entries()].sort((a, b) => b[1] - a[1]);
  };
  console.log("function:");
  for (const [k, v] of tally((j) => j.n.row.function)) console.log(`  ${k}: ${v} (${pct(v, total)})`);
  console.log("seniority:");
  for (const [k, v] of tally((j) => j.n.row.seniority ?? "null")) console.log(`  ${k}: ${v} (${pct(v, total)})`);
  console.log("workplace:");
  for (const [k, v] of tally((j) => j.n.row.workplace ?? "null")) console.log(`  ${k}: ${v} (${pct(v, total)})`);
  console.log("lang:");
  for (const [k, v] of tally((j) => j.n.row.lang ?? "null")) console.log(`  ${k}: ${v}`);

  if (!list) return;
  const selectors: Record<string, [(j: (typeof jobs)[number]) => boolean, (j: (typeof jobs)[number]) => string]> = {
    "no-country": [(j) => j.n.row.countries.length === 0, (j) => j.n.row.location],
    "no-workplace": [(j) => j.n.row.workplace === null, (j) => j.n.row.location],
    "no-seniority": [(j) => j.n.row.seniority === null, (j) => j.n.row.title],
    other: [(j) => j.n.row.function === "other", (j) => `${j.n.row.title} | ${j.n.row.department} | ${j.n.row.team}`],
    "not-en": [(j) => j.n.row.lang !== "en", (j) => `${j.n.row.lang} ${j.n.row.title}`],
    "salary-missed": [(j) => j.hasSalaryComponent && j.n.row.salaryMaxEur === null, (j) => j.n.row.title],
    all: [() => true, (j) => `${j.n.row.function} | ${j.n.row.seniority} | ${j.n.row.title} | ${j.n.row.department} | ${j.n.row.team}`],
  };
  const selector = selectors[list];
  if (!selector) throw new Error(`unknown --list ${list}`);
  console.log(`\n--list ${list} (local tuning only, do not paste):`);
  for (const j of jobs.filter(selector[0])) console.log(`  ${j.slug}: ${selector[1](j)}`);
}

main().catch((err: unknown) => {
  console.error(err);
  process.exit(1);
});
