// Rate limits against a real Postgres: the window arithmetic, rollover, cleanup, failing closed, and
// real concurrency (one connection per concurrent request). PR 8.

import postgres from "postgres";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { createTestDatabase, type TestDatabase } from "../db/test-support/db";
import { giveBackAddressSlot, limitRequest, pruneRateLimits, readWindows, takeSlot, visitorHash, type RateLimitDeps } from "./rate-limit";
import type { Action, WindowRule } from "./rules";

const CONCURRENCY = 20;
const ROUNDS = 25;
const SECRET = "test-only-secret-0123456789abcdef0123456789";

let tdb: TestDatabase;
let nowMs = 0;
const clock = { now: () => nowMs };
const deps = (): RateLimitDeps => ({ sql: tdb.sql, clock });

beforeAll(async () => {
  tdb = await createTestDatabase("limits", { max: CONCURRENCY + 1 });
});
afterAll(async () => {
  await tdb?.drop();
});
beforeEach(async () => {
  await tdb.sql`truncate rate_limits`;
  nowMs = Date.UTC(2026, 11, 12, 10, 15);
});

async function take(action: Action, ipHash: string, times: number) {
  const results = [];
  for (let i = 0; i < times; i++) results.push(await takeSlot(deps(), action, ipHash));
  return results;
}

async function count(key: string): Promise<number | undefined> {
  const [row] = await tdb.sql<{ count: number }[]>`select count from rate_limits where key = ${key}`;
  return row?.count;
}

describe("per-IP windows", () => {
  it("allows 30 parses in an hour from one IP hash and refuses the 31st", async () => {
    const first30 = await take("parse", "ip-a", 30);
    expect(first30.every((r) => r.ok)).toBe(true);

    const r31 = await takeSlot(deps(), "parse", "ip-a");
    expect(r31).toEqual({
      ok: false,
      reason: "rate_limited",
      action: "parse",
      scope: "ip",
      retryAt: new Date("2026-12-12T11:00:00.000Z"),
    });
    // The refused request charged nothing: the global window still says 30.
    expect(await count("parse:86400s:global")).toBe(30);
    expect(await count("parse:3600s:ip:ip-a")).toBe(30);
  });

  it("does not count one IP against another", async () => {
    await take("parse", "ip-a", 30);
    expect((await takeSlot(deps(), "parse", "ip-b")).ok).toBe(true);
  });

  it("rolls over at the hour, not 60 minutes after the first request", async () => {
    await take("parse", "ip-a", 30);
    nowMs = Date.UTC(2026, 11, 12, 10, 59, 59, 999);
    expect((await takeSlot(deps(), "parse", "ip-a")).ok).toBe(false);
    nowMs = Date.UTC(2026, 11, 12, 11, 0, 0, 0);
    expect((await takeSlot(deps(), "parse", "ip-a")).ok).toBe(true);
  });

  it("gives 3 CV matches per IP per UTC day", async () => {
    expect((await take("cv_match", "ip-a", 3)).every((r) => r.ok)).toBe(true);
    nowMs = Date.UTC(2026, 11, 12, 23, 59, 59, 999);
    expect(await takeSlot(deps(), "cv_match", "ip-a")).toMatchObject({ ok: false, scope: "ip" });
    nowMs = Date.UTC(2026, 11, 13, 0, 0, 0, 0);
    expect((await takeSlot(deps(), "cv_match", "ip-a")).ok).toBe(true);
  });

  it("gives 120 searches per IP per hour", async () => {
    expect((await take("search", "ip-a", 120)).every((r) => r.ok)).toBe(true);
    expect(await takeSlot(deps(), "search", "ip-a")).toMatchObject({ ok: false, scope: "ip", action: "search" });
  });
});

describe("global windows", () => {
  it("refuses the 31st CV match of the day across all IPs", async () => {
    for (let i = 0; i < 30; i++) expect((await takeSlot(deps(), "cv_match", `ip-${i}`)).ok).toBe(true);
    expect(await takeSlot(deps(), "cv_match", "ip-new")).toEqual({
      ok: false,
      reason: "rate_limited",
      action: "cv_match",
      scope: "global",
      retryAt: new Date("2026-12-13T00:00:00.000Z"),
    });
    // The new IP's own window was rolled back with the refusal.
    expect(await count("cv_match:86400s:ip:ip-new")).toBeUndefined();
  });

  it("refuses the 1,501st parse of the day across all IPs", async () => {
    // 1,500 requests from 50 IPs, 30 each, spread over the day so no IP hits its hourly limit.
    for (let i = 0; i < 1_500; i++) {
      nowMs = Date.UTC(2026, 11, 12, i % 24, 0, 0);
      expect((await takeSlot(deps(), "parse", `ip-${i % 50}`)).ok).toBe(true);
    }
    expect(await takeSlot(deps(), "parse", "ip-new")).toMatchObject({ ok: false, scope: "global", action: "parse" });
  });
});

describe("a refused request charges no window (all or nothing)", () => {
  it("IP window full, taken after the global one: the global count is rolled back (cv_match)", async () => {
    // cv_match keys sort global before IP, so the global slot is taken first. Without the rollback,
    // one visitor at their own limit of 3 would keep draining the global 30 for everyone.
    await take("cv_match", "ip-a", 3);
    for (let i = 0; i < 5; i++) {
      expect(await takeSlot(deps(), "cv_match", "ip-a")).toMatchObject({ ok: false, scope: "ip" });
    }
    expect(await count("cv_match:86400s:global")).toBe(3);
    expect(await count("cv_match:86400s:ip:ip-a")).toBe(3);
  });

  it("global window full, taken after the IP one: the IP count is rolled back (parse)", async () => {
    // parse keys sort the IP window ("3600s") before the global one ("86400s").
    await take("parse", "ip-a", 5);
    await tdb.sql`update rate_limits set count = 1500 where key = 'parse:86400s:global'`;
    for (let i = 0; i < 5; i++) {
      expect(await takeSlot(deps(), "parse", "ip-a")).toMatchObject({ ok: false, scope: "global" });
    }
    expect(await count("parse:3600s:ip:ip-a")).toBe(5);
    expect(await count("parse:86400s:global")).toBe(1500);
  });
});

describe("concurrency: N requests for the last slot", () => {
  async function race(action: Action, hashes: string[]) {
    const results = await Promise.all(hashes.map((h) => takeSlot(deps(), action, h)));
    return results.filter((r) => r.ok).length;
  }

  it(`per-IP: exactly one of ${CONCURRENCY} wins, ${ROUNDS} rounds`, { timeout: 120_000 }, async () => {
    const winners: number[] = [];
    for (let round = 0; round < ROUNDS; round++) {
      const ip = `race-ip-${round}`;
      await take("parse", ip, 29);
      winners.push(await race("parse", Array<string>(CONCURRENCY).fill(ip)));
      expect(await count(`parse:3600s:ip:${ip}`)).toBe(30);
      // Keep the global window far from its limit between rounds.
      await tdb.sql`delete from rate_limits where key = 'parse:86400s:global'`;
    }
    expect(winners).toEqual(Array<number>(ROUNDS).fill(1));
  });

  it(`global: exactly one of ${CONCURRENCY} IPs wins, ${ROUNDS} rounds`, { timeout: 120_000 }, async () => {
    const winners: number[] = [];
    for (let round = 0; round < ROUNDS; round++) {
      await tdb.sql`truncate rate_limits`;
      for (let i = 0; i < 29; i++) await takeSlot(deps(), "cv_match", `pre-${round}-${i}`);
      winners.push(await race("cv_match", Array.from({ length: CONCURRENCY }, (_, i) => `race-${round}-${i}`)));
      expect(await count("cv_match:86400s:global")).toBe(30);
    }
    expect(winners).toEqual(Array<number>(ROUNDS).fill(1));
  });

  it(`a brand-new window with room for one: exactly one of ${CONCURRENCY} wins, ${ROUNDS} rounds`, { timeout: 120_000 }, async () => {
    // Tests the insert race, not just the update: every request finds no row and tries to create it.
    const rules: Record<Action, readonly WindowRule[]> = {
      parse: [{ scope: "ip", seconds: 3_600, max: 1 }],
      cv_match: [],
      search: [],
    };
    const winners: number[] = [];
    for (let round = 0; round < ROUNDS; round++) {
      const results = await Promise.all(
        Array.from({ length: CONCURRENCY }, () => takeSlot({ ...deps(), rules }, "parse", `fresh-${round}`)),
      );
      winners.push(results.filter((r) => r.ok).length);
    }
    expect(winners).toEqual(Array<number>(ROUNDS).fill(1));
  });
});

describe("cleanup", () => {
  it("prunes dead windows on the first request of a new day, and keeps live ones", async () => {
    await tdb.sql`
      insert into rate_limits (key, window_start, count) values
        ('parse:3600s:ip:old', '2026-12-09T10:00:00Z', 5),
        ('parse:86400s:global', '2026-12-10T00:00:00Z', 900),
        ('parse:86400s:global', '2026-12-11T00:00:00Z', 900)`;
    nowMs = Date.UTC(2026, 11, 12, 0, 0, 5);
    expect((await takeSlot(deps(), "parse", "ip-a")).ok).toBe(true);
    const rows = await tdb.sql<{ key: string; window_start: string }[]>`select key, window_start from rate_limits order by window_start`;
    // Older than two days: gone. Yesterday's and today's: kept.
    expect(rows.map((r) => new Date(r.window_start).toISOString())).toEqual([
      "2026-12-11T00:00:00.000Z",
      "2026-12-12T00:00:00.000Z",
      "2026-12-12T00:00:00.000Z",
    ]);
  });

  it("does not prune on later requests of the same day", async () => {
    await takeSlot(deps(), "parse", "ip-a");
    await tdb.sql`insert into rate_limits (key, window_start, count) values ('x', '2026-01-01T00:00:00Z', 1)`;
    await takeSlot(deps(), "parse", "ip-b");
    expect(await count("x")).toBe(1);
    expect(await pruneRateLimits(tdb.sql, nowMs)).toBe(1);
  });
});

describe("failing closed", () => {
  it("refuses when the database is unreachable", async () => {
    const dead = postgres("postgres://nobody:nobody@127.0.0.1:1/none", { max: 1, connect_timeout: 2, onnotice: () => {} });
    const errors: unknown[] = [];
    try {
      expect(await takeSlot({ sql: dead, clock, onError: (e) => errors.push(e) }, "parse", "ip-a")).toEqual({
        ok: false,
        reason: "unavailable",
        cause: "database",
      });
      // Failing closed is loud: the cause is reported, not swallowed.
      expect(errors).toHaveLength(1);
    } finally {
      await dead.end({ timeout: 1 });
    }
  });

  it("refuses when the IP secret is missing, without touching the database", async () => {
    const before = await tdb.sql`select 1 from rate_limits`;
    expect(await limitRequest({ ...deps(), env: {} }, { action: "parse", ip: "203.0.113.7" })).toEqual({
      ok: false,
      reason: "unavailable",
      cause: "config",
    });
    expect(await limitRequest({ ...deps(), env: { NODE_ENV: "production", IP_HASH_SECRET: "short" } }, { action: "parse", ip: "203.0.113.7" })).toMatchObject({
      ok: false,
      cause: "config",
    });
    expect((await tdb.sql`select 1 from rate_limits`).length).toBe(before.length);
  });
});

describe("limitRequest", () => {
  const env = { IP_HASH_SECRET: SECRET };

  it("stores only the hash, never the IP", async () => {
    const r = await limitRequest({ ...deps(), env }, { action: "parse", ip: "203.0.113.7" });
    expect(r.ok).toBe(true);
    const keys = await tdb.sql<{ key: string }[]>`select key from rate_limits`;
    expect(keys.map((k) => k.key).join(" ")).not.toContain("203.0.113.7");
    expect(keys.some((k) => k.key.endsWith(r.ok ? r.ipHash : "?"))).toBe(true);
  });

  it("counts unparseable addresses in one shared bucket", async () => {
    for (let i = 0; i < 30; i++) {
      expect((await limitRequest({ ...deps(), env }, { action: "parse", ip: `garbage-${i}` })).ok).toBe(true);
    }
    expect(await limitRequest({ ...deps(), env }, { action: "parse", ip: undefined })).toMatchObject({ ok: false, scope: "ip" });
  });
});

describe("what a slot leaves (PR 10c): the windows after the request, and a read that takes none", () => {
  const env = { IP_HASH_SECRET: SECRET };

  it("a taken slot returns each window's max, its count after this request, and its end, in LIMITS order", async () => {
    await take("cv_match", "ip-other", 4); // 3 taken, the 4th refused and rolled back: the site is at 3
    const r = await takeSlot(deps(), "cv_match", "ip-a");
    expect(r).toEqual({
      ok: true,
      ipHash: "ip-a",
      windows: [
        { scope: "ip", max: 3, used: 1, resetsAt: new Date("2026-12-13T00:00:00.000Z") },
        { scope: "global", max: 30, used: 4, resetsAt: new Date("2026-12-13T00:00:00.000Z") },
      ],
    });
    const third = (await take("cv_match", "ip-a", 2)).at(-1)!;
    expect(third.ok && third.windows[0]).toMatchObject({ used: 3 });
  });

  it("every action reports its windows, hourly ones ending on the hour", async () => {
    const r = await takeSlot(deps(), "search", "ip-a");
    expect(r.ok && r.windows).toEqual([
      { scope: "ip", max: 120, used: 1, resetsAt: new Date("2026-12-12T11:00:00.000Z") },
      { scope: "global", max: 20_000, used: 1, resetsAt: new Date("2026-12-13T00:00:00.000Z") },
    ]);
  });

  it("readWindows reads the same counts and writes nothing; a window with no row reads 0", async () => {
    expect(await readWindows(deps(), "cv_match", "ip-a")).toEqual([
      { scope: "ip", max: 3, used: 0, resetsAt: new Date("2026-12-13T00:00:00.000Z") },
      { scope: "global", max: 30, used: 0, resetsAt: new Date("2026-12-13T00:00:00.000Z") },
    ]);
    expect(await tdb.sql`select 1 from rate_limits`).toHaveLength(0);
    await take("cv_match", "ip-a", 2);
    await take("cv_match", "ip-b", 1);
    const before = await tdb.sql`select key, count from rate_limits order by key`;
    expect((await readWindows(deps(), "cv_match", "ip-a")).map((w) => w.used)).toEqual([2, 3]);
    expect(await tdb.sql`select key, count from rate_limits order by key`).toEqual(before);
  });

  it("readWindows looks at the current window only: yesterday's row is 0 today", async () => {
    await take("cv_match", "ip-a", 3);
    nowMs = Date.UTC(2026, 11, 13, 0, 0, 1);
    expect((await readWindows(deps(), "cv_match", "ip-a")).map((w) => w.used)).toEqual([0, 0]);
  });

  it("visitorHash is the key limitRequest counts under, and null without a secret", async () => {
    const r = await limitRequest({ ...deps(), env }, { action: "cv_match", ip: "203.0.113.7" });
    expect(r.ok && r.ipHash).toBe(visitorHash(env, "203.0.113.7", nowMs));
    expect(visitorHash(env, "not an address", nowMs)).toBe(visitorHash(env, null, nowMs));
    expect(visitorHash({}, "203.0.113.7", nowMs)).toBeNull();
  });
});

describe("giving back an address slot (issue #179)", () => {
  const ipKey = "cv_match:86400s:ip:hash-a";
  async function counts() {
    return tdb.sql<{ day: string; count: number }[]>`
      select window_start::date::text as day, count from rate_limits where key = ${ipKey} order by window_start`;
  }

  it("gives back only in the window named by resetsAt: the day before midnight drops by 1, the new day is unchanged", async () => {
    nowMs = Date.UTC(2026, 11, 12, 23, 59, 59, 900);
    const before = await takeSlot(deps(), "cv_match", "hash-a");
    nowMs = Date.UTC(2026, 11, 13, 0, 0, 5);
    await take("cv_match", "hash-a", 2);
    expect(await counts()).toEqual([
      { day: "2026-12-12", count: 1 },
      { day: "2026-12-13", count: 2 },
    ]);
    const resetsAt = before.ok ? before.windows.find((w) => w.scope === "ip")!.resetsAt : null;
    expect(await giveBackAddressSlot(deps(), "cv_match", "hash-a", resetsAt!)).toBe(0);
    expect(await counts()).toEqual([
      { day: "2026-12-12", count: 0 },
      { day: "2026-12-13", count: 2 },
    ]);
    // The global windows keep every slot.
    expect((await tdb.sql`select count from rate_limits where key = 'cv_match:86400s:global' order by window_start`).map((r) => r.count)).toEqual([1, 2]);
  });

  it("a window already at 0: returns null and the count stays 0, never negative", async () => {
    const taken = await takeSlot(deps(), "cv_match", "hash-a");
    const resetsAt = taken.ok ? taken.windows.find((w) => w.scope === "ip")!.resetsAt : null;
    expect(await giveBackAddressSlot(deps(), "cv_match", "hash-a", resetsAt!)).toBe(0);
    expect(await giveBackAddressSlot(deps(), "cv_match", "hash-a", resetsAt!)).toBeNull();
    expect(await counts()).toEqual([{ day: "2026-12-12", count: 0 }]);
  });
});
