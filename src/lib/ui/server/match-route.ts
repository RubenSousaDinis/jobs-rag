// `POST /api/match`: a CV in, the match's steps and its outcome out. PR 10c. The route file
// (src/app/api/match/route.ts) only wires this handler to the platform.
//
//   content type ─ body (≤ 64 KiB, read with a cap) ─ JSON ─ shape ─ model client ─ matchCv, streamed
//       415             413                           400     400    refused line      step lines, outcome line
//
// Two kinds of answer:
//   - Before the match: plain JSON with its status (415, 413, 400, 405). These are a client's
//     mistakes; a page built on wire.ts never makes them, and none of them takes a slot or a call.
//   - The match: HTTP 200 and newline-delimited JSON (wire.ts), zero or more step lines and then
//     exactly one outcome line, refusals included, so the page has one reader for every outcome.
//
// PR 10d: with the test-states flag on (SEARCH_UI_TEST_STATES=1, never on Vercel production) and a
// state named in the address (`?state=match-result`), the match is a synthetic sequence of lines
// (match-test-states.ts) streamed with small delays: no client, no database, no limiter. It comes
// after the body checks, so a malformed request is still a 415, 413 or 400. Without the flag the
// parameter is ignored, as every other part of the address is.
//
// A visitor who closes the tab does not stop the match. The model calls run to their end and are
// settled at what they really cost. An aborted call is settled at its reserved worst case (llm/
// budget-rules.ts, failedCallMicros: we can't know what was billed after we stopped listening),
// which is $0.60 to $1.28 for an answer, so "start a match and cancel it" from two addresses would
// spend the $2 day for nothing. So nothing here listens to `request.signal`, a closed stream only
// stops the writes, and `waitUntil` hands the running match to the platform to keep alive.
//
// Privacy (spec §11): the CV, the profile, the queries and the answer go to no log line, no header
// and no table on any path. The body is never echoed, not even in a validation error (paths and
// codes only), and logs carry kinds, as matchCv's do.

import "server-only";
import type { Sql } from "postgres";
import { z } from "zod";
import { describeRefusal } from "../../limits/messages";
import { matchClientFromEnv } from "../../llm/match/client-from-env";
import { matchCv, MESSAGES, type MatchClient, type MatchDeps, type MatchErrorEvent, type MatchOutcome } from "../../llm/match/match";
import { countedOf, outcomeLine, stepLine } from "../../llm/match/serialise";
import { MATCH_STREAM_TYPE, placeRequestSchema, type MatchLine } from "../../llm/match/wire";
import type { MatchSearch } from "../../llm/match/retrieve";
import { knownCountry, searchFiltersSchema } from "../../rag/filters";
import { errorKind } from "../../search/error-kind";
import { sharedSearchClient } from "./client";
import { matchSql } from "./match-db";
import { matchTestLines, readMatchTestState, type TimedLine } from "./match-test-states";
import { clientIp } from "./search-limit";

/** The largest body read. A CV is at most 15,000 characters (up to ~60 KB of UTF-8) plus filters. */
export const MAX_BODY_BYTES = 64 * 1024;

type Env = Readonly<Record<string, string | undefined>>;

export interface MatchRouteDeps {
  env: Env;
  /** The app database (limits, ledger). Called once per match; may throw on a bad configuration. */
  sql: () => Sql;
  search: () => MatchSearch;
  /** The model client, or null when the server has none (no ANTHROPIC_API_KEY). */
  client: () => MatchClient | null;
  /** Keeps the match running after the response is sent or the visitor has left (Next's `after`). */
  waitUntil?: (work: Promise<unknown>) => void;
  clock?: { now(): number };
  /** Default: one console.error line with the step and the kind (matchCv's). */
  onError?: (event: MatchErrorEvent) => void;
  /** Tests only. */
  timeouts?: MatchDeps["timeouts"];
  /** The test states' delays (PR 10d). Tests pass one that doesn't wait. */
  sleep?: (ms: number) => Promise<void>;
}

/** The app's own dependencies. Nothing in a request can change them. */
export function productionMatchDeps(env: Env, waitUntil: (work: Promise<unknown>) => void): MatchRouteDeps {
  return {
    env,
    sql: () => matchSql(env),
    search: () => sharedSearchClient(env),
    client: () => matchClientFromEnv(env),
    waitUntil,
  };
}

const COMMON_HEADERS = { "cache-control": "no-store", "x-robots-tag": "noindex" } as const;

function json(status: number, body: unknown, extra: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json", ...COMMON_HEADERS, ...extra } });
}

export function methodNotAllowed(): Response {
  return json(405, { error: "method_not_allowed" }, { allow: "POST" });
}

const bodySchema = z.strictObject({
  cv: z.string(),
  filters: searchFiltersSchema.optional(),
  // A country the filters don't know is a client's mistake: a 400 here, before the slot and any call.
  place: placeRequestSchema.refine((p) => p.from !== "country" || knownCountry(p.country) !== null, { path: ["country"] }).optional(),
});

type Body = { ok: true; bytes: Uint8Array } | { ok: false; response: Response };

/**
 * `connection: close` because the rest of the body is never read. Without it the server keeps the
 * half-read connection open after the 413 (measured against `next start`, review round 1: one socket
 * in CLOSE_WAIT per oversized chunked post, never released). Draining the rest instead would read
 * what the cap exists to refuse.
 */
const tooLarge = () => json(413, { error: "body_too_large", maxBytes: MAX_BODY_BYTES }, { connection: "close" });

/** Reads at most MAX_BODY_BYTES; one byte more and it stops reading and answers 413. */
async function readBody(request: Request): Promise<Body> {
  const declared = Number(request.headers.get("content-length"));
  if (Number.isFinite(declared) && declared > MAX_BODY_BYTES) return { ok: false, response: tooLarge() };
  if (!request.body) return { ok: true, bytes: new Uint8Array() };
  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > MAX_BODY_BYTES) {
      // A missing or false Content-Length doesn't get past the cap: stop pulling, drop what we have.
      await reader.cancel().catch(() => {});
      return { ok: false, response: tooLarge() };
    }
    chunks.push(value);
  }
  const bytes = new Uint8Array(total);
  let at = 0;
  for (const c of chunks) {
    bytes.set(c, at);
    at += c.byteLength;
  }
  return { ok: true, bytes };
}

function isJson(contentType: string | null): boolean {
  return contentType?.split(";")[0]?.trim().toLowerCase() === "application/json";
}

function streamHeaders(): HeadersInit {
  return { "content-type": `${MATCH_STREAM_TYPE}; charset=utf-8`, ...COMMON_HEADERS };
}

const line = (l: MatchLine) => `${JSON.stringify(l)}\n`;

function oneLine(outcome: MatchOutcome): Response {
  return new Response(line(outcomeLine(outcome)), { status: 200, headers: streamHeaders() });
}

const wait = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

/** A test state's lines, each after its delay. A visitor who leaves stops the writes, nothing else. */
function testStream(lines: readonly TimedLine[], sleep: (ms: number) => Promise<void>): Response {
  const encoder = new TextEncoder();
  let next = 0;
  let open = true;
  const stream = new ReadableStream<Uint8Array>({
    async pull(c) {
      const item = lines[next++];
      if (item) {
        await sleep(item.afterMs);
        if (!open) return;
        c.enqueue(encoder.encode(line(item.line)));
      }
      if (next >= lines.length && open) {
        open = false;
        c.close();
      }
    },
    cancel() {
      open = false;
    },
  });
  return new Response(stream, { status: 200, headers: streamHeaders() });
}

function unavailableConfig(): MatchOutcome {
  const refusal = { ok: false, reason: "unavailable", cause: "config" } as const;
  return { status: "refused", refusal, message: describeRefusal("cv_match", refusal).message, counted: false };
}

export async function handleMatchPost(request: Request, deps: MatchRouteDeps): Promise<Response> {
  const log = deps.onError ?? ((e: MatchErrorEvent) => console.error(`cv match: ${e.step} ${e.kind}`));

  if (!isJson(request.headers.get("content-type"))) return json(415, { error: "unsupported_media_type", expected: "application/json" });

  const body = await readBody(request);
  if (!body.ok) return body.response;

  let raw: unknown;
  try {
    raw = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(body.bytes));
  } catch {
    return json(400, { error: "invalid_json" });
  }
  const parsed = bodySchema.safeParse(raw);
  if (!parsed.success) {
    // Paths and codes only: a message can quote the value, and the value can be the CV.
    const issues = parsed.error.issues.map((i) => ({ path: i.path.map(String).join("."), code: i.code }));
    return json(400, { error: "invalid_body", issues });
  }
  const { cv, place } = parsed.data;
  // Only filters the visitor sent: absent stays absent, so the search sees the same request it would
  // get from the page without chips.
  const filters = (raw as { filters?: unknown }).filters === undefined ? undefined : parsed.data.filters;
  const ip = clientIp(request.headers);

  // Read from the server's environment first: without the flag the address can't choose anything.
  const testState = readMatchTestState(deps.env, new URL(request.url).searchParams.get("state"));
  if (testState) return testStream(matchTestLines(testState, new Date((deps.clock ?? Date).now())), deps.sleep ?? wait);

  // No model client: refused before the guard, the budget and the slot. Nothing is counted.
  let client: MatchClient | null;
  let sql: Sql;
  let search: MatchSearch;
  try {
    client = deps.client();
    if (!client) {
      log({ step: "internal", kind: "no_model_client" });
      return oneLine(unavailableConfig());
    }
    sql = deps.sql();
    search = deps.search();
  } catch (error) {
    // No app database URL or a bad SEARCH_SERVICE_URL: a deployment mistake, said as config.
    log({ step: "internal", kind: `config_${errorKind(error)}` });
    return oneLine(unavailableConfig());
  }

  const encoder = new TextEncoder();
  let controller: ReadableStreamDefaultController<Uint8Array> | null = null;
  let open = true;
  const send = (l: MatchLine) => {
    if (!open || !controller) return;
    try {
      controller.enqueue(encoder.encode(line(l)));
    } catch {
      open = false;
    }
  };
  const stream = new ReadableStream<Uint8Array>({
    start(c) {
      controller = c;
    },
    cancel() {
      // The visitor left. Only the writes stop; the match goes on to its end (header).
      open = false;
    },
  });

  const clock = deps.clock ?? { now: () => Date.now() };
  const work = matchCv(
    { sql, env: deps.env, clock, client, search, onStep: (e) => send(stepLine(e)), ...(deps.onError ? { onError: deps.onError } : {}), ...(deps.timeouts ? { timeouts: deps.timeouts } : {}) },
    { cv, filters, ip, ...(place ? { place } : {}) },
  )
    .then((outcome) => {
      let last: MatchLine;
      try {
        last = outcomeLine(outcome);
      } catch (error) {
        // A serialiser bug. The page still gets its one final line, and the truth about the slot.
        log({ step: "internal", kind: `serialise_${errorKind(error)}` });
        last = { type: "outcome", outcome: { status: "failed", step: "internal", message: MESSAGES.internal }, counted: countedOf(outcome) };
      }
      send(last);
    })
    .finally(() => {
      if (open && controller) {
        open = false;
        try {
          controller.close();
        } catch {
          // Already closed by the other side.
        }
      }
    });
  deps.waitUntil?.(work);
  return new Response(stream, { status: 200, headers: streamHeaders() });
}
