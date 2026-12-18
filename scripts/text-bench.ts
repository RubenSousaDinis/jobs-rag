// `pnpm text:bench`: the text side's database time on the full-size stand-in (PR 5h).
//
// Runs `explainTextSide` (the exact SQL the search runs) against schema `scale`, built by
// `pnpm scale:standin`, cold and warm:
//   cold  every page of schema `scale` evicted from shared buffers (pg_buffercache_evict, PG 17) and
//         the OS page cache of the Docker VM dropped (a privileged throwaway container), so heap,
//         TOAST and index pages come from disk;
//   warm  the same statement three more times; the median.
// Prints one line per query and run, and writes the full plans to the path given with --plans.
//
// Local only: it drops the Docker VM's page cache, which every container on the machine shares.
// Text only: reads no key, calls no API, writes nothing outside schema `scale`.

import { execFileSync } from "node:child_process";
import { writeFileSync } from "node:fs";
import { connect } from "../src/lib/db/client";
import { resolveDatabaseUrl } from "../src/lib/db/config";
import { parseSearchRequest } from "../src/lib/rag/filters";
import * as rag from "../src/lib/rag/search";
import { explainTextSide, queryTerms } from "../src/lib/rag/search";

const QUERIES: { query: string; words: "kept" | "all" }[] = [
  // The CTO's server case: every stem searched, "engin" (40%) included, as the 92.7 s plan did.
  { query: "backend engineer payments", words: "all" },
  // What the app runs for it: MAX_DF drops "engin".
  { query: "backend engineer payments", words: "kept" },
  // Five words, all kept, all common-but-under-MAX_DF: the heaviest OR the app can be sent.
  { query: "backend python api payments cloud", words: "kept" },
  // Two words over MAX_DF: both kept (allCommon), and ~76k chunks hold both at this size.
  { query: "product manager", words: "kept" },
  // Rare words: the case the old query was already fast on.
  { query: "typescript react", words: "kept" },
];

function dropOsCache(): void {
  const image = execFileSync("docker", ["inspect", "jobs-rag-db-1", "--format", "{{.Config.Image}}"], { encoding: "utf8" }).trim();
  execFileSync("docker", ["run", "--rm", "--privileged", "--entrypoint", "sh", image, "-c", "sync; echo 3 > /proc/sys/vm/drop_caches"]);
}

const execTime = (plan: string[]) => Number(/Execution Time: ([\d.]+) ms/.exec(plan.join("\n"))?.[1] ?? NaN);
const topBuffers = (plan: string[]) => plan.find((l) => l.trim().startsWith("Buffers:"))?.trim() ?? "";

async function main(): Promise<void> {
  const plansPath = process.argv.includes("--plans") ? process.argv[process.argv.indexOf("--plans") + 1] : undefined;
  const handle = connect(resolveDatabaseUrl(process.env), { max: 1, searchPath: "scale, public" });
  const { sql } = handle;
  const out: string[] = [];
  try {
    await sql`create extension if not exists pg_buffercache schema scale`;
    const [n] = await sql<{ n: number }[]>`select chunk_count as n from corpus_stats`;
    console.log(`scale.chunks: ${n?.n} chunks`);
    const filters = parseSearchRequest({ query: "x" }).request.filters;
    const now = new Date();
    for (const q of QUERIES) {
      const terms = await queryTerms(sql, q.query);
      const words = (q.words === "all" ? [...terms.kept, ...terms.dropped] : terms.kept).map((t) => t.word).join(", ");
      const chosen = q.words === "all" ? [...terms.kept, ...terms.dropped] : terms.kept;
      const evict = async () => {
        await sql`
          select count(scale.pg_buffercache_evict(b.bufferid)) from scale.pg_buffercache b
          join pg_class c on c.relfilenode = b.relfilenode
          join pg_namespace s on s.oid = c.relnamespace
          where s.nspname in ('scale', 'pg_toast') and b.reldatabase = (select oid from pg_database where datname = current_database())`;
        dropOsCache();
      };
      // The whole text side as the search calls it, wall clock: since PR 5h that is two statements
      // (tierSizes, then the ranked read), sometimes three. Before 5h, `textSide` did not size tiers.
      let wall = "";
      if (process.argv.includes("--wall")) {
        const textSide = rag.textSide as (...a: unknown[]) => Promise<unknown[]>;
        await evict();
        let t0 = performance.now();
        await textSide(sql, chosen, filters, now);
        const coldWall = performance.now() - t0;
        t0 = performance.now();
        await textSide(sql, chosen, filters, now);
        wall = ` · textSide() wall: cold ${coldWall.toFixed(0)} ms, warm ${(performance.now() - t0).toFixed(0)} ms`;
      }
      await evict();
      const cold = await explainTextSide(sql, q.query, filters, now, q.words);
      const warm: number[] = [];
      let last = cold;
      for (let i = 0; i < 3; i++) {
        last = await explainTextSide(sql, q.query, filters, now, q.words);
        warm.push(execTime(last));
      }
      warm.sort((a, b) => a - b);
      const line = `"${q.query}" [${words}]: cold ${execTime(cold).toFixed(1)} ms (${topBuffers(cold)}) · warm median ${warm[1]!.toFixed(1)} ms (${topBuffers(last)})${wall}`;
      console.log(line);
      out.push(`## ${line}`, "### cold", ...cold, "### warm", ...last, "");
    }
  } finally {
    await handle.close();
  }
  if (plansPath) writeFileSync(plansPath, out.join("\n"));
}

main().catch((err: unknown) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
