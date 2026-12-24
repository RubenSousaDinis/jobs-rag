// Counts one page load on the app database, and never gets in the page's way. PR 13e, #10.
//
// Nobody waits for this: src/proxy.ts hands it to `waitUntil` and the page goes on. So every failure
// ends here, as a line in the log at most.
//
// Off unless PAGE_LOADS=on: no connection, no log line. A counted load wakes the app database, whose
// free hours the limits and the CV match need too, so there is a way to stop without a code change.

import "server-only";
import { connect, type DbHandle } from "../db/client";
import { resolveAppDatabaseUrl } from "../db/config";
import { utcDayOf } from "../utc-day";
import { errorKind } from "../search/error-kind";
import { countable } from "./countable";
import { addPageLoad } from "./store";

const LOG_EVERY_MS = 60 * 60_000;

let handle: DbHandle | null = null;
let loggedAt = -Infinity;

function appSql() {
  // Few connections, and a limit at every step. `queryTimeoutSeconds` is the one for a database that
  // takes the connection and then says nothing, which no server-side limit can end.
  handle ??= connect(resolveAppDatabaseUrl(process.env), {
    max: 2,
    connectTimeoutSeconds: 3,
    queueTimeoutSeconds: 3,
    statementTimeoutMs: 1_000,
    queryTimeoutSeconds: 4,
    applicationName: "jobs-rag app: page loads",
  });
  return handle.sql;
}

/** Never rejects. */
export async function countPageLoad(request: { method: string; headers: Headers; nextUrl: { pathname: string } }): Promise<void> {
  if (process.env.PAGE_LOADS?.trim() !== "on") return;
  try {
    const load = countable(request.method, request.nextUrl.pathname, request.headers);
    if (load) await addPageLoad(appSql(), load, utcDayOf(new Date()));
  } catch (error) {
    // The kind only: a message can quote the query, and with it the referrer.
    if (Date.now() - loggedAt < LOG_EVERY_MS) return;
    loggedAt = Date.now();
    console.error("page loads: not counted:", errorKind(error));
  }
}
