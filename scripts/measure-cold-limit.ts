// `pnpm measure:cold-limit --idle-minutes 10 [--samples 5]`: what the first limit check costs after
// the app database has been idle. PR 1b; spec §14 ("to measure: Neon's wake-up after 5 idle
// minutes adds to the first limit check").
//
//   APP_DATABASE_URL=<app database URL> IP_HASH_SECRET=<secret> pnpm measure:cold-limit --idle-minutes 10
//
// Each sample: wait the idle period with no connection open, open a fresh pool with the app's own
// settings (as a cold server instance would), time one search-limit check (the limiter's real
// transaction), then time a second on the same connection for comparison, and close.
//
// It writes what a visitor's search would: rate_limits rows for one documentation address
// (192.0.2.1, TEST-NET-1, hashed like any other), two per sample, which count against the site's
// global search window. The connect time limit is raised to 30 s so a slow wake is measured, not
// cut off; the line says when a check took longer than the app's own LIMIT_TIMEOUT_MS, which in the
// app would have degraded that search to words only.
//
// APP_DATABASE_URL is required (no fallback), so it can never measure the local default database by
// accident. Prints numbers only, never the URL or the secret.

import { connect } from "../src/lib/db/client";
import { limitRequest } from "../src/lib/limits/rate-limit";
import { errorKind } from "../src/lib/search/error-kind";
import { LIMIT_TIMEOUT_MS } from "../src/lib/limits/timeout";
import { positiveNumber, summaryLine } from "./measure-format";

const MEASURE_IP = "192.0.2.1";
const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

async function main(): Promise<void> {
  const args = process.argv.slice(2);
  const idleMinutes = positiveNumber(args, "--idle-minutes");
  const samples = Math.floor(positiveNumber(args, "--samples", 5));
  const url = process.env.APP_DATABASE_URL?.trim();
  if (!url) throw new Error("APP_DATABASE_URL is not set");
  if (!process.env.IP_HASH_SECRET?.trim()) throw new Error("IP_HASH_SECRET is not set: without it the limiter refuses before touching the database");

  console.log(`${samples} samples, ${idleMinutes} idle minutes before each; app limit ${LIMIT_TIMEOUT_MS} ms`);
  const firsts: number[] = [];
  const warms: number[] = [];
  for (let i = 1; i <= samples; i++) {
    await sleep(idleMinutes * 60_000);
    const handle = connect(url, { max: 1, connectTimeoutSeconds: 30, statementTimeoutMs: 30_000, applicationName: "jobs-rag measure: cold limit" });
    try {
      // The limiter never throws: a database it can't reach comes back as `unavailable`, which is a
      // failed sample, not a fast one.
      let failure = "unknown";
      const check = async () => {
        const started = performance.now();
        const result = await limitRequest(
          { sql: handle.sql, clock: { now: () => Date.now() }, env: process.env, onError: (e) => (failure = errorKind(e)) },
          { action: "search", ip: MEASURE_IP },
        );
        const cause = !result.ok && result.reason === "unavailable" ? result.cause : null;
        return { ms: performance.now() - started, outcome: result.ok ? "ok" : result.reason, cause };
      };
      const first = await check();
      if (first.outcome === "unavailable") {
        // config: IP_HASH_SECRET too short, refused before any query; database: the error's kind.
        console.log(`sample ${i}: failed (${first.cause}${first.cause === "database" ? `: ${failure}` : ""})`);
        continue;
      }
      const warm = await check();
      firsts.push(first.ms);
      if (warm.outcome !== "unavailable") warms.push(warm.ms);
      const over = first.ms > LIMIT_TIMEOUT_MS ? "yes" : "no";
      console.log(`sample ${i}: first ${Math.round(first.ms)} ms (${first.outcome}; over the app's limit: ${over}), then ${Math.round(warm.ms)} ms (${warm.outcome})`);
    } finally {
      await handle.close();
    }
  }
  console.log(`first check after idle: ${summaryLine(firsts)}`);
  console.log(`second check, same connection: ${summaryLine(warms)}`);
}

main().catch((error: unknown) => {
  // The error's name or code only: a driver message can carry the host.
  const code = (error as { code?: unknown } | null)?.code;
  console.error(error instanceof Error && !code && /is (not set|required)|must be/.test(error.message) ? error.message : `failed: ${typeof code === "string" ? code : error instanceof Error ? error.name : "unknown"}`);
  process.exit(1);
});
