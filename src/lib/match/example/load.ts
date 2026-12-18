// Reads the example /match/example shows (example.ts says which one). PR 10j; PR 10l reads
// "today" from the app database instead of a file.
//
// The fallback is a static import, so the build bundles it and a missing or broken one fails the
// build. Today's example is the newest row of match_examples (store.ts), written once a UTC day by
// the cron route. Any failure to read it (no URL, the database down, a broken row) shows the
// fallback: the page never fails because the daily run did. Loading reads one row and writes
// nothing; it calls no model.

import "server-only";
import { pickExample, type ExampleFile } from "./example";
import fallback from "./fallback.json";
import { exampleSql, readNewestExample } from "./store";

/** The newest stored example on the app database (APP_DATABASE_URL), as stored. Throws on error. */
export function readTodayFromAppDb(): Promise<unknown> {
  return readNewestExample(exampleSql(process.env));
}

/**
 * /match's cap on the read (CTO review, round 1). /match renders per request and reads the example
 * only to word its link, so a slow or down database must not hold the page: past this, the link
 * names the fallback. /match/example keeps the pool's own limits (2 s connect, 2 s statement): it
 * is revalidated hourly, and a cold database answering in 1 s should still put today's example up.
 */
export const MATCH_LINK_READ_MS = 300;

export interface LoadOptions {
  /** Give up on the read after this long and show the fallback. The read itself is not cancelled. */
  timeoutMs?: number;
}

export async function loadExample(now: Date, readToday: () => Promise<unknown> = readTodayFromAppDb, opts: LoadOptions = {}): Promise<ExampleFile> {
  let today: unknown = null;
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const read = Promise.resolve().then(readToday);
    if (opts.timeoutMs === undefined) today = await read;
    else {
      // The losing read keeps running until the pool's own timeouts end it; its result is ignored.
      read.catch(() => {});
      const late = new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new DOMException(`over ${opts.timeoutMs} ms`, "TimeoutError")), opts.timeoutMs);
      });
      today = await Promise.race([read, late]);
    }
  } catch (error) {
    // Kind only: a connection error's message can carry the database's host.
    console.error(`match example: read failed ${error instanceof Error ? error.name : typeof error}`);
  } finally {
    clearTimeout(timer);
  }
  return pickExample(today, fallback, now);
}
