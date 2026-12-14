// The crawl alarm's entry, run by .github/workflows/crawl-alarm.yml with the runner's own Node:
//   node scripts/alarm/crawl-alarm.mjs
// Exit 0: the last crawl is recent and ended well. Exit 1: the job fails, and GitHub e-mails the
// owner. What it checks and what it never prints: alarm.mjs and judge.mjs. PR 11b.

import { appendFileSync } from "node:fs";
import { runAlarm } from "./alarm.mjs";

const summaryFile = process.env.GITHUB_STEP_SUMMARY;
process.exitCode = await runAlarm({
  env: process.env,
  fetch: globalThis.fetch,
  print: (line) => console.log(line),
  appendSummary: summaryFile ? (markdown) => appendFileSync(summaryFile, markdown) : undefined,
  sleep: (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
});
