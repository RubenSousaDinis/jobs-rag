// One free retry of a search the search service didn't answer. PR 7j, issue #104.
//
//   a search that paid a slot, then no answer → grantRetry: a row in rate_limits, count 1
//   the same search again within a minute     → takeRetry: count 1 → 0, and no slot is taken
//
// The page's retry carries nothing that says "I am a retry", because a browser can send anything.
// What makes a request free is this row, written by the server and only for a search that paid. So
// a script gets at most one free search for each slot it pays: twice the limit, at worst, and only
// while the service is failing.
//
// The row stays after it is spent, and while it is under a minute old no other is granted for that
// search. That is the once-only guard: a search that failed twice is not offered a third try,
// whatever the browser does.
//
// It is a row in Postgres, not memory, because the retry may land on another serverless instance.
// rate_limits already has the shape (a key, a time, a count) and its daily prune deletes these too.

import { createHmac } from "node:crypto";
import type { Sql } from "postgres";
import { readIpHashSecret } from "./ip-hash";
import { visitorHash } from "./rate-limit";

export const RETRY_WINDOW_MS = 60_000;

/**
 * The row's key: one visitor and one search, unreadable without the secret. The visitor's hash
 * changes every day, so a retry across midnight UTC finds no row and pays a slot. Null without a secret.
 */
export function searchRetryKey(env: Readonly<Record<string, string | undefined>>, ip: string | null, search: unknown, nowMs: number): string | null {
  const secret = readIpHashSecret(env);
  const visitor = visitorHash(env, ip, nowMs);
  if (secret === null || visitor === null) return null;
  return `search_retry:${createHmac("sha256", secret).update(JSON.stringify([visitor, search]), "utf8").digest("hex")}`;
}

const since = (nowMs: number) => new Date(nowMs - RETRY_WINDOW_MS).toISOString();

/** True when a retry was granted: none was, for this key, in the last minute. */
export async function grantRetry(sql: Sql, key: string, nowMs: number): Promise<boolean> {
  const rows = await sql`
    insert into rate_limits (key, window_start, count)
    select ${key}, ${new Date(nowMs).toISOString()}::timestamptz, 1
    where not exists (select 1 from rate_limits where key = ${key} and window_start > ${since(nowMs)}::timestamptz)
    on conflict (key, window_start) do nothing
    returning count`;
  return rows.length > 0;
}

/**
 * True when this request spent the retry. One statement: of two requests at once, Postgres lets the
 * second update re-check `count > 0` on the first one's row, so only one gets it.
 */
export async function takeRetry(sql: Sql, key: string, nowMs: number): Promise<boolean> {
  const rows = await sql`
    update rate_limits set count = 0
    where key = ${key} and window_start > ${since(nowMs)}::timestamptz and count > 0
    returning key`;
  return rows.length > 0;
}
