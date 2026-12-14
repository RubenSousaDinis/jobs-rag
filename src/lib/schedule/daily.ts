// The daily crawl's schedule, as logic with its clock, sleep and crawl passed in. PR 11b; spec §5.3.
//
//   - Once a day at 03:17 UTC (spec §5.3).
//   - At start, if the last crawl started more than 24 h ago (or none ever did), crawl at once: a
//     machine that was off at 03:17, or a container that just started, doesn't wait a day.
//   - A crawl refused because another run holds the lock (a long `pnpm embed`, a crawl run by hand)
//     is retried every 15 minutes for up to 6 hours, then the day is skipped with one log line, so
//     `docker compose logs crawler` explains the gap. The alarm (36 h) notices a second missed day.
//
// The crawl itself is `attempt`: scripts/crawl-daily.ts passes one that runs `runCrawl` in this
// same process, so the process that holds the crawl lock is the one a stop signal reaches.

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

/** Crawl at start when no crawl ever started, or the last one started more than 24 h ago. */
export function shouldCatchUp(lastCrawlStartedAt: Date | null, now: Date): boolean {
  return lastCrawlStartedAt === null || now.getTime() - lastCrawlStartedAt.getTime() > CATCH_UP_AFTER_MS;
}

/** `done`: the crawl ran (whatever its status; the alarm judges that). `retry`: it couldn't start. */
export type Attempt = { kind: "done" } | { kind: "retry"; reason: string };

export interface DailyDeps {
  now(): Date;
  sleep(ms: number): Promise<void>;
  attempt(): Promise<Attempt>;
  lastCrawlStartedAt(): Promise<Date | null>;
  log(line: string): void;
}

const hours = (ms: number) => `${(ms / 3_600_000).toFixed(1)} h`;

/** One day's crawl: tried, then retried every 15 minutes while it can't start, for up to 6 hours. */
export async function runDay(deps: DailyDeps): Promise<"done" | "skipped"> {
  const started = deps.now().getTime();
  for (;;) {
    const result = await deps.attempt();
    if (result.kind === "done") return "done";
    const elapsed = deps.now().getTime() - started;
    if (elapsed + LOCK_RETRY_EVERY_MS > LOCK_RETRY_FOR_MS) {
      deps.log(`skipping today's crawl: it could not start for ${hours(elapsed)} (${result.reason}); next try at the next 03:17 UTC`);
      return "skipped";
    }
    deps.log(`crawl could not start (${result.reason}); trying again in 15 min`);
    await deps.sleep(LOCK_RETRY_EVERY_MS);
  }
}

/** The loop: a catch-up crawl if one is due, then one crawl a day. `days` bounds it (tests). */
export async function runSchedule(deps: DailyDeps, options: { days?: number } = {}): Promise<void> {
  const last = await deps.lastCrawlStartedAt();
  if (shouldCatchUp(last, deps.now())) {
    deps.log(last ? `last crawl started ${hours(deps.now().getTime() - last.getTime())} ago: crawling now` : "no crawl has run yet: crawling now");
    await runDay(deps);
  }
  for (let day = 0; options.days === undefined || day < options.days; day++) {
    const next = nextRunAt(deps.now());
    deps.log(`next crawl at ${next.toISOString()}`);
    await deps.sleep(Math.max(0, next.getTime() - deps.now().getTime()));
    await runDay(deps);
  }
}
