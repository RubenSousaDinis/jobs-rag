// One database driver for the app, the scripts and the tests: postgres.js wrapped by drizzle. PR 1.
//
// Neon's HTTP driver was not chosen: one driver everywhere means a query tested locally is the
// query that runs in production, and postgres.js also works against any plain Postgres (spec §14:
// keep it portable).

import { drizzle, type PostgresJsDatabase } from "drizzle-orm/postgres-js";
import postgres, { type Sql } from "postgres";
import * as schema from "./schema";

export type Db = PostgresJsDatabase<typeof schema>;

export interface DbHandle {
  sql: Sql;
  db: Db;
  close: () => Promise<void>;
}

export interface ConnectOptions {
  max?: number;
  /**
   * Postgres' own `statement_timeout`, sent at connection start (PR 5b). The server cancels any
   * statement that runs longer, even if this process is stuck or gone. Unset: no limit, as the
   * crawl and the embed run need.
   */
  statementTimeoutMs?: number;
  /** Seconds a query may wait for a free connection before it fails (postgres.js `queue_timeout`). */
  queueTimeoutSeconds?: number;
  /** Seconds to open a connection before it fails. postgres.js' default is 30. */
  connectTimeoutSeconds?: number;
  /**
   * Seconds a query may take from here, waiting included (postgres.js `query_timeout`, PR 13e). Unlike
   * `statementTimeoutMs` it also ends a query whose server went silent. Unset: no limit.
   */
  queryTimeoutSeconds?: number;
  /** Shown in `pg_stat_activity`, so an operator (and a test) can tell whose queries are running. */
  applicationName?: string;
  /**
   * Postgres' `search_path`, sent at connection start. PR 6b: the eval runs the production search
   * against schema `eval` with "eval, public", so unqualified `jobs` and `chunks` are the snapshot's
   * and pgvector's types (in public) still resolve. Unset: the server's default.
   */
  searchPath?: string;
  /**
   * Postgres' `default_transaction_read_only`, sent at connection start (PR 5l): every statement on
   * this connection runs in a read-only transaction, so a write fails in the server (SQLSTATE 25006)
   * whatever the code above it does. For tools pointed at the production corpus, like the live bench.
   */
  readOnly?: boolean;
}

export function connect(url: string, options: ConnectOptions = {}): DbHandle {
  const connection: Record<string, string> = {};
  if (options.statementTimeoutMs !== undefined) connection.statement_timeout = String(options.statementTimeoutMs);
  if (options.applicationName !== undefined) connection.application_name = options.applicationName;
  if (options.searchPath !== undefined) connection.search_path = options.searchPath;
  if (options.readOnly) connection.default_transaction_read_only = "on";
  // onnotice silenced: "relation already exists, skipping" notices from migrations are noise.
  const sql = postgres(url, {
    max: options.max ?? 10,
    onnotice: () => {},
    connection,
    ...(options.queueTimeoutSeconds !== undefined ? { queue_timeout: options.queueTimeoutSeconds } : {}),
    ...(options.connectTimeoutSeconds !== undefined ? { connect_timeout: options.connectTimeoutSeconds } : {}),
    ...(options.queryTimeoutSeconds !== undefined ? { query_timeout: options.queryTimeoutSeconds } : {}),
  });
  const db = drizzle(sql, { schema });
  return { sql, db, close: () => sql.end({ timeout: 5 }) };
}
