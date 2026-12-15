// `pnpm eval:seed-queries`: embed the real gold set's queries once, into eval.query_cache. PR 6b.
// The only eval command that needs VOYAGE_API_KEY; afterwards every eval and pool run is keyless.
//
// Cost: one Voyage query embedding per gold query not yet cached (~31 queries, a few hundred
// tokens on the free tier). It refuses past MAX_TOKENS_ESTIMATE, so a bug can't spend more.
// Writes only to eval.query_cache (snapshot connection; assertSnapshotReady checks).

import { resolveDatabaseUrl } from "../src/lib/db/config";
import { embedQuery, voyageQueryEmbedder } from "../src/lib/rag/query-cache";
import { GOLD_REAL } from "../eval/gold-real";
import { missingQueryVectors, searchedText } from "../eval/real";
import { assertSnapshotReady, snapshotConnection } from "../eval/snapshot";

/** A generous ceiling: 31 queries at ~4 characters a token is ~1,100 tokens. */
const MAX_TOKENS_ESTIMATE = 5_000;

async function main() {
  const key = process.env.VOYAGE_API_KEY?.trim();
  if (!key) throw new Error("VOYAGE_API_KEY is not set: this is the one eval command that needs it");
  const handle = snapshotConnection(resolveDatabaseUrl(process.env), 1);
  try {
    await assertSnapshotReady(handle.sql);
    const missing = new Set(await missingQueryVectors(handle.sql, GOLD_REAL));
    const todo = GOLD_REAL.filter((q) => missing.has(q.id));
    const estimate = Math.ceil(todo.reduce((n, q) => n + searchedText(q).length, 0) / 4);
    console.log(`${todo.length} of ${GOLD_REAL.length} gold queries to embed, ~${estimate} tokens estimated`);
    if (estimate > MAX_TOKENS_ESTIMATE) throw new Error(`estimate ${estimate} tokens is over the ${MAX_TOKENS_ESTIMATE} ceiling: refusing`);
    const embedder = voyageQueryEmbedder({ apiKey: key, fetch });
    let tokens = 0;
    for (const q of todo) {
      const r = await embedQuery(handle.sql, embedder, searchedText(q));
      tokens += r.tokens;
      console.log(`  ${q.id} ${r.source} ${r.tokens} tokens`);
    }
    const still = await missingQueryVectors(handle.sql, GOLD_REAL);
    console.log(`Voyage tokens spent: ${tokens} (log them in docs/company/factory-log.md) · still missing: ${still.length ? still.join(", ") : "none"}`);
    if (still.length) process.exitCode = 1;
  } finally {
    await handle.close();
  }
}

main().catch((err: unknown) => {
  // The message only: a provider error's message names its kind, never the key.
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
