// A child process for run-tokens.test.ts: a real crawl, on the synthetic fixtures, whose embedder
// answers its first call and then never answers again. The run is left holding the crawl lock with
// one board's tokens spent, so the test can SIGKILL it there, as an OOM kill or a reboot would.
// Run with `node --import tsx` (not the tsx CLI, which forks: killing it would leave the real
// process, and its connection holding the lock, alive).

import path from "node:path";
import { connect } from "../../db/client";
import { runCrawl, type Embedder } from "../crawl";
import { createFileFetch, fixtureSlugs } from "../file-fetch";
import { fakeEmbedder, instantClock } from "./boards";

const url = process.env.DATABASE_URL;
if (!url) throw new Error("DATABASE_URL is required");
const dir = path.resolve("fixtures/synthetic");
const handle = connect(url, { max: 4 });
const fake = fakeEmbedder();
let calls = 0;
const embed: Embedder = (inputs) => {
  calls++;
  return calls === 1 ? fake(inputs) : new Promise(() => {});
};

// Keeps the process alive while the second call hangs; the parent ends it with SIGKILL.
setInterval(() => {}, 60_000);
await runCrawl(
  { sql: handle.sql, fetch: createFileFetch(dir), clock: instantClock(), embed, log: (line) => console.log(line) },
  { slugs: await fixtureSlugs(dir), minGapMs: 0, maxEmbedTokens: 1_000_000 },
);
