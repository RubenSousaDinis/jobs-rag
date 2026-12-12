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

export function connect(url: string, options: { max?: number } = {}): DbHandle {
  // onnotice silenced: "relation already exists, skipping" notices from migrations are noise.
  const sql = postgres(url, { max: options.max ?? 10, onnotice: () => {} });
  const db = drizzle(sql, { schema });
  return { sql, db, close: () => sql.end({ timeout: 5 }) };
}
