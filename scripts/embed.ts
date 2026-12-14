// `pnpm embed`: vectors for every chunk that has none. PR 4b; lesson 03.
//
//   pnpm embed --dry-run                       what a run would send, and its estimated tokens; no call
//   pnpm embed --max-tokens 2000000            embed, stopping before a batch would pass 2M tokens
//   pnpm embed --max-tokens N --rpm 2000 --tpm 8000000   an account with a payment method's limits
//   pnpm embed --export-fixtures               write fixtures/embeddings/ from the fixture corpus' vectors
//
// A real run needs VOYAGE_API_KEY and --max-tokens: there is no default budget, so no run spends
// the free allowance without someone having chosen the number. Exit codes: 0 done, 1 failed,
// 2 stopped by the budget with work left. Tokens used are printed and stored in a crawl_runs row.
// PR 11a: a real run also needs VOYAGE_TOKEN_CEILING (token-ceiling.ts); --max-tokens is lowered to
// what is left under it, and with nothing left the run refuses (exit 1). Both settings are checked
// before the database is opened (embed-preflight.ts).

import path from "node:path";
import { fixtureSlugs } from "../src/lib/crawl/file-fetch";
import { connect } from "../src/lib/db/client";
import { resolveDatabaseUrl } from "../src/lib/db/config";
import { sumRunTokens } from "../src/lib/crawl/store";
import { EMBEDDING_MODEL_LABEL } from "../src/lib/embedding-config";
import { estimateBackfill, runBackfill } from "../src/lib/rag/backfill";
import { maxRequestTokens, NO_CARD_LIMITS, voyageEmbedder, type RateLimits } from "../src/lib/rag/embedder";
import { exportFixtureVectors } from "../src/lib/rag/fixture-vectors";
import { backfillPlan } from "../src/lib/rag/embed-preflight";
import { CEILING_ENV } from "../src/lib/rag/token-ceiling";
import { BATCH_SIZE } from "../src/lib/rag/voyage";

const USAGE =
  "usage: pnpm embed (--dry-run | --max-tokens N | --export-fixtures [dir]) [--batch-size N] [--rpm N] [--tpm N]";

interface Args {
  dryRun: boolean;
  maxTokens: number | null;
  exportDir: string | null;
  batchSize: number;
  limits: RateLimits;
}

function positiveInt(flag: string, value: string | undefined): number {
  const n = Number(value?.replace(/_/g, ""));
  if (!Number.isInteger(n) || n < 1) throw new Error(`${flag} needs a positive integer\n${USAGE}`);
  return n;
}

function parseArgs(argv: readonly string[]): Args {
  const args: Args = { dryRun: false, maxTokens: null, exportDir: null, batchSize: BATCH_SIZE, limits: { ...NO_CARD_LIMITS } };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === "--dry-run") args.dryRun = true;
    else if (a === "--max-tokens") args.maxTokens = positiveInt(a, argv[++i]);
    else if (a === "--batch-size") args.batchSize = Math.min(positiveInt(a, argv[++i]), 1000);
    else if (a === "--rpm") args.limits.rpm = positiveInt(a, argv[++i]);
    else if (a === "--tpm") args.limits.tpm = positiveInt(a, argv[++i]);
    else if (a === "--export-fixtures") {
      const next = argv[i + 1];
      args.exportDir = path.resolve(next && !next.startsWith("--") ? argv[++i]! : "fixtures/embeddings");
    } else throw new Error(`unknown argument: ${a}\n${USAGE}`);
  }
  const modes = [args.dryRun, args.maxTokens !== null, args.exportDir !== null].filter(Boolean).length;
  if (modes !== 1) throw new Error(`choose exactly one of --dry-run, --max-tokens N, --export-fixtures\n${USAGE}`);
  return args;
}

const fmt = (n: number) => n.toLocaleString("en-US");

async function main(): Promise<void> {
  const args = parseArgs(process.argv.slice(2));
  // Before anything connects: a real run never starts without a key and a ceiling.
  const plan = args.maxTokens !== null ? backfillPlan(process.env) : null;
  const handle = connect(resolveDatabaseUrl(process.env), { max: 2 });
  const started = Date.now();
  try {
    if (args.exportDir) {
      const slugs = await fixtureSlugs(path.resolve("fixtures/corpus"));
      const out = await exportFixtureVectors(handle.sql, args.exportDir, slugs);
      console.log(`exported ${fmt(out.count)} vectors (${EMBEDDING_MODEL_LABEL}), ${fmt(out.bytes)} bytes:`);
      console.log(`  ${path.relative(process.cwd(), out.paths.vectors)}\n  ${path.relative(process.cwd(), out.paths.manifest)}`);
      return;
    }

    const est = await estimateBackfill(handle.sql);
    const perRequest = maxRequestTokens(args.limits);
    const requests = Math.max(Math.ceil(est.hashesToEmbed / args.batchSize), Math.ceil(est.tokens.at4 / perRequest));
    const minutes = Math.max(requests / args.limits.rpm, est.tokens.at4 / args.limits.tpm);
    console.log(`model ${est.model}`);
    console.log(`chunks without a vector:      ${fmt(est.chunksPending)}`);
    console.log(`  copied from a stored vector: ${fmt(est.chunksCopyable)} (no call)`);
    console.log(`distinct hashes to embed:     ${fmt(est.hashesToEmbed)} (one Voyage input each)`);
    console.log(`characters of those inputs:   ${fmt(est.chars)}`);
    console.log(
      `estimated tokens:             ${fmt(est.tokens.at4)} at 4 chars/token ` +
        `(range ${fmt(est.tokens.at5)} at 5, Voyage's stated average, to ${fmt(est.tokens.at3)} at 3)`,
    );
    console.log(
      `requests and time at ${fmt(args.limits.rpm)} RPM / ${fmt(args.limits.tpm)} TPM: ~${fmt(requests)} requests, ` +
        `~${minutes < 120 ? `${Math.ceil(minutes)} min` : `${(minutes / 60).toFixed(1)} h`} (at 4 chars/token)`,
    );
    console.log(`tokens recorded by all runs:  ${fmt(await sumRunTokens(handle.sql))} (crawl_runs; a lower bound of the account's use)`);
    if (est.chunksOtherModel > 0) console.log(`ignored: ${fmt(est.chunksOtherModel)} null chunks of another model label`);
    if (args.dryRun) {
      console.log("dry run: nothing sent, nothing written");
      return;
    }

    const { apiKey, tokenCeiling } = plan!;
    console.log(`budget: --max-tokens ${fmt(args.maxTokens!)}, ${CEILING_ENV} ${fmt(tokenCeiling)}`);
    const result = await runBackfill(
      {
        sql: handle.sql,
        embed: voyageEmbedder({ apiKey, fetch, limits: args.limits, batchSize: args.batchSize }),
        log: (line) => console.log(line),
      },
      { maxTokens: args.maxTokens!, batchSize: args.batchSize, maxRequestTokens: perRequest, tokenCeiling },
    );
    console.log("---");
    console.log(`run ${result.runId ?? "-"}: ${result.status}${result.error ? ` (${result.error})` : ""}`);
    console.log(
      `copied ${fmt(result.copied)} chunks; embedded ${fmt(result.hashesEmbedded)} inputs into ${fmt(result.rowsEmbedded)} chunks; ` +
        `${fmt(result.requests)} requests; ${fmt(result.tokens)} tokens (Voyage usage.total_tokens), ` +
        `stored in crawl_runs.embed_tokens of run ${result.runId ?? "-"}`,
    );
    console.log(`left: ${fmt(result.hashesLeft)} hashes in ${fmt(result.chunksLeft)} chunks`);
    if (result.termStats) console.log(`term_stats: ${fmt(result.termStats.terms)} terms, ${result.termStats.ms} ms`);
    console.log(`wall clock ${((Date.now() - started) / 1000).toFixed(1)} s`);
    if (result.status === "failed") process.exitCode = 1;
    else if (result.status === "budget") process.exitCode = 2;
  } finally {
    await handle.close();
  }
}

main().catch((err: unknown) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
