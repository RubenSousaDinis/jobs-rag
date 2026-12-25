// readCrawlState: what the daily crawl's schedule reads before each try. PR 11h. A real Postgres (own
// database), and the crawl lock taken as a real run takes it.

import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { createTestDatabase, type TestDatabase } from "../db/test-support/db";
import { crawlDue } from "../schedule/daily";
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
    expect(await readCrawlState(db.sql)).toEqual({ lockHeld: false, last: null, startedInWindow: 0 });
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

  /** 10 boards that aren't blocked, and 5 that are. */
  const boards = () =>
    db.sql`insert into companies (slug, name, status, source) select 'board-' || i, 'Board', case when i > 10 then 'blocked' else 'live' end, 'seed' from generate_series(1, 15) i`;

  it("a crawl by hand of a few boards isn't the day's crawl: killed 03:20, partial ok 09:00, start 09:53 crawls", async () => {
    await boards();
    await startedHoursAgo(await startRun(db.sql, "crawl"), 6.5);
    await markInterruptedRuns(db.sql); // as the crawl by hand does first
    const partial = await startRun(db.sql, "crawl");
    await finishRun(db.sql, partial, "ok", { ...counters, tenants: 4 }, null);
    await startedHoursAgo(partial, 0.9);
    const state = await readCrawlState(db.sql);
    expect(state).toMatchObject({ last: { status: "failed", interrupted: true }, startedInWindow: 2 });
    expect(crawlDue(state, new Date(), null)).toMatchObject({ due: true });
  });

  it("leaves out only `ok` crawls of under half of the boards that aren't blocked", async () => {
    await boards();
    await finishRun(db.sql, await startRun(db.sql, "crawl"), "ok", { ...counters, tenants: 5 }, null);
    expect((await readCrawlState(db.sql)).last).toMatchObject({ status: "ok" });
    await finishRun(db.sql, await startRun(db.sql, "crawl"), "aborted", { ...counters, tenants: 1 }, "the guard");
    await finishRun(db.sql, await startRun(db.sql, "crawl"), "ok", { ...counters, tenants: 4 }, null);
    expect((await readCrawlState(db.sql)).last).toMatchObject({ status: "aborted" });
  });

  it("only partial crawls ever: none that counts, but they are in the limit", async () => {
    await boards();
    await finishRun(db.sql, await startRun(db.sql, "crawl"), "ok", { ...counters, tenants: 1 }, null);
    expect(await readCrawlState(db.sql)).toEqual({ lockHeld: false, last: null, startedInWindow: 1 });
  });

  it("counts every crawl started in the last 24 h, whatever became of it, and no embed run", async () => {
    await startedHoursAgo(await startRun(db.sql, "crawl"), 24.1);
    await startedHoursAgo(await startRun(db.sql, "crawl"), 23.9);
    await finishRun(db.sql, await startRun(db.sql, "crawl"), "ok", counters, null);
    await startRun(db.sql, "embed");
    const id = await startRun(db.sql, "crawl");
    await startedHoursAgo(id, 2);
    const state = await readCrawlState(db.sql);
    expect(state.startedInWindow).toBe(3);
    expect(Math.abs(Date.now() - state.last!.startedAt.getTime() - 2 * 3_600_000)).toBeLessThan(60_000);
  });
});
