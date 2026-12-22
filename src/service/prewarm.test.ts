// The boot warm-up (PR 1d, widened to every relation a search reads in PR 1e): what it reads, where
// it stops, what it logs, and that the service neither waits for it nor dies of it. A real Postgres (own database, migrated as in
// production), no keys. The schedule itself: keep-warm.test.ts.

import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { connect } from "../lib/db/client";
import { createTestDatabase, type TestDatabase } from "../lib/db/test-support/db";
import { startService } from "./main";
import { prewarmSearchRelations } from "./prewarm";
import { request, sleep, testSecret, within } from "./test-support/http";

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

  it("gives each relation its milliseconds, and how many pages were not in shared buffers (PR 1h)", async () => {
    // A btree build writes its pages past shared buffers, so a new index is cold until read.
    await db.sql`insert into term_stats (word, ndoc) select 'pr1h' || n, 1 from generate_series(1, 5000) n`;
    await db.sql`create index term_stats_pr1h_idx on term_stats (word, ndoc)`;
    try {
      const index = async () => (await prewarmAll(db.sql)).loaded.find((r) => r.name === "term_stats_pr1h_idx")!;
      const cold = await index();
      const warm = await index();
      expect(cold.pages).toBeGreaterThan(10);
      expect(cold.read).toBeGreaterThan(cold.pages / 2);
      expect(cold.read).toBeLessThanOrEqual(cold.pages);
      expect(Number.isInteger(cold.ms)).toBe(true); // 0 is possible: a small index on an SSD
      // Not "0": other test files share this server's buffers and may push a page out in between.
      expect(warm.pages).toBe(cold.pages);
      expect(warm.read).toBeLessThan(cold.pages / 2);
      const toast = (await prewarmAll(db.sql)).toast;
      expect(toast).toHaveProperty("ms");
    } finally {
      await db.sql`drop index term_stats_pr1h_idx`;
      await db.sql`truncate term_stats`;
    }
  });

  it("is not cut off by the service's statement timeout", async () => {
    // The service's pool cancels any statement after 4 s; reading 700 MB from spinning disks takes
    // longer, so the warm-up must lift the limit for itself. Stand-in for the slow read: another
    // transaction holds the full-text index locked, and statement_timeout counts the wait.
    //
    // `begin` and the lift itself still run under the limit, so it has to be far above what they
    // take on a busy machine: at 1 ms they were cancelled now and then (PR 5y, issue #36). It costs
    // the test its length once, and no sleep has to be longer than it: the control below is.
    const limit = { max: 1, statementTimeoutMs: 500 };
    const warmer = connect(db.url, { ...limit, applicationName: "pr5y-warmer" });
    const control = connect(db.url, limit);
    const locker = connect(db.url, { max: 1 });
    try {
      let warming!: ReturnType<typeof prewarmAll>;
      await locker.sql.begin(async (tx) => {
        await tx`reindex index chunks_tsv_idx`;
        warming = prewarmAll(warmer.sql);
        warming.catch(() => {}); // awaited below; without the lift it fails before that
        await vi.waitFor(
          async () =>
            expect(
              await db.sql`select 1 from pg_stat_activity where datname = current_database()
                and application_name = 'pr5y-warmer' and wait_event_type = 'Lock'`,
            ).toHaveLength(1),
          { timeout: 10_000 },
        );
        // Same limit, same lock, no lift: cancelled. It started waiting after the warm-up did, so by
        // now the warm-up is past the limit too.
        await expect(control.sql`select pg_prewarm('chunks_tsv_idx')`).rejects.toMatchObject({ code: "57014" });
      });
      // It outlived the limit and finished once the lock was released.
      expect((await warming).loaded.map((r) => r.name)).toContain("chunks_tsv_idx");
    } finally {
      await warmer.close();
      await control.close();
      await locker.close();
    }
  });
});

describe("startService keeps warm while it runs (PR 1h)", () => {
  it("schedules the next warm-up with the interval from the environment, and stopping drops it", async () => {
    const scheduled: { fn: () => void; ms: number }[] = [];
    let dropped = 0;
    let calls = 0;
    const service = await startService(
      { ...env(), SEARCH_SERVICE_PREWARM_INTERVAL_SECONDS: "45" },
      {
        log: () => {},
        prewarm: async () => (calls++, { loaded: [], skipped: [], budgetPages: 0, toast: null }),
        setTimer: (fn, ms) => (scheduled.push({ fn, ms }), () => dropped++),
      },
    );
    await vi.waitFor(() => expect(scheduled).toHaveLength(1));
    expect(scheduled[0]!.ms).toBe(45_000);
    scheduled[0]!.fn();
    await vi.waitFor(() => expect(scheduled).toHaveLength(2));
    expect(calls).toBe(2);
    await service.stop();
    expect(dropped).toBe(1);
  });

  it("refuses to start with a bad interval", async () => {
    await expect(startService({ ...env(), SEARCH_SERVICE_PREWARM_INTERVAL_SECONDS: "10m" })).rejects.toThrow(
      /SEARCH_SERVICE_PREWARM_INTERVAL_SECONDS/,
    );
  });

  it("warms on its own connection, not the searches', and stopping cancels a run stuck in Postgres", async () => {
    const name = "pr1h-stop";
    const backends = () => db.sql<{ name: string; waiting: boolean }[]>`
      select application_name as name, wait_event_type = 'Lock' as waiting
      from pg_stat_activity where datname = current_database() and application_name like ${name + "%"}`;
    const locker = connect(db.url, { max: 1 });
    let unlock!: () => void;
    const held = new Promise<void>((r) => (unlock = r));
    let locked!: () => void;
    const ready = new Promise<void>((r) => (locked = r));
    const lock = locker.sql.begin(async (tx) => {
      await tx`lock table jobs in access exclusive mode`;
      locked();
      await held;
    });
    const logs: string[] = [];
    try {
      await ready;
      const service = await startService(env(), { log: (l) => logs.push(l), applicationName: name });
      await vi.waitFor(async () => expect(await backends()).toEqual([{ name: `${name}-prewarm`, waiting: true }]), { timeout: 10_000 });
      // The lock is still held: only a cancelled statement lets this finish and the backend go.
      await service.stop();
      await vi.waitFor(async () => expect(await backends()).toEqual([]), { timeout: 2_000 });
      expect(logs).toEqual([]);
    } finally {
      unlock();
      await lock;
      await locker.close();
    }
  });

  it("stop doesn't wait for a warm-up that never ends", async () => {
    const service = await startService(env(), { log: () => {}, prewarm: () => new Promise(() => {}) });
    await within(service.stop(), 3_000, "stop");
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
        /^prewarm: \d+ pages \(\d+(\.\d)? MB\) into shared buffers, \d+ were not there, chunk text \d+ pages \(\d+(\.\d)? MB\) into the OS cache in \d+ ms, total \d+ ms; skipped none; chunks_embedding_hnsw_idx \d+p \d+ms( \d+ read)?, chunks_tsv_idx \d+p \d+ms( \d+ read)?, jobs \d+p \d+ms.*, chunks \d+p \d+ms/,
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
