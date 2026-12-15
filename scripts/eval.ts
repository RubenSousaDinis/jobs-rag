// `pnpm eval --corpus fixture`: the fixture gold set through the production search, scored at job
// level. PR 6a; lesson 07. Ported from vagas (scripts/eval.ts): the per-query lines, the summary
// line, the --save convention.
//
//   pnpm eval --corpus fixture                  every mode it can run (text, and vector and hybrid
//                                               once fixture vectors are committed)
//   pnpm eval --corpus fixture --mode text      one mode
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
// Not here: the 512 vs 1,024 dimension variant (needs a re-embed, a Voyage spend).

import { execFileSync } from "node:child_process";
import { GOLD_FIXTURE } from "../eval/gold-fixture";
import {
  answerJobs,
  answerLabels,
  appendResults,
  fixtureCorpusStats,
  fixtureDatabase,
  formatRun,
  GOLD_FIXTURE_FILE,
  prepareVectors,
  runFixtureEval,
  runGoldEval,
  savedExample,
  savedQueries,
} from "../eval/run";
import { goldVersion, K, markdownRow, MODES, resultRow, type Mode } from "../eval/score";
import { GOLD_REAL } from "../eval/gold-real";
import { answersFromLabels, goldAndLabelsVersion, goldRealVersion, GOLD_REAL_FILE, LABELS_FILE, readLabels } from "../eval/labels";
import { cacheOnlyEmbedder, missingQueryVectors, scorableGold, snapshotCorpusStats, snapshotNow, unjudgedInTop } from "../eval/real";
import { assertSnapshotReady, readManifest, snapshotConnection } from "../eval/snapshot";
import { resolveDatabaseUrl } from "../src/lib/db/config";
import { GROUPINGS, type Grouping } from "../src/lib/rag/group";
import { TEXT_VARIANTS, type TextVariant } from "../src/lib/rag/search";

const USAGE =
  "usage: pnpm eval --corpus fixture [--mode text|vector|hybrid] [--save]\n" +
  "       pnpm eval --corpus snapshot [--mode text|vector|hybrid] [--variant chunk-df|job-df|all-then-any] [--grouping best-chunk|top3-sum] [--strict] [--save]";

interface Args {
  corpus: "fixture" | "snapshot";
  mode: Mode | null;
  save: boolean;
  text: TextVariant;
  grouping: Grouping;
  strict: boolean;
}

function parseArgs(argv: readonly string[]): Args {
  let corpus: string | null = null;
  let mode: Mode | null = null;
  let save = false;
  let text: TextVariant = "chunk-df";
  let grouping: Grouping = "best-chunk";
  let strict = false;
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
    } else if (a === "--strict") strict = true;
    else if (a === "--save") save = true;
    else throw new Error(`unknown argument ${a}\n${USAGE}`);
  }
  if (corpus !== "fixture" && corpus !== "snapshot") throw new Error(USAGE);
  const variantAsked = text !== "chunk-df" || grouping !== "best-chunk" || strict;
  if (corpus === "fixture" && variantAsked) throw new Error(`--variant, --grouping and --strict are for --corpus snapshot\n${USAGE}`);
  if (save && variantAsked) {
    throw new Error("--save refuses variant and --strict runs: /eval would show them as the baseline (PR 6b part 2 teaches it the difference)");
  }
  return { corpus, mode, save, text, grouping, strict };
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
      const run = await runFixtureEval(db.sql, GOLD_FIXTURE, m, m === "text" || !vectors.ok ? null : vectors.embedder);
      console.log(`\n== ${m} · gold ${version} · ${GOLD_FIXTURE.length} queries`);
      for (const line of formatRun(run, labels, K)) console.log(line);
      const s = run.summary;
      const groups = Object.entries(s.perGroup).map(([g, v]) => `${g} ${pct(v.recall)} (${v.queries}q)`).join(" · ");
      console.log(`\n${m} · recall@${K} ${pct(s.recallAtK)} · hit@${K} ${pct(s.hitAtK)} · MRR ${s.mrr.toFixed(3)} · ${s.queries} queries, ${s.answers} answers`);
      console.log(`recall@${K} by group: ${groups}`);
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
      for (const r of rows) console.log(`saved: ${markdownRow(r)}`);
    }
  } finally {
    await db.drop();
  }
}

/** `pnpm eval --corpus snapshot`: the real gold set on the frozen snapshot. Keyless, $0. */
async function snapshotMain(args: Args) {
  const labels = await readLabels(GOLD_REAL);
  const state = answersFromLabels(labels, GOLD_REAL, goldRealVersion(), args.strict ? 2 : 1);
  if (!state.ok) throw new Error(state.reason);
  const manifest = await readManifest();
  if (!manifest) throw new Error("no eval/snapshot-manifest.json: run pnpm eval:snapshot first");
  const handle = snapshotConnection(resolveDatabaseUrl(process.env));
  try {
    await assertSnapshotReady(handle.sql);
    const gold = await scorableGold(handle.sql, GOLD_REAL, state.answers);
    const missing = await missingQueryVectors(handle.sql, GOLD_REAL);
    let modes: Mode[] = args.mode ? [args.mode] : [...MODES];
    if (missing.length && modes.some((m) => m !== "text")) {
      if (args.mode) throw new Error(`${missing.length} gold queries have no vector in eval.query_cache: run pnpm eval:seed-queries`);
      console.log(`${missing.length} gold queries have no cached vector: vector and hybrid need them, running text only`);
      modes = ["text"];
    }
    const version = goldAndLabelsVersion();
    const corpusStats = await snapshotCorpusStats(handle.sql, manifest.capturedOn);
    const variant = { text: args.text, grouping: args.grouping };
    const date = new Date().toISOString().slice(0, 10);
    const commit = args.save ? commitLabel() : "unsaved";
    const rows = [];
    console.log(`labels: ${state.labelled} judgements · right answer = grade ≥ ${args.strict ? 2 : 1}`);
    if (state.noRelevant.length) console.log(`left out, no right answer in the pool: ${state.noRelevant.join(", ")}`);
    for (const m of modes) {
      const run = await runGoldEval(handle.sql, gold, m, m === "text" ? null : cacheOnlyEmbedder, {
        now: snapshotNow(manifest.capturedOn),
        noCache: false,
        variant,
      });
      console.log(`\n== ${m} · ${args.text} · ${args.grouping} · gold ${version} · ${gold.length} queries`);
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
      rows.push(
        resultRow(
          {
            date,
            commit,
            corpus: "snapshot",
            mode: m,
            vectors: m === "text" ? "none" : `snapshot eval.chunks (${manifest.counts.chunksWithVector} vectors) + eval.query_cache`,
            goldFile: `${GOLD_REAL_FILE}+${LABELS_FILE}`,
            goldVersion: version,
          },
          s,
          { perQuery: savedQueries(run), corpusStats },
        ),
      );
    }
    if (args.save) {
      await appendResults(rows);
      for (const r of rows) console.log(`saved: ${markdownRow(r)}`);
    }
  } finally {
    await handle.close();
  }
}

main().catch((err: unknown) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
