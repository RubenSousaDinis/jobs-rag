// Stops the search service's shipped command while a search is in flight and the service is busy, and
// reports what the caller of that search got. PR 1i.

import type { TestDatabase } from "../../lib/db/test-support/db";
import { APPLICATION_NAME } from "../main";
import { postSearch, sleep, testSecret } from "./http";
import { spawnShipped } from "./shipped-process";

export interface StopOutcome {
  /** The search's HTTP status, or null when its connection was cut without an answer. */
  status: number | null;
  /** The command's own exit code. */
  code: number | null;
  out: string;
}

/** The service's own line for a search that ended (stage-clock.ts), printed just before its answer is sent. */
const SEARCH_ENDED = /Z search (?:deadline |error )?\d+ms/g;

export async function stopWithSearchInFlight(db: TestDatabase): Promise<StopOutcome> {
  const secret = testSecret();
  const s = spawnShipped("service", {
    env: { DATABASE_URL: db.url, SEARCH_SERVICE_SECRET: secret, SEARCH_SERVICE_PORT: "0", SEARCH_SERVICE_PREWARM_INTERVAL_SECONDS: "0" },
  });
  let releaseLock = () => {};
  try {
    // No time limit here or below: the test's own timeout is the only clock.
    const until = async (probe: () => boolean | Promise<boolean>) => {
      while (!(await probe())) {
        if (s.gone()) throw new Error(`the service exited early:\n${s.out()}`);
        await sleep(20);
      }
    };
    const port = () => Number(/listening on port (\d+)/.exec(s.out())?.[1] ?? 0);
    await until(() => port() > 0);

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

    for (let sent = 1; ; sent++) {
      const ended = () => (s.out().match(SEARCH_ENDED) ?? []).length >= sent;
      const answer = postSearch(port(), { query: "OCaml", mode: "text" }, secret).then((r) => r.status, () => null);
      await until(async () => {
        if (ended()) return true;
        const rows = await db.sql`
          select 1 from pg_stat_activity
          where datname = current_database() and application_name = ${APPLICATION_NAME} and wait_event_type = 'Lock'`;
        return rows.length > 0;
      });
      await s.block();
      // The service gives a search 4 s. If this machine took longer to get here, that one is over by
      // the service's own output: send another.
      if (ended()) {
        await s.release();
        await answer;
        continue;
      }

      await s.sigtermWhileBlocked();
      releaseLock();
      await lock;
      const status = await answer;
      return { status, code: await s.exited, out: s.out() };
    }
  } finally {
    releaseLock();
    await s.cleanUp();
  }
}
