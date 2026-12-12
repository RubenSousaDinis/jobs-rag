// Fixed-window rate limits in Postgres. PR 8, lesson 09. The rules are in rules.ts.
//
// One request takes one slot in each of its action's windows (per IP and global), all or nothing,
// in one transaction. Each slot is one statement that can't over-count under concurrency:
//
//   insert ... values (key, window, 1)
//   on conflict (key, window_start) do update set count = count + 1 where count < max
//   returning count
//
// Postgres locks the row for the update and re-checks `count < max` on the latest committed
// version, so N concurrent requests for the last slot are serialised on that row and exactly one
// gets a row back. No advisory lock and no session state, so it works behind a transaction pooler.
// If any window is full, the transaction rolls back and the other windows are not charged.

import type { Sql } from "postgres";
// Timestamps go in as ISO strings cast to timestamptz: the drizzle-wrapped connection (db/client.ts)
// replaces postgres.js's Date serialiser, as in crawl/store.ts.
import { hashIp, readIpHashSecret } from "./ip-hash";
import type { Refusal } from "./refusal";
import { LIMITS, PRUNE_AFTER_MS, slotsFor, type Action, type WindowRule } from "./rules";

export interface RateLimitDeps {
  sql: Sql;
  clock: { now(): number };
  /** Overrides LIMITS, for tests only. */
  rules?: Readonly<Record<Action, readonly WindowRule[]>>;
  /**
   * Called with every database error: the one behind an `unavailable` refusal (so a bug that fails
   * closed is still loud) and a failed prune. Defaults to console.error.
   */
  onError?: (error: unknown) => void;
}

export type RateLimitResult = { ok: true; ipHash: string } | Refusal;

class WindowFull extends Error {
  constructor(readonly index: number) {
    super("window full");
  }
}

/** Takes one slot for `ipHash` in every window of `action`, or none. */
export async function takeSlot(deps: RateLimitDeps, action: Action, ipHash: string): Promise<RateLimitResult> {
  const nowMs = deps.clock.now();
  const slots = slotsFor(action, ipHash, nowMs, (deps.rules ?? LIMITS)[action]);
  let created = false;
  try {
    await deps.sql.begin(async (tx) => {
      for (const [i, slot] of slots.entries()) {
        const rows = await tx<{ count: number }[]>`
          insert into rate_limits (key, window_start, count)
          values (${slot.key}, ${slot.start.toISOString()}::timestamptz, 1)
          on conflict (key, window_start)
            do update set count = rate_limits.count + 1
            where rate_limits.count < ${slot.rule.max}
          returning count`;
        const row = rows[0];
        if (!row) throw new WindowFull(i);
        if (row.count === 1 && slot.rule.scope === "global") created = true;
      }
    });
  } catch (error) {
    if (error instanceof WindowFull) {
      const slot = slots[error.index]!;
      return { ok: false, reason: "rate_limited", action, scope: slot.rule.scope, retryAt: slot.end };
    }
    // Fail closed: if we can't count, we don't let the request spend. Reported, because a bug in
    // this code would look exactly like an outage otherwise.
    report(deps, error);
    return { ok: false, reason: "unavailable", cause: "database" };
  }

  // A new global window means the first request of a new window for this action: a cheap, built-in
  // daily trigger for cleaning up. No cron, no extra request; it runs a few times a day at most.
  if (created) {
    await pruneRateLimits(deps.sql, nowMs).catch((e: unknown) => report(deps, e));
  }
  return { ok: true, ipHash };
}

function report(deps: RateLimitDeps, error: unknown): void {
  (deps.onError ?? ((e: unknown) => console.error("rate limit:", e)))(error);
}

/** Deletes windows that no rule can still be counting into. Returns how many rows went. */
export async function pruneRateLimits(sql: Sql, nowMs: number): Promise<number> {
  const rows = await sql`delete from rate_limits where window_start < ${new Date(nowMs - PRUNE_AFTER_MS).toISOString()}::timestamptz`;
  return rows.count;
}

/**
 * The entry point for a request handler: hash the visitor's IP, then take a slot. A missing secret
 * fails closed. An address that doesn't parse (a missing or forged header) is counted in one shared
 * "unknown" bucket: refusing it would break the page for a proxy we didn't foresee, and a fresh key
 * per garbage value would let a client mint unlimited buckets.
 */
export async function limitRequest(
  deps: RateLimitDeps & { env: Readonly<Record<string, string | undefined>> },
  request: { action: Action; ip: string | null | undefined },
): Promise<RateLimitResult> {
  const secret = readIpHashSecret(deps.env);
  if (!secret) return { ok: false, reason: "unavailable", cause: "config" };
  const nowMs = deps.clock.now();
  const ipHash = hashIp(request.ip ?? "", secret, nowMs) ?? hashIp("0.0.0.0", secret, nowMs)!;
  return takeSlot(deps, request.action, ipHash);
}
