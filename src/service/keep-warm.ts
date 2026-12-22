// When the warm-up runs: at boot, then again an interval after each run ends, until the service
// stops. PR 1h; issue #55. What a run reads is prewarm.ts.
//
// Why again: after an hour without searches the first one read from disk for 2-3 s a stage and hit
// the 4 s deadline, though the boot warm-up had loaded everything. Something had left memory since.
// Reading it all again costs milliseconds for what is still there, and each run's log line says
// what wasn't (prewarmSummary).

import type { Sql } from "postgres";
import { SearchConfigError } from "../lib/search/config";
import { errorKind } from "../lib/search/error-kind";
import { prewarmSummary, type Prewarm } from "./prewarm";

export const PREWARM_INTERVAL_ENV = "SEARCH_SERVICE_PREWARM_INTERVAL_SECONDS";
export const DEFAULT_PREWARM_INTERVAL_SECONDS = 600;
/** A day. A bound is needed: past 2^31 ms setTimeout fires at once, and the warm-up would loop. */
const MAX_PREWARM_INTERVAL_SECONDS = 86_400;

/** The interval in milliseconds; 0 means boot only. Unset or empty (compose's unset): the default. */
export function parsePrewarmIntervalMs(raw: string | undefined): number {
  const value = raw?.trim() || String(DEFAULT_PREWARM_INTERVAL_SECONDS);
  const seconds = Number(value);
  if (!/^\d+$/.test(value) || seconds > MAX_PREWARM_INTERVAL_SECONDS) {
    throw new SearchConfigError(
      `${PREWARM_INTERVAL_ENV} is not a whole number of seconds from 0 (off) to ${MAX_PREWARM_INTERVAL_SECONDS}`,
    );
  }
  return seconds * 1000;
}

/** Calls `fn` once after `ms`; the returned function cancels it. */
export type SetTimer = (fn: () => void, ms: number) => () => void;

const realTimer: SetTimer = (fn, ms) => {
  // unref: a scheduled warm-up is no reason to keep the process alive.
  const timer = setTimeout(fn, ms).unref();
  return () => clearTimeout(timer);
};

/**
 * Starts the first run now and schedules each next one when the last has ended, so two never
 * overlap. Each run logs one line: its summary, or its failure's kind (never the message). A failure
 * doesn't end the schedule: a cold cache makes searches slow, not impossible. `stop()` drops the
 * timer and aborts a run in progress; it doesn't wait for it, and nothing is logged after it.
 */
export function keepWarm(
  sql: Sql,
  deps: { prewarm: Prewarm; intervalMs: number; log: (line: string) => void; now?: () => number; setTimer?: SetTimer },
): { stop(): void } {
  const now = deps.now ?? (() => performance.now());
  const setTimer = deps.setTimer ?? realTimer;
  const controller = new AbortController();
  const { signal } = controller;
  let cancelTimer = () => {};

  async function run(): Promise<void> {
    const started = now();
    let line: string;
    try {
      const result = await deps.prewarm(sql, signal);
      line = prewarmSummary(result, Math.round(now() - started));
    } catch (err) {
      line = `prewarm failed: ${errorKind(err)}; searches read from disk until the cache warms`;
    }
    if (signal.aborted) return;
    deps.log(line);
    if (deps.intervalMs > 0) cancelTimer = setTimer(() => void run(), deps.intervalMs);
  }
  void run();

  return {
    stop() {
      controller.abort();
      cancelTimer();
    },
  };
}
