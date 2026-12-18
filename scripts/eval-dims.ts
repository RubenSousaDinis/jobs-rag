// `pnpm eval:dims`: the 512 → 256 gate (PR 1g, #68), scripts/sql/eval-dims.sql through the app's
// own connection, for anyone without psql. Same SQL, same rows. Read-only; run it before migration
// 0004, while chunks still hold 512-d vectors. No key, no API call.

import { connect } from "../src/lib/db/client";
import { resolveDatabaseUrl } from "../src/lib/db/config";
import { runEvalDims } from "../src/lib/rag/eval-dims";

async function main(): Promise<void> {
  const handle = connect(resolveDatabaseUrl(process.env), { max: 1 });
  try {
    const rows = await runEvalDims(handle.sql);
    if (rows.length === 0) console.log("no query_cache rows with a voyage-4@512 vector: nothing to compare");
    for (const r of rows) console.log(`${r.method.padEnd(8)} ${r.query.padEnd(48)} overlap@10 ${r.overlap_at_10 ?? "-"}  spearman ${r.spearman ?? "-"}`);
  } finally {
    await handle.close();
  }
}

main().catch((err: unknown) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
