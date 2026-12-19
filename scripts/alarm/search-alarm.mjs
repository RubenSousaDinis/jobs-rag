// The search alarm's entry, run by .github/workflows/search-alarm.yml with the runner's own Node:
//   node scripts/alarm/search-alarm.mjs
// Exit 0: a real retrieval on the corpus answered within MAX_MS (default 1000), at the first or the
// second ask. Exit 1: both asks were bad, and GitHub e-mails the owner. What it checks and what it
// never prints: alarm.mjs (runSearchAlarm) and judge.mjs (judgeSearchProbe). PR 11e.

import { appendFileSync } from "node:fs";
import { runSearchAlarm } from "./alarm.mjs";

const summaryFile = process.env.GITHUB_STEP_SUMMARY;
process.exitCode = await runSearchAlarm({
  env: process.env,
  fetch: globalThis.fetch,
  print: (line) => console.log(line),
  appendSummary: summaryFile ? (markdown) => appendFileSync(summaryFile, markdown) : undefined,
  sleep: (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
});
