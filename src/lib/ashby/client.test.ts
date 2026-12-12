import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  BACKOFF_MS,
  boardUrl,
  fetchBoard,
  MAX_RETRY_AFTER_MS,
  parseRetryAfter,
  USER_AGENT,
  type Clock,
} from "./client";

const BOARD = readFileSync(path.join(process.cwd(), "fixtures/synthetic/quillfeather.json"), "utf8");

type Step = Response | Error;

/** A fetch that replays canned responses and records what was asked. */
function fakeFetch(steps: Step[]) {
  const calls: { url: string; headers: Headers }[] = [];
  const fn: typeof fetch = async (input, init) => {
    calls.push({ url: String(input), headers: new Headers(init?.headers) });
    const step = steps.shift();
    if (!step) throw new Error("fake fetch: no more steps");
    if (step instanceof Error) throw step;
    return step;
  };
  return { fn, calls };
}

/** A clock whose `sleep` only advances `now`, and remembers each wait. */
function fakeClock(start = Date.UTC(2026, 11, 12)) {
  let now = start;
  const sleeps: number[] = [];
  const clock: Clock = {
    now: () => now,
    sleep: async (ms) => {
      sleeps.push(ms);
      now += ms;
    },
  };
  return { clock, sleeps };
}

const ok = (body: string, etag = 'W/"v1"') =>
  new Response(body, { status: 200, headers: { etag, "content-type": "application/json" } });
const status = (code: number, headers: Record<string, string> = {}) =>
  new Response(code === 304 ? null : "", { status: code, headers });

describe("fetchBoard", () => {
  it("returns the board's valid jobs and the new ETag on 200", async () => {
    const { fn, calls } = fakeFetch([ok(BOARD, 'W/"abc"')]);
    const { clock, sleeps } = fakeClock();
    const result = await fetchBoard("quillfeather", null, { fetch: fn, clock });

    expect(result.status).toBe("ok");
    expect(result.etag).toBe('W/"abc"');
    expect(result.jobs.length).toBe(5);
    expect(result.dropped).toEqual([]);
    expect(result.bytes).toBe(Buffer.byteLength(BOARD));
    expect(result.attempts).toBe(1);
    expect(sleeps).toEqual([]);
    expect(calls[0]?.url).toBe(boardUrl("quillfeather"));
  });

  it("sends User-Agent, gzip and If-None-Match", async () => {
    const { fn, calls } = fakeFetch([status(304, { etag: 'W/"abc"' })]);
    await fetchBoard("quillfeather", 'W/"abc"', { fetch: fn, clock: fakeClock().clock });
    const headers = calls[0]!.headers;
    expect(headers.get("user-agent")).toBe(USER_AGENT);
    expect(headers.get("accept-encoding")).toBe("gzip");
    expect(headers.get("if-none-match")).toBe('W/"abc"');
  });

  it("sends no If-None-Match without a stored ETag", async () => {
    const { fn, calls } = fakeFetch([ok(BOARD)]);
    await fetchBoard("quillfeather", null, { fetch: fn, clock: fakeClock().clock });
    expect(calls[0]!.headers.has("if-none-match")).toBe(false);
  });

  it("returns not_modified on 304 and keeps the ETag", async () => {
    const { fn } = fakeFetch([status(304)]);
    const result = await fetchBoard("quillfeather", 'W/"abc"', { fetch: fn, clock: fakeClock().clock });
    expect(result).toMatchObject({ status: "not_modified", etag: 'W/"abc"', jobs: [], httpStatus: 304 });
  });

  it("returns not_found on 404 without retrying", async () => {
    const { fn, calls } = fakeFetch([status(404)]);
    const result = await fetchBoard("nope", null, { fetch: fn, clock: fakeClock().clock });
    expect(result).toMatchObject({ status: "not_found", httpStatus: 404, attempts: 1 });
    expect(calls.length).toBe(1);
  });

  it("backs off 2 s → 8 s → 30 s on 5xx, then returns error", async () => {
    const { fn, calls } = fakeFetch([status(503), status(502), status(500), status(503)]);
    const { clock, sleeps } = fakeClock();
    const result = await fetchBoard("quillfeather", 'W/"old"', { fetch: fn, clock });

    expect(sleeps).toEqual([...BACKOFF_MS]);
    expect(calls.length).toBe(4);
    expect(result.status).toBe("error");
    expect(result.etag).toBe('W/"old"');
    expect(result.error).toMatch(/HTTP 503 after 4 attempts/);
    expect(result.ms).toBe(2_000 + 8_000 + 30_000);
  });

  it("recovers when a retry succeeds", async () => {
    const { fn } = fakeFetch([status(500), ok(BOARD)]);
    const { clock, sleeps } = fakeClock();
    const result = await fetchBoard("quillfeather", null, { fetch: fn, clock });
    expect(result.status).toBe("ok");
    expect(result.attempts).toBe(2);
    expect(sleeps).toEqual([2_000]);
  });

  it("honours Retry-After in seconds on 429", async () => {
    const { fn } = fakeFetch([status(429, { "retry-after": "5" }), ok(BOARD)]);
    const { clock, sleeps } = fakeClock();
    const result = await fetchBoard("quillfeather", null, { fetch: fn, clock });
    expect(result.status).toBe("ok");
    expect(sleeps).toEqual([5_000]);
  });

  it("honours Retry-After as an HTTP date", async () => {
    const start = Date.UTC(2026, 11, 12, 10, 0, 0);
    const retryAt = new Date(start + 12_000).toUTCString();
    const { fn } = fakeFetch([status(503, { "retry-after": retryAt }), ok(BOARD)]);
    const { clock, sleeps } = fakeClock(start);
    await fetchBoard("quillfeather", null, { fetch: fn, clock });
    expect(sleeps).toEqual([12_000]);
  });

  it("skips the board instead of waiting out a Retry-After over the cap", async () => {
    const { fn, calls } = fakeFetch([status(429, { "retry-after": String(MAX_RETRY_AFTER_MS / 1000 + 1) })]);
    const { clock, sleeps } = fakeClock();
    const result = await fetchBoard("quillfeather", null, { fetch: fn, clock });
    expect(result.status).toBe("error");
    expect(sleeps).toEqual([]);
    expect(calls.length).toBe(1);
  });

  it("retries network failures with the same backoff", async () => {
    const { fn } = fakeFetch([new TypeError("fetch failed"), new TypeError("fetch failed"), ok(BOARD)]);
    const { clock, sleeps } = fakeClock();
    const result = await fetchBoard("quillfeather", null, { fetch: fn, clock });
    expect(result.status).toBe("ok");
    expect(sleeps).toEqual([2_000, 8_000]);
  });

  it("returns error after the last network failure, with no response status", async () => {
    const { fn } = fakeFetch([1, 2, 3, 4].map(() => new TypeError("fetch failed")));
    const result = await fetchBoard("quillfeather", null, { fetch: fn, clock: fakeClock().clock });
    expect(result).toMatchObject({ status: "error", httpStatus: null, attempts: 4 });
    expect(result.error).toMatch(/^network: fetch failed/);
  });

  it("does not retry other 4xx", async () => {
    const { fn, calls } = fakeFetch([status(403)]);
    const result = await fetchBoard("quillfeather", null, { fetch: fn, clock: fakeClock().clock });
    expect(result).toMatchObject({ status: "error", error: "HTTP 403" });
    expect(calls.length).toBe(1);
  });

  it("returns error, not an exception, for a 200 that isn't JSON", async () => {
    const { fn } = fakeFetch([ok("<html>maintenance</html>")]);
    const result = await fetchBoard("quillfeather", null, { fetch: fn, clock: fakeClock().clock });
    expect(result).toMatchObject({ status: "error", jobs: [] });
  });

  it("returns error, not an exception, when the top level is invalid", async () => {
    const { fn } = fakeFetch([ok(JSON.stringify({ apiVersion: "1", jobs: "nope" }))]);
    const result = await fetchBoard("quillfeather", null, { fetch: fn, clock: fakeClock().clock });
    expect(result.status).toBe("error");
    expect(result.error).toMatch(/^invalid board: jobs/);
  });

  it("drops and counts schema-invalid jobs, keeping the rest", async () => {
    const board = JSON.parse(BOARD) as { apiVersion: string; jobs: Record<string, unknown>[] };
    board.jobs[1] = { ...board.jobs[1], id: "not-a-uuid" };
    delete board.jobs[2]!.title;
    const { fn } = fakeFetch([ok(JSON.stringify(board))]);
    const result = await fetchBoard("quillfeather", null, { fetch: fn, clock: fakeClock().clock });
    expect(result.status).toBe("ok");
    expect(result.jobs.length).toBe(3);
    expect(result.dropped.map((d) => d.index)).toEqual([1, 2]);
    expect(result.dropped[0]).toMatchObject({ id: "not-a-uuid" });
    expect(result.dropped[1]!.issues[0]).toMatch(/^title:/);
  });
});

describe("parseRetryAfter", () => {
  const now = Date.UTC(2026, 11, 12, 10, 0, 0);
  it.each([
    [null, null],
    ["0", 0],
    ["7", 7_000],
    [" 120 ", 120_000],
    [new Date(now + 3_000).toUTCString(), 3_000],
    [new Date(now - 3_000).toUTCString(), 0],
    ["soon", null],
    ["-5", null],
  ])("%s → %s ms", (header, expected) => {
    expect(parseRetryAfter(header, now)).toBe(expected);
  });
});

describe("USER_AGENT", () => {
  it("names the product and version and nothing else", () => {
    expect(USER_AGENT).toMatch(/^jobs-rag\/\d+\.\d+\.\d+$/);
  });
});
