// How many boards have no Ashby-hosted page, and how many listed jobs do they hold? PR 11f; lesson
// 11f. No database and no keys: about one HEAD per live board, then a few requests per 404 board.
//
//   tsx scripts/measure-hosted-pages.ts [--limit N] [--corpus-jobs N] [--out <file>]
//
// Prints counts only. `--out` writes the 404 slugs with their job counts, for whoever runs it: keep
// that file out of the repo. Requests go through the crawl's pacer, 2 in flight, and the run stops
// at the third 429/403 in a row.

import { readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { fetchBoard, systemClock, USER_AGENT } from "../src/lib/ashby/client";
import { checkPage, hostedPageUrl, type PageCheck } from "../src/lib/ashby/hosted-page";
import { createPacer, MAX_IN_FLIGHT, pacedFetch } from "../src/lib/crawl/pacer";
import { parseSeeds, parseTenants, TENANTS_URL } from "../src/lib/crawl/tenants";
import { companyNameFromJobUrl } from "../src/lib/normalise/identity";

const MAX_REFUSALS_IN_A_ROW = 3;
/** The whole run's ceiling on requests to Ashby, whatever it finds. */
const MAX_REQUESTS = 4_300;

function flag(name: string): string | null {
  const i = process.argv.indexOf(name);
  return i === -1 ? null : (process.argv[i + 1] ?? null);
}

let requests = 0;
let refusals = 0;
const counted: typeof globalThis.fetch = async (input, init) => {
  if (refusals >= MAX_REFUSALS_IN_A_ROW) throw new Error("stopped: refused too often");
  if (requests >= MAX_REQUESTS) throw new Error("stopped: request budget spent");
  requests++;
  const response = await fetch(input, init);
  refusals = response.status === 429 || response.status === 403 ? refusals + 1 : 0;
  return response;
};
const deps = { fetch: pacedFetch(counted, createPacer(systemClock)), clock: systemClock };

async function inParallel<T, R>(items: readonly T[], fn: (item: T) => Promise<R>): Promise<R[]> {
  const out: R[] = new Array(items.length);
  let next = 0;
  const worker = async () => {
    while (next < items.length) {
      const i = next++;
      out[i] = await fn(items[i] as T);
      if (refusals >= MAX_REFUSALS_IN_A_ROW) throw new Error(`stopped: ${refusals} refusals (429/403) in a row`);
      if (requests >= MAX_REQUESTS) throw new Error(`stopped: ${requests} requests made`);
      if (requests % 500 === 0) console.log(`  … ${requests} requests`);
    }
  };
  await Promise.all(Array.from({ length: MAX_IN_FLIGHT }, worker));
  return out;
}

function tally(checks: readonly PageCheck[]): string {
  const counts = new Map<string, number>();
  for (const c of checks) {
    const key = c.httpStatus === null ? "no answer" : String(c.httpStatus);
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  return [...counts].map(([k, n]) => `${k}×${n}`).join(", ") || "-";
}

const swapCase = (s: string) => (s === s.toLowerCase() ? s.toUpperCase() : s.toLowerCase());

async function main(): Promise<void> {
  const seeds = parseSeeds(await readFile(path.join(process.cwd(), "seeds", "ashby-extra.txt"), "utf8"));
  const list = await fetch(TENANTS_URL, { headers: { "User-Agent": USER_AGENT } });
  if (!list.ok) throw new Error(`tenant list: HTTP ${list.status}`);
  const limit = Number(flag("--limit") ?? Number.MAX_SAFE_INTEGER);
  const slugs = [...new Set([...parseTenants(await list.json()).live, ...seeds])].slice(0, limit);

  const started = Date.now();
  const pages = await inParallel(slugs, (slug) => checkPage(hostedPageUrl(slug), deps));
  const seconds = (Date.now() - started) / 1000;
  const times = pages.map((p) => p.ms).sort((a, b) => a - b);
  console.log(`boards checked ${slugs.length}: ${tally(pages)}`);
  console.log(
    `took ${seconds.toFixed(0)} s; per HEAD p50 ${times[Math.floor(times.length / 2)]} ms, ` +
      `p99 ${times[Math.floor(times.length * 0.99)]} ms, max ${times.at(-1)} ms`,
  );

  const missing = slugs.filter((_, i) => pages[i]?.status === "missing");
  const boards = await inParallel(missing, async (slug) => {
    const result = await fetchBoard(slug, null, deps);
    const listed = result.jobs.filter((j) => j.isListed);
    return { slug, api: result.httpStatus, status: result.status, listed: listed.length, jobUrl: listed[0]?.jobUrl ?? null };
  });
  const withJobs = boards.filter((b) => b.listed > 0);
  const jobs = withJobs.reduce((sum, b) => sum + b.listed, 0);
  const api = new Map<string, number>();
  for (const b of boards) api.set(`${b.api ?? "no answer"}`, (api.get(`${b.api ?? "no answer"}`) ?? 0) + 1);
  console.log(`boards with a 404 page ${missing.length}; the API answers them ${[...api].map(([k, n]) => `${k}×${n}`).join(", ") || "-"}`);
  const corpus = Number(flag("--corpus-jobs") ?? 0);
  console.log(
    `of those, with listed jobs ${withJobs.length}, holding ${jobs} jobs` +
      (corpus > 0 ? ` (${((jobs / corpus) * 100).toFixed(2)}% of ${corpus})` : ""),
  );
  console.log(`largest: ${withJobs.map((b) => b.listed).sort((a, b) => b - a).slice(0, 5).join(", ") || "-"} jobs`);

  // Can the board page be 404 while a job page, or the board under the name in its jobs' URL, opens?
  const jobPages = await inParallel(withJobs, (b) => checkPage(b.jobUrl as string, deps));
  console.log(`one job page of each: ${tally(jobPages)}`);
  const renamed = withJobs.flatMap((b) => {
    const name = companyNameFromJobUrl(b.jobUrl as string);
    return name && name !== b.slug ? [{ slug: b.slug, name }] : [];
  });
  const byName = await inParallel(renamed, (r) => checkPage(hostedPageUrl(r.name), deps));
  console.log(`jobUrl name differs from the slug on ${renamed.length}; the page under that name: ${tally(byName)}`);

  const again = await inParallel(missing, (slug) => checkPage(hostedPageUrl(slug), deps));
  console.log(`the 404 pages asked a second time: ${tally(again)}`);

  const present = slugs.filter((_, i) => pages[i]?.status === "present");
  const cased = present.filter((s) => swapCase(s) !== s).slice(0, 10);
  console.log(`10 present pages with the slug's case swapped: ${tally(await inParallel(cased, (s) => checkPage(hostedPageUrl(swapCase(s)), deps)))}`);

  for (const [label, sample] of [["present", present.slice(0, 5)], ["404", missing.slice(0, 5)]] as const) {
    const got = await inParallel(sample, async (slug) => {
      const r = await deps.fetch(hostedPageUrl(slug), { headers: { "User-Agent": USER_AGENT }, redirect: "manual" });
      return `${r.status} ${(await r.text()).length} chars`;
    });
    console.log(`GET on ${sample.length} ${label} pages: ${got.join("; ")}`);
  }
  console.log(`requests to Ashby ${requests}`);

  const out = flag("--out");
  if (out) {
    const rows = withJobs.map((b, i) => ({ slug: b.slug, listed: b.listed, jobPage: jobPages[i]?.httpStatus }));
    await writeFile(out, JSON.stringify({ withJobs: rows, missing: boards.map((b) => [b.slug, b.api, b.status]) }, null, 1));
  }
}

main().catch((err: unknown) => {
  console.error(err);
  process.exit(1);
});
