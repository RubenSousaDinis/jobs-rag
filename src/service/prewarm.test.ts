// The boot warm-up (PR 1d, widened to every relation a search reads in PR 1e): what it reads, where
// it stops, what it logs, and that the service neither waits for it nor dies of it. A real Postgres (own database, migrated as in
// production), no keys.

import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { connect } from "../lib/db/client";
import { createTestDatabase, type TestDatabase } from "../lib/db/test-support/db";
import { startService } from "./main";
import { prewarmSearchRelations } from "./prewarm";
import { request, sleep, testSecret } from "./test-support/http";

let db: TestDatabase;
const secret = testSecret();

beforeAll(async () => {
  db = await createTestDatabase("be1d_prewarm");
}, 60_000);

afterAll(async () => {
  await db?.drop();
});

/** "128MB" / "2GB" / "8kB", as SHOW prints shared_buffers, in bytes. */
function parseSize(s: string): number {
  const m = /^(\d+)(kB|MB|GB)$/.exec(s);
  if (!m) throw new Error(`unexpected size ${s}`);
  return Number(m[1]) * { kB: 1024, MB: 1024 ** 2, GB: 1024 ** 3 }[m[2] as "kB" | "MB" | "GB"];
}

const env = () => ({ DATABASE_URL: db.url, SEARCH_SERVICE_SECRET: secret, SEARCH_SERVICE_PORT: "0" });
const health = (port: number) => request(port, { path: "/v1/health" });

/** Polls until `pred` holds or a second has passed: the warm-up runs in the background. */
async function eventually(pred: () => boolean): Promise<void> {
  for (let i = 0; i < 100 && !pred(); i++) await sleep(10);
}

// Every relation of the searched tables in the migrated schema (src/lib/db/schema.ts, drizzle/).
const SEARCHED = [
  "chunks_embedding_hnsw_idx",
  "chunks_tsv_idx",
  "jobs",
  "jobs_company_slug_idx",
  "jobs_content_hash_idx",
  "jobs_dedupe_key_idx",
  "jobs_pkey",
  "corpus_stats",
  "corpus_stats_pkey",
  "term_stats",
  "term_stats_pkey",
  "chunks",
];
const CHUNK_FILTER_INDEXES = [
  "chunks_countries_idx",
  "chunks_function_seniority_idx",
  "chunks_hash_model_idx",
  "chunks_job_id_idx",
  "chunks_pkey",
  "chunks_published_at_idx",
  "chunks_regions_idx",
  "chunks_salary_max_eur_idx",
];

const prewarmAll = prewarmSearchRelations();

describe("prewarmSearchRelations", () => {
  it("reads every relation of the searched tables into shared buffers, the search indexes first", async () => {
    const result = await prewarmAll(db.sql);
    const names = result.loaded.map((r) => r.name);
    expect(names.slice(0, SEARCHED.length)).toEqual(SEARCHED);
    expect(names.slice(SEARCHED.length).sort()).toEqual(expect.arrayContaining(CHUNK_FILTER_INDEXES));
    expect(names).not.toContain("companies");
    expect(result.skipped).toEqual([]);
    // An empty index still has its metapage, so every index is at least one page; empty heaps are 0.
    for (const r of result.loaded) expect(Number.isInteger(r.pages)).toBe(true);
    expect(result.loaded.find((r) => r.name === "chunks_embedding_hnsw_idx")!.pages).toBeGreaterThanOrEqual(1);
    // The budget is the server's shared_buffers, in 8 kB pages.
    const [show] = await db.sql<{ shared_buffers: string }[]>`show shared_buffers`;
    expect(result.budgetPages * 8 * 1024).toBe(parseSize(show!.shared_buffers));
  });

  it("covers an index added after this code was written", async () => {
    await db.sql`create index chunks_pr1e_new_idx on chunks (model)`;
    try {
      const result = await prewarmAll(db.sql);
      expect(result.loaded.map((r) => r.name)).toContain("chunks_pr1e_new_idx");
    } finally {
      await db.sql`drop index chunks_pr1e_new_idx`;
    }
  });

  it("reads the chunk text's TOAST relation into the OS cache, after the buffers", async () => {
    const result = await prewarmAll(db.sql);
    expect(result.toast).toMatchObject({ name: expect.stringMatching(/^pg_toast\.pg_toast_\d+$/) });
    expect(result.toast).toHaveProperty("pages");
    expect(result.toast!.error).toBeUndefined();
  });

  it("stops at the budget in priority order, and lists what it skipped", async () => {
    // The budget is exactly the two search indexes' size, as Postgres reports it.
    const [size] = await db.sql<{ pages: number }[]>`
      select ((pg_relation_size('chunks_embedding_hnsw_idx') + pg_relation_size('chunks_tsv_idx')) / 8192)::int as pages`;
    const pages = size!.pages;
    const result = await prewarmSearchRelations({ budgetPages: pages })(db.sql);
    // The empty jobs heap is 0 pages, so it still fits; the cut is at jobs' first index (a metapage).
    expect(result.loaded.map((r) => r.name)).toEqual(["chunks_embedding_hnsw_idx", "chunks_tsv_idx", "jobs"]);
    expect(result.skipped[0]!.name).toBe("jobs_company_slug_idx");
    expect(result.skipped.map((r) => r.name)).toEqual(expect.arrayContaining(["term_stats_pkey", "chunks", "chunks_job_id_idx"]));
    expect(result.budgetPages).toBe(pages);
  });

  it("with no room at all, loads nothing and still reads the chunk text", async () => {
    const result = await prewarmSearchRelations({ budgetPages: 0 })(db.sql);
    expect(result.loaded).toEqual([]);
    expect(result.skipped[0]!.name).toBe("chunks_embedding_hnsw_idx");
    expect(result.toast).toHaveProperty("pages");
  });

  it("is not cut off by the service's statement timeout", async () => {
    // The service's pool cancels any statement after 4 s; reading 700 MB from spinning disks takes
    // longer, so the warm-up must lift the limit for itself. Stand-in for the slow read: another
    // transaction holds the full-text index locked for 200 ms, and statement_timeout counts the wait.
    const slow = connect(db.url, { max: 1, statementTimeoutMs: 1 });
    const locker = connect(db.url, { max: 1 });
    try {
      let warming!: Promise<unknown>;
      await locker.sql.begin(async (tx) => {
        await tx`reindex index chunks_tsv_idx`;
        // Without the lift the 1 ms limit applies: proof the stand-in is slow enough to fail.
        await expect(slow.sql`select pg_prewarm('chunks_tsv_idx')`).rejects.toMatchObject({ code: "57014" });
        warming = prewarmAll(slow.sql);
        await sleep(200);
      });
      // It waited past 1 ms and finished once the lock was released.
      const done = (await warming) as Awaited<ReturnType<typeof prewarmAll>>;
      expect(done.loaded.map((r) => r.name)).toContain("chunks_tsv_idx");
    } finally {
      await slow.close();
      await locker.close();
    }
  });
});

describe("startService warms on boot", () => {
  it("runs the warm-up once, logs pages and time, and serves health meanwhile", async () => {
    const logs: string[] = [];
    let calls = 0;
    let release!: () => void;
    const gate = new Promise<void>((r) => (release = r));
    const service = await startService(env(), {
      log: (l) => logs.push(l),
      prewarm: async (sql) => {
        calls++;
        await gate; // still warming while health is asked
        return prewarmAll(sql);
      },
    });
    try {
      const res = await health(service.port);
      expect(res.status).toBe(200);
      expect(calls).toBe(1);
      expect(logs.filter((l) => l.startsWith("prewarm"))).toEqual([]);
      release();
      await eventually(() => logs.some((l) => l.startsWith("prewarm")));
      const lines = logs.filter((l) => l.startsWith("prewarm"));
      expect(lines).toHaveLength(1);
      expect(lines[0]).toMatch(
        /^prewarm: \d+ pages \(\d+(\.\d)? MB\) into shared buffers, chunk text \d+ pages \(\d+(\.\d)? MB\) into the OS cache, in \d+ ms; skipped none; chunks_embedding_hnsw_idx \d+, chunks_tsv_idx \d+, jobs \d+, .*chunks \d+/,
      );
      expect(calls).toBe(1);
    } finally {
      await service.stop();
    }
  });

  it("uses the real warm-up by default", async () => {
    const logs: string[] = [];
    const service = await startService(env(), { log: (l) => logs.push(l) });
    try {
      await eventually(() => logs.some((l) => l.startsWith("prewarm")));
      expect(logs.filter((l) => l.startsWith("prewarm"))[0]).toMatch(/^prewarm: \d+ pages/);
    } finally {
      await service.stop();
    }
  });

  it("a failed warm-up is logged by kind only, and the service keeps serving", async () => {
    const logs: string[] = [];
    const service = await startService(env(), {
      log: (l) => logs.push(l),
      prewarm: () => Promise.reject(Object.assign(new Error('function pg_prewarm(regclass) does not exist MARKER'), { code: "42883" })),
    });
    try {
      await eventually(() => logs.some((l) => l.startsWith("prewarm")));
      expect(logs.filter((l) => l.startsWith("prewarm"))).toEqual(["prewarm failed: 42883; searches read from disk until the cache warms"]);
      expect(logs.join("\n")).not.toContain("MARKER");
      expect((await health(service.port)).status).toBe(200);
    } finally {
      await service.stop();
    }
  });

  it("without the extension (migration not run yet), the real warm-up fails the same way", async () => {
    await db.sql`drop extension pg_prewarm`;
    const logs: string[] = [];
    const service = await startService(env(), { log: (l) => logs.push(l) });
    try {
      await eventually(() => logs.some((l) => l.startsWith("prewarm")));
      expect(logs.filter((l) => l.startsWith("prewarm"))).toEqual(["prewarm failed: 42883; searches read from disk until the cache warms"]);
      expect((await health(service.port)).status).toBe(200);
    } finally {
      await service.stop();
      await db.sql`create extension pg_prewarm`;
    }
  });
});
