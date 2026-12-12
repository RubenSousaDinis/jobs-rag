// The same numbers for any folder of board responses, side by side. PR 2b.
//
//   pnpm tsx scripts/corpus/stats.ts fixtures/corpus fixtures/real
//
// Counts and distributions only, never ad text, so the output is safe to paste even for
// fixtures/real/ (employers' text, git-ignored). Every number comes from the app's own code:
// parseBoard (schema), normaliseJob (the `jobs` row), planJob (the chunks PR 4b will embed, facts
// chunk included) and chunkStats. Listed jobs only, as the crawl indexes (spec §5.3).
// No network, no keys.

import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { parseBoard } from "../../src/lib/ashby/schema";
import { normaliseJob, type NormalisedJob } from "../../src/lib/normalise/job";
import { chunkStats } from "../../src/lib/rag/chunk-stats";
import type { JobFacts } from "../../src/lib/rag/facts";
import { planJob, type PlannedChunk } from "../../src/lib/rag/plan";

export interface FolderStats {
  boards: number;
  emptyBoards: number;
  jobs: number;
  unlisted: number;
  dropped: number;
  salary: number;
  workplaceNull: number;
  seniorityNull: number;
  notEnglish: number;
  distinctDedupe: number;
  secondary: number;
  functions: Map<string, number>;
  workplaces: Map<string, number>;
  plainLengths: number[];
  ageDays: number[];
  chunksPerJob: number[];
  chunks: PlannedChunk[];
}

/** Nearest-rank percentile of a sorted array. */
export function percentile(sorted: number[], p: number): number {
  if (!sorted.length) return 0;
  return sorted[Math.max(0, Math.ceil(p * sorted.length) - 1)]!;
}

/** Median, averaging the two middle values (as chunk-stats does). */
export function median(sorted: number[]): number {
  if (!sorted.length) return 0;
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[mid]! : (sorted[mid - 1]! + sorted[mid]!) / 2;
}

function facts(n: NormalisedJob): JobFacts {
  const r = n.row;
  return {
    company: n.companyName ?? r.companySlug,
    title: r.title,
    location: r.location,
    // The column type is text with a check constraint; the normaliser only writes these three.
    workplace: r.workplace as JobFacts["workplace"],
    salaryMinEur: r.salaryMinEur,
    salaryMaxEur: r.salaryMaxEur,
    compSummary: r.compSummary,
    employmentType: r.employmentType,
  };
}

/**
 * Reads every `<slug>.json` in `dir`. `asOf` is when the boards were fetched, for ages: the corpus
 * date for the synthetic corpus, the file's modification time for real responses.
 */
export function folderStats(dir: string, asOf: (file: string) => number): FolderStats {
  const s: FolderStats = {
    boards: 0, emptyBoards: 0, jobs: 0, unlisted: 0, dropped: 0, salary: 0, workplaceNull: 0,
    seniorityNull: 0, notEnglish: 0, distinctDedupe: 0, secondary: 0, functions: new Map(),
    workplaces: new Map(), plainLengths: [], ageDays: [], chunksPerJob: [], chunks: [],
  };
  const dedupe = new Set<string>();
  for (const file of readdirSync(dir).filter((f) => f.endsWith(".json")).sort()) {
    const slug = file.replace(/\.json$/, "");
    const parsed = parseBoard(JSON.parse(readFileSync(path.join(dir, file), "utf8")));
    if (!parsed.ok) throw new Error(`${file}: ${parsed.error}`);
    s.boards++;
    s.dropped += parsed.dropped.length;
    if (!parsed.jobs.length) s.emptyBoards++;
    for (const job of parsed.jobs) {
      if (!job.isListed) {
        s.unlisted++;
        continue;
      }
      const n = normaliseJob(job, slug);
      const r = n.row;
      s.jobs++;
      if (r.salaryMinEur !== null || r.salaryMaxEur !== null) s.salary++;
      if (r.workplace === null) s.workplaceNull++;
      if (r.seniority === null) s.seniorityNull++;
      if (r.lang !== "en") s.notEnglish++;
      if ((job.secondaryLocations ?? []).length) s.secondary++;
      dedupe.add(r.dedupeKey);
      s.functions.set(r.function, (s.functions.get(r.function) ?? 0) + 1);
      s.workplaces.set(r.workplace ?? "null", (s.workplaces.get(r.workplace ?? "null") ?? 0) + 1);
      s.plainLengths.push(n.descriptionPlain.length);
      if (r.publishedAt) s.ageDays.push((asOf(file) - r.publishedAt.getTime()) / 86_400_000);
      const planned = planJob({ jobId: r.id, facts: facts(n), descriptionHtml: n.descriptionHtml });
      s.chunksPerJob.push(planned.length);
      s.chunks.push(...planned);
    }
  }
  s.distinctDedupe = dedupe.size;
  for (const a of [s.plainLengths, s.ageDays, s.chunksPerJob]) a.sort((x, y) => x - y);
  return s;
}

const pct = (n: number, d: number) => (d ? `${((100 * n) / d).toFixed(1)}%` : "n/a");
const int = (x: number) => Math.round(x).toLocaleString("en-US");

export function statsTable(columns: { name: string; s: FolderStats }[]): string {
  const rows: [string, (s: FolderStats) => string][] = [
    ["Boards (with 0 jobs)", (s) => `${s.boards} (${s.emptyBoards})`],
    ["Listed jobs (unlisted, schema-dropped)", (s) => `${s.jobs} (${s.unlisted}, ${s.dropped})`],
    ["Numeric salary", (s) => pct(s.salary, s.jobs)],
    ["Workplace null", (s) => pct(s.workplaceNull, s.jobs)],
    ["Seniority null", (s) => pct(s.seniorityNull, s.jobs)],
    ["Not English", (s) => pct(s.notEnglish, s.jobs)],
    ["Distinct dedupe_key", (s) => `${s.distinctDedupe} (${pct(s.distinctDedupe, s.jobs)})`],
    ["With secondary locations", (s) => pct(s.secondary, s.jobs)],
    ["Description length, plain: median / p90 / max", (s) => `${int(median(s.plainLengths))} / ${int(percentile(s.plainLengths, 0.9))} / ${int(s.plainLengths.at(-1) ?? 0)}`],
    ["Age in days: median / ≤ 30 / > 180", (s) => `${int(median(s.ageDays))} / ${pct(s.ageDays.filter((d) => d <= 30).length, s.ageDays.length)} / ${pct(s.ageDays.filter((d) => d > 180).length, s.ageDays.length)}`],
  ];
  const fns = [...new Set(columns.flatMap((c) => [...c.s.functions.keys()]))].sort(
    (a, b) => (columns[0]!.s.functions.get(b) ?? 0) - (columns[0]!.s.functions.get(a) ?? 0) || a.localeCompare(b),
  );
  for (const f of fns) rows.push([`Function: ${f}`, (s) => pct(s.functions.get(f) ?? 0, s.jobs)]);
  for (const w of ["onsite", "remote", "hybrid", "null"]) rows.push([`Workplace: ${w}`, (s) => pct(s.workplaces.get(w) ?? 0, s.jobs)]);

  const chunkRows: [string, (s: FolderStats) => string][] = [
    ["Chunks (rows), facts chunk included", (s) => int(s.chunks.length)],
    ["Distinct chunk hashes (vectors to embed)", (s) => `${int(new Set(s.chunks.map((c) => c.hash)).size)}`],
    ["Chunks per job: mean / median / p90 / max", (s) => `${(s.chunks.length / s.jobs).toFixed(2)} / ${median(s.chunksPerJob)} / ${percentile(s.chunksPerJob, 0.9)} / ${s.chunksPerJob.at(-1) ?? 0}`],
    ["Chunk size, chars: min / median / max", (s) => { const c = chunkStats(s.chunks); return `${int(c.minChars)} / ${int(c.medianChars)} / ${int(c.maxChars)}`; }],
    ["Chunks under 200 chars", (s) => pct(s.chunks.filter((c) => c.text.length < 200).length, s.chunks.length)],
    ["Overlap share (chars repeated / all chunk chars)", (s) => pct(chunkStats(s.chunks).overlapChars, chunkStats(s.chunks).totalChars)],
    ["Chunk text, total chars", (s) => int(chunkStats(s.chunks).totalChars)],
  ];

  const head = `| Measure | ${columns.map((c) => c.name).join(" | ")} |\n|---|${columns.map(() => "---").join("|")}|`;
  const render = (rs: typeof rows) => rs.map(([label, f]) => `| ${label} | ${columns.map((c) => f(c.s)).join(" | ")} |`).join("\n");
  return `${head}\n${render(rows)}\n\n**Chunking** (planJob + chunkStats)\n\n${head}\n${render(chunkRows)}\n`;
}

const isMain = process.argv[1]?.endsWith("stats.ts");
if (isMain) {
  const dirs = process.argv.slice(2);
  if (!dirs.length) {
    console.error("usage: pnpm tsx scripts/corpus/stats.ts <dir> [<dir> ...]");
    process.exit(1);
  }
  const { CORPUS_DATE } = await import("./generate");
  const columns = dirs.map((d) => {
    const dir = path.resolve(d);
    const isCorpus = path.basename(dir) === "corpus";
    const asOf = isCorpus ? () => Date.parse(CORPUS_DATE) : (f: string) => statSync(path.join(dir, f)).mtimeMs;
    return { name: path.relative(process.cwd(), dir), s: folderStats(dir, asOf) };
  });
  console.log(statsTable(columns));
}
