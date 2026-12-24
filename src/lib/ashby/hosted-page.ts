// Does a board still have its Ashby-hosted page? PR 11f; lesson 11f; spec §5.6.
//
// That page can be a 404 while the public API keeps listing the board's jobs, with `jobUrl`s that
// are 404 too. One HEAD per board tells: the answer carries a status and no body. One attempt, a
// short timeout and no backoff, because "don't know" is a fine answer here: only a 404 means the
// page is gone, and anything else leaves the board exactly as it was.

import { USER_AGENT, type Clock } from "./client";

/** Per check. A page that is slower than this is `unknown`, and the board is crawled as usual. */
export const PAGE_TIMEOUT_MS = 10_000;

export const HOSTED_PAGE_ORIGIN = "https://jobs.ashbyhq.com";

export function hostedPageUrl(slug: string): string {
  return `${HOSTED_PAGE_ORIGIN}/${encodeURIComponent(slug)}`;
}

/** `present`: 200. `missing`: 404. `unknown`: every other status, a timeout, no connection. */
export type PageStatus = "present" | "missing" | "unknown";

export interface PageCheck {
  status: PageStatus;
  httpStatus: number | null;
  ms: number;
  error: string | null;
}

export async function checkPage(
  url: string,
  deps: { fetch: typeof globalThis.fetch; clock: Clock },
  timeoutMs: number = PAGE_TIMEOUT_MS,
): Promise<PageCheck> {
  const startedAt = deps.clock.now();
  try {
    const response = await deps.fetch(url, {
      method: "HEAD",
      headers: { "User-Agent": USER_AGENT },
      // A redirect could lead to the company's own site, which we never asked to visit.
      redirect: "manual",
      signal: AbortSignal.timeout(timeoutMs),
    });
    await response.body?.cancel().catch(() => undefined);
    const status = response.status === 200 ? "present" : response.status === 404 ? "missing" : "unknown";
    return { status, httpStatus: response.status, ms: deps.clock.now() - startedAt, error: null };
  } catch (err) {
    const error = `network: ${err instanceof Error ? err.message : String(err)}`;
    return { status: "unknown", httpStatus: null, ms: deps.clock.now() - startedAt, error };
  }
}
