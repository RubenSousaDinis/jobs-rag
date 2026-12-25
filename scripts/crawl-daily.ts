// The daily crawl: the `crawler` service of deploy/self-hosted/compose.yaml runs this. PR 11b;
// spec §5.3. The schedule (03:17 UTC, catch-up, reruns and their limit, retries while the lock is
// held) is
// src/lib/schedule/daily.ts; this file wires it to a real crawl.
//
//   CRAWL_DAILY_MAX_TOKENS=800000 VOYAGE_TOKEN_CEILING=... tsx scripts/crawl-daily.ts
//   tsx scripts/crawl-daily.ts --once [--fixtures <dir>]   one crawl now, no schedule (tests, rehearsal)
//
// Settings, all checked before anything connects (one line and exit 1 if wrong):
//   CRAWL_DAILY_MAX_TOKENS  required: each crawl's --max-tokens
//   VOYAGE_TOKEN_CEILING    required when VOYAGE_API_KEY is set (PR 11a)
//   VOYAGE_API_KEY          optional: without it new chunks are written pending, for `pnpm embed`
//   DATABASE_URL            the corpus database
//
// The crawl runs in this process, not a child: the process holding the crawl lock is the one that
// receives SIGTERM. In the container, `init: true` puts tini first, and tini forwards the signal to
// this process; there is no `tsx` command in between, which could kill it before it reacts (PR 1i;
// src/lib/schedule/crawl-daily.test.ts). On SIGTERM it exits at once: Postgres ends the
// session and frees the lock. The next crawl marks this one `failed` (interrupted). In schedule
// mode the next start sees the row still `running` with the lock free and crawls again at once, unless
// the schedule's limit is reached; `--once` never looks. PR 11h.

import path from "node:path";
import { systemClock } from "../src/lib/ashby/client";
import { runCrawl } from "../src/lib/crawl/crawl";
import { createFileFetch, fixtureSlugs } from "../src/lib/crawl/file-fetch";
import { crawlReportLines, readDatabaseCounts } from "../src/lib/crawl/report";
import { readCrawlState } from "../src/lib/crawl/store";
import { connect } from "../src/lib/db/client";
import { resolveDatabaseUrl } from "../src/lib/db/config";
import { EMBEDDING_MODEL_LABEL } from "../src/lib/embedding-config";
import { crawlEmbedPlan, isConfigError } from "../src/lib/rag/embed-preflight";
import { voyageEmbedder } from "../src/lib/rag/embedder";
import { DailyConfigError, LOCK_HELD, parseDailyCap, runSchedule, type Attempt, type DailyDeps } from "../src/lib/schedule/daily";
import { errorKind } from "../src/lib/search/error-kind";

const USAGE = "usage: tsx scripts/crawl-daily.ts [--once] [--fixtures <dir>]";

function parseArgs(argv: readonly string[]): { once: boolean; fixtures: string | null } {
  const args = { once: false, fixtures: null as string | null };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === "--once") args.once = true;
    else if (a === "--fixtures") {
      const dir = argv[++i];
      if (!dir) throw new DailyConfigError(`--fixtures needs a directory\n${USAGE}`);
      args.fixtures = path.resolve(dir);
    } else throw new DailyConfigError(`unknown argument: ${a}\n${USAGE}`);
  }
  return args;
}

const log = (line: string) => console.log(`${new Date().toISOString()} ${line}`);

async function main(): Promise<void> {
  const args = parseArgs(process.argv.slice(2));
  const cap = parseDailyCap(process.env);
  const { apiKey, tokenCeiling } = crawlEmbedPlan(process.env, { noEmbed: false, dryRun: false, maxTokens: cap });
  const embed = apiKey ? voyageEmbedder({ apiKey, fetch }) : undefined;

  for (const signal of ["SIGTERM", "SIGINT"] as const) {
    process.on(signal, () => {
      log(`${signal}: stopping now; a crawl left unfinished is marked interrupted, and the schedule decides whether to run it again`);
      process.exit(143);
    });
  }

  const handle = connect(resolveDatabaseUrl(process.env), { max: 4, applicationName: "jobs-rag-daily-crawl" });
  log(
    `daily crawl: ${embed ? `Voyage ${EMBEDDING_MODEL_LABEL}, ${cap.toLocaleString("en-US")} tokens a day under VOYAGE_TOKEN_CEILING` : "no VOYAGE_API_KEY, new chunks written pending"}`,
  );

  const attempt = async (): Promise<Attempt> => {
    const started = Date.now();
    try {
      const summary = await runCrawl(
        { sql: handle.sql, fetch: args.fixtures ? createFileFetch(args.fixtures) : fetch, clock: systemClock, embed, log },
        {
          slugs: args.fixtures ? await fixtureSlugs(args.fixtures) : null,
          minGapMs: args.fixtures ? 0 : undefined,
          maxEmbedTokens: cap,
          tokenCeiling,
        },
      );
      if (summary.lockHeld) return { kind: "retry", reason: LOCK_HELD };
      for (const line of crawlReportLines(summary, await readDatabaseCounts(handle.sql), Date.now() - started, false)) log(line);
      return { kind: "done" };
    } catch (err) {
      // The database not answering at 03:17 (restarting, say) is worth another try in 15 minutes. If
      // it went away mid-crawl, the row is left `running` and the try counts under the cap (PR 11h).
      return { kind: "retry", reason: `the crawl could not start, or lost the database: ${errorKind(err)}` };
    }
  };

  const deps: DailyDeps = {
    now: () => new Date(),
    sleep: (ms) => new Promise((r) => setTimeout(r, ms)),
    attempt,
    crawlState: () => readCrawlState(handle.sql),
    log,
  };
  try {
    if (args.once) {
      // One attempt, no waiting: a held lock is reported and the exit code says so.
      const result = await attempt();
      if (result.kind === "retry") {
        log(`could not crawl: ${result.reason}`);
        process.exitCode = 1;
      }
    } else {
      await runSchedule(deps);
    }
  } finally {
    await handle.close();
  }
}

main().catch((err: unknown) => {
  // A missing or wrong setting is one readable line, so a restart loop in the logs says why.
  console.error(isConfigError(err) || err instanceof DailyConfigError ? err.message : err);
  process.exit(1);
});
