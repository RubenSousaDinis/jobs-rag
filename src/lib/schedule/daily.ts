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
//   - Bounded: an interrupted crawl is run again only while fewer than 3 crawls started in the last
//     24 h, counted from `crawl_runs`, so a crawl that dies every time (out of memory) can't loop
//     through Docker's restarts. With the scheduled crawl itself, which this never stops, that is at
//     most 4 crawls, each under CRAWL_DAILY_MAX_TOKENS, in any 24 h.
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
export const CATCH_UP_AFTER_MS = 24 * 3_600_000;
export const LOCK_RETRY_EVERY_MS = 15 * 60_000;
export const LOCK_RETRY_FOR_MS = 6 * 3_600_000;
/** An interrupted crawl is run again only while fewer crawls than this started in the last 24 h. */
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
  last: LastRun | null;
  startedLast24h: number;
}

const hours = (ms: number) => `${(ms / 3_600_000).toFixed(1)} h`;

export type Due = { due: true; why: string } | { due: false; capped?: string };

/**
 * Is a crawl due? `dayFrom` is when the day's scheduled crawl became due, or null for the check at
 * start. The day's crawl is due until a crawl ends `ok` after `dayFrom`, or this day's crawl has
 * started and the cap below stops another.
 */
export function crawlDue({ lockHeld, last, startedLast24h }: CrawlState, now: Date, dayFrom: Date | null): Due {
  if (last === null) return { due: true, why: "no crawl has run yet" };
  if (dayFrom) {
    if (last.status === "ok" && last.finishedAt && last.finishedAt >= dayFrom) return { due: false };
    if (last.startedAt < dayFrom) return { due: true, why: "today's crawl" };
  }
  const age = hours(now.getTime() - last.startedAt.getTime());
  if (last.interrupted || last.status === "running") {
    // Only once the lock is free is a `running` row known to be dead, and the cap its business.
    if (!lockHeld && startedLast24h >= MAX_CRAWLS_BEFORE_RERUN) {
      return {
        due: false,
        capped: `the last crawl was interrupted, and ${startedLast24h} crawls started in the last 24 h (limit ${MAX_CRAWLS_BEFORE_RERUN})`,
      };
    }
    return { due: true, why: `the last crawl (started ${age} ago) was interrupted` };
  }
  if (dayFrom) return { due: true, why: "today's crawl" };
  return shouldCatchUp(last.startedAt, now) ? { due: true, why: `last crawl started ${age} ago` } : { due: false };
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
 * `scheduled` is false for the check at start, whose wait ends at the next 03:17: from there it is
 * that day's crawl, with that day's 6 hours.
 */
async function crawlWhenDue(deps: DailyDeps, scheduled: boolean): Promise<void> {
  const from = deps.now();
  const nextSlot = nextRunAt(from).getTime();
  for (let first = true; ; first = false) {
    let result: Attempt;
    try {
      const state = await deps.crawlState();
      const verdict = crawlDue(state, deps.now(), scheduled ? from : null);
      if (!verdict.due) {
        if (verdict.capped) deps.log(`not crawling again: ${verdict.capped}; next try at the next 03:17 UTC`);
        return;
      }
      // Held: don't even try. The other run could end `ok` between the answer above and the try,
      // and the try would crawl a second time.
      if (state.lockHeld) result = { kind: "retry", reason: LOCK_HELD };
      else {
        deps.log(`${verdict.why}: crawling now`);
        result = await deps.attempt();
      }
    } catch (err) {
      // At start, end the process: Docker starts it again within seconds, and a wrong DATABASE_URL shows.
      if (first && !scheduled) throw err;
      result = { kind: "retry", reason: `the crawl's state could not be read: ${errorKind(err)}` };
    }
    if (result.kind === "done") return;

    const now = deps.now().getTime();
    const elapsed = now - from.getTime();
    if (!scheduled && now + LOCK_RETRY_EVERY_MS >= nextSlot) {
      deps.log(`crawl could not start (${result.reason}); trying again at 03:17 UTC`);
      return;
    }
    if (elapsed + LOCK_RETRY_EVERY_MS > LOCK_RETRY_FOR_MS) {
      deps.log(`skipping today's crawl: it could not start for ${hours(elapsed)} (${result.reason}); next try at the next 03:17 UTC`);
      return;
    }
    deps.log(`crawl could not start (${result.reason}); trying again in 15 min`);
    await deps.sleep(LOCK_RETRY_EVERY_MS);
  }
}

/** The loop: a crawl at start if one is due, then one crawl a day. `days` bounds it (tests). */
export async function runSchedule(deps: DailyDeps, options: { days?: number } = {}): Promise<void> {
  await crawlWhenDue(deps, false);
  for (let day = 0; options.days === undefined || day < options.days; day++) {
    const next = nextRunAt(deps.now());
    deps.log(`next crawl at ${next.toISOString()}`);
    await deps.sleep(Math.max(0, next.getTime() - deps.now().getTime()));
    await crawlWhenDue(deps, true);
  }
}
