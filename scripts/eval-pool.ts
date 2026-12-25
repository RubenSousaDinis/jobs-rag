// `pnpm eval:pool`: pool the real gold set's candidates on the snapshot and write the labelling page.
// PR 6b; eval/pool.ts has the why, eval/label-page.ts the page.
//
//   pnpm eval:pool              every ranking in POOL_RUNS; needs every gold query's vector in
//                               eval.query_cache (pnpm eval:seed-queries, once, with a key)
//   pnpm eval:pool --text-only  only the text rankings: runs with no vectors at all
//   pnpm eval:pool --slim       the slim round (decision 2026-12-17): SLIM_IDS only, hybrid's top 5;
//                               needs those queries' vectors. Same files, so the page keeps the
//                               same localStorage origin and the grades already given show
//   pnpm eval:pool --ungraded   the cards nobody has graded in hybrid's top 5 at 256 and at 512 dims
//                               (PR 6e, #56), SLIM_IDS only. Its own files and its own localStorage
//                               key. Prints the total only: the person who grades may read it, and
//                               must not learn anything about where the cards came from
//   pnpm eval:pool --check F    an exported file of that round, no database: exits 1 unless every
//                               committed grade is in F unchanged and every card of the round is graded
//   pnpm eval:pool --split      how many of the round's cards each size showed, no database: refuses
//                               until the committed labels grade them all
//
// Writes only under fixtures/real/ (git-ignored: the pool holds real ad text). No keys, no network.

import { mkdir, readFile, writeFile } from "node:fs/promises";
import { resolveDatabaseUrl } from "../src/lib/db/config";
import { GOLD_REAL } from "../eval/gold-real";
import { labelPageHtml } from "../eval/label-page";
import { CARRY_OVER_GOLD_VERSIONS, goldRealVersion, labelKey, labelsChange, LABELS_FILE, readLabels } from "../eval/labels";
import {
  buildPool,
  LABEL_PAGE,
  POOL_DIR,
  POOL_JSON,
  poolPlan,
  poolSize,
  roundProgress,
  shownBy,
  UNGRADED_PAGE,
  UNGRADED_POOL_JSON,
  UNGRADED_STORE,
  ungradedOnly,
  ungradedRound,
  type Pool,
  type PoolScope,
} from "../eval/pool";
import { cacheOnlyEmbedder, chunkVectorDimensions, CUT_256_INDEX, hasCut256Index, missingQueryVectors, snapshotNow, vectorVariantFor } from "../eval/real";
import { assertSnapshotReady, readManifest, snapshotConnection } from "../eval/snapshot";

const USAGE = "usage: pnpm eval:pool [--text-only | --slim | --ungraded | --check <exported labels file> | --split]";
const SCOPES: Readonly<Record<string, PoolScope>> = { "--text-only": "text-only", "--slim": "slim", "--ungraded": "ungraded" };

/** The ungraded round as `--ungraded` wrote it: the list of cards an export has to cover. */
async function readRound(): Promise<Pool> {
  const text = await readFile(UNGRADED_POOL_JSON, "utf8").catch((err: NodeJS.ErrnoException) => {
    if (err.code === "ENOENT") throw new Error(`no ${UNGRADED_POOL_JSON}, the round's list of cards: run this where pnpm eval:pool --ungraded wrote the page`);
    throw err;
  });
  const round = JSON.parse(text) as Pool;
  if (round.goldVersion !== goldRealVersion()) throw new Error(`${UNGRADED_POOL_JSON} is for gold version ${round.goldVersion}, not ${goldRealVersion()}: run pnpm eval:pool --ungraded again`);
  return round;
}

/** `--check`: says what the exported file would do to the committed grades. Ids only, no ad text. */
async function check(file: string) {
  const exported = await readLabels(GOLD_REAL, file);
  const change = labelsChange(await readLabels(GOLD_REAL), exported);
  const progress = roundProgress(await readRound(), exported.labels);
  console.log(`${file}: ${change.kept} committed grades unchanged, ${change.added.length} new, ${change.lost.length} lost, ${change.changed.length} changed`);
  for (const l of change.lost) console.log(`  lost     ${labelKey(l.q, l.job)}`);
  for (const l of change.changed) console.log(`  changed  ${labelKey(l.q, l.job)}`);
  console.log(`this round: ${progress.graded} of ${progress.cards} cards graded, ${progress.missing} missing`);
  if (change.lost.length || change.changed.length) throw new Error(`not safe to put in place of ${LABELS_FILE}`);
  // The total only: a list by question would tell the grader about the cards.
  if (progress.missing) throw new Error(`not finished: open ${UNGRADED_PAGE} again in the same browser (it starts at the first card without a grade), grade the ${progress.missing} left and export again`);
}

/** `--split`: which size showed the round's cards, once knowing it can't sway a grade. */
async function split() {
  const round = await readRound();
  const { cards, missing } = roundProgress(round, (await readLabels(GOLD_REAL)).labels);
  if (missing) throw new Error(`${missing} of the round's ${cards} cards have no grade in ${LABELS_FILE} yet: the split stays hidden until they do`);
  console.log(`${cards} cards, shown by: ${Object.entries(shownBy(round)).map(([r, n]) => `${r} ${n}`).join(" · ")} (a card both showed counts in both)`);
}

async function main() {
  const args = process.argv.slice(2);
  if (args[0] === "--check") {
    if (args.length !== 2) throw new Error(USAGE);
    return check(args[1]!);
  }
  if (args.length === 1 && args[0] === "--split") return split();
  if (args.length > 1) throw new Error(`one option at a time\n${USAGE}`);
  const scope = args.length === 0 ? "all" : SCOPES[args[0]!];
  if (!scope) throw new Error(`unknown argument ${args[0]}\n${USAGE}`);
  const ungraded = scope === "ungraded";
  const plan = poolPlan(scope);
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
    if (ungraded) {
      // Throws, naming the sizes, on a column that can't be searched at 512.
      vectorVariantFor(await chunkVectorDimensions(handle.sql), 512);
      if (!(await hasCut256Index(handle.sql))) throw new Error(`eval.${CUT_256_INDEX} is missing, so the 256 side would rank by another path than pnpm eval: run pnpm eval --corpus snapshot --mode hybrid once, which builds it`);
    }
    const goldVersion = goldRealVersion();
    const existing = await readLabels(GOLD_REAL);
    if (ungraded && existing.goldVersion !== goldVersion) throw new Error(`${LABELS_FILE} is for gold version ${existing.goldVersion}, not ${goldVersion}: every card would look ungraded`);
    const started = Date.now();
    const pooled = await buildPool(handle.sql, gold, {
      runs,
      embedder: cacheOnlyEmbedder,
      now: snapshotNow(manifest.capturedOn),
      goldVersion,
      capturedOn: manifest.capturedOn,
    });
    const pool = ungraded ? ungradedOnly(pooled, existing.labels) : pooled;
    if (ungraded && pool.queries.length === 0) {
      console.log(`nothing to grade: every card in the top 5 of ${runs.map((r) => r.name).join(" and ")} has a grade. No page written`);
      return;
    }
    const [jsonFile, pageFile] = ungraded ? [UNGRADED_POOL_JSON, UNGRADED_PAGE] : [POOL_JSON, LABEL_PAGE];
    await mkdir(POOL_DIR, { recursive: true });
    const json = JSON.stringify(pool, null, 1);
    const html = labelPageHtml(pool, existing, ungraded ? { round: ungradedRound(pool), store: UNGRADED_STORE } : { round: plan.round, carryOver: CARRY_OVER_GOLD_VERSIONS });
    await writeFile(jsonFile, json);
    await writeFile(pageFile, html);

    const labelled = new Set(existing.goldVersion === goldVersion ? existing.labels.map((l) => labelKey(l.q, l.job)) : []);
    const size = poolSize(pool, labelled);
    console.log(`snapshot: ${snap.jobs} jobs, ${snap.chunks} chunks · gold ${goldVersion} · ${gold.length} of ${GOLD_REAL.length} queries · runs (pooled depth): ${runs.map((r) => `${r.name} ${r.depth}`).join(", ")}`);
    console.log(`pooled in ${((Date.now() - started) / 1000).toFixed(1)} s`);
    if (!ungraded) for (const q of pool.queries) console.log(`  ${q.id.padEnd(4)} ${String(q.candidates.length).padStart(3)} candidates  ${q.query.length > 60 ? `${q.query.slice(0, 57)}...` : q.query}`);
    const per = pool.queries.map((q) => q.candidates.length).sort((a, b) => a - b);
    if (ungraded) console.log(`cards to grade: ${size.judgements}`);
    else console.log(`judgements: ${size.judgements} (${size.done} already labelled), per query min ${per[0]} · median ${per[Math.floor(per.length / 2)]} · max ${per.at(-1)}`);
    if (!ungraded) console.log(`found by one run only: ${Object.entries(size.perRun).map(([r, n]) => `${r} ${n}`).join(" · ") || "none"}`);
    const left = size.judgements - size.done;
    console.log(`at 15-20 s a judgement: ${Math.round((left * 15) / 60)}-${Math.round((left * 20) / 60)} min of labelling`);
    console.log(`wrote ${jsonFile} (${(Buffer.byteLength(json) / 1024).toFixed(0)} KB) and ${pageFile} (${(Buffer.byteLength(html) / 1024).toFixed(0)} KB): open the page in a browser`);
  } finally {
    await handle.close();
  }
}

main().catch((err: unknown) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
