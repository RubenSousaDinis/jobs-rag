// Runs the search service with a given start command, stops it as `docker stop` does (one SIGTERM to
// the command's own process) while a search is in flight and the service is too busy to react at
// once, and reports what the caller of that search got. PR 1i.

import { spawn } from "node:child_process";
import path from "node:path";
import { pathToFileURL } from "node:url";
import type { TestDatabase } from "../../lib/db/test-support/db";
import { APPLICATION_NAME } from "../main";
import { postSearch, sleep, testSecret } from "./http";

export const BLOCK_LOOP = pathToFileURL(path.resolve("src/service/test-support/block-loop.mjs")).href;

export interface StopOutcome {
  /** The search's HTTP status, or null when its connection was cut without an answer. */
  status: number | null;
  /** The command's own exit: what Docker sees. */
  code: number | null;
  out: string;
}

/** Resolves when `probe` is true. No limit of its own: the caller's test timeout is the only clock. */
async function until(probe: () => boolean | Promise<boolean>, gone: () => boolean, out: () => string): Promise<void> {
  while (!(await probe())) {
    if (gone()) throw new Error(`the service exited early:\n${out()}`);
    await sleep(20);
  }
}

export async function stopWithSearchInFlight(command: readonly string[], db: TestDatabase, blockMs: number): Promise<StopOutcome> {
  const secret = testSecret();
  const [bin, ...args] = command;
  // Only PATH is inherited, so no key reaches the child. The repo's `tsx` and this Node stand where
  // the image has its own.
  const env = {
    PATH: [path.resolve("node_modules/.bin"), path.dirname(process.execPath), process.env.PATH ?? ""].join(path.delimiter),
    NODE_OPTIONS: `--import=${BLOCK_LOOP}`,
    TEST_BLOCK_LOOP_MS: String(blockMs),
    DATABASE_URL: db.url,
    SEARCH_SERVICE_SECRET: secret,
    SEARCH_SERVICE_PORT: "0",
    SEARCH_SERVICE_PREWARM_INTERVAL_SECONDS: "0",
  } as unknown as NodeJS.ProcessEnv;
  const child = spawn(bin!, args, { cwd: process.cwd(), env, stdio: "pipe" });
  let out = "";
  child.stdout.on("data", (c: Buffer) => (out += c.toString()));
  child.stderr.on("data", (c: Buffer) => (out += c.toString()));
  let gone = false;
  const exited = new Promise<number | null>((resolve, reject) => {
    child.on("error", reject);
    child.on("exit", (code) => {
      gone = true;
      resolve(code);
    });
  });
  exited.catch(() => (gone = true));
  const wait = (probe: () => boolean | Promise<boolean>) => until(probe, () => gone, () => out);
  const find = (re: RegExp) => Number(re.exec(out)?.[1] ?? 0);

  let releaseLock = () => {};
  let servicePid = 0;
  try {
    await wait(() => find(/listening on port (\d+)/) > 0);
    const port = find(/listening on port (\d+)/);
    servicePid = find(/TEST: script pid (\d+)/);

    // The search waits on a table lock this test holds, so it is in flight for as long as we need.
    let locked = () => {};
    const isLocked = new Promise<void>((r) => (locked = r));
    const release = new Promise<void>((r) => (releaseLock = r));
    const lock = db.sql.begin(async (tx) => {
      await tx`lock table jobs in access exclusive mode`;
      locked();
      await release;
    });
    await isLocked;

    for (let blocks = 1; ; blocks++) {
      let settled = false;
      const answer = postSearch(port, { query: "OCaml", mode: "text" }, secret)
        .then((r) => r.status, () => null)
        .finally(() => (settled = true));
      await wait(async () => {
        if (settled) return true;
        const rows = await db.sql`
          select 1 from pg_stat_activity
          where datname = current_database() and application_name = ${APPLICATION_NAME} and wait_event_type = 'Lock'`;
        return rows.length > 0;
      });
      process.kill(servicePid, "SIGUSR2");
      await wait(() => out.split("TEST: blocked").length > blocks);
      // The service gives a search 4 s. If this machine took longer to get here, that one is over:
      // send another, once the loop runs again. A blocked service can't answer, so past this line
      // the search is still in flight.
      if (settled) {
        await wait(() => out.split("TEST: unblocked").length > blocks);
        continue;
      }

      child.kill("SIGTERM");
      // Let the search finish only once the service has heard the signal (or is gone).
      while (!gone && !out.includes("SIGTERM: finishing requests in flight")) await sleep(5);
      releaseLock();
      await lock;
      const status = await answer;
      return { status, code: await exited, out };
    }
  } finally {
    releaseLock();
    if (!gone) {
      if (servicePid) try { process.kill(servicePid, "SIGKILL"); } catch { /* already gone */ }
      child.kill("SIGKILL");
    }
  }
}
