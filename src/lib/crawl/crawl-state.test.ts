// readCrawlState: what the daily crawl's schedule reads before each try. PR 11h. A real Postgres (own
// database), and the crawl lock taken as a real run takes it.

import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { createTestDatabase, type TestDatabase } from "../db/test-support/db";
import { finishRun, markInterruptedRuns, readCrawlState, startRun, tryLock } from "./store";

let db: TestDatabase;

beforeAll(async () => {
  db = await createTestDatabase("be11h_state");
}, 60_000);

afterAll(async () => {
  await db?.drop();
});

beforeEach(async () => {
  await db.reset();
});

const counters = { tenants: 3, ok: 3, notModified: 0, failed: 0, jobsAdded: 0, jobsUpdated: 0, jobsDeleted: 0, chunksEmbedded: 0, embedTokens: 0 };
const startedHoursAgo = (id: number, h: number) => db.sql`update crawl_runs set started_at = now() - ${h} * interval '1 hour' where id = ${id}`;

describe("readCrawlState", () => {
  it("no crawl yet, embed runs aside", async () => {
    await startRun(db.sql, "embed");
    expect(await readCrawlState(db.sql)).toEqual({ lockHeld: false, last: null, startedLast24h: 0 });
  });

  it("a killed crawl: `running`, and the lock is free; it leaves the lock free and the row as it was", async () => {
    await startRun(db.sql, "crawl");
    for (let i = 0; i < 2; i++) {
      expect(await readCrawlState(db.sql)).toMatchObject({ lockHeld: false, last: { status: "running", interrupted: false, finishedAt: null } });
    }
    const unlock = await tryLock(db.sql);
    expect(unlock).not.toBeNull();
    await unlock?.();
  });

  it("a live crawl: `running`, and the lock is held, by its own session", async () => {
    const unlock = await tryLock(db.sql);
    try {
      await startRun(db.sql, "crawl");
      expect(await readCrawlState(db.sql)).toMatchObject({ lockHeld: true, last: { status: "running" } });
    } finally {
      await unlock?.();
    }
  });

  it("tells a crawl marked interrupted from one that failed on its own, even under a newer embed run", async () => {
    await startRun(db.sql, "crawl");
    await markInterruptedRuns(db.sql);
    await startRun(db.sql, "embed");
    expect((await readCrawlState(db.sql)).last).toMatchObject({ status: "failed", interrupted: true });

    for (const [status, error] of [["failed", "connect ECONNREFUSED"], ["aborted", "over the 20% guard"], ["failed", null], ["ok", null]] as const) {
      await finishRun(db.sql, await startRun(db.sql, "crawl"), status, counters, error);
      expect((await readCrawlState(db.sql)).last, `${status} ${error}`).toMatchObject({ status, interrupted: false, finishedAt: expect.any(Date) });
    }
  });

  it("counts every crawl started in the last 24 h, whatever became of it, and no embed run", async () => {
    await startedHoursAgo(await startRun(db.sql, "crawl"), 24.1);
    await startedHoursAgo(await startRun(db.sql, "crawl"), 23.9);
    await finishRun(db.sql, await startRun(db.sql, "crawl"), "ok", counters, null);
    await startRun(db.sql, "embed");
    const id = await startRun(db.sql, "crawl");
    await startedHoursAgo(id, 2);
    const state = await readCrawlState(db.sql);
    expect(state.startedLast24h).toBe(3);
    expect(Math.abs(Date.now() - state.last!.startedAt.getTime() - 2 * 3_600_000)).toBeLessThan(60_000);
  });
});
