// `pnpm crawl [--limit N] [--boards a,b] [--dry-run] [--refetch] [--fixtures <dir>] [--max-tokens N | --no-embed]`.
// PR 3; lesson 01; spec §5.3.
//
//   pnpm crawl --limit 20               20 live boards from Ashby (md5(slug) order), politely
//   pnpm crawl --boards acme,globex     only these boards (slugs already in `companies`; PR 13c).
//                                        An unknown or blocked slug stops the run before any request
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

import { systemClock } from "../src/lib/ashby/client";
import { runCrawl } from "../src/lib/crawl/crawl";
import { crawlReportLines, readDatabaseCounts } from "../src/lib/crawl/report";
import { createFileFetch, fixtureSlugs } from "../src/lib/crawl/file-fetch";
import { voyageEmbedder } from "../src/lib/rag/embedder";
import { EMBEDDING_MODEL_LABEL } from "../src/lib/embedding-config";
import { crawlEmbedPlan, isConfigError } from "../src/lib/rag/embed-preflight";
import { connect } from "../src/lib/db/client";
import { resolveDatabaseUrl } from "../src/lib/db/config";
import { parseCrawlArgs, resolveBoards, UnknownBoardsError } from "../src/lib/crawl/cli";

async function main(): Promise<void> {
  const args = parseCrawlArgs(process.argv.slice(2));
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
    const boards = args.boards ? await resolveBoards(handle.sql, args.boards) : null;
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
        boards,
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
  console.error(isConfigError(err) || err instanceof UnknownBoardsError ? err.message : err);
  process.exit(1);
});
