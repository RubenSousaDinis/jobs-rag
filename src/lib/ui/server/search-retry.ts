// The page's side of the one free retry (limits/search-retry.ts): the app database, a time limit,
// and errors that never fail a search. PR 7j, issue #104.
//
// Each question waits LIMIT_TIMEOUT_MS at most. `take` runs before every search by meaning and
// `grant` after one that failed, so a database that is slow but alive can add up to 3 s to a failed
// search, with or without JavaScript. One that doesn't answer `take` is asked nothing else.

import "server-only";
import { randomUUID } from "node:crypto";
import type { Sql } from "postgres";
import { grantRetry, searchRetryKey, takeRetry } from "../../limits/search-retry";
import { LIMIT_TIMEOUT_MS } from "../../limits/timeout";
import type { SearchUnavailable } from "../../search/client";
import { appSql } from "./search-limit";

interface SearchRetry {
  /** Whether this search is the retry of one that paid. Null: the app database didn't answer. */
  take(ip: string | null, search: unknown): Promise<boolean | null>;
  /** Offers a retry. An id for the page, new each time, or null when there is none to offer. */
  grant(ip: string | null, search: unknown): Promise<string | null>;
}

/**
 * A 5xx after this long is a search that ran out of time; sooner, it is the service saying no. The
 * service stops a search at 4 s and answers 503 (src/service/server.ts), before this app's own 5 s
 * runs out, so 4 s is what a slow search looks like from here. Its "busy" 503 comes at once, and
 * asking again at once would only add to what it is busy with. 3 s sits below the deadline with a
 * second to spare, and far above the hop.
 */
export const SLOW_ERROR_MS = 3_000;

/**
 * Whether asking again can help: no answer in time, no connection, or a slow 5xx. `ms` is how long
 * the search took. A refused secret, a 4xx or an answer that isn't a search result
 * would be the same a second time.
 */
export function worthRetrying(outcome: SearchUnavailable, ms: number): boolean {
  if (outcome.cause !== "search_service") return false;
  return outcome.detail === "timeout" || outcome.detail === "network" || (outcome.detail === "server_error" && ms >= SLOW_ERROR_MS);
}

export function searchRetry(env: Readonly<Record<string, string | undefined>>): SearchRetry {
  async function ask(name: string, ip: string | null, search: unknown, work: (sql: Sql, key: string, nowMs: number) => Promise<boolean>): Promise<boolean | null> {
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      const nowMs = Date.now();
      const key = searchRetryKey(env, ip, search, nowMs);
      if (key === null) return false;
      const late = new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new DOMException("no answer in time", "TimeoutError")), LIMIT_TIMEOUT_MS);
      });
      return await Promise.race([work(appSql(env), key, nowMs), late]);
    } catch (error) {
      console.error(`${name} a search retry:`, error instanceof Error ? error.name : typeof error);
      return null;
    } finally {
      clearTimeout(timer);
    }
  }
  return {
    take: (ip, search) => ask("take", ip, search, takeRetry),
    grant: async (ip, search) => ((await ask("grant", ip, search, grantRetry)) ? randomUUID() : null),
  };
}
