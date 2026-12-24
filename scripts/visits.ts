// `pnpm visits [--days N]`: page loads per day, by path and by the site they came from. PR 13e, #10.
// Reads the app database (APP_DATABASE_URL, else DATABASE_URL) on a connection that can't write.

import { connect } from "../src/lib/db/client";
import { resolveAppDatabaseUrl } from "../src/lib/db/config";
import { utcDayOf } from "../src/lib/utc-day";
import { formatReport, parseDays } from "../src/lib/page-loads/report";
import { readPageLoads } from "../src/lib/page-loads/store";
import { errorKind } from "../src/lib/search/error-kind";

async function main(): Promise<void> {
  const days = parseDays(process.argv.slice(2));
  const { sql, close } = connect(resolveAppDatabaseUrl(process.env), { max: 1, readOnly: true, applicationName: "jobs-rag visits" });
  try {
    console.log(formatReport(await readPageLoads(sql, utcDayOf(new Date()), days), days));
  } catch (error) {
    if (errorKind(error) !== "42P01") throw error;
    throw new Error("This database has no page_loads table yet: run `pnpm db:migrate --app` on it first.");
  } finally {
    await close();
  }
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
