// `pnpm search "<query>"`: the retrieval of PR 5 from a terminal, one line per job card. Lessons 04–06.
//
//   pnpm search "staff backend engineer payments" --remote --region EU --salary 120000
//   pnpm search "OCaml" --mode text
//   pnpm search "nurse" --country PT --country ES --days 30 --json
//   pnpm search "hub shift lead" --mode text --passages 1     # card 1's matched passages
//
// Flags: --remote --hybrid --onsite (workplace, repeatable), --unknown-workplace, --region R,
// --country CC, --function F, --seniority S, --employment-type T, --company slug (all repeatable),
// --salary N (EUR a year), --include-no-salary, --days N, --mode vector|text|hybrid,
// --vector-path auto|hnsw|exact, --limit N, --no-cache, --json (the whole result),
// --passages [N] (the passages that matched, best first with their ranks: under every card, or
// only under card N).
//
// With VOYAGE_API_KEY set the query is embedded (one ~30-token Voyage call, then cached); without
// it, hybrid and vector fall back to text and the output says so. The key is read from the
// environment and never printed.

import { connect } from "../src/lib/db/client";
import { resolveDatabaseUrl } from "../src/lib/db/config";
import type { SearchRequestInput } from "../src/lib/rag/filters";
import { voyageQueryEmbedder } from "../src/lib/rag/query-cache";
import { search, type SearchResult } from "../src/lib/rag/search";
import { formatPassages, rank } from "./search-format";

const USAGE = 'usage: pnpm search "<query>" [--remote] [--region EU] [--country PT] [--function engineering] [--seniority senior] [--salary 120000] [--days 30] [--mode vector|text|hybrid] [--passages [N]] [--json]';

/** Which cards print their matched passages: none, every one, or card N (1-based). */
type Passages = "none" | "all" | number;

function parseArgs(argv: readonly string[]): { input: SearchRequestInput; json: boolean; passages: Passages } {
  const filters: NonNullable<SearchRequestInput["filters"]> = {};
  const push = (key: "workplace" | "regions" | "countries" | "functions" | "seniority" | "employmentTypes" | "companies", v: string | undefined) => {
    if (!v) throw new Error(`--${key} needs a value\n${USAGE}`);
    (filters[key] ??= []).push(v);
  };
  const int = (flag: string, v: string | undefined) => {
    const n = Number(v?.replace(/_/g, ""));
    if (!Number.isInteger(n) || n < 0) throw new Error(`${flag} needs a whole number\n${USAGE}`);
    return n;
  };
  const input: SearchRequestInput = { query: "", filters };
  let json = false;
  let passages: Passages = "none";
  const words: string[] = [];
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i]!;
    const next = () => argv[++i];
    if (a === "--remote" || a === "--hybrid" || a === "--onsite") push("workplace", a.slice(2));
    else if (a === "--unknown-workplace") filters.includeUnknownWorkplace = true;
    else if (a === "--region") push("regions", next());
    else if (a === "--country") push("countries", next());
    else if (a === "--function") push("functions", next());
    else if (a === "--seniority") push("seniority", next());
    else if (a === "--employment-type") push("employmentTypes", next());
    else if (a === "--company") push("companies", next());
    else if (a === "--salary") filters.salaryMinEur = int(a, next());
    else if (a === "--include-no-salary") filters.includeNoSalary = true;
    else if (a === "--days") filters.postedWithinDays = int(a, next());
    else if (a === "--mode") input.mode = next() as SearchRequestInput["mode"];
    else if (a === "--vector-path") input.vectorPath = next() as SearchRequestInput["vectorPath"];
    else if (a === "--limit") input.limit = int(a, next());
    else if (a === "--no-cache") input.noCache = true;
    else if (a === "--json") json = true;
    // The card number is optional: a bare number right after the flag is a card, not a query word.
    else if (a === "--passages") passages = /^\d+$/.test(argv[i + 1] ?? "") ? Math.max(1, int(a, next())) : "all";
    else if (a.startsWith("--")) throw new Error(`unknown flag ${a}\n${USAGE}`);
    else words.push(a);
  }
  input.query = words.join(" ");
  if (!input.query.trim()) throw new Error(USAGE);
  return { input, json, passages };
}

const eur = (n: number | null) => (n === null ? "" : `€${Math.round(n / 1000)}k`);

function print(r: SearchResult, passages: Passages): void {
  const deg = r.mode.degraded ? `  (fell back to text: ${r.mode.degraded.reason}: ${r.mode.degraded.detail})` : "";
  console.log(`"${r.query}"  mode ${r.mode.used}${deg}`);
  if (r.filtersDropped.length) console.log(`dropped filter values: ${r.filtersDropped.join("; ")}`);
  const fmt = (ts: { word: string; df: number | null }[]) => ts.map((t) => `${t.word}${t.df === null ? "" : ` ${(t.df * 100).toFixed(1)}%`}`).join(", ");
  console.log(`terms kept: ${fmt(r.terms.kept) || "none"}${r.terms.allCommon ? " (all over MAX_DF, kept anyway)" : ""}`);
  if (r.terms.dropped.length) console.log(`terms dropped (> MAX_DF): ${fmt(r.terms.dropped)}`);
  const rt = r.terms.retried;
  if (rt) {
    console.log(
      `  ...searched anyway, ranked after: the filters pass ${rt.jobsPassingFilters} jobs and the kept terms found ${rt.firstPassJobs} (${rt.firstPassHits} chunks)`,
    );
  }
  console.log(
    `${r.counts.jobsPassingFilters} jobs pass the filters · vector ${r.vector.hits} chunks` +
      `${r.vector.path ? ` (${r.vector.path}${r.vector.candidates !== null ? `, ${r.vector.candidates} candidates counted` : ""})` : ""}` +
      ` · text ${r.text.hits} chunks · ${r.counts.jobsRetrieved} jobs → ${r.counts.cards} cards`,
  );
  console.log(`  # vec txt  score   job · section`);
  r.jobs.forEach((j, i) => {
    const copies = j.copies.length > 1 ? ` (+${j.copies.length - 1} copies)` : "";
    const salary = j.salary.maxEur !== null ? ` · ${eur(j.salary.minEur)}–${eur(j.salary.maxEur)}` : "";
    console.log(
      `${String(i + 1).padStart(3)} ${rank(j.vectorRank)} ${rank(j.textRank)}  ${j.score.toFixed(4)}  ` +
        `${j.company.name} — ${j.title} · ${j.location}${copies} · ${j.workplace ?? "?"}${salary} · [${j.bestChunk.section || "(no section)"}]`,
    );
    if (passages === "all" || passages === i + 1) for (const line of formatPassages(j)) console.log(line);
  });
  console.log(`timings ms: ${Object.entries(r.timings).map(([k, v]) => `${k} ${v}`).join(", ")}`);
}

async function main(): Promise<void> {
  const { input, json, passages } = parseArgs(process.argv.slice(2));
  const key = process.env.VOYAGE_API_KEY?.trim();
  const embedder = key ? voyageQueryEmbedder({ apiKey: key, fetch }) : null;
  const handle = connect(resolveDatabaseUrl(process.env), { max: 4 });
  try {
    const result = await search({ sql: handle.sql, embedder }, input);
    if (json) console.log(JSON.stringify(result, null, 2));
    else print(result, passages);
  } finally {
    await handle.close();
  }
}

main().catch((err: unknown) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
