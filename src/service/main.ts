// Starting and stopping the search service, and what the process does with errors nobody caught.
// PR 5b. `scripts/service.ts` (`pnpm service`) is the thin entry; this is the part tests can run.
//
// Environment:
//   SEARCH_SERVICE_SECRET  required, 32+ characters, or the process refuses to start
//   SERVICE_HEALTH_SECRET  optional, 32+ characters, not the search secret: opens health's details
//                          (the last crawl) for the alarm (PR 11b). Unset: they are never served
//   DATABASE_URL           the corpus database (config.ts falls back to the local Docker one)
//   VOYAGE_API_KEY         optional: without it every search is text-only, and says so
//   SEARCH_SERVICE_HOST    address to bind; default 127.0.0.1 (the container sets 0.0.0.0)
//   SEARCH_SERVICE_PORT    default 8080
//   SEARCH_SERVICE_PREWARM_INTERVAL_SECONDS  seconds from the end of one warm-up to the next
//                          (PR 1h); default 600, 0 warms at boot only

import type { AddressInfo } from "node:net";
import { connect, type DbHandle } from "../lib/db/client";
import { resolveDatabaseUrl } from "../lib/db/config";
import { optionalHealthSecret, requireSearchServiceSecret, SearchConfigError } from "../lib/search/config";
import { queryEmbedderFromEnv } from "../lib/search/embedder";
import { keepWarm, parsePrewarmIntervalMs, PREWARM_INTERVAL_ENV, type SetTimer } from "./keep-warm";
import { prewarmSearchRelations, type Prewarm } from "./prewarm";
import { createSearchService, DEFAULT_LIMITS, errorKind, type ServiceLimits } from "./server";

type Env = Readonly<Record<string, string | undefined>>;

export const APPLICATION_NAME = "jobs-rag-search-service";

export interface RunningService {
  port: number;
  embedder: "voyage" | "none";
  /** Stop warming and accepting, finish requests in flight, close the database connections. Safe to call twice. */
  stop(): Promise<void>;
}

/**
 * A log line with its time first, ISO-8601 in UTC (PR 5s, #184). Docker's json-file driver keeps
 * its own timestamps, but `docker logs` shows them only with `-t`; the line carries its own so a
 * failure read hours later, or copied out of a terminal, still says when it happened.
 */
export function stamped(line: string, now: Date = new Date()): string {
  return `${now.toISOString()} ${line}`;
}

/** `write` with every line stamped. */
export function stampedLog(write: (line: string) => void = (line) => console.log(line)): (line: string) => void {
  return (line) => write(stamped(line));
}

function parsePort(raw: string | undefined): number {
  const value = raw?.trim() || "8080";
  const port = Number(value);
  if (!Number.isInteger(port) || port < 0 || port > 65_535) throw new SearchConfigError("SEARCH_SERVICE_PORT is not a port number");
  return port;
}

/**
 * The service's database pool. Exported for `pnpm search:bench --live` (PR 5l), which must measure
 * the search on the connection the service uses, only with a longer limit and read-only.
 */
export function connectLikeService(
  databaseUrl: string,
  options: { statementTimeoutMs: number; applicationName: string; readOnly?: boolean; max?: number },
): DbHandle {
  return connect(databaseUrl, {
    max: options.max ?? 10,
    // The request's time limit, enforced by Postgres itself: a statement still running when the
    // caller has had its 503 is cancelled by the server, not left to finish.
    statementTimeoutMs: options.statementTimeoutMs,
    queueTimeoutSeconds: Math.ceil(options.statementTimeoutMs / 1000),
    connectTimeoutSeconds: 3,
    applicationName: options.applicationName,
    ...(options.readOnly ? { readOnly: true } : {}),
  });
}

export async function startService(
  env: Env,
  options: {
    log?: (line: string) => void;
    limits?: Partial<ServiceLimits>;
    applicationName?: string;
    /** The warm-up of what a search reads (PR 1d, 1e); default the real one. Tests pass a slow or failing one. */
    prewarm?: Prewarm;
    /** What schedules the next warm-up (PR 1h); default setTimeout. Tests fire it by hand. */
    setTimer?: SetTimer;
  } = {},
): Promise<RunningService> {
  // Every setting is checked before anything connects or listens.
  const secret = requireSearchServiceSecret(env);
  const healthSecret = optionalHealthSecret(env, secret);
  const port = parsePort(env.SEARCH_SERVICE_PORT);
  const host = env.SEARCH_SERVICE_HOST?.trim() || "127.0.0.1";
  const prewarmIntervalMs = parsePrewarmIntervalMs(env[PREWARM_INTERVAL_ENV]);
  const databaseUrl = resolveDatabaseUrl(env);
  const log = options.log ?? stampedLog();
  const limits = { ...DEFAULT_LIMITS, ...options.limits };

  const applicationName = options.applicationName ?? APPLICATION_NAME;
  const handle = connectLikeService(databaseUrl, { statementTimeoutMs: limits.requestTimeoutMs, applicationName });
  const embedder = queryEmbedderFromEnv(env);
  const service = createSearchService({ sql: handle.sql, embedder, secret, healthSecret, log, limits });

  try {
    await new Promise<void>((resolve, reject) => {
      service.server.once("error", reject);
      service.server.listen(port, host, () => {
        service.server.off("error", reject);
        resolve();
      });
    });
  } catch (err) {
    await handle.close();
    throw err;
  }

  // In the background, once listening: health and searches answer while it reads (slowly, from
  // disk, until it is done), and its failure is a log line, never a failed start. PR 1d. Then again
  // on the interval, on a connection of its own (PR 1h): a search wants three of the pool's ten at
  // once, and a cold read can hold one for seconds. It opens on first use.
  const warmHandle = connectLikeService(databaseUrl, {
    statementTimeoutMs: limits.requestTimeoutMs,
    applicationName: `${applicationName}-prewarm`,
    max: 1,
  });
  const warming = keepWarm(warmHandle.sql, {
    prewarm: options.prewarm ?? prewarmSearchRelations(),
    intervalMs: prewarmIntervalMs,
    log,
    setTimer: options.setTimer,
  });

  let stopping: Promise<void> | null = null;
  return {
    port: (service.server.address() as AddressInfo).port,
    embedder: embedder ? "voyage" : "none",
    stop: () =>
      (stopping ??= (async () => {
        // First, and not waited for: requests in flight get the disk to themselves.
        warming.stop();
        try {
          await service.close();
        } finally {
          await Promise.all([handle.close(), warmHandle.close()]);
        }
      })()),
  };
}

interface ProcessLike {
  on(event: "unhandledRejection", fn: (reason: unknown) => void): unknown;
  on(event: "uncaughtException", fn: (err: unknown) => void): unknown;
  on(event: "SIGTERM" | "SIGINT", fn: () => void): unknown;
}

/**
 * The process' error policy, for errors that escaped every handler (a bug: requests map their own
 * errors to 400 or 503 and never reach here).
 *
 * - `unhandledRejection`: logged (kind only), and the service keeps serving. A promise nobody
 *   awaited leaves no half-done state behind, and Node's default, exiting, would turn one stray
 *   promise into an outage for everyone.
 * - `uncaughtException`: logged, then a graceful stop and exit code 1. After a synchronous throw
 *   escaped, the process' state is unknown; the container's restart policy brings a fresh one.
 * - SIGTERM / SIGINT: graceful stop, exit code 0.
 *
 * Log lines carry the error's name or code only, never its message.
 */
export function installProcessPolicy(
  proc: ProcessLike,
  deps: { log: (line: string) => void; stop: () => Promise<void>; exit: (code: number) => void; hardExitMs?: number },
): void {
  let exiting = false;
  const shutdown = (code: number) => {
    if (exiting) return;
    exiting = true;
    // If draining hangs, leave anyway: a stuck process serves no one.
    setTimeout(() => deps.exit(code || 1), deps.hardExitMs ?? 15_000).unref();
    deps.stop().then(
      () => deps.exit(code),
      (err: unknown) => {
        deps.log(`shutdown failed: ${errorKind(err)}`);
        deps.exit(1);
      },
    );
  };
  proc.on("unhandledRejection", (reason) => deps.log(`unhandled rejection: ${errorKind(reason)}; still serving`));
  proc.on("uncaughtException", (err) => {
    deps.log(`uncaught exception: ${errorKind(err)}; stopping`);
    shutdown(1);
  });
  for (const signal of ["SIGTERM", "SIGINT"] as const) {
    proc.on(signal, () => {
      deps.log(`${signal}: finishing requests in flight, then stopping`);
      shutdown(0);
    });
  }
}
