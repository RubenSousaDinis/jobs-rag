// The warm-up's schedule (PR 1h, issue #19): one run at boot, the next an interval after the last one
// ended, until stopped. A hand-driven timer and clock and a fake warm-up: no sleeping, no database.

import type { Sql } from "postgres";
import { describe, expect, it } from "vitest";
import { DEFAULT_PREWARM_INTERVAL_SECONDS, keepWarm, parsePrewarmIntervalMs } from "./keep-warm";
import type { PrewarmResult } from "./prewarm";

const RESULT: PrewarmResult = { loaded: [], skipped: [], budgetPages: 0, toast: null };
const INTERVAL = 600_000;

/** A timer the test fires by hand, and a warm-up it settles by hand. */
function setup(intervalMs = INTERVAL) {
  const timers = new Map<number, { fn: () => void; ms: number }>();
  let nextId = 0;
  const runs: { signal: AbortSignal; resolve: (r: PrewarmResult) => void; reject: (e: unknown) => void }[] = [];
  const logs: string[] = [];
  let clock = 0;
  const warm = keepWarm({} as Sql, {
    prewarm: (_sql, signal) => new Promise((resolve, reject) => runs.push({ signal: signal!, resolve, reject })),
    intervalMs,
    log: (l) => logs.push(l),
    now: () => clock,
    setTimer: (fn, ms) => {
      const id = nextId++;
      timers.set(id, { fn, ms });
      return () => timers.delete(id);
    },
  });
  return {
    warm,
    runs,
    logs,
    timers,
    tick: (ms: number) => (clock += ms),
    fire: () => {
      const [id, timer] = [...timers][0]!;
      timers.delete(id);
      timer.fn();
    },
  };
}
/** Lets every promise callback already due run. */
const settle = () => new Promise<void>((r) => setImmediate(r));

describe("keepWarm", () => {
  it("runs at once, then again an interval after each run ends, never two at a time", async () => {
    const t = setup();
    expect(t.runs).toHaveLength(1);
    expect(t.timers.size).toBe(0); // still running: nothing is scheduled that could overlap it
    for (let n = 1; n <= 3; n++) {
      t.tick(40);
      t.runs[n - 1]!.resolve(RESULT);
      await settle();
      expect(t.logs).toHaveLength(n);
      expect(t.logs[n - 1]).toContain("total 40 ms");
      expect([...t.timers.values()].map((x) => x.ms)).toEqual([INTERVAL]);
      t.fire();
      expect(t.runs).toHaveLength(n + 1);
      expect(t.timers.size).toBe(0);
    }
  });

  it("a failed run logs one line, by kind only, and the next still happens", async () => {
    const t = setup();
    t.runs[0]!.reject(Object.assign(new Error("MARKER"), { code: "57P01" }));
    await settle();
    expect(t.logs).toEqual(["prewarm failed: 57P01; searches read from disk until the cache warms"]);
    t.fire();
    expect(t.runs).toHaveLength(2);
  });

  it("interval 0 runs once, at boot", async () => {
    const t = setup(0);
    t.runs[0]!.resolve(RESULT);
    await settle();
    expect(t.logs).toHaveLength(1);
    expect(t.timers.size).toBe(0);
  });

  it("stopped between runs, it drops the timer", async () => {
    const t = setup();
    t.runs[0]!.resolve(RESULT);
    await settle();
    t.warm.stop();
    expect(t.timers.size).toBe(0);
  });

  it.each(["resolve", "reject"] as const)("stopped during a run, it aborts it, and its %s neither logs nor schedules", async (how) => {
    const t = setup();
    expect(t.runs[0]!.signal.aborted).toBe(false);
    t.warm.stop();
    expect(t.runs[0]!.signal.aborted).toBe(true);
    if (how === "resolve") t.runs[0]!.resolve(RESULT);
    else t.runs[0]!.reject(new Error("cancelled"));
    await settle();
    expect(t.logs).toEqual([]);
    expect(t.timers.size).toBe(0);
  });
});

describe("parsePrewarmIntervalMs", () => {
  it("defaults to 10 minutes; 0 turns it off", () => {
    expect(DEFAULT_PREWARM_INTERVAL_SECONDS).toBe(600);
    expect(parsePrewarmIntervalMs(undefined)).toBe(600_000);
    expect(parsePrewarmIntervalMs("  ")).toBe(600_000); // compose passes an unset variable as ""
    expect(parsePrewarmIntervalMs("0")).toBe(0);
    expect(parsePrewarmIntervalMs(" 30 ")).toBe(30_000);
    expect(parsePrewarmIntervalMs("86400")).toBe(86_400_000);
  });

  // Past 2^31 ms setTimeout fires at once: an unbounded value would warm in a tight loop.
  it.each(["10m", "-1", "1.5", "86401", "9999999999", "NaN", "0x10", "1e3"])("refuses %s, naming the variable", (raw) => {
    expect(() => parsePrewarmIntervalMs(raw)).toThrow(/^SEARCH_SERVICE_PREWARM_INTERVAL_SECONDS /);
  });
});
