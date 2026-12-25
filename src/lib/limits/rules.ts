// The rate limits, as data and pure functions. PR 8, lesson 09. The SQL is in rate-limit.ts.
//
// Fixed windows: a window is [start, start + length), aligned to the epoch, so an hour window starts
// on the hour and a day window at 00:00 UTC. A fixed window lets a client send up to twice the
// limit across a boundary (the end of one window and the start of the next). Accepted: it costs one
// row per key per window and one statement per check, and the money is capped separately by the
// budget, so the limits only have to stop draining, not meter exactly.

export type Action = "parse" | "cv_match" | "search";
export type Scope = "ip" | "global";

export interface WindowRule {
  scope: Scope;
  seconds: number;
  max: number;
}

const HOUR = 3_600;
const DAY = 86_400;

/**
 * Spec §11's table, plus `search` (CTO, PR 8): a plain search embeds the query with Voyage, whose
 * free tokens a bot could burn; past the limit the search falls back to text only.
 */
export const LIMITS: Readonly<Record<Action, readonly WindowRule[]>> = {
  parse: [
    { scope: "ip", seconds: HOUR, max: 30 },
    { scope: "global", seconds: DAY, max: 1_500 },
  ],
  cv_match: [
    { scope: "ip", seconds: DAY, max: 3 },
    { scope: "global", seconds: DAY, max: 30 },
  ],
  search: [
    { scope: "ip", seconds: HOUR, max: 120 },
    { scope: "global", seconds: DAY, max: 20_000 },
  ],
};

/**
 * Matches one address gets back a UTC day when a place in force left no jobs (PR 10q). A visitor can
 * cause that after the paid profile call, by picking a country no job is open to, so with cv_match's 3
 * this bounds an address to 6 profile calls a day by that road. Outside it: a failure of ours alone (the
 * profile call, or every search), which is always given back; the site's 30 a day bound those.
 */
export const EMPTY_GIVE_BACKS_PER_DAY = 3;

export interface WindowSlot {
  rule: WindowRule;
  key: string;
  start: Date;
  end: Date;
}

export function windowStartMs(nowMs: number, seconds: number): number {
  const len = seconds * 1_000;
  return Math.floor(nowMs / len) * len;
}

/**
 * The rows one request touches. The key carries the window length, so two rules of one scope can
 * never share a counter. Sorted by key, so every transaction locks rows in the same order and two
 * requests can't deadlock on each other.
 */
export function slotsFor(action: Action, ipHash: string, nowMs: number, rules = LIMITS[action]): WindowSlot[] {
  return rules
    .map((rule) => {
      const start = windowStartMs(nowMs, rule.seconds);
      const who = rule.scope === "ip" ? `ip:${ipHash}` : "global";
      return {
        rule,
        key: `${action}:${rule.seconds}s:${who}`,
        start: new Date(start),
        end: new Date(start + rule.seconds * 1_000),
      };
    })
    .sort((a, b) => (a.key < b.key ? -1 : a.key > b.key ? 1 : 0));
}

/**
 * Rows older than this are dead for every rule (the longest window is a day). Two days, not one, so
 * a row is never deleted while a clock-skewed instance could still be counting into it.
 */
export const PRUNE_AFTER_MS = 2 * DAY * 1_000;
