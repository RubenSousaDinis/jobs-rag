// `pnpm crawl [--limit N] [--dry-run] [--refetch] [--fixtures <dir>] [--max-tokens N | --no-embed]`.
// PR 3; lesson 01; spec §5.3.
//
//   pnpm crawl --limit 20               20 live boards from Ashby (md5(slug) order), politely
//   pnpm crawl --fixtures fixtures/synthetic   no network: <dir>/<slug>.json answers each board
//   pnpm crawl --fixtures fixtures/synthetic --dry-run   print the plan, write nothing
//   pnpm crawl --refetch --no-embed      no If-None-Match: every board answers 200, so a normaliser
//                                        fix reaches stored rows (PR 2c; spec §5.3)
//
// Embedding (PR 4b): with no VOYAGE_API_KEY, chunks are written with `embedding = null` and
// reported as pending (`pnpm embed` fills them later). With a key, the crawl embeds new chunks
// through Voyage, and needs a budget: `--max-tokens N` caps what the run may spend (boards past it
// are written pending), or `--no-embed` skips embedding. A key alone is refused, so a run never
// spends tokens nobody chose to spend. term_stats is rebuilt at the end of every run that wrote.
//
// PR 11a: a run that would embed also needs VOYAGE_TOKEN_CEILING, the most tokens all runs
// recorded in this database may total. The run's cap is lowered to what is left under it; with
// nothing left it still crawls, writes new chunks pending and flags the run (token-ceiling.ts).
// Exits non-zero when the run is `aborted` or `failed`.

import path from "node:path";
import { systemClock } from "../src/lib/ashby/client";
import { runCrawl } from "../src/lib/crawl/crawl";
import { createFileFetch, fixtureSlugs } from "../src/lib/crawl/file-fetch";
import { voyageEmbedder } from "../src/lib/rag/embedder";
import { EMBEDDING_MODEL_LABEL } from "../src/lib/embedding-config";
import { crawlEmbedPlan, isConfigError } from "../src/lib/rag/embed-preflight";
import { LOWER_BOUND_NOTE } from "../src/lib/rag/token-ceiling";
import { connect } from "../src/lib/db/client";
import { resolveDatabaseUrl } from "../src/lib/db/config";

interface Args {
  limit: number | null;
  dryRun: boolean;
  fixtures: string | null;
  maxTokens: number | null;
  noEmbed: boolean;
  refetch: boolean;
}

const USAGE = "usage: pnpm crawl [--limit N] [--dry-run] [--refetch] [--fixtures <dir>] [--max-tokens N | --no-embed]";

function parseArgs(argv: readonly string[]): Args {
  const args: Args = { limit: null, dryRun: false, fixtures: null, maxTokens: null, noEmbed: false, refetch: false };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === "--dry-run") args.dryRun = true;
    else if (a === "--refetch") args.refetch = true;
    else if (a === "--limit") {
      const n = Number(argv[++i]);
      if (!Number.isInteger(n) || n < 1) throw new Error("--limit needs a positive integer");
      args.limit = n;
    } else if (a === "--fixtures") {
      const dir = argv[++i];
      if (!dir) throw new Error("--fixtures needs a directory");
      args.fixtures = path.resolve(dir);
    } else if (a === "--max-tokens") {
      const n = Number(argv[++i]?.replace(/_/g, ""));
      if (!Number.isInteger(n) || n < 1) throw new Error("--max-tokens needs a positive integer");
      args.maxTokens = n;
    } else if (a === "--no-embed") args.noEmbed = true;
    else throw new Error(`unknown argument: ${a}\n${USAGE}`);
  }
  return args;
}

async function main(): Promise<void> {
  const args = parseArgs(process.argv.slice(2));
  // Before anything connects: a run that would embed never starts without a budget and a ceiling.
  const { apiKey, tokenCeiling } = crawlEmbedPlan(process.env, args);
  const embed = apiKey ? voyageEmbedder({ apiKey, fetch }) : undefined;
  console.log(
    embed
      ? `embedder: Voyage ${EMBEDDING_MODEL_LABEL}, budget ${args.maxTokens?.toLocaleString("en-US") ?? "(dry run)"} tokens`
      : `embedder: none (${args.noEmbed ? "--no-embed" : "no VOYAGE_API_KEY"}); new chunks are written without a vector, for \`pnpm embed\``,
  );
  const handle = connect(resolveDatabaseUrl(process.env), { max: 4 });
  const started = Date.now();
  try {
    const summary = await runCrawl(
      {
        sql: handle.sql,
        fetch: args.fixtures ? createFileFetch(args.fixtures) : fetch,
        clock: systemClock,
        embed,
        log: (line) => console.log(line),
      },
      {
        limit: args.limit,
        dryRun: args.dryRun,
        slugs: args.fixtures ? await fixtureSlugs(args.fixtures) : null,
        minGapMs: args.fixtures ? 0 : undefined,
        maxEmbedTokens: args.maxTokens,
        tokenCeiling,
        refetch: args.refetch,
      },
    );

    const statuses = new Map<string, number>();
    for (const b of summary.boards) {
      const key = b.httpStatus === null ? b.action : String(b.httpStatus);
      statuses.set(key, (statuses.get(key) ?? 0) + 1);
    }
    const [counts] = await handle.sql<{ jobs: number; chunks: number; pending: number }[]>`
      select (select count(*)::int from jobs) as jobs, (select count(*)::int from chunks) as chunks,
             (select count(*)::int from chunks where embedding is null) as pending`;
    const c = summary.counters;
    console.log("---");
    // No row: a dry run writes none, and neither does a run refused by the lock.
    console.log(`run ${summary.runId ?? (args.dryRun ? "(dry run, no row)" : "(no row)")}: ${summary.status}${summary.error ? ` (${summary.error})` : ""}`);
    console.log(
      `boards ${c.tenants}: ok ${c.ok}, not_modified ${c.notModified}, failed ${c.failed}; ` +
        `HTTP statuses: ${[...statuses.entries()].map(([k, v]) => `${k}×${v}`).join(", ") || "-"}`,
    );
    console.log(
      `jobs +${c.jobsAdded} ~${c.jobsUpdated} -${c.jobsDeleted} (planned deletions ${summary.deletionsPlanned}, ` +
        `${(summary.deleteShare * 100).toFixed(1)}% of ${summary.totalJobsAtStart}); ` +
        `chunks embedded ${c.chunksEmbedded} (${c.embedTokens} tokens), written pending ${summary.chunksPending}`,
    );
    if (summary.ceilingReached) console.log(`token ceiling reached: run flagged ceiling_reached. ${LOWER_BOUND_NOTE}`);
    if (summary.embedBudgetReached) console.log("embed budget reached: later boards were written pending; run `pnpm embed` to finish");
    console.log(`requests ${summary.requests}; wall clock ${((Date.now() - started) / 1000).toFixed(1)} s`);
    console.log(`database now: jobs ${counts?.jobs}, chunks ${counts?.chunks} (${counts?.pending} without a vector)`);
    if (summary.status !== "ok") process.exitCode = 1;
  } finally {
    await handle.close();
  }
}

main().catch((err: unknown) => {
  // A missing or wrong setting is one readable line; anything else keeps its stack.
  console.error(isConfigError(err) ? err.message : err);
  process.exit(1);
});
