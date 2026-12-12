// `pnpm tenants:sync`: adds new boards from openroles' tenant list and seeds/ashby-extra.txt to
// `companies`. PR 3; lesson 01; spec §5.1. One request to GitHub; nothing is ever removed.

import { readFile } from "node:fs/promises";
import path from "node:path";
import { USER_AGENT } from "../src/lib/ashby/client";
import { parseSeeds, parseTenants, syncTenants, TENANTS_URL } from "../src/lib/crawl/tenants";
import { connect } from "../src/lib/db/client";
import { resolveDatabaseUrl } from "../src/lib/db/config";

const SEEDS_FILE = path.join(process.cwd(), "seeds", "ashby-extra.txt");

async function main(): Promise<void> {
  const seeds = parseSeeds(await readFile(SEEDS_FILE, "utf8"));
  const response = await fetch(TENANTS_URL, { headers: { "User-Agent": USER_AGENT, Accept: "application/json" } });
  if (!response.ok) throw new Error(`GET ${TENANTS_URL}: HTTP ${response.status}`);
  const tenants = parseTenants(await response.json());
  console.log(
    `openroles: ${tenants.live.length} live, ${tenants.notLive} not live (skipped), ${tenants.invalid} invalid; ` +
      `seeds: ${seeds.length}`,
  );

  const handle = connect(resolveDatabaseUrl(process.env), { max: 1 });
  try {
    const result = await syncTenants(handle.sql, tenants.live, seeds);
    const [row] = await handle.sql<{ n: number }[]>`select count(*)::int as n from companies`;
    console.log(
      `inserted: ${result.openrolesInserted} openroles, ${result.seedInserted} seed; ` +
        `already known: ${result.alreadyKnown}; companies now: ${row?.n ?? 0}`,
    );
  } finally {
    await handle.close();
  }
}

main().catch((err: unknown) => {
  console.error(err);
  process.exit(1);
});
