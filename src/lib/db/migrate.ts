// Applies the SQL migrations in `drizzle/` to a database. PR 1.
//
// Used by `pnpm db:migrate` and by the schema test, so the test exercises the exact path a
// deploy uses. drizzle records applied migrations in `drizzle.__drizzle_migrations`, which makes
// a second run a no-op.

import path from "node:path";
import { fileURLToPath } from "node:url";
import { migrate } from "drizzle-orm/postgres-js/migrator";
import { connect } from "./client";

export const MIGRATIONS_FOLDER = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "../../../drizzle",
);

export async function runMigrations(url: string): Promise<void> {
  // One connection: migrations run in order, inside drizzle's own transaction.
  const handle = connect(url, { max: 1 });
  try {
    await migrate(handle.db, { migrationsFolder: MIGRATIONS_FOLDER });
  } finally {
    await handle.close();
  }
}
