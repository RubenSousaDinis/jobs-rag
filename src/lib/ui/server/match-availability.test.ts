// matchAvailability against a real Postgres (its own throwaway database). PR 10c.

import postgres, { type Sql } from "postgres";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { createTestDatabase, type TestDatabase } from "../../db/test-support/db";
import { limitRequest } from "../../limits/rate-limit";
import { TEST_IP, TEST_IP_SECRET } from "../../llm/match/test-support";
import { matchAvailability, type AvailabilityDeps } from "./match-availability";
import { LIMIT_TIMEOUT_MS } from "./search-limit";

let tdb: TestDatabase;
let nowMs = 0;
const clock = { now: () => nowMs };
const errors: unknown[] = [];
const env = { IP_HASH_SECRET: TEST_IP_SECRET };

const deps = (over: Partial<AvailabilityDeps> = {}): AvailabilityDeps => ({ env, sql: () => tdb.sql, clock, onError: (e) => errors.push(e), ...over });

async function matchesTaken(n: number, ip = TEST_IP) {
  for (let i = 0; i < n; i++) {
    const r = await limitRequest({ sql: tdb.sql, clock, env }, { action: "cv_match", ip });
    expect(r.ok).toBe(true);
  }
}

async function snapshot() {
  return {
    limits: await tdb.sql`select key, window_start, count from rate_limits order by key`,
    usage: await tdb.sql`select * from llm_usage order by id`,
  };
}

const MIDNIGHT = new Date("2026-12-14T00:00:00.000Z");

beforeAll(async () => {
  tdb = await createTestDatabase("matchavail");
});
afterAll(async () => {
  await tdb?.drop();
});
beforeEach(async () => {
  await tdb.sql`truncate llm_usage, rate_limits restart identity`;
  nowMs = Date.UTC(2026, 11, 13, 12, 0);
  errors.length = 0;
});

describe("matches left, read without taking one", () => {
  it.each([
    [0, 0],
    [1, 1],
    [3, 3],
  ])("after %i matches from this address: used %i of 3, the site's count alongside", async (taken, used) => {
    await matchesTaken(taken);
    await matchesTaken(2, "198.51.100.9");
    const before = await snapshot();
    expect(await matchAvailability(deps(), TEST_IP)).toEqual({
      ok: true,
      address: { max: 3, used, resetsAt: MIDNIGHT },
      site: { max: 30, used: taken + 2, resetsAt: MIDNIGHT },
      budget: "ok",
    });
    // Nothing written: no slot, no row, no prune.
    expect(await snapshot()).toEqual(before);
    expect(errors).toEqual([]);
  });

  it("the site at 30: the address has matches left, the site has none", async () => {
    await tdb.sql`insert into rate_limits (key, window_start, count) values ('cv_match:86400s:global', ${new Date(Date.UTC(2026, 11, 13)).toISOString()}::timestamptz, 30)`;
    expect(await matchAvailability(deps(), TEST_IP)).toMatchObject({ ok: true, address: { used: 0 }, site: { max: 30, used: 30 } });
  });

  it("budget spent for the day, then for the month", async () => {
    await tdb.sql`insert into llm_usage (at, kind, model, cost_usd, outcome) values (${new Date(nowMs).toISOString()}::timestamptz, 'cv_answer', 'claude-opus-5-5', 1.999, 'ok')`;
    const before = await snapshot();
    expect(await matchAvailability(deps(), TEST_IP)).toMatchObject({ ok: true, budget: { exhausted: "day", resetsAt: MIDNIGHT } });
    expect(await snapshot()).toEqual(before);
    await tdb.sql`insert into llm_usage (at, kind, model, cost_usd, outcome) values ('2026-12-01T00:00:00Z', 'cv_answer', 'claude-opus-5-5', 40, 'ok')`;
    expect(await matchAvailability(deps(), TEST_IP)).toMatchObject({ ok: true, budget: { exhausted: "month", resetsAt: new Date("2027-01-01T00:00:00.000Z") } });
  });

  it("tomorrow (UTC) the address starts again", async () => {
    await matchesTaken(3);
    nowMs = Date.UTC(2026, 11, 14, 0, 0, 1);
    expect(await matchAvailability(deps(), TEST_IP)).toMatchObject({ ok: true, address: { used: 0, resetsAt: new Date("2026-12-15T00:00:00.000Z") } });
  });

  it("reads the same bucket the limiter counts: an unreadable address shares the unknown bucket", async () => {
    await matchesTaken(2, "garbage");
    expect(await matchAvailability(deps(), null)).toMatchObject({ address: { used: 2 } });
  });
});

describe("fails closed, quickly", () => {
  it("no IP_HASH_SECRET: unavailable config, no query", async () => {
    let asked = false;
    expect(await matchAvailability(deps({ env: {}, sql: () => ((asked = true), tdb.sql) }), TEST_IP)).toEqual({ ok: false, unavailable: "config" });
    expect(asked).toBe(false);
  });

  it("a database that refuses connections: unavailable database, the error reported", async () => {
    const dead = postgres("postgres://nobody:nothing@127.0.0.1:1/none", { max: 1, connect_timeout: 1, onnotice: () => {} });
    try {
      expect(await matchAvailability(deps({ sql: () => dead }), TEST_IP)).toEqual({ ok: false, unavailable: "database" });
      expect(errors).toHaveLength(1);
    } finally {
      await dead.end({ timeout: 1 });
    }
  });

  it("a database that never answers: unavailable database within the time limit", async () => {
    const hanging = new Proxy(tdb.sql, { apply: () => new Promise(() => {}) }) as Sql;
    const t0 = Date.now();
    expect(await matchAvailability(deps({ sql: () => hanging, timeoutMs: 50 }), TEST_IP)).toEqual({ ok: false, unavailable: "database" });
    expect(Date.now() - t0).toBeLessThan(1_000);
  });

  it("a pool that can't be built (no DATABASE_URL in production): unavailable database, never a throw", async () => {
    const o = await matchAvailability(
      deps({
        sql: () => {
          throw new Error("DATABASE_URL is not set");
        },
      }),
      TEST_IP,
    );
    expect(o).toEqual({ ok: false, unavailable: "database" });
  });

  it("without an override, the time limit is the search limit's (1.5 s)", async () => {
    const timers = vi.spyOn(globalThis, "setTimeout");
    try {
      await matchAvailability(deps(), TEST_IP);
      expect(timers.mock.calls.map((c) => c[1])).toContain(LIMIT_TIMEOUT_MS);
      expect(LIMIT_TIMEOUT_MS).toBe(1_500);
    } finally {
      timers.mockRestore();
    }
  });
});
