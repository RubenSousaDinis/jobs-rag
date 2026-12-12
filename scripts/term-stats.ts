// `pnpm term-stats`: rebuild term_stats and corpus_stats now. PR 4b; spec §7.
//
// The crawl and `pnpm embed` already rebuild them at the end; this is for a database that was
// filled before they did (the pilot), and for measuring the rebuild. Text only: needs no key.

import { connect } from "../src/lib/db/client";
import { resolveDatabaseUrl } from "../src/lib/db/config";
import { rebuildTermStats } from "../src/lib/rag/term-stats";

async function main(): Promise<void> {
  const handle = connect(resolveDatabaseUrl(process.env), { max: 1 });
  try {
    const r = await rebuildTermStats(handle.sql);
    const [size] = await handle.sql<{ total: string; heap: string; indexes: string }[]>`
      select pg_size_pretty(pg_total_relation_size('term_stats')) as total,
             pg_size_pretty(pg_relation_size('term_stats')) as heap,
             pg_size_pretty(pg_indexes_size('term_stats')) as indexes`;
    console.log(`term_stats: ${r.terms.toLocaleString("en-US")} terms over ${r.chunkCount.toLocaleString("en-US")} chunks in ${r.ms} ms`);
    console.log(`size: ${size?.total} total (heap ${size?.heap}, primary key ${size?.indexes})`);
  } finally {
    await handle.close();
  }
}

main().catch((err: unknown) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
