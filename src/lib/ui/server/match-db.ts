// The app database pool for the CV match: the route's limit and ledger queries, and the page's
// availability read. PR 10c. One pool per server instance, opened on first use, as search-limit.ts
// does for the search limit.
//
// Short connect and queue limits for the same reason as there: postgres.js waits 30 s for a
// connection by default, and a database that is down must cost a visitor a moment. The statement
// limit is longer than the search limit's, because `reserve` (llm/budget.ts) waits on an advisory
// lock behind other reservations; each holds it for two short statements.

import "server-only";
import { connect, type DbHandle } from "../../db/client";
import { resolveAppDatabaseUrl } from "../../db/config";

type Env = Readonly<Record<string, string | undefined>>;

let handle: DbHandle | null = null;

/**
 * The app database (APP_DATABASE_URL, else DATABASE_URL; PR 1b): the budget's ledger lives next to
 * the limits. Throws when neither is set in production (db/config.ts); callers treat that as config.
 */
export function matchSql(env: Env) {
  handle ??= connect(resolveAppDatabaseUrl(env), {
    max: 5,
    connectTimeoutSeconds: 2,
    queueTimeoutSeconds: 5,
    statementTimeoutMs: 5_000,
    applicationName: "jobs-rag app: cv match",
  });
  return handle.sql;
}
