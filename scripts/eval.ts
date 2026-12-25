// `pnpm eval --corpus fixture`: the fixture gold set through the production search, scored at job
// level. PR 6a; lesson 07. Ported from vagas (scripts/eval.ts): the per-query lines, the summary
// line, the --save convention.
//
//   pnpm eval --corpus fixture                  every mode it can run (text, and vector and hybrid
//                                               once fixture vectors are committed)
//   pnpm eval --corpus fixture --mode text      one mode
//   pnpm eval --corpus fixture --stale-factor 1 the search without PR 5q's rank-down of old ads (any
//                                               factor from 0 to 1; the app's is group.ts, STALE_FACTOR).
//                                               Refused with --save
//   pnpm eval --corpus fixture --save           also append one row per mode to eval/results.json
//                                               and docs/eval-results.md; since PR 12a a row also
//                                               carries each query's ranks, the worked example's
//                                               cards and the corpus counts (eval/results.ts)
//
// No keys, no network, $0: the corpus loads from fixtures/corpus into a throwaway database
// (jobsrag_test_eval_*, dropped at the end), never the jobsrag database; query vectors come from a
// committed file, not from Voyage. Without --save nothing is written anywhere.
//
// PR 6b: the real snapshot (eval/snapshot.ts) and the real gold set (eval/gold-real.ts + its labels):
//
//   pnpm eval --corpus snapshot [--mode m] [--variant v] [--grouping g] [--strict] [--save]
//       --variant  chunk-df (default) | job-df | all-then-any: the common-word candidates (search.ts)
//       --grouping best-chunk (default) | top3-sum
//       --strict   a right answer is a job graded 2 (default: graded 1 or 2)
//   Keyless once eval.query_cache holds the gold queries (pnpm eval:seed-queries). Reads schema eval
//   only. With no labels yet it says so and exits 1. --save refuses variant and strict runs: the
//   /eval page can't tell them from the baseline rows yet (PR 6b part 2).
//
// PR 6d: the slim round and the 512 → 256 check (#72, #113):
//
//   pnpm eval --corpus snapshot --mode hybrid [--dims 256|512] [--save]
//       The labelled round is read off the labels (eval/real.ts, labelledRound): while only the 15
//       SLIM_IDS are labelled, the run is those 15, a question with no right answer included (at 0),
//       and it also prints the pooled headline: right in the top 5, hit@5, MRR (pooledMetrics).
//       --dims  the size the vector side searches at, default EMBEDDING_DIMENSIONS (256, deployed).
//               On the pilot eval.chunks still holds 512 values (no migration 0004 there): 512 searches
//               them as stored, 256 cuts both sides at query time as PR 1g does, through an HNSW
//               index on the cut that the first such run adds to schema eval (ensureCut256Index).
//       --save  in the slim round, only for the pooled mode (hybrid) at the deployed size: the row is
//               marked `pooled`, and /eval leads with what its labels can measure. Refuses --dims 512.
// Not here: the 512 vs 1,024 dimension variant (needs a re-embed, a Voyage spend).

import { execFileSync } from "node:child_process";
import { GOLD_FIXTURE } from "../eval/gold-fixture";
import {
  answerJobs,
  answerLabels,
  appendResults,
  fixtureByAge,
  fixtureCorpusStats,
  fixtureDatabase,
  formatRun,
  GOLD_FIXTURE_FILE,
  prepareVectors,
  resultsMarkdownRow,
  runFixtureEval,
  runGoldEval,
  savedExample,
  savedQueries,
} from "../eval/run";
import { formatByAge } from "../eval/by-age";
import { goldVersion, K, MODES, resultRow, type Mode, type SavedQuery } from "../eval/score";
import { GOLD_REAL, SLIM_IDS } from "../eval/gold-real";
import { answersFromLabels, goldAndLabelsVersion, goldRealVersion, GOLD_REAL_FILE, LABELS_FILE, readLabels } from "../eval/labels";
import {
  cacheOnlyEmbedder,
  chunkVectorDimensions,
  CUT_256_INDEX,
  ensureCut256Index,
  labelledRound,
  missingQueryVectors,
  scorableGold,
  snapshotCorpusStats,
  snapshotNow,
  unjudgedInTop,
  vectorVariantFor,
} from "../eval/real";
import { pooledMetrics, POOLED_TOP } from "../eval/results";
import { SLIM_POOLED_AT_DIMENSIONS } from "../eval/pool";

/** A pooled run's saved ranks with each question's count of ungraded cards in the top 5 (CTO review, PR 191). */
const withUnjudged = (qs: SavedQuery[], byQuery: ReadonlyMap<string, number>): SavedQuery[] => qs.map((q) => ({ ...q, unjudged: byQuery.get(q.id) ?? 0 }));
import { EMBEDDING_DIMENSIONS, EMBEDDING_REQUEST_DIMENSIONS } from "../src/lib/embedding-config";
import { assertSnapshotReady, readManifest, snapshotConnection } from "../eval/snapshot";
import { resolveDatabaseUrl } from "../src/lib/db/config";
import { GROUPINGS, type Grouping } from "../src/lib/rag/group";
import { TEXT_VARIANTS, type TextVariant } from "../src/lib/rag/search";

const USAGE =
  "usage: pnpm eval --corpus fixture [--mode text|vector|hybrid] [--stale-factor 0..1] [--save]\n" +
  "       pnpm eval --corpus snapshot [--mode text|vector|hybrid] [--variant chunk-df|job-df|all-then-any] [--grouping best-chunk|top3-sum] [--strict] [--dims 256|512] [--save]";

interface Args {
  corpus: "fixture" | "snapshot";
  mode: Mode | null;
  save: boolean;
  text: TextVariant;
  grouping: Grouping;
  strict: boolean;
  dims: number;
  /** Null: the app's own factor. */
  staleFactor: number | null;
}

function parseArgs(argv: readonly string[]): Args {
  let corpus: string | null = null;
  let mode: Mode | null = null;
  let save = false;
  let text: TextVariant = "chunk-df";
  let grouping: Grouping = "best-chunk";
  let strict = false;
  let dims = EMBEDDING_DIMENSIONS;
  let staleFactor: number | null = null;
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i]!;
    if (a === "--corpus") corpus = argv[++i] ?? null;
    else if (a === "--mode") {
      const m = argv[++i];
      if (!MODES.includes(m as Mode)) throw new Error(`--mode takes ${MODES.join(", ")}\n${USAGE}`);
      mode = m as Mode;
    } else if (a === "--variant") {
      const v = argv[++i];
      if (!TEXT_VARIANTS.includes(v as TextVariant)) throw new Error(`--variant takes ${TEXT_VARIANTS.join(", ")}\n${USAGE}`);
      text = v as TextVariant;
    } else if (a === "--grouping") {
      const g = argv[++i];
      if (!GROUPINGS.includes(g as Grouping)) throw new Error(`--grouping takes ${GROUPINGS.join(", ")}\n${USAGE}`);
      grouping = g as Grouping;
    } else if (a === "--dims") {
      const d = Number(argv[++i]);
      if (d !== EMBEDDING_DIMENSIONS && d !== EMBEDDING_REQUEST_DIMENSIONS) throw new Error(`--dims takes ${EMBEDDING_DIMENSIONS} or ${EMBEDDING_REQUEST_DIMENSIONS}\n${USAGE}`);
      dims = d;
    } else if (a === "--stale-factor") {
      const raw = argv[++i] ?? "";
      const n = Number(raw);
      if (raw.trim() === "" || !(n >= 0 && n <= 1)) throw new Error(`--stale-factor takes a number from 0 to 1\n${USAGE}`);
      staleFactor = n;
    } else if (a === "--strict") strict = true;
    else if (a === "--save") save = true;
    else throw new Error(`unknown argument ${a}\n${USAGE}`);
  }
  if (corpus !== "fixture" && corpus !== "snapshot") throw new Error(USAGE);
  const variantAsked = text !== "chunk-df" || grouping !== "best-chunk" || strict || dims !== EMBEDDING_DIMENSIONS;
  if (corpus === "fixture" && variantAsked) throw new Error(`--variant, --grouping, --strict and --dims are for --corpus snapshot\n${USAGE}`);
  if (corpus === "snapshot" && staleFactor !== null) throw new Error(`--stale-factor is for --corpus fixture\n${USAGE}`);
  if (save && staleFactor !== null) throw new Error("--save refuses --stale-factor: only the search the app runs is saved");
  if (save && variantAsked) {
    throw new Error(`--save refuses variant, --strict and --dims ${EMBEDDING_REQUEST_DIMENSIONS} runs: /eval would show them as the baseline, and only the deployed search is saved`);
  }
  return { corpus, mode, save, text, grouping, strict, dims, staleFactor };
}

const pct = (x: number) => `${(x * 100).toFixed(1)}%`;

/** Short sha, marked +dirty when tracked files other than the results files have changes. */
function commitLabel(): string {
  const sha = execFileSync("git", ["rev-parse", "--short", "HEAD"]).toString().trim();
  const dirty = execFileSync("git", ["status", "--porcelain", "--", ".", ":!eval/results.json", ":!docs/eval-results.md"]).toString().trim();
  return dirty ? `${sha}+dirty` : sha;
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  if (args.corpus === "snapshot") return snapshotMain(args);
  const { mode, save } = args;
  const version = goldVersion(GOLD_FIXTURE_FILE);
  const db = await fixtureDatabase("eval");
  try {
    const vectors = await prepareVectors(db.sql, GOLD_FIXTURE);
    let modes: Mode[] = mode ? [mode] : [...MODES];
    if (!vectors.ok && modes.some((m) => m !== "text")) {
      console.log(`${vectors.reason}: vector and hybrid need them, running text only`);
      modes = ["text"];
    }
    const answers = await answerJobs(db.sql, GOLD_FIXTURE);
    const labels = answerLabels(answers);
    const corpusStats = await fixtureCorpusStats(db.sql);
    const date = new Date().toISOString().slice(0, 10);
    const commit = save ? commitLabel() : "unsaved";
    const rows = [];
    for (const m of modes) {
      const run = await runFixtureEval(db.sql, GOLD_FIXTURE, m, m === "text" || !vectors.ok ? null : vectors.embedder, args.staleFactor === null ? undefined : { staleFactor: args.staleFactor });
      console.log(`\n== ${m} · gold ${version} · ${GOLD_FIXTURE.length} queries`);
      for (const line of formatRun(run, labels, K)) console.log(line);
      const s = run.summary;
      const groups = Object.entries(s.perGroup).map(([g, v]) => `${g} ${pct(v.recall)} (${v.queries}q)`).join(" · ");
      console.log(`\n${m} · recall@${K} ${pct(s.recallAtK)} · hit@${K} ${pct(s.hitAtK)} · MRR ${s.mrr.toFixed(3)} · ${s.queries} queries, ${s.answers} answers`);
      console.log(`recall@${K} by group: ${groups}`);
      for (const line of formatByAge(fixtureByAge(run, answers), K)) console.log(line);
      console.log(`corpus: ${corpusStats.jobs} jobs at ${corpusStats.boards} companies`);
      // The fixture's ads are synthetic, so the worked example's titles may be saved (handoff 5.2).
      rows.push(
        resultRow(
          { date, commit, corpus: "fixture", mode: m, vectors: m === "text" || !vectors.ok ? "none" : vectors.label, goldFile: GOLD_FIXTURE_FILE, goldVersion: version },
          s,
          { perQuery: savedQueries(run), example: savedExample(run, answers), corpusStats },
        ),
      );
    }
    if (save) {
      await appendResults(rows);
      for (const r of rows) console.log(`saved: ${resultsMarkdownRow(r)}`);
    }
  } finally {
    await db.drop();
  }
}

/** `pnpm eval --corpus snapshot`: the real gold set on the frozen snapshot. Keyless, $0. */
async function snapshotMain(args: Args) {
  const labels = await readLabels(GOLD_REAL);
  const round = labelledRound(labels);
  const slim = round.round === "slim";
  // The slim round graded hybrid's top 5 only (PR 6c, eval/pool.ts SLIM_RUNS): a saved row of another
  // mode would be scored by labels it did not earn.
  if (slim && args.save && args.mode !== "hybrid") throw new Error("the slim round's labels are hybrid's top 5: --save needs --mode hybrid");
  const state = answersFromLabels(labels, round.gold, goldRealVersion(), args.strict ? 2 : 1);
  if (!state.ok) throw new Error(state.reason);
  const manifest = await readManifest();
  if (!manifest) throw new Error("no eval/snapshot-manifest.json: run pnpm eval:snapshot first");
  const handle = snapshotConnection(resolveDatabaseUrl(process.env));
  try {
    await assertSnapshotReady(handle.sql);
    const gold = await scorableGold(handle.sql, round.gold, state.answers, slim);
    const missing = await missingQueryVectors(handle.sql, round.gold);
    let modes: Mode[] = args.mode ? [args.mode] : [...MODES];
    if (missing.length && modes.some((m) => m !== "text")) {
      if (args.mode) throw new Error(`${missing.length} gold queries have no vector in eval.query_cache: run pnpm eval:seed-queries`);
      console.log(`${missing.length} gold queries have no cached vector: vector and hybrid need them, running text only`);
      modes = ["text"];
    }
    const version = goldAndLabelsVersion();
    const corpusStats = await snapshotCorpusStats(handle.sql, manifest.capturedOn);
    const column = await chunkVectorDimensions(handle.sql);
    const vectors = vectorVariantFor(column, args.dims);
    if (vectors === "cut-256" && modes.some((m) => m !== "text")) {
      if (await ensureCut256Index(handle.sql)) console.log(`built eval.${CUT_256_INDEX}: HNSW on the 256-d cut of eval.chunks' ${column}-d vectors (additive, eval only)`);
    }
    const variant = { text: args.text, grouping: args.grouping, vectors };
    const dimsLabel = vectors === "cut-256" ? `${args.dims} dims cut at query time from eval.chunks' ${column}` : `${args.dims} dims`;
    const date = new Date().toISOString().slice(0, 10);
    const commit = args.save ? commitLabel() : "unsaved";
    const rows = [];
    console.log(`round: ${round.round} (${round.gold.length} questions${slim ? `, ${SLIM_IDS.length} SLIM_IDS, labels from hybrid's top ${POOLED_TOP}` : ""}) · vectors: ${dimsLabel}`);
    console.log(`labels: ${state.labelled} judgements · right answer = grade ≥ ${args.strict ? 2 : 1}`);
    if (state.noRelevant.length) {
      console.log(slim ? `no right answer in the pool, kept at 0: ${state.noRelevant.join(", ")}` : `left out, no right answer in the pool: ${state.noRelevant.join(", ")}`);
    }
    for (const m of modes) {
      const run = await runGoldEval(handle.sql, gold, m, m === "text" ? null : cacheOnlyEmbedder, {
        now: snapshotNow(manifest.capturedOn),
        noCache: false,
        variant,
        allowNoAnswers: slim,
      });
      console.log(`\n== ${m} · ${args.text} · ${args.grouping} · ${dimsLabel} · gold ${version} · ${gold.length} queries`);
      // Ids and ranks only: the snapshot's titles are real ads' titles, kept out of logs that get pasted.
      for (const r of run.queries) {
        const mark = r.score.recall === 1 ? "✓" : r.score.hit ? "~" : "✗";
        console.log(`${mark} ${r.query.id} [${r.query.group}] ranks ${r.score.ranks.map((x) => x ?? "-").join(",")} · ${r.query.query.slice(0, 70)}`);
      }
      const s = run.summary;
      const groups = Object.entries(s.perGroup).map(([g, v]) => `${g} ${pct(v.recall)} (${v.queries}q)`).join(" · ");
      console.log(`\n${m} · recall@${K} ${pct(s.recallAtK)} · hit@${K} ${pct(s.hitAtK)} · MRR ${s.mrr.toFixed(3)} · ${s.queries} queries, ${s.answers} answers`);
      console.log(`recall@${K} by group: ${groups}`);
      console.log(`corpus: ${corpusStats.jobs} jobs at ${corpusStats.boards} companies, captured ${corpusStats.capturedOn}`);
      const u = await unjudgedInTop(handle.sql, run.queries, labels.labels, K);
      console.log(`unjudged in the top ${K}: ${u.unjudged} of ${u.cards} cards (scored as not relevant; variants pool only their top 5)`);
      const pooled = slim && m === "hybrid";
      let pooledQueries: SavedQuery[] | null = null;
      if (pooled) {
        const p = pooledMetrics(savedQueries(run), POOLED_TOP);
        const u5 = await unjudgedInTop(handle.sql, run.queries, labels.labels, POOLED_TOP);
        console.log(
          `${m} pooled · right in the top ${POOLED_TOP} ${pct(p.rightInTop)} (${p.right} of ${p.shown} cards shown) · hit@${POOLED_TOP} ${pct(p.hitAtTop)} · MRR ${p.mrr.toFixed(3)} · ${p.questions} questions · ${dimsLabel}`,
        );
        console.log(`unjudged in the top ${POOLED_TOP}: ${u5.unjudged} of ${u5.cards} cards (scored as not right${u5.unjudged ? `: the first labels came from the top ${POOLED_TOP} at one vector size; pnpm eval:pool --ungraded makes the page that asks for the rest` : ""})`);
        // The bound the pool's bias allows: every unjudged card in the top 5 counted as right.
        const b = pooledMetrics(withUnjudged(savedQueries(run), u5.byQuery), POOLED_TOP);
        console.log(`if every unjudged card in the top ${POOLED_TOP} were right: right in the top ${POOLED_TOP} ${pct(b.ceiling!)} (an upper bound, not a measurement)`);
        pooledQueries = withUnjudged(savedQueries(run), u5.byQuery);
      }
      rows.push(
        resultRow(
          {
            date,
            commit,
            corpus: "snapshot",
            mode: m,
            vectors: m === "text" ? "none" : `snapshot eval.chunks (${manifest.counts.chunksWithVector} vectors, ${dimsLabel}) + eval.query_cache`,
            goldFile: `${GOLD_REAL_FILE}+${LABELS_FILE}`,
            goldVersion: version,
          },
          s,
          {
            perQuery: pooledQueries ?? savedQueries(run),
            corpusStats,
            ...(pooled
              ? {
                  pooled: {
                    round: round.round,
                    mode: "hybrid" as const,
                    top: POOLED_TOP,
                    dimensions: args.dims,
                    ...(args.dims !== SLIM_POOLED_AT_DIMENSIONS ? { gradedDimensions: SLIM_POOLED_AT_DIMENSIONS } : {}),
                  },
                }
              : {}),
          },
        ),
      );
    }
    if (args.save) {
      await appendResults(rows);
      for (const r of rows) console.log(`saved: ${resultsMarkdownRow(r)}`);
    }
  } finally {
    await handle.close();
  }
}

main().catch((err: unknown) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
