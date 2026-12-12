// Saves real board responses to fixtures/real/ (git-ignored) to check the normalisers against.
// PR 2a; lesson 01.
//
//   pnpm tsx scripts/fetch-real-sample.ts <count> [seed] [--dry-run]
//
// Picks <count> live slugs from the openroles tenant list with a seeded shuffle, so a rerun with the
// same seed picks the same boards, and fetches each once, sequentially, ≥ 1 s apart. Boards already
// in fixtures/real/ are skipped, not refetched. These files are employers' text: never commit them.

import { mkdir, readdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { fetchBoard, systemClock, USER_AGENT } from "../src/lib/ashby/client";

const TENANTS_URL = "https://raw.githubusercontent.com/datascry/openroles/main/data/tenants/ashby.json";
const REAL_DIR = path.join(process.cwd(), "fixtures", "real");
const GAP_MS = 1_000;
const MAX_COUNT = 25;

/** mulberry32: a tiny seeded PRNG, so the sample is reproducible without a dependency. */
function seededRandom(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4_294_967_296;
  };
}

export function seededSample<T>(items: readonly T[], count: number, seed: number): T[] {
  const random = seededRandom(seed);
  const copy = [...items];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [copy[i], copy[j]] = [copy[j] as T, copy[i] as T];
  }
  return copy.slice(0, count);
}

async function main(): Promise<void> {
  const [countArg, seedArg] = process.argv.slice(2).filter((a) => !a.startsWith("--"));
  const count = Number(countArg);
  const seed = Number(seedArg ?? 20261212);
  if (!Number.isInteger(count) || count < 1 || count > MAX_COUNT) {
    throw new Error(`usage: fetch-real-sample.ts <count 1..${MAX_COUNT}> [seed]`);
  }

  const tenantsResponse = await fetch(TENANTS_URL, { headers: { "User-Agent": USER_AGENT } });
  const tenants = (await tenantsResponse.json()) as { slug: string; status: string }[];
  const live = tenants.filter((t) => t.status === "live").map((t) => t.slug).sort();
  console.log(`tenants: ${tenants.length}, live: ${live.length}, seed: ${seed}`);

  await mkdir(REAL_DIR, { recursive: true });
  const existing = new Set((await readdir(REAL_DIR)).map((f) => f.replace(/\.json$/, "")));
  const picked = seededSample(live, count, seed).filter((slug) => !existing.has(slug));
  if (process.argv.includes("--dry-run")) {
    console.log(`would fetch: ${picked.join(", ") || "(nothing new)"}`);
    return;
  }

  for (const [i, slug] of picked.entries()) {
    if (i > 0) await systemClock.sleep(GAP_MS);
    // Wraps the injected fetch to keep the raw body exactly as served.
    let raw: string | null = null;
    const savingFetch: typeof fetch = async (input, init) => {
      const response = await fetch(input, init);
      if (response.status === 200) raw = await response.clone().text();
      return response;
    };
    const result = await fetchBoard(slug, null, { fetch: savingFetch, clock: systemClock });
    if (raw !== null) await writeFile(path.join(REAL_DIR, `${slug}.json`), raw);
    console.log(
      `${slug}: ${result.status} http=${result.httpStatus} jobs=${result.jobs.length} ` +
        `dropped=${result.dropped.length} bytes=${result.bytes} ms=${result.ms}` +
        (result.error ? ` error=${result.error}` : ""),
    );
  }
}

main().catch((err: unknown) => {
  console.error(err);
  process.exit(1);
});
