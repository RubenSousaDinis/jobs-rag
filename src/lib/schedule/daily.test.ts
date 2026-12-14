// The daily crawl's schedule with a fake clock. PR 11b.

import { describe, expect, it } from "vitest";
import {
  DailyConfigError,
  LOCK_RETRY_EVERY_MS,
  nextRunAt,
  parseDailyCap,
  runDay,
  runSchedule,
  shouldCatchUp,
  type Attempt,
  type DailyDeps,
} from "./daily";

const at = (iso: string) => new Date(iso);

describe("nextRunAt: the next 03:17 UTC strictly after now", () => {
  it.each([
    ["2026-12-14T00:00:00Z", "2026-12-14T03:17:00.000Z"],
    ["2026-12-14T03:16:59Z", "2026-12-14T03:17:00.000Z"],
    ["2026-12-14T03:17:00Z", "2026-12-15T03:17:00.000Z"],
    ["2026-12-14T23:59:00Z", "2026-12-15T03:17:00.000Z"],
    ["2026-12-31T12:00:00Z", "2027-01-01T03:17:00.000Z"],
    ["2027-03-28T02:00:00Z", "2027-03-28T03:17:00.000Z"], // a European DST change: UTC doesn't care
  ])("%s → %s", (now, next) => {
    expect(nextRunAt(at(now)).toISOString()).toBe(next);
  });
});

describe("shouldCatchUp", () => {
  const now = at("2026-12-14T10:00:00Z");
  it("when no crawl ever started", () => expect(shouldCatchUp(null, now)).toBe(true));
  it("when the last one started more than 24 h ago", () => expect(shouldCatchUp(at("2026-12-13T09:59:00Z"), now)).toBe(true));
  it("not at 24 h or less", () => {
    expect(shouldCatchUp(at("2026-12-13T10:00:00Z"), now)).toBe(false);
    expect(shouldCatchUp(at("2026-12-14T03:17:00Z"), now)).toBe(false);
  });
});

describe("parseDailyCap", () => {
  it("is required, never defaulted", () => {
    expect(() => parseDailyCap({})).toThrow(DailyConfigError);
    expect(() => parseDailyCap({ CRAWL_DAILY_MAX_TOKENS: " " })).toThrow(/CRAWL_DAILY_MAX_TOKENS is not set/);
  });
  it("takes a positive integer, underscores allowed", () => {
    expect(parseDailyCap({ CRAWL_DAILY_MAX_TOKENS: "1_500_000" })).toBe(1_500_000);
  });
  it("refuses anything else", () => {
    for (const v of ["0", "-1", "1.5", "lots"]) expect(() => parseDailyCap({ CRAWL_DAILY_MAX_TOKENS: v }), v).toThrow(/positive integer/);
  });
});

/** A fake clock that sleeping moves, and a scripted crawl. */
function fake(start: string, results: Attempt[], last: Date | null = null) {
  let now = at(start).getTime();
  const attempts: string[] = [];
  const sleeps: number[] = [];
  const lines: string[] = [];
  const deps: DailyDeps = {
    now: () => new Date(now),
    sleep: async (ms) => {
      sleeps.push(ms);
      now += ms;
    },
    attempt: async () => {
      attempts.push(new Date(now).toISOString());
      return results.shift() ?? { kind: "done" };
    },
    lastCrawlStartedAt: async () => last,
    log: (line) => lines.push(line),
  };
  return { deps, attempts, sleeps, lines };
}

const held: Attempt = { kind: "retry", reason: "another crawl or `pnpm embed` holds the lock" };

describe("runDay", () => {
  it("a crawl that runs is done at once", async () => {
    const f = fake("2026-12-14T03:17:00Z", [{ kind: "done" }]);
    expect(await runDay(f.deps)).toBe("done");
    expect(f.attempts).toHaveLength(1);
    expect(f.sleeps).toEqual([]);
  });

  it("while the lock is held, retries every 15 minutes, and runs when it is free", async () => {
    const f = fake("2026-12-14T03:17:00Z", [held, held, { kind: "done" }]);
    expect(await runDay(f.deps)).toBe("done");
    expect(f.attempts).toEqual(["2026-12-14T03:17:00.000Z", "2026-12-14T03:32:00.000Z", "2026-12-14T03:47:00.000Z"]);
    expect(f.sleeps).toEqual([LOCK_RETRY_EVERY_MS, LOCK_RETRY_EVERY_MS]);
  });

  it("gives up after 6 hours with one line saying why, and makes no attempt past them", async () => {
    const f = fake("2026-12-14T03:17:00Z", Array.from({ length: 100 }, () => held));
    expect(await runDay(f.deps)).toBe("skipped");
    expect(f.attempts).toHaveLength(25); // 03:17, every 15 min, last at 09:17
    expect(f.attempts.at(-1)).toBe("2026-12-14T09:17:00.000Z");
    const skips = f.lines.filter((l) => l.startsWith("skipping today's crawl"));
    expect(skips).toEqual([
      "skipping today's crawl: it could not start for 6.0 h (another crawl or `pnpm embed` holds the lock); next try at the next 03:17 UTC",
    ]);
  });
});

describe("runSchedule", () => {
  it("catches up at start when the last crawl is over 24 h old, then waits for 03:17", async () => {
    const f = fake("2026-12-14T10:00:00Z", [], at("2026-12-13T03:17:00Z"));
    await runSchedule(f.deps, { days: 2 });
    expect(f.attempts).toEqual(["2026-12-14T10:00:00.000Z", "2026-12-15T03:17:00.000Z", "2026-12-16T03:17:00.000Z"]);
    expect(f.lines[0]).toBe("last crawl started 30.7 h ago: crawling now");
  });

  it("with no crawl ever, crawls at once", async () => {
    const f = fake("2026-12-14T10:00:00Z", [], null);
    await runSchedule(f.deps, { days: 0 });
    expect(f.attempts).toEqual(["2026-12-14T10:00:00.000Z"]);
    expect(f.lines[0]).toBe("no crawl has run yet: crawling now");
  });

  it("no catch-up when today's crawl already ran: the first crawl is at the next 03:17", async () => {
    const f = fake("2026-12-14T10:00:00Z", [], at("2026-12-14T03:17:00Z"));
    await runSchedule(f.deps, { days: 1 });
    expect(f.attempts).toEqual(["2026-12-15T03:17:00.000Z"]);
    expect(f.lines).toContain("next crawl at 2026-12-15T03:17:00.000Z");
  });

  it("a skipped day doesn't shift the schedule: the next crawl is still at 03:17", async () => {
    const f = fake("2026-12-14T03:00:00Z", Array.from({ length: 25 }, () => held), at("2026-12-12T03:17:00Z"));
    await runSchedule(f.deps, { days: 1 });
    // Catch-up at 03:00 retries until 09:00 and skips; the day's 03:17 has passed, so the next is tomorrow's.
    expect(f.attempts.slice(24)).toEqual(["2026-12-14T09:00:00.000Z", "2026-12-15T03:17:00.000Z"]);
    expect(f.lines.filter((l) => l.startsWith("skipping"))).toHaveLength(1);
  });
});
