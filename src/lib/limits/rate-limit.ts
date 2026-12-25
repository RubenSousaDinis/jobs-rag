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
import { EMPTY_GIVE_BACKS_PER_DAY, LIMITS, PRUNE_AFTER_MS, slotsFor, type Action, type WindowRule, windowStartMs, type WindowSlot } from "./rules";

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

/**
 * One window of an action after a request, for the page's "2 of 3 matches left today" (PR 10c).
 * `used` counts this request; `resetsAt` is the window's end.
 */
export interface WindowUsage {
  scope: WindowRule["scope"];
  max: number;
  used: number;
  resetsAt: Date;
}

/** `windows` is in the order of the action's rules (the address window first in LIMITS). */
export type RateLimitResult = { ok: true; ipHash: string; windows: WindowUsage[] } | Refusal;

class WindowFull extends Error {
  constructor(readonly index: number) {
    super("window full");
  }
}

/** Takes one slot for `ipHash` in every window of `action`, or none. */
export async function takeSlot(deps: RateLimitDeps, action: Action, ipHash: string): Promise<RateLimitResult> {
  const nowMs = deps.clock.now();
  const rules = (deps.rules ?? LIMITS)[action];
  const slots = slotsFor(action, ipHash, nowMs, rules);
  let created = false;
  // RETURNING gives the count after this request's increment: what the page shows, with no read.
  const used = new Map<WindowRule, number>();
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
        used.set(slot.rule, row.count);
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
  return { ok: true, ipHash, windows: usageOf(slots, rules, (slot) => used.get(slot.rule) ?? 0) };
}

function usageOf(slots: readonly WindowSlot[], rules: readonly WindowRule[], usedOf: (slot: WindowSlot) => number): WindowUsage[] {
  // slotsFor sorts by key (lock order); the result follows the rules' order instead.
  return rules.map((rule) => {
    const slot = slots.find((s) => s.rule === rule)!;
    return { scope: rule.scope, max: rule.max, used: usedOf(slot), resetsAt: slot.end };
  });
}

/**
 * An action's windows for `ipHash`, read without taking a slot: SELECTs only, nothing written (PR
 * 10c, for the match page's first load). A window with no row yet has 0 used. Throws on a database
 * error; the caller decides how to fail.
 */
export async function readWindows(
  deps: Pick<RateLimitDeps, "sql" | "clock" | "rules">,
  action: Action,
  ipHash: string,
): Promise<WindowUsage[]> {
  const rules = (deps.rules ?? LIMITS)[action];
  const slots = slotsFor(action, ipHash, deps.clock.now(), rules);
  const counts = new Map<WindowSlot, number>();
  for (const slot of slots) {
    const rows = await deps.sql<{ count: number }[]>`
      select count from rate_limits where key = ${slot.key} and window_start = ${slot.start.toISOString()}::timestamptz`;
    counts.set(slot, rows[0]?.count ?? 0);
  }
  return usageOf(slots, rules, (slot) => counts.get(slot) ?? 0);
}

/**
 * Gives back the per-address slot a request took, in the window it took it in (named by the
 * window's end, `resetsAt` from takeSlot, so a give-back just after midnight can't touch the new
 * day). The global window keeps its slot: the site-wide cap counts every match that started, paid
 * for or not, so it still bounds an address that keeps getting its slot back.
 * Returns the address window's count after the give-back, or null when nothing was given back (no
 * row with a slot, or a database error, reported). For a match that failed on our side (issues
 * #179 and #43; match.ts decides which).
 */
export async function giveBackAddressSlot(
  deps: Pick<RateLimitDeps, "sql" | "rules" | "onError">,
  action: Action,
  ipHash: string,
  resetsAt: Date,
): Promise<number | null> {
  const rule = (deps.rules ?? LIMITS)[action].find((r) => r.scope === "ip");
  if (!rule) return null;
  const slot = slotsFor(action, ipHash, resetsAt.getTime() - 1, [rule])[0]!;
  try {
    const rows = await deps.sql<{ count: number }[]>`
      update rate_limits set count = count - 1
      where key = ${slot.key} and window_start = ${slot.start.toISOString()}::timestamptz and count > 0
      returning count`;
    return rows[0]?.count ?? null;
  } catch (error) {
    report(deps, error);
    return null;
  }
}

/**
 * Whether this address may still get a match back for a place that left no jobs, counting this one.
 * Not an Action: no visitor is ever refused by it. False when it can't be counted.
 */
export async function takeEmptyGiveBack(deps: Pick<RateLimitDeps, "sql" | "clock" | "onError">, ipHash: string): Promise<boolean> {
  const start = new Date(windowStartMs(deps.clock.now(), 86_400)).toISOString();
  try {
    const rows = await deps.sql`
      insert into rate_limits (key, window_start, count) values (${`cv_match_empty:86400s:ip:${ipHash}`}, ${start}::timestamptz, 1)
      on conflict (key, window_start) do update set count = rate_limits.count + 1
        where rate_limits.count < ${EMPTY_GIVE_BACKS_PER_DAY}
      returning count`;
    return rows.length > 0;
  } catch (error) {
    report(deps, error);
    return false;
  }
}

function report(deps: Pick<RateLimitDeps, "onError">, error: unknown): void {
  (deps.onError ?? ((e: unknown) => console.error("rate limit:", e)))(error);
}

/**
 * Deletes windows that no rule can still be counting into, and every search retry (search-retry.ts)
 * of an earlier UTC day: its key holds that day's visitor hash, so nothing can find it any more.
 * Returns how many rows went.
 */
export async function pruneRateLimits(sql: Sql, nowMs: number): Promise<number> {
  const rows = await sql`delete from rate_limits where window_start < ${new Date(nowMs - PRUNE_AFTER_MS).toISOString()}::timestamptz
    or (key like 'search\\_retry:%' and window_start < ${new Date(windowStartMs(nowMs, 86_400)).toISOString()}::timestamptz)`;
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
  const ipHash = visitorHash(deps.env, request.ip, deps.clock.now());
  if (ipHash === null) return { ok: false, reason: "unavailable", cause: "config" };
  return takeSlot(deps, request.action, ipHash);
}

/**
 * The key a visitor is counted under, or null without a secret. Shared by `limitRequest` and the
 * read-only availability check (PR 10c), so a read can never look at another bucket than a take.
 */
export function visitorHash(env: Readonly<Record<string, string | undefined>>, ip: string | null | undefined, nowMs: number): string | null {
  const secret = readIpHashSecret(env);
  if (!secret) return null;
  return hashIp(ip ?? "", secret, nowMs) ?? hashIp("0.0.0.0", secret, nowMs)!;
}
