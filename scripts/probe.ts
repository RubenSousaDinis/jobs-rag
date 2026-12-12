// Prints the normalised `jobs` rows for one board: metadata columns only, never description text.
// PR 2a; lesson 01.
//
//   pnpm tsx scripts/probe.ts <slug>                    one live request
//   pnpm tsx scripts/probe.ts <slug> --file <path.json> a saved response, no network
//
// The quickest way to see what the normalisers make of a real board before the crawl stores it.

import { readFile } from "node:fs/promises";
import { fetchBoard, systemClock } from "../src/lib/ashby/client";
import { parseBoard, type AshbyJob } from "../src/lib/ashby/schema";
import { normaliseJob } from "../src/lib/normalise/job";

async function loadJobs(slug: string, file: string | undefined): Promise<AshbyJob[]> {
  if (file) {
    const parsed = parseBoard(JSON.parse(await readFile(file, "utf8")));
    if (!parsed.ok) throw new Error(parsed.error);
    console.log(`file ${file}: jobs=${parsed.jobs.length} dropped=${parsed.dropped.length}`);
    return parsed.jobs;
  }
  const result = await fetchBoard(slug, null, { fetch, clock: systemClock });
  console.log(
    `GET ${slug}: status=${result.status} http=${result.httpStatus} jobs=${result.jobs.length} ` +
      `dropped=${result.dropped.length} bytes=${result.bytes} ms=${result.ms} etag=${result.etag}`,
  );
  if (result.status !== "ok") throw new Error(result.error ?? result.status);
  return result.jobs;
}

const show = (v: unknown) => (v === null || v === undefined ? "-" : Array.isArray(v) ? v.join(",") || "-" : String(v));

async function main(): Promise<void> {
  const slug = process.argv[2];
  const fileIdx = process.argv.indexOf("--file");
  const file = fileIdx >= 0 ? process.argv[fileIdx + 1] : undefined;
  if (!slug) throw new Error("usage: probe.ts <slug> [--file <path.json>]");

  const jobs = await loadJobs(slug, file);
  const normalised = jobs.map((job) => normaliseJob(job, slug));
  console.log(`company name (from jobUrl): ${normalised[0]?.companyName ?? "-"}`);
  console.log("listed | title | function | seniority | workplace | countries | regions | salary EUR/yr | type | lang | published");
  for (const { row, isListed } of normalised) {
    const salary =
      row.salaryMinEur === null && row.salaryMaxEur === null ? "-" : `${show(row.salaryMinEur)}–${show(row.salaryMaxEur)}`;
    console.log(
      [
        isListed ? "yes" : "no",
        row.title,
        row.function,
        show(row.seniority),
        show(row.workplace),
        show(row.countries),
        show(row.regions),
        salary,
        show(row.employmentType),
        show(row.lang),
        row.publishedAt?.toISOString().slice(0, 10) ?? "-",
      ].join(" | "),
    );
  }
}

main().catch((err: unknown) => {
  console.error(err);
  process.exit(1);
});
