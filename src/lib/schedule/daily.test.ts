// The daily crawl's schedule with a fake clock. PR 11b; interrupted crawls, PR 11h.

import { describe, expect, it } from "vitest";
import {
  DailyConfigError,
  nextRunAt,
  parseDailyCap,
  runSchedule,
  shouldCatchUp,
  type CrawlState,
  type DailyDeps,
  type LastRun,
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

const HELD = "another crawl or `pnpm embed` holds the lock";

/**
 * A small world around the schedule: a clock that sleeping moves, the crawl rows, and who holds the
 * lock. `attempt` behaves as scripts/crawl-daily.ts does: refused while another run holds the lock,
 * else it marks dead rows, writes its own, and ends as `endings` says (default `ok`):
 *   "ok" | "failed" | "aborted"   it ran to its end
 *   "lost"                        the database went away mid-crawl: the row stays `running`, no lock
 *   "no start"                    it threw before writing a row
 */
function world(start: string, rows: LastRun[] = [], endings: string[] = []) {
  let now = at(start).getTime();
  const crawls: string[] = [];
  const lines: string[] = [];
  /** Runs `then` when the clock reaches `iso`; the lock is held by someone else until it has. */
  let other: { until: number; then: () => void } | null = null;
  const settle = () => {
    if (other && now >= other.until) {
      const { then } = other;
      other = null;
      then();
    }
  };
  const deps: DailyDeps = {
    now: () => new Date(now),
    sleep: async (ms) => {
      now += ms;
      settle();
    },
    attempt: async () => {
      if (other) return { kind: "retry", reason: HELD };
      const ending = endings.shift() ?? "ok";
      if (ending === "no start") return { kind: "retry", reason: "the crawl could not start: ECONNREFUSED" };
      for (const r of rows) if (r.status === "running") Object.assign(r, { status: "failed", interrupted: true });
      crawls.push(new Date(now).toISOString().slice(0, 16));
      const row: LastRun = { status: "running", interrupted: false, startedAt: new Date(now), finishedAt: null };
      rows.push(row);
      now += 60_000;
      if (ending === "lost") return { kind: "retry", reason: "the crawl could not start: CONNECTION_CLOSED" };
      Object.assign(row, { status: ending, finishedAt: new Date(now) });
      return { kind: "done" };
    },
    crawlState: async (): Promise<CrawlState> => ({
      lockHeld: other !== null,
      last: rows.length ? { ...rows.at(-1)! } : null,
      startedLast24h: rows.filter((r) => now - r.startedAt.getTime() < 24 * 3_600_000).length,
    }),
    log: (line) => void lines.push(line),
  };
  return {
    deps,
    crawls,
    lines,
    rows,
    heldUntil: (iso: string, then: () => void = () => {}) => void (other = { until: at(iso).getTime(), then }),
  };
}

const row = (startedAt: string, status: LastRun["status"], extra: Partial<LastRun> = {}): LastRun => ({
  status,
  interrupted: false,
  startedAt: at(startedAt),
  finishedAt: status === "running" ? null : new Date(at(startedAt).getTime() + 3_600_000),
  ...extra,
});
const marked = (startedAt: string) => row(startedAt, "failed", { interrupted: true });

describe("runSchedule at start", () => {
  it("no crawl ever: crawls at once", async () => {
    const w = world("2026-12-14T10:00:00Z");
    await runSchedule(w.deps, { days: 0 });
    expect(w.crawls).toEqual(["2026-12-14T10:00"]);
    expect(w.lines[0]).toBe("no crawl has run yet: crawling now");
  });

  it.each(["ok", "failed", "aborted"] as const)("the last crawl ended %s and started over 24 h ago: crawls at once, then at 03:17", async (status) => {
    const w = world("2026-12-14T10:00:00Z", [row("2026-12-13T03:17:00Z", status)]);
    await runSchedule(w.deps, { days: 2 });
    expect(w.crawls).toEqual(["2026-12-14T10:00", "2026-12-15T03:17", "2026-12-16T03:17"]);
    expect(w.lines[0]).toBe("last crawl started 30.7 h ago: crawling now");
  });

  it.each(["ok", "failed", "aborted"] as const)("the last crawl ended %s within 24 h: waits for 03:17", async (status) => {
    const w = world("2026-12-14T10:00:00Z", [row("2026-12-13T10:00:00Z", status)]);
    await runSchedule(w.deps, { days: 1 });
    expect(w.crawls).toEqual(["2026-12-15T03:17"]);
    expect(w.lines).toContain("next crawl at 2026-12-15T03:17:00.000Z");
  });

  it("the last crawl is `running` and the lock is free (killed, or stopped by a deploy): crawls at once", async () => {
    const w = world("2026-12-14T09:53:00Z", [row("2026-12-14T03:17:00Z", "running")]);
    await runSchedule(w.deps, { days: 1 });
    expect(w.crawls).toEqual(["2026-12-14T09:53", "2026-12-15T03:17"]);
    expect(w.lines[0]).toBe("the last crawl (started 6.6 h ago) was interrupted: crawling now");
  });

  it("the last crawl was already marked interrupted, by `pnpm embed` say: crawls at once too", async () => {
    const w = world("2026-12-14T09:53:00Z", [marked("2026-12-14T03:17:00Z")]);
    await runSchedule(w.deps, { days: 0 });
    expect(w.crawls).toEqual(["2026-12-14T09:53"]);
  });

  it("`running` with the lock held, and it then ends ok: no second crawl", async () => {
    const w = world("2026-12-14T09:53:00Z", [row("2026-12-14T09:30:00Z", "running")]);
    w.heldUntil("2026-12-14T10:20:00Z", () => Object.assign(w.rows[0]!, { status: "ok", finishedAt: at("2026-12-14T10:20:00Z") }));
    await runSchedule(w.deps, { days: 1 });
    expect(w.crawls).toEqual(["2026-12-15T03:17"]);
    expect(w.lines[0]).toBe(`crawl could not start (${HELD}); trying again in 15 min`);
  });

  it("`running` with the lock held, and it then dies (or Postgres notices it is dead): crawls at the next try", async () => {
    const w = world("2026-12-14T09:53:00Z", [row("2026-12-14T03:17:00Z", "running")]);
    w.heldUntil("2026-12-14T10:00:00Z");
    await runSchedule(w.deps, { days: 0 });
    expect(w.crawls).toEqual(["2026-12-14T10:08"]);
  });

  it("while it waits for the lock, today's 03:17 is still today's: the wait ends there and the day gets its own 6 hours", async () => {
    const w = world("2026-12-14T03:00:00Z", [row("2026-12-14T02:00:00Z", "running")]);
    w.heldUntil("2026-12-14T09:10:00Z", () => Object.assign(w.rows[0]!, { status: "aborted", finishedAt: at("2026-12-14T09:10:00Z") }));
    await runSchedule(w.deps, { days: 1 });
    expect(w.crawls).toEqual(["2026-12-14T09:17"]);
    expect(w.lines.filter((l) => l.startsWith("skipping"))).toEqual([]);
  });
});

describe("the cap on crawling again after an interrupted crawl", () => {
  it("a crawl that dies every time runs 3 times in 24 h, however often the process restarts, then says why it waits", async () => {
    const rows: LastRun[] = [];
    // The scheduled crawl died at 03:17; Docker restarts the process every 10 minutes.
    rows.push(row("2026-12-14T03:17:00Z", "running"));
    const started: string[] = [];
    let last = world("2026-12-14T03:27:00Z", rows);
    for (let i = 0; i < 20; i++) {
      last = world(new Date(at("2026-12-14T03:27:00Z").getTime() + i * 600_000).toISOString(), rows, ["ok"]);
      const attempt = last.deps.attempt;
      // Killed mid-crawl: the row is left `running`, and this process does nothing more.
      last.deps.attempt = async () => {
        await attempt();
        Object.assign(rows.at(-1)!, { status: "running", finishedAt: null });
        return { kind: "done" };
      };
      await runSchedule(last.deps, { days: 0 });
      started.push(...last.crawls);
    }
    expect(started).toEqual(["2026-12-14T03:27", "2026-12-14T03:37"]);
    expect(last.lines).toEqual([
      "not crawling again: the last crawl was interrupted, and 3 crawls started in the last 24 h (limit 3); next try at the next 03:17 UTC",
    ]);
  });

  it("counts rows already marked interrupted", async () => {
    const w = world("2026-12-14T10:00:00Z", [marked("2026-12-14T03:17:00Z"), marked("2026-12-14T04:00:00Z"), marked("2026-12-14T05:00:00Z")]);
    await runSchedule(w.deps, { days: 0 });
    expect(w.crawls).toEqual([]);
    expect(w.lines).toHaveLength(1);
  });

  it("never stops the daily crawl itself", async () => {
    const w = world("2026-12-14T03:00:00Z", [marked("2026-12-14T00:10:00Z"), marked("2026-12-14T01:00:00Z"), marked("2026-12-14T02:00:00Z")]);
    await runSchedule(w.deps, { days: 1 });
    expect(w.crawls).toEqual(["2026-12-14T03:17"]);
  });

  it("holds inside one process too: a crawl that keeps losing the database is tried 3 times, not every 15 min for 6 h", async () => {
    const w = world("2026-12-14T03:00:00Z", [row("2026-12-13T03:17:00Z", "ok")], Array(30).fill("lost"));
    await runSchedule(w.deps, { days: 1 });
    expect(w.crawls).toEqual(["2026-12-14T03:17", "2026-12-14T03:33", "2026-12-14T03:49"]);
    expect(w.lines.at(-1)).toMatch(/^not crawling again: /);
  });
});

describe("runSchedule: the day's crawl", () => {
  const yesterday = () => [row("2026-12-13T03:17:00Z", "ok")];

  it("while the lock is held, retries every 15 minutes, and runs when it is free", async () => {
    const w = world("2026-12-14T03:00:00Z", yesterday());
    w.heldUntil("2026-12-14T03:40:00Z");
    await runSchedule(w.deps, { days: 1 });
    expect(w.crawls).toEqual(["2026-12-14T03:47"]);
  });

  it("gives up after 6 hours with one line saying why, and the next crawl is still at 03:17", async () => {
    const w = world("2026-12-14T03:00:00Z", yesterday());
    w.heldUntil("2026-12-14T12:00:00Z");
    await runSchedule(w.deps, { days: 2 });
    expect(w.lines.filter((l) => l.includes("trying again in 15 min"))).toHaveLength(24); // 03:17 to 09:02; the last try is 09:17
    expect(w.lines.filter((l) => l.startsWith("skipping"))).toEqual([
      `skipping today's crawl: it could not start for 6.0 h (${HELD}); next try at the next 03:17 UTC`,
    ]);
    expect(w.crawls).toEqual(["2026-12-15T03:17"]);
  });

  it("a crawl by hand held the lock at 03:17 and then ended ok: it was today's crawl", async () => {
    const rows = [...yesterday(), row("2026-12-14T02:50:00Z", "running")];
    const w = world("2026-12-14T03:16:00Z", rows);
    w.heldUntil("2026-12-14T04:00:00Z", () => Object.assign(rows[1]!, { status: "ok", finishedAt: at("2026-12-14T04:00:00Z") }));
    await runSchedule(w.deps, { days: 1 });
    expect(w.crawls).toEqual([]);
  });

  it("the crawl aborts (the 20% guard): not tried again until tomorrow", async () => {
    const w = world("2026-12-14T03:00:00Z", yesterday(), ["aborted"]);
    await runSchedule(w.deps, { days: 2 });
    expect(w.crawls).toEqual(["2026-12-14T03:17", "2026-12-15T03:17"]);
  });

  it("the database doesn't answer at 03:17: tried again in 15 min, whichever question it failed", async () => {
    const w = world("2026-12-14T03:00:00Z", yesterday(), ["no start"]);
    const state = w.deps.crawlState;
    let asked = 0;
    // 1 at start, 2 at 03:17 (the attempt fails), 3 at 03:32 (the question itself fails), 4 at 03:47.
    w.deps.crawlState = async () => {
      if (++asked === 3) throw Object.assign(new Error("secret host"), { code: "ECONNREFUSED" });
      return state();
    };
    await runSchedule(w.deps, { days: 1 });
    expect(w.crawls).toEqual(["2026-12-14T03:47"]);
    expect(w.lines.join("\n")).not.toContain("secret host");
  });
});
