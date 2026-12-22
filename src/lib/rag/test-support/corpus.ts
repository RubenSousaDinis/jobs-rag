// The fixture corpus in a test database, and stand-in vectors for it. PR 5.
//
// Stand-in vectors are pseudo-random unit vectors seeded by the chunk's (job id, hash): they have
// no meaning, so they prove what the vector side does (plans, filters, row counts, fusion), never how
// well it ranks.
// Every number measured with them is labelled "stand-in vectors". They must never reach the shared
// `jobsrag` database: a chunk with a vector is skipped by `pnpm embed` for good, so a fake one there
// would never be replaced by a real one. `fillStandInVectors` refuses that database by name.

import { createHash } from "node:crypto";
import path from "node:path";
import type { Sql } from "postgres";
import { systemClock } from "../../ashby/client";
import { runCrawl } from "../../crawl/crawl";
import { createFileFetch, fixtureSlugs } from "../../crawl/file-fetch";
import { EMBEDDING_DIMENSIONS, EMBEDDING_REQUEST_DIMENSIONS } from "../../embedding-config";
import { rebuildTermStats } from "../term-stats";

export const CORPUS_DIR = path.join(process.cwd(), "fixtures", "corpus");

/** Crawls fixtures/corpus/ from files (no network, no embedder) and rebuilds term_stats. */
export async function loadFixtureCorpus(sql: Sql): Promise<void> {
  const slugs = await fixtureSlugs(CORPUS_DIR);
  const crawl = await runCrawl({ sql, fetch: createFileFetch(CORPUS_DIR), clock: systemClock }, { slugs, minGapMs: 0, termStats: false });
  if (crawl.status !== "ok") throw new Error(`fixture crawl ${crawl.status}: ${crawl.error}`);
  await rebuildTermStats(sql);
}

/** mulberry32: a tiny seeded PRNG, so the same seed always gives the same vector. */
function prng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** A unit vector of EMBEDDING_DIMENSIONS values in [-1, 1] before normalising, from `seed`. */
export function standInVector(seed: number, dimensions = EMBEDDING_DIMENSIONS): number[] {
  const next = prng(seed);
  const v = Array.from({ length: dimensions }, () => next() * 2 - 1);
  const norm = Math.hypot(...v);
  return v.map((x) => x / norm);
}

/** A 32-bit seed for `standInVector` from any text. */
export function seedOf(text: string): number {
  return parseInt(createHash("md5").update(text).digest("hex").slice(0, 8), 16);
}

/** A vector close to `base` (cosine ≈ 0.99), for a query that should find one chunk first. */
export function near(base: readonly number[], seed: number): number[] {
  const noise = standInVector(seed, base.length);
  const v = base.map((x, i) => x + 0.1 * noise[i]!);
  const norm = Math.hypot(...v);
  return v.map((x) => x / norm);
}

/**
 * A stored-dimension vector as Voyage would answer it: padded with zeros to 512. toStoredVector
 * keeps the first 256 values and renormalises, so the query searched is `stored`'s direction
 * exactly (PR 1g). For test embedders that point at a chunk's stored vector.
 */
export function voyageAnswer(stored: readonly number[]): number[] {
  return [...stored, ...new Array<number>(EMBEDDING_REQUEST_DIMENSIONS - stored.length).fill(0)];
}

/**
 * Writes a stand-in vector into every chunk without one. Refuses the shared `jobsrag` database.
 *
 * Seeded by (job id, hash), which is unique and the same on every build, never by chunk id: the
 * crawl's two workers hand out other ids each time, so id seeds gave each build other neighbours
 * and a test that failed on about 1 build in 100 (PR 5x, issue #31).
 */
export async function fillStandInVectors(sql: Sql, batch = 500): Promise<number> {
  const [db] = await sql<{ name: string }[]>`select current_database() as name`;
  if (db?.name === "jobsrag") throw new Error("refusing to write stand-in vectors into jobsrag");
  let written = 0;
  for (;;) {
    const rows = await sql<{ id: string; key: string }[]>`
      select id, job_id::text || ':' || hash as key from chunks where embedding is null order by id limit ${batch}`;
    if (rows.length === 0) return written;
    const ids = rows.map((r) => Number(r.id));
    const vectors = rows.map((r) => `[${standInVector(seedOf(r.key)).join(",")}]`);
    await sql`
      update chunks c set embedding = v.e::halfvec
      from (select unnest(${ids}::int8[]) as id, unnest(${vectors}::text[]) as e) v
      where c.id = v.id`;
    written += ids.length;
  }
}

/** The stored (float16-rounded) vector of one chunk. */
export async function chunkVector(sql: Sql, chunkId: number): Promise<number[]> {
  const [row] = await sql<{ e: string }[]>`select embedding::text as e from chunks where id = ${chunkId}`;
  if (!row) throw new Error(`chunk ${chunkId} has no vector`);
  return JSON.parse(row.e) as number[];
}
