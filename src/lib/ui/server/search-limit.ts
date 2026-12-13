// The search limit, asked before a search by meaning. PR 7; handoff 0, item 4; spec §11.
//
// PR 8 built the limiter to fail closed: no IP_HASH_SECRET, or a database it can't reach, is a
// refusal (`unavailable`), never a pass. For the search that refusal costs only the embedding: the
// page asks for words only and says so (state 8, "The counter behind the search limit could not be
// reached…"), exactly as PR 8's `describeRefusal("search_embed", …)` intended. So whatever goes
// wrong here, the search runs:
//
//   ok                     → hybrid, as asked
//   rate_limited           → words only, the paused notice with the time it comes back
//   unavailable (config)   → words only: no secret means no counter, and no counter means no Voyage
//   unavailable (database) → words only: the app database is down or slow
//   anything thrown, or no answer within LIMIT_TIMEOUT_MS → treated as unavailable (database)
//
// The time limit matters because postgres.js waits 30 s for a connection by default: a database that
// is down must cost a search a moment, not half a minute.

import "server-only";
import { connect, type DbHandle } from "../../db/client";
import { resolveAppDatabaseUrl } from "../../db/config";
import { limitRequest, type RateLimitResult } from "../../limits/rate-limit";
import type { Refusal } from "../../limits/refusal";
import type { Action } from "../../limits/rules";

import { LIMIT_TIMEOUT_MS } from "../../limits/timeout";

export { LIMIT_TIMEOUT_MS };

type Env = Readonly<Record<string, string | undefined>>;

let handle: DbHandle | null = null;

// The app database (APP_DATABASE_URL, else DATABASE_URL; PR 1b), never the corpus: on Vercel the app
// holds no corpus URL, and the limits must keep working while the self-hosted machine is down.
function sqlFor(env: Env) {
  handle ??= connect(resolveAppDatabaseUrl(env), {
    max: 3,
    connectTimeoutSeconds: 2,
    queueTimeoutSeconds: 2,
    statementTimeoutMs: LIMIT_TIMEOUT_MS,
    applicationName: "jobs-rag app: search limit",
  });
  return handle.sql;
}

const UNAVAILABLE: Refusal = { ok: false, reason: "unavailable", cause: "database" };

export interface LimitDeps {
  env: Env;
  /** Tests pass their own; the app uses the shared pool above. */
  sql?: () => ReturnType<typeof sqlFor>;
  timeoutMs?: number;
  onError?: (error: unknown) => void;
}

/** Null when the search may embed its query; the refusal otherwise. Never throws. */
export async function checkSearchLimit(deps: LimitDeps, ip: string | null): Promise<Refusal | null> {
  const result = await checkLimit(deps, "search", ip);
  return result.ok ? null : result;
}

/**
 * One slot of `action` for this address, with the same fail-closed rules and time limit as the
 * search's. PR 9c uses it for the parse ("parse": 30 an hour per address), asked by parseQuery after
 * a cache miss. The IP hash comes back for the llm_usage row. Never throws.
 */
export async function checkLimit(deps: LimitDeps, action: Action, ip: string | null): Promise<RateLimitResult> {
  const onError = deps.onError ?? ((e: unknown) => console.error(`${action} limit:`, e instanceof Error ? e.name : typeof e));
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const sql = (deps.sql ?? (() => sqlFor(deps.env)))();
    const timeout = new Promise<Refusal>((resolve) => {
      timer = setTimeout(() => {
        onError(new Error(`${action} limit: no answer in time`));
        resolve(UNAVAILABLE);
      }, deps.timeoutMs ?? LIMIT_TIMEOUT_MS);
    });
    return await Promise.race([limitRequest({ sql, clock: { now: () => Date.now() }, env: deps.env, onError }, { action, ip }), timeout]);
  } catch (error) {
    onError(error);
    return UNAVAILABLE;
  } finally {
    clearTimeout(timer);
  }
}

/** The app database pool this file keeps, for the parse's cache and ledger (PR 9c): one pool. */
export function appSql(env: Env) {
  return sqlFor(env);
}

/**
 * The visitor's address as the platform saw it. On Vercel `x-real-ip` and the first entry of
 * `x-forwarded-for` are set by the edge, not by the client. Missing or unreadable: null, which the
 * limiter counts in one shared bucket (PR 8).
 */
export function clientIp(headers: { get(name: string): string | null }): string | null {
  const real = headers.get("x-real-ip")?.trim();
  if (real) return real;
  const forwarded = headers.get("x-forwarded-for")?.split(",")[0]?.trim();
  return forwarded || null;
}
