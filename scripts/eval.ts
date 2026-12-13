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
// Not here yet (PR 6b): --corpus snapshot, the real gold set, grouping and dimension variants.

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
  savedExample,
  savedQueries,
} from "../eval/run";
import { goldVersion, K, markdownRow, MODES, resultRow, type Mode } from "../eval/score";

const USAGE = "usage: pnpm eval --corpus fixture [--mode text|vector|hybrid] [--save]";

function parseArgs(argv: readonly string[]): { mode: Mode | null; save: boolean } {
  let corpus: string | null = null;
  let mode: Mode | null = null;
  let save = false;
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i]!;
    if (a === "--corpus") corpus = argv[++i] ?? null;
    else if (a === "--mode") {
      const m = argv[++i];
      if (!MODES.includes(m as Mode)) throw new Error(`--mode takes ${MODES.join(", ")}\n${USAGE}`);
      mode = m as Mode;
    } else if (a === "--save") save = true;
    else throw new Error(`unknown argument ${a}\n${USAGE}`);
  }
  if (corpus === "snapshot") throw new Error("--corpus snapshot comes with PR 6b (the frozen real snapshot)");
  if (corpus !== "fixture") throw new Error(USAGE);
  return { mode, save };
}

const pct = (x: number) => `${(x * 100).toFixed(1)}%`;

/** Short sha, marked +dirty when tracked files other than the results files have changes. */
function commitLabel(): string {
  const sha = execFileSync("git", ["rev-parse", "--short", "HEAD"]).toString().trim();
  const dirty = execFileSync("git", ["status", "--porcelain", "--", ".", ":!eval/results.json", ":!docs/eval-results.md"]).toString().trim();
  return dirty ? `${sha}+dirty` : sha;
}

async function main() {
  const { mode, save } = parseArgs(process.argv.slice(2));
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

main().catch((err: unknown) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
