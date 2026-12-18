// The boot warm-up of the two search indexes (PR 1d): what it reads, what it logs, and that the
// service neither waits for it nor dies of it. A real Postgres (own database, migrated as in
// production), no keys.

import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { connect } from "../lib/db/client";
import { createTestDatabase, type TestDatabase } from "../lib/db/test-support/db";
import { startService } from "./main";
import { prewarmSearchIndexes, SEARCH_INDEXES } from "./prewarm";
import { request, sleep, testSecret } from "./test-support/http";

let db: TestDatabase;
const secret = testSecret();

beforeAll(async () => {
  db = await createTestDatabase("be1d_prewarm");
}, 60_000);

afterAll(async () => {
  await db?.drop();
});

const env = () => ({ DATABASE_URL: db.url, SEARCH_SERVICE_SECRET: secret, SEARCH_SERVICE_PORT: "0" });
const health = (port: number) => request(port, { path: "/v1/health" });

/** Polls until `pred` holds or a second has passed: the warm-up runs in the background. */
async function eventually(pred: () => boolean): Promise<void> {
  for (let i = 0; i < 100 && !pred(); i++) await sleep(10);
}

describe("prewarmSearchIndexes", () => {
  it("names the HNSW and the full-text index, as the schema does", () => {
    expect(SEARCH_INDEXES).toEqual(["chunks_embedding_hnsw_idx", "chunks_tsv_idx"]);
  });

  it("reads both indexes into shared buffers and says how many pages each took", async () => {
    const result = await prewarmSearchIndexes(db.sql);
    // An empty index still has its metapage (and HNSW its entry page), so each is at least one page.
    expect(result.map((r) => r.index)).toEqual(["chunks_embedding_hnsw_idx", "chunks_tsv_idx"]);
    for (const r of result) expect(r.pages).toBeGreaterThanOrEqual(1);
    expect(result.every((r) => Number.isInteger(r.pages))).toBe(true);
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
        warming = prewarmSearchIndexes(slow.sql);
        await sleep(200);
      });
      // It waited past 1 ms and finished once the lock was released.
      await expect(warming).resolves.toHaveLength(2);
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
        return prewarmSearchIndexes(sql);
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
      expect(lines[0]).toMatch(/^prewarm: \d+ pages \(\d+(\.\d)? MB\) in \d+ ms: chunks_embedding_hnsw_idx \d+, chunks_tsv_idx \d+$/);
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
      expect(logs.filter((l) => l.startsWith("prewarm"))).toEqual(["prewarm failed: 42883; searches read the indexes from disk until they are cached"]);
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
      expect(logs.filter((l) => l.startsWith("prewarm"))).toEqual(["prewarm failed: 42883; searches read the indexes from disk until they are cached"]);
      expect((await health(service.port)).status).toBe(200);
    } finally {
      await service.stop();
      await db.sql`create extension pg_prewarm`;
    }
  });
});
