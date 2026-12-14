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
import { crawlReportLines, readDatabaseCounts } from "../src/lib/crawl/report";
import { createFileFetch, fixtureSlugs } from "../src/lib/crawl/file-fetch";
import { voyageEmbedder } from "../src/lib/rag/embedder";
import { EMBEDDING_MODEL_LABEL } from "../src/lib/embedding-config";
import { crawlEmbedPlan, isConfigError } from "../src/lib/rag/embed-preflight";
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

    for (const line of crawlReportLines(summary, await readDatabaseCounts(handle.sql), Date.now() - started, args.dryRun)) {
      console.log(line);
    }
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
