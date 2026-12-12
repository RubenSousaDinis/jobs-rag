// `pnpm crawl [--limit N] [--dry-run] [--fixtures <dir>]`. PR 3; lesson 01; spec §5.3.
//
//   pnpm crawl --limit 20               20 live boards from Ashby (md5(slug) order), politely
//   pnpm crawl --fixtures fixtures/synthetic   no network: <dir>/<slug>.json answers each board
//   pnpm crawl --fixtures fixtures/synthetic --dry-run   print the plan, write nothing
//
// No embedder yet: chunks are written with `embedding = null` and reported as pending. PR 4b passes
// the Voyage client here. Exits non-zero when the run is `aborted` or `failed`.

import path from "node:path";
import { systemClock } from "../src/lib/ashby/client";
import { runCrawl } from "../src/lib/crawl/crawl";
import { createFileFetch, fixtureSlugs } from "../src/lib/crawl/file-fetch";
import { connect } from "../src/lib/db/client";
import { resolveDatabaseUrl } from "../src/lib/db/config";

interface Args {
  limit: number | null;
  dryRun: boolean;
  fixtures: string | null;
}

function parseArgs(argv: readonly string[]): Args {
  const args: Args = { limit: null, dryRun: false, fixtures: null };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === "--dry-run") args.dryRun = true;
    else if (a === "--limit") {
      const n = Number(argv[++i]);
      if (!Number.isInteger(n) || n < 1) throw new Error("--limit needs a positive integer");
      args.limit = n;
    } else if (a === "--fixtures") {
      const dir = argv[++i];
      if (!dir) throw new Error("--fixtures needs a directory");
      args.fixtures = path.resolve(dir);
    } else throw new Error(`unknown argument: ${a}\nusage: pnpm crawl [--limit N] [--dry-run] [--fixtures <dir>]`);
  }
  return args;
}

async function main(): Promise<void> {
  const args = parseArgs(process.argv.slice(2));
  const handle = connect(resolveDatabaseUrl(process.env), { max: 4 });
  const started = Date.now();
  try {
    const summary = await runCrawl(
      {
        sql: handle.sql,
        fetch: args.fixtures ? createFileFetch(args.fixtures) : fetch,
        clock: systemClock,
        log: (line) => console.log(line),
      },
      {
        limit: args.limit,
        dryRun: args.dryRun,
        slugs: args.fixtures ? await fixtureSlugs(args.fixtures) : null,
        minGapMs: args.fixtures ? 0 : undefined,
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
    console.log(`run ${summary.runId ?? "(dry run, no row)"}: ${summary.status}${summary.error ? ` (${summary.error})` : ""}`);
    console.log(
      `boards ${c.tenants}: ok ${c.ok}, not_modified ${c.notModified}, failed ${c.failed}; ` +
        `HTTP statuses: ${[...statuses.entries()].map(([k, v]) => `${k}×${v}`).join(", ") || "-"}`,
    );
    console.log(
      `jobs +${c.jobsAdded} ~${c.jobsUpdated} -${c.jobsDeleted} (planned deletions ${summary.deletionsPlanned}, ` +
        `${(summary.deleteShare * 100).toFixed(1)}% of ${summary.totalJobsAtStart}); ` +
        `chunks embedded ${c.chunksEmbedded} (${c.embedTokens} tokens), written pending ${summary.chunksPending}`,
    );
    console.log(`requests ${summary.requests}; wall clock ${((Date.now() - started) / 1000).toFixed(1)} s`);
    console.log(`database now: jobs ${counts?.jobs}, chunks ${counts?.chunks} (${counts?.pending} without a vector)`);
    if (summary.status !== "ok") process.exitCode = 1;
  } finally {
    await handle.close();
  }
}

main().catch((err: unknown) => {
  console.error(err);
  process.exit(1);
});
