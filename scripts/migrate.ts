// `pnpm db:migrate`: applies pending migrations to DATABASE_URL, or to the local Docker database
// when it is unset. PR 1.

import { resolveDatabaseUrl } from "../src/lib/db/config";
import { runMigrations } from "../src/lib/db/migrate";

const url = resolveDatabaseUrl(process.env);
// Print where, without the password: CI logs and terminal scrollback are not places for secrets.
const where = new URL(url);
where.password = where.password ? "***" : "";

try {
  await runMigrations(url);
  console.log(`migrations applied to ${where.toString()}`);
} catch (error) {
  console.error(`migration failed on ${where.toString()}`);
  console.error(error);
  process.exit(1);
}
