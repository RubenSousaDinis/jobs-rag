// Spacing between requests to Ashby (spec §5.6). PR 3; lesson 01.
//
// Two limits, enforced in two places:
// - at most 2 requests in flight: the crawl runs 2 workers, each doing one request at a time;
// - at least 250 ms between the starts of any two requests: every request, retries included,
//   asks this pacer for a start time first.
//
// A slot is reserved synchronously, before any await, so two workers asking at the same moment
// get two different start times instead of both reading "free now".

import type { Clock } from "../ashby/client";

/** spec §5.6: ~3,600 requests in ~30 min, once a day. */
export const MIN_GAP_MS = 250;
export const MAX_IN_FLIGHT = 2;

export interface Pacer {
  /** Resolves when the caller may start its request. */
  acquire(): Promise<void>;
}

export function createPacer(clock: Clock, minGapMs: number = MIN_GAP_MS): Pacer {
  let nextStartAt = Number.NEGATIVE_INFINITY;
  return {
    async acquire() {
      const now = clock.now();
      const startAt = Math.max(now, nextStartAt);
      nextStartAt = startAt + minGapMs;
      if (startAt > now) await clock.sleep(startAt - now);
    },
  };
}

/** A `fetch` that waits for the pacer before each request. */
export function pacedFetch(fetchFn: typeof globalThis.fetch, pacer: Pacer): typeof globalThis.fetch {
  return async (input, init) => {
    await pacer.acquire();
    return fetchFn(input, init);
  };
}
