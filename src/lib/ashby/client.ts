// One HTTP request per Ashby board, politely. PR 2a; lesson 01.
//
// `fetchBoard` is the only code that talks to Ashby. It sends the stored ETag so an unchanged
// board costs a `304` with an empty body (spec §5.2), asks for gzip (2.88 MB → 0.83 MB on the
// `ashby` board, measured), and on `429`/`5xx` waits as told by `Retry-After` or else backs off
// 2 s → 8 s → 30 s before giving up on the board for today (spec §5.5).
//
// `fetch` and the clock are passed in, so every branch is tested with fakes and no network
// (client.test.ts). Pacing between boards (spec §5.6) is the crawler's job, not this function's.

import packageJson from "../../../package.json";
import { parseBoard, type AshbyJob, type DroppedJob } from "./schema";

/** No URL yet (there is no domain), and never personal data. spec §5.6 adds `(+https://<domain>/about)` later. */
export const USER_AGENT = `jobs-rag/${packageJson.version}`;

/** Waits after the 1st, 2nd and 3rd failed attempt. A 4th failure gives up (spec §5.5). */
export const BACKOFF_MS = [2_000, 8_000, 30_000] as const;

/**
 * A `Retry-After` longer than this is not waited out: the board is skipped for today. A daily
 * crawl of ~3,600 boards can't park on one board for an hour.
 */
export const MAX_RETRY_AFTER_MS = 60_000;

/** Per attempt. The largest board in the sample took well under a second (spec §13). */
export const REQUEST_TIMEOUT_MS = 30_000;

export function boardUrl(slug: string): string {
  return `https://api.ashbyhq.com/posting-api/job-board/${encodeURIComponent(slug)}?includeCompensation=true`;
}

export interface Clock {
  /** Milliseconds since the epoch. */
  now(): number;
  sleep(ms: number): Promise<void>;
}

export const systemClock: Clock = {
  now: () => Date.now(),
  sleep: (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
};

export interface FetchBoardDeps {
  fetch: typeof globalThis.fetch;
  clock: Clock;
}

export type FetchBoardStatus = "ok" | "not_modified" | "not_found" | "error";

export interface FetchBoardResult {
  status: FetchBoardStatus;
  /** Every schema-valid job, listed or not. Only `ok` has any. */
  jobs: AshbyJob[];
  /**
   * The ETag to store for next time: the response's on `ok`/`not_modified`, the one sent on
   * `not_found`/`error` (nothing new was learned).
   */
  etag: string | null;
  /** Jobs that failed validation, dropped and counted (spec §5.2). */
  dropped: DroppedJob[];
  /** The last HTTP status seen, or null if no response arrived at all. */
  httpStatus: number | null;
  attempts: number;
  /** Wall-clock time including any backoff waits. */
  ms: number;
  /** Decoded body size of a `200`, else 0. */
  bytes: number;
  error: string | null;
}

/**
 * Milliseconds to wait from a `Retry-After` header (seconds or an HTTP date), or null when absent
 * or unreadable. A date in the past means "now": 0.
 */
export function parseRetryAfter(header: string | null, nowMs: number): number | null {
  if (header === null) return null;
  const value = header.trim();
  if (/^\d+$/.test(value)) return Number(value) * 1_000;
  // An HTTP date always names a day or month. Without this, Date.parse("-5") reads a year.
  if (!/[a-z]/i.test(value)) return null;
  const at = Date.parse(value);
  if (Number.isNaN(at)) return null;
  return Math.max(0, at - nowMs);
}

function isRetryable(status: number): boolean {
  return status === 429 || (status >= 500 && status <= 599);
}

/** Lets the connection go back to the pool without reading a body we don't need. */
async function discardBody(response: Response): Promise<void> {
  await response.body?.cancel().catch(() => undefined);
}

export async function fetchBoard(
  slug: string,
  etag: string | null,
  deps: FetchBoardDeps,
): Promise<FetchBoardResult> {
  const { clock } = deps;
  const startedAt = clock.now();
  const headers: Record<string, string> = {
    Accept: "application/json",
    "Accept-Encoding": "gzip",
    "User-Agent": USER_AGENT,
  };
  if (etag) headers["If-None-Match"] = etag;

  let attempts = 0;
  let httpStatus: number | null = null;

  const finish = (
    status: FetchBoardStatus,
    fields: Partial<Pick<FetchBoardResult, "jobs" | "etag" | "dropped" | "bytes" | "error">> = {},
  ): FetchBoardResult => ({
    status,
    jobs: fields.jobs ?? [],
    etag: fields.etag !== undefined ? fields.etag : etag,
    dropped: fields.dropped ?? [],
    httpStatus,
    attempts,
    ms: clock.now() - startedAt,
    bytes: fields.bytes ?? 0,
    error: fields.error ?? null,
  });

  // One pass per attempt; `continue` means "waited, try again".
  for (;;) {
    const retriesLeft = attempts < BACKOFF_MS.length;
    const backoff = BACKOFF_MS[attempts] ?? 0;
    attempts += 1;

    let response: Response;
    let body: string | null = null;
    try {
      response = await deps.fetch(boardUrl(slug), {
        headers,
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      });
      httpStatus = response.status;
      // Read the body inside the try: a connection that drops mid-body is a network failure too.
      if (response.status === 200) body = await response.text();
    } catch (err) {
      const message = `network: ${err instanceof Error ? err.message : String(err)}`;
      if (!retriesLeft) return finish("error", { error: message });
      await clock.sleep(backoff);
      continue;
    }

    if (response.status === 200 && body !== null) {
      const newEtag = response.headers.get("etag");
      let json: unknown;
      try {
        json = JSON.parse(body);
      } catch {
        return finish("error", { error: "invalid JSON in a 200 response", etag });
      }
      const parsed = parseBoard(json);
      if (!parsed.ok) return finish("error", { error: parsed.error });
      return finish("ok", {
        jobs: parsed.jobs,
        dropped: parsed.dropped,
        etag: newEtag,
        bytes: Buffer.byteLength(body, "utf8"),
      });
    }

    await discardBody(response);

    if (response.status === 304) {
      return finish("not_modified", { etag: response.headers.get("etag") ?? etag });
    }
    if (response.status === 404) return finish("not_found");

    if (isRetryable(response.status)) {
      const retryAfter = parseRetryAfter(response.headers.get("retry-after"), clock.now());
      if (retryAfter !== null && retryAfter > MAX_RETRY_AFTER_MS) {
        return finish("error", {
          error: `HTTP ${response.status}, Retry-After ${retryAfter} ms exceeds ${MAX_RETRY_AFTER_MS} ms`,
        });
      }
      if (!retriesLeft) {
        return finish("error", { error: `HTTP ${response.status} after ${attempts} attempts` });
      }
      await clock.sleep(retryAfter ?? backoff);
      continue;
    }

    // Any other status (401, 403, 410, ...) won't fix itself by retrying in a few seconds.
    return finish("error", { error: `HTTP ${response.status}` });
  }
}
