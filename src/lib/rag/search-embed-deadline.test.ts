// The embed step has one deadline, whatever is slow inside it (PR 5s, #184). On the server, under the
// daily crawl, the service logged `embed` at up to 3.9 s although Voyage's fetch had a 2 s timeout:
// the step also reads (and writes) the query cache in Postgres, and only the fetch was bounded.
//
// Seam: search() with an injected embedder or fetch, on a real migrated database. A slow cache is
// made the way the crawl makes it, with a lock held by another connection, not with a mock.
// Real time, no fake timers: the deadline under test is a real timer. Needs Postgres; fails, never
// skips.

import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { CORPUS_DATE } from "../../../scripts/corpus/generate";
import { createTestDatabase, type TestDatabase } from "../db/test-support/db";
import { queryEmbedderFromEnv } from "../search/embedder";
import { EMBEDDING_REQUEST_DIMENSIONS } from "../embedding-config";
import { QUERY_EMBED_TIMEOUT_MS, type QueryEmbedder } from "./query-cache";
import { search, type SearchDeps } from "./search";
import { StageClock } from "./stage-clock";
import { fillStandInVectors, loadFixtureCorpus, standInVector, voyageAnswer } from "./test-support/corpus";

let db: TestDatabase;
const now = () => new Date(`${CORPUS_DATE}T12:00:00Z`);
const SLOW_MS = 5_000;
// The deadline plus room, so a deadline that grows by more than this fails.
const STEP_LIMIT_MS = QUERY_EMBED_TIMEOUT_MS + 200;

beforeAll(async () => {
  db = await createTestDatabase("embeddl", { max: 8 });
  await loadFixtureCorpus(db.sql);
  await fillStandInVectors(db.sql);
}, 180_000);

afterAll(async () => {
  await db?.drop();
});

const sleep = (ms: number, signal?: AbortSignal) =>
  new Promise<void>((resolve, reject) => {
    const t = setTimeout(resolve, ms);
    signal?.addEventListener("abort", () => (clearTimeout(t), reject(signal.reason)), { once: true });
  });

const vector = voyageAnswer(standInVector(11));
const instant: QueryEmbedder = async () => ({ embedding: vector, tokens: 3 });

/** A Voyage /v1/embeddings that answers after `ms`, honouring the request's signal as undici does. */
function slowVoyage(ms: number, seen: AbortSignal[] = []): typeof fetch {
  return (async (_url: string, init: RequestInit) => {
    if (init.signal) seen.push(init.signal);
    await sleep(ms, init.signal ?? undefined);
    return new Response(JSON.stringify({ data: [{ index: 0, embedding: new Array(EMBEDDING_REQUEST_DIMENSIONS).fill(0.01) }], usage: { total_tokens: 4 } }));
  }) as unknown as typeof fetch;
}

/** Holds `lock table query_cache in <mode> mode` on its own connection until released. */
async function holdCacheLock(mode: "access exclusive" | "share"): Promise<() => Promise<void>> {
  let release!: () => void;
  const released = new Promise<void>((r) => (release = r));
  let locked!: () => void;
  const isLocked = new Promise<void>((r) => (locked = r));
  const tx = db.sql.begin(async (t) => {
    await t.unsafe(`lock table query_cache in ${mode} mode`);
    locked();
    await Promise.race([released, sleep(SLOW_MS)]);
  });
  await isLocked;
  return async () => {
    release();
    await tx;
  };
}

/**
 * search(), and whether its embed step ended before a timer of STEP_LIMIT_MS started right after it.
 * Compared by order, not by reading the clock (PR 5ab, #61): on a busy machine every timer in the
 * process fires late, the deadline's too, and `timings.embed` passed the limit with nothing wrong.
 * Node runs due timers in the order they expire, so a late process delays both and swaps neither.
 */
async function searchInTime(deps: SearchDeps, input: unknown) {
  let limitPassed = false;
  let inTime: boolean | undefined;
  class Clock extends StageClock {
    override end(stage: Parameters<StageClock["end"]>[0]): number {
      if (stage === "embed") inTime = !limitPassed;
      return super.end(stage);
    }
  }
  const running = search({ ...deps, clock: new Clock() }, input);
  const limit = setTimeout(() => (limitPassed = true), STEP_LIMIT_MS);
  try {
    return { r: await running, inTime };
  } finally {
    clearTimeout(limit);
  }
}

describe("the embed step's deadline (acceptance 1)", () => {
  it("Voyage answering in 5 s: text-only, failure timeout, embed within the deadline", async () => {
    const embedder = queryEmbedderFromEnv({ VOYAGE_API_KEY: "dummy" }, slowVoyage(SLOW_MS))!;
    const { r, inTime } = await searchInTime({ sql: db.sql, embedder, now }, { query: "backend engineer slow voyage" });
    expect(r.mode).toMatchObject({ used: "text", degraded: { reason: "embedder-failed", detail: "timeout" } });
    expect(inTime).toBe(true);
  });

  it("an embedder that ignores every signal: still bounded by the step", async () => {
    const deaf: QueryEmbedder = async () => (await sleep(SLOW_MS), { embedding: vector, tokens: 3 });
    const { r, inTime } = await searchInTime({ sql: db.sql, embedder: deaf, now }, { query: "backend engineer deaf embedder" });
    expect(r.mode).toMatchObject({ used: "text", degraded: { reason: "embedder-failed", detail: "timeout" } });
    expect(inTime).toBe(true);
  });

  it("the cache read blocked for 5 s: text-only, failure timeout, embed within the deadline", async () => {
    const release = await holdCacheLock("access exclusive");
    try {
      const { r, inTime } = await searchInTime({ sql: db.sql, embedder: instant, now }, { query: "backend engineer locked cache" });
      expect(r.mode).toMatchObject({ used: "text", degraded: { reason: "embedder-failed", detail: "timeout" } });
      expect(inTime).toBe(true);
      // Cancelled in Postgres, not left waiting on the lock holding a pooled connection.
      let waiting = -1;
      for (let i = 0; i < 20 && waiting !== 0; i++) {
        if (i) await sleep(50);
        const [row] = await db.sql<{ n: number }[]>`
          select count(*)::int as n from pg_stat_activity
          where datname = current_database() and state = 'active' and query like '%from query_cache where hash%'
            and pid <> pg_backend_pid()`;
        waiting = row!.n;
      }
      expect(waiting).toBe(0);
    } finally {
      await release();
    }
  });

  it("the cache write blocked: the answer doesn't wait for it, and keeps its vector", async () => {
    // `share` lets the read through and blocks the insert.
    const release = await holdCacheLock("share");
    try {
      const { r, inTime } = await searchInTime({ sql: db.sql, embedder: instant, now }, { query: "backend engineer locked write" });
      expect(r.mode).toMatchObject({ used: "hybrid", degraded: null });
      expect(inTime).toBe(true);
    } finally {
      await release();
    }
  });
});

describe("the caller's signal (acceptance 2)", () => {
  it("aborting the search aborts the Voyage request in flight", async () => {
    const seen: AbortSignal[] = [];
    const embedder = queryEmbedderFromEnv({ VOYAGE_API_KEY: "dummy" }, slowVoyage(SLOW_MS, seen))!;
    const controller = new AbortController();
    const running = search({ sql: db.sql, embedder, now, signal: controller.signal }, { query: "backend engineer gone", noCache: true });
    await sleep(200);
    expect(seen).toHaveLength(1);
    expect(seen[0]!.aborted).toBe(false);
    controller.abort();
    expect(seen[0]!.aborted).toBe(true);
    await expect(running).rejects.toMatchObject({ name: "AbortError" });
  });
});

describe("the fast path (acceptance 3)", () => {
  it("Voyage in 100 ms gives the same cards and mode as an instant embedder", async () => {
    // Exact path: HNSW is approximate, and two runs of it can disagree on a busy shared Postgres.
    const query = { query: "backend engineer payments", noCache: true, vectorPath: "exact" as const };
    const baseline = await search({ sql: db.sql, embedder: instant, now }, query);
    const voyage100 = queryEmbedderFromEnv({ VOYAGE_API_KEY: "dummy" }, slowVoyage(100))!;
    const viaVoyage: QueryEmbedder = async (text, signal) => ((await voyage100(text, signal)), { embedding: vector, tokens: 3 });
    const r = await search({ sql: db.sql, embedder: viaVoyage, now }, query);
    expect(baseline.mode).toMatchObject({ used: "hybrid", degraded: null });
    expect(r.mode).toEqual(baseline.mode);
    expect(baseline.jobs.length).toBeGreaterThan(0);
    // As a set: the order inside score ties isn't stable from run to run on a busy shared Postgres
    // (search-order.test.ts flakes the same way); which jobs come back is what an embed step changes.
    // #219: this failed once on CI (one card swapped at the 20th place) and never in ~300 local runs,
    // under load or not, nor after ANALYZE, VACUUM or VACUUM FULL between the two searches. The
    // message carries each card's ranks per side, so the next failure says which side moved.
    const ranks = (x: typeof r) =>
      `vector ${x.vector.path} ${x.vector.hits} hits, text ${x.text.hits} hits: ` +
      x.jobs.map((j) => `${j.jobId.slice(0, 8)} v${j.vectorRank ?? "-"} t${j.textRank ?? "-"} b${j.bestChunk.id}`).join(", ");
    expect(r.jobs.map((j) => j.jobId).sort(), `baseline ${ranks(baseline)}\nvia Voyage ${ranks(r)}`).toEqual(
      baseline.jobs.map((j) => j.jobId).sort(),
    );
  });

  it("a cache hit answers hybrid from the cache", async () => {
    const query = { query: "backend engineer cached twice" };
    await search({ sql: db.sql, embedder: instant, now }, query);
    const calls: string[] = [];
    const counting: QueryEmbedder = async (t) => (calls.push(t), { embedding: vector, tokens: 3 });
    const r = await search({ sql: db.sql, embedder: counting, now }, query);
    expect(calls).toEqual([]);
    expect(r.mode).toMatchObject({ used: "hybrid", degraded: null });
  });
});
