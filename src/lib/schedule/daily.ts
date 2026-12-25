// The daily crawl's schedule, as logic with its clock, sleep and crawl passed in. PR 11b, 11h; spec §5.3.
//
//   - Once a day at 03:17 UTC (spec §5.3).
//   - At start, crawl at once if the last crawl started more than 24 h ago (or none ever did), or if
//     it was interrupted: its process ended before the run did (PR 11h). A machine that was off at
//     03:17, or that restarted mid-crawl, doesn't wait a day.
//   - "Interrupted" is never guessed from age: a `running` row is dead only when the crawl lock is
//     free (readCrawlState). While the lock is held the run may be alive, so nothing is started.
//   - A crawl refused because another run holds the lock (a long `pnpm embed`, a crawl run by hand,
//     a dead session Postgres hasn't noticed yet) is retried every 15 minutes for up to 6 hours, then
//     the day is skipped with one log line, so `docker compose logs crawler` explains the gap. Before
//     each try it asks again whether a crawl is still due: the other run may have been the crawl.
//   - Bounded: the day's crawl may always start once. Any other start, whatever the last crawl's
//     status, needs fewer than 3 crawls in the last 24 h, counted from `crawl_runs`, so a crawl that
//     dies every time (out of memory) can't loop through Docker's restarts, nor one that keeps losing
//     the database through the retries. That is at most 4 crawls in any 24 h, runs by hand aside,
//     each under CRAWL_DAILY_MAX_TOKENS.
//
// The crawl itself is `attempt`: scripts/crawl-daily.ts passes one that runs `runCrawl` in this
// same process, so the process that holds the crawl lock is the one a stop signal reaches.

import { errorKind } from "../search/error-kind";

export class DailyConfigError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "DailyConfigError";
  }
}

export const DAILY_CAP_ENV = "CRAWL_DAILY_MAX_TOKENS";
export const DAILY_AT_UTC = { hour: 3, minute: 17 } as const;
/** A last crawl older than this is caught up at start; the cap below counts the crawls started within it. */
export const CATCH_UP_AFTER_MS = 24 * 3_600_000;
export const LOCK_RETRY_EVERY_MS = 15 * 60_000;
export const LOCK_RETRY_FOR_MS = 6 * 3_600_000;
/** Apart from the day's crawl, one starts only while fewer than this started in the last CATCH_UP_AFTER_MS. */
export const MAX_CRAWLS_BEFORE_RERUN = 3;
export const LOCK_HELD = "another crawl or `pnpm embed` holds the lock";

/**
 * CRAWL_DAILY_MAX_TOKENS: the most Voyage tokens one daily crawl may spend, passed as its
 * `--max-tokens`. Required, never defaulted: it is set from the measured daily churn (A7).
 */
export function parseDailyCap(env: Record<string, string | undefined>): number {
  const raw = env[DAILY_CAP_ENV]?.trim();
  if (!raw) {
    throw new DailyConfigError(
      `${DAILY_CAP_ENV} is not set: the daily crawl needs the most Voyage tokens one run may spend (set it from the measured daily churn)`,
    );
  }
  const n = Number(raw.replace(/_/g, ""));
  if (!Number.isSafeInteger(n) || n < 1) throw new DailyConfigError(`${DAILY_CAP_ENV} must be a positive integer`);
  return n;
}

/** The next 03:17 UTC strictly after `now`. */
export function nextRunAt(now: Date, at: { hour: number; minute: number } = DAILY_AT_UTC): Date {
  const next = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate(), at.hour, at.minute));
  if (next.getTime() <= now.getTime()) next.setUTCDate(next.getUTCDate() + 1);
  return next;
}

/** No crawl ever started, or the last one started more than 24 h ago. */
export function shouldCatchUp(lastCrawlStartedAt: Date | null, now: Date): boolean {
  return lastCrawlStartedAt === null || now.getTime() - lastCrawlStartedAt.getTime() > CATCH_UP_AFTER_MS;
}

export interface LastRun {
  status: "running" | "ok" | "failed" | "aborted";
  /** Marked `failed` because its process ended before the run did (markInterruptedRuns). */
  interrupted: boolean;
  startedAt: Date;
  finishedAt: Date | null;
}

/** What `crawl_runs` and the crawl lock say, read together (readCrawlState). Crawls only, not `pnpm embed`. */
export interface CrawlState {
  /** Another session holds the crawl lock: a `running` row may be alive, and no crawl can start. */
  lockHeld: boolean;
  /** The last crawl, `ok` ones of only a few boards left out (PARTIAL_OK_SQL). */
  last: LastRun | null;
  /** Every crawl started in the last CATCH_UP_AFTER_MS, those too: they spent tokens. */
  startedInWindow: number;
}

const hours = (ms: number) => `${(ms / 3_600_000).toFixed(1)} h`;

export type Due = { due: true; why: string } | { due: false; capped?: string };

/**
 * Is a crawl due? `owedSince` is null for the check at start, which asks whether the last crawl was
 * enough. Otherwise a crawl has been owed since then (the day's 03:17, or a try at start that
 * failed), and stays owed until one ends `ok`, or until one has started and the cap stops another.
 */
export function crawlDue({ lockHeld, last, startedInWindow }: CrawlState, now: Date, owedSince: Date | null): Due {
  if (owedSince) {
    if (last?.status === "ok" && last.finishedAt && last.finishedAt >= owedSince) return { due: false };
    // The crawl that is owed hasn't started: the cap never stops it.
    if (!last || last.startedAt < owedSince) return { due: true, why: "today's crawl" };
  }

  let why = "no crawl has run yet";
  if (last) {
    const interrupted = last.interrupted || last.status === "running";
    if (!owedSince && !interrupted && !shouldCatchUp(last.startedAt, now)) return { due: false };
    why = `the last crawl (started ${hours(now.getTime() - last.startedAt.getTime())} ago) ${interrupted ? "was interrupted" : `ended ${last.status}`}`;
  }
  // Only once the lock is free is a `running` row known to be dead, and the cap its business.
  if (!lockHeld && startedInWindow >= MAX_CRAWLS_BEFORE_RERUN) {
    return { due: false, capped: `${why}, but ${startedInWindow} crawls started in the last ${CATCH_UP_AFTER_MS / 3_600_000} h (limit ${MAX_CRAWLS_BEFORE_RERUN})` };
  }
  return { due: true, why };
}

/** `done`: the crawl ran (whatever its status; the alarm judges that). `retry`: it couldn't start, or lost the database. */
export type Attempt = { kind: "done" } | { kind: "retry"; reason: string };

export interface DailyDeps {
  now(): Date;
  sleep(ms: number): Promise<void>;
  attempt(): Promise<Attempt>;
  crawlState(): Promise<CrawlState>;
  log(line: string): void;
}

/**
 * One crawl, if one is due: tried, then every 15 minutes while it can't start, for up to 6 hours.
 * `slot` is the 03:17 it waits up to (`atStart`, the check when the process starts) or runs for.
 * Returns whether a crawl ran to its end; `false` at start leaves `slot` to be run as the day's crawl.
 */
async function crawlWhenDue(deps: DailyDeps, slot: Date, atStart: boolean): Promise<boolean> {
  const from = deps.now();
  // The clock can wake a moment before the slot; a crawl started then is still this slot's.
  let owedSince = atStart ? null : new Date(Math.min(slot.getTime(), from.getTime()));
  for (let first = true; ; first = false) {
    let result: Attempt;
    try {
      const state = await deps.crawlState();
      const verdict = crawlDue(state, deps.now(), owedSince);
      if (!verdict.due) {
        if (verdict.capped) deps.log(`not crawling again: ${verdict.capped}; next try at the next 03:17 UTC`);
        return false;
      }
      // Held: don't even try. The other run could end `ok` between the answer above and the try,
      // and the try would crawl a second time.
      if (state.lockHeld) result = { kind: "retry", reason: LOCK_HELD };
      else {
        deps.log(`${verdict.why}: crawling now`);
        const triedAt = deps.now();
        result = await deps.attempt();
        // Tried and not done: owed from here on, even if it left a plain `failed` row behind.
        owedSince ??= triedAt;
      }
    } catch (err) {
      // At start, end the process: Docker starts it again within seconds, and a wrong DATABASE_URL shows.
      if (first && atStart) throw err;
      result = { kind: "retry", reason: `the crawl's state could not be read: ${errorKind(err)}` };
    }
    if (result.kind === "done") return true;

    const now = deps.now().getTime();
    const elapsed = now - from.getTime();
    if (atStart && now + LOCK_RETRY_EVERY_MS >= slot.getTime()) {
      deps.log(`crawl could not start (${result.reason}); trying again as the 03:17 UTC crawl`);
      return false;
    }
    if (elapsed + LOCK_RETRY_EVERY_MS > LOCK_RETRY_FOR_MS) {
      deps.log(`skipping ${atStart ? "the crawl at start" : "today's crawl"}: it could not start for ${hours(elapsed)} (${result.reason}); next try at the next 03:17 UTC`);
      return false;
    }
    deps.log(`crawl could not start (${result.reason}); trying again in 15 min`);
    await deps.sleep(LOCK_RETRY_EVERY_MS);
  }
}

/** The loop: a crawl at start if one is due, then one crawl a day. `days` bounds it (tests). */
export async function runSchedule(deps: DailyDeps, options: { days?: number } = {}): Promise<void> {
  // The slot is worked out once, not again after the wait: a 03:17 that passed meanwhile, by hours or
  // by a millisecond, is still to be run, at once. Only a crawl that ran to its end covers it.
  let slot = nextRunAt(deps.now());
  if (await crawlWhenDue(deps, slot, true)) slot = nextRunAt(deps.now());
  for (let day = 0; options.days === undefined || day < options.days; day++) {
    deps.log(`next crawl at ${slot.toISOString()}`);
    await deps.sleep(Math.max(0, slot.getTime() - deps.now().getTime()));
    await crawlWhenDue(deps, slot, false);
    slot = nextRunAt(new Date(Math.max(deps.now().getTime(), slot.getTime())));
  }
}
