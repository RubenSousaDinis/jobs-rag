// `pnpm eval:pool`: pool the real gold set's candidates on the snapshot and write the labelling page.
// PR 6b; eval/pool.ts has the why, eval/label-page.ts the page.
//
//   pnpm eval:pool              every ranking in POOL_RUNS; needs every gold query's vector in
//                               eval.query_cache (pnpm eval:seed-queries, once, with a key)
//   pnpm eval:pool --text-only  only the text rankings: runs with no vectors at all
//   pnpm eval:pool --slim       the slim round (decision 2026-12-17): SLIM_IDS only, hybrid's top 5;
//                               needs those queries' vectors. Same files, so the page keeps the
//                               same localStorage origin and the grades already given show
//
// Writes only under fixtures/real/ (git-ignored: the pool holds real ad text). No keys, no network.

import { mkdir, writeFile } from "node:fs/promises";
import { resolveDatabaseUrl } from "../src/lib/db/config";
import { GOLD_REAL } from "../eval/gold-real";
import { labelPageHtml } from "../eval/label-page";
import { CARRY_OVER_GOLD_VERSIONS, goldRealVersion, readLabels } from "../eval/labels";
import { buildPool, LABEL_PAGE, POOL_DIR, POOL_JSON, poolPlan, poolSize } from "../eval/pool";
import { cacheOnlyEmbedder, missingQueryVectors, snapshotNow } from "../eval/real";
import { assertSnapshotReady, readManifest, snapshotConnection } from "../eval/snapshot";

const USAGE = "usage: pnpm eval:pool [--text-only | --slim]";

async function main() {
  const args = process.argv.slice(2);
  for (const a of args) if (a !== "--text-only" && a !== "--slim") throw new Error(`unknown argument ${a}\n${USAGE}`);
  if (args.includes("--text-only") && args.includes("--slim")) throw new Error(`--text-only and --slim don't go together\n${USAGE}`);
  const plan = poolPlan(args.includes("--slim") ? "slim" : args.includes("--text-only") ? "text-only" : "all");
  const { gold, runs } = plan;
  const manifest = await readManifest();
  if (!manifest) throw new Error("no eval/snapshot-manifest.json: run pnpm eval:snapshot first");

  const handle = snapshotConnection(resolveDatabaseUrl(process.env));
  try {
    const snap = await assertSnapshotReady(handle.sql);
    if (plan.needsVectors) {
      const missing = await missingQueryVectors(handle.sql, gold);
      if (missing.length) {
        throw new Error(`${missing.length} of ${gold.length} gold queries have no vector in eval.query_cache (${missing.join(", ")}): run pnpm eval:seed-queries with VOYAGE_API_KEY, or pool with --text-only`);
      }
    }
    const goldVersion = goldRealVersion();
    const existing = await readLabels(GOLD_REAL);
    const started = Date.now();
    const pool = await buildPool(handle.sql, gold, {
      runs,
      embedder: cacheOnlyEmbedder,
      now: snapshotNow(manifest.capturedOn),
      goldVersion,
      capturedOn: manifest.capturedOn,
    });
    await mkdir(POOL_DIR, { recursive: true });
    const json = JSON.stringify(pool, null, 1);
    const html = labelPageHtml(pool, existing, { round: plan.round, carryOver: CARRY_OVER_GOLD_VERSIONS });
    await writeFile(POOL_JSON, json);
    await writeFile(LABEL_PAGE, html);

    const labelled = new Set(existing.goldVersion === goldVersion ? existing.labels.map((l) => `${l.q} ${l.job}`) : []);
    const size = poolSize(pool, labelled);
    console.log(`snapshot: ${snap.jobs} jobs, ${snap.chunks} chunks · gold ${goldVersion} · ${gold.length} of ${GOLD_REAL.length} queries · runs (pooled depth): ${runs.map((r) => `${r.name} ${r.depth}`).join(", ")}`);
    console.log(`pooled in ${((Date.now() - started) / 1000).toFixed(1)} s`);
    for (const q of pool.queries) console.log(`  ${q.id.padEnd(4)} ${String(q.candidates.length).padStart(3)} candidates  ${q.query.length > 60 ? `${q.query.slice(0, 57)}...` : q.query}`);
    const per = pool.queries.map((q) => q.candidates.length).sort((a, b) => a - b);
    console.log(`judgements: ${size.judgements} (${size.done} already labelled), per query min ${per[0]} · median ${per[Math.floor(per.length / 2)]} · max ${per.at(-1)}`);
    console.log(`found by one run only: ${Object.entries(size.perRun).map(([r, n]) => `${r} ${n}`).join(" · ") || "none"}`);
    const left = size.judgements - size.done;
    console.log(`at 15-20 s a judgement: ${Math.round((left * 15) / 60)}-${Math.round((left * 20) / 60)} min of labelling`);
    console.log(`wrote ${POOL_JSON} (${(Buffer.byteLength(json) / 1024).toFixed(0)} KB) and ${LABEL_PAGE} (${(Buffer.byteLength(html) / 1024).toFixed(0)} KB): open the page in a browser`);
  } finally {
    await handle.close();
  }
}

main().catch((err: unknown) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
