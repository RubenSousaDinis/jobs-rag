// Writes fixtures/corpus/ from the company specs, or reports on them. PR 2b.
//
//   pnpm tsx scripts/corpus/build.ts                 regenerate every corpus file and NOTES.md
//   pnpm tsx scripts/corpus/build.ts --report [slug] per-ad lengths and normalised fields, no writes
//
// No network, no keys. The corpus test fails if the committed files differ from what this writes.

import { mkdir, readdir, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { parseBoard } from "../../src/lib/ashby/schema";
import { normaliseJob } from "../../src/lib/normalise/job";
import { checkCorpus } from "./checks";
import { COMPANIES } from "./companies";
import { boardJson, generateCorpus } from "./generate";
import { notesMarkdown } from "./notes";

export const CORPUS_DIR = path.join(process.cwd(), "fixtures", "corpus");

async function write(): Promise<void> {
  await mkdir(CORPUS_DIR, { recursive: true });
  const files = generateCorpus(COMPANIES);
  // Remove boards that no longer have a spec, so the folder is exactly the generator's output.
  for (const f of await readdir(CORPUS_DIR)) {
    if (f.endsWith(".json") && !files.has(f)) await rm(path.join(CORPUS_DIR, f));
  }
  for (const [name, text] of files) await writeFile(path.join(CORPUS_DIR, name), text);
  await writeFile(path.join(CORPUS_DIR, "NOTES.md"), notesMarkdown(COMPANIES));
  console.log(`wrote ${files.size} boards and NOTES.md to ${path.relative(process.cwd(), CORPUS_DIR)}`);
}

function report(slug: string | undefined): void {
  const companies = COMPANIES.filter((c) => !slug || c.slug === slug);
  if (!companies.length) throw new Error(`no company ${slug}`);
  for (const company of companies) {
    const parsed = parseBoard(boardJson(company));
    if (!parsed.ok) throw new Error(parsed.error);
    console.log(`\n${company.slug}: ${parsed.jobs.length} jobs, ${parsed.dropped.length} dropped`);
    for (const job of parsed.jobs) {
      const n = normaliseJob(job, company.slug);
      const r = n.row;
      console.log(
        [
          String(n.descriptionPlain.length).padStart(6),
          r.function.padEnd(11),
          (r.seniority ?? "-").padEnd(9),
          (r.workplace ?? "-").padEnd(7),
          r.salaryMaxEur ? `€${Math.round(r.salaryMinEur! / 1000)}–${Math.round(r.salaryMaxEur / 1000)}k`.padEnd(11) : "-".padEnd(11),
          (r.lang ?? "-").padEnd(3),
          `[${r.regions.join(",")}]`.padEnd(14),
          r.title,
        ].join(" "),
      );
    }
  }
  const problems = checkCorpus(COMPANIES, slug);
  console.log(problems.length ? `\n${problems.length} problem(s):\n${problems.map((p) => `  - ${p}`).join("\n")}` : "\nno problems");
}

const i = process.argv.indexOf("--report");
if (i >= 0) report(process.argv[i + 1]);
else
  write().catch((err: unknown) => {
    console.error(err);
    process.exit(1);
  });
