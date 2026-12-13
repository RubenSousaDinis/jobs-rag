// `pnpm db:migrate`: applies pending migrations to DATABASE_URL (the corpus database), or to the
// local Docker database when it is unset. PR 1.
// `pnpm db:migrate --app`: the same migrations on the app database, APP_DATABASE_URL (falling back
// to DATABASE_URL). PR 1b; spec §14: both databases share one schema.

import { migrationTarget } from "../src/lib/db/config";
import { runMigrations } from "../src/lib/db/migrate";

let target: ReturnType<typeof migrationTarget>;
try {
  target = migrationTarget(process.argv.slice(2), process.env);
} catch (error) {
  console.error(error instanceof Error ? error.message : String(error));
  process.exit(1);
}
// Print where, without the password: CI logs and terminal scrollback are not places for secrets.
const where = new URL(target.url);
where.password = where.password ? "***" : "";

try {
  await runMigrations(target.url);
  console.log(`migrations applied to the ${target.database} database: ${where.toString()}`);
} catch (error) {
  console.error(`migration failed on the ${target.database} database: ${where.toString()}`);
  console.error(error);
  process.exit(1);
}
