// The search service: `search()` behind HTTP, next to the corpus database. PR 5b; spec §14.
//
//   POST /v1/search   bearer secret → JSON search request → SearchResult JSON
//   POST /v1/residence   bearer secret, { jobIds: 1 to 8 } → { passages } (PR 5ag): per job, the ad's
//                     passage that says where the person must live or may work from
//   GET  /v1/corpus   bearer secret → { jobs, companies, chunks, lastCrawlAt } (PR 5e, for the home page)
//   GET  /v1/health   no secret → { database } and nothing else; with the health secret (its own,
//                     never the search secret; PR 11b) → { database, lastCrawl } for the alarm
//   GET  /v1/health?probe=search   health secret → { database, searchProbe } (PR 11e): one real
//                     retrieval timed (search-probe.ts), for the search alarm. Without the secret it
//                     is plain health: the public answer, or 401, and no probe
//
// It faces the public internet (through a tunnel) in front of a machine at home, so every request is
// bounded before it costs anything, in this order:
//   route (404) → method (405) → bearer secret (401) → Content-Type (415) → declared length (413)
//   → a free slot among `maxInFlight` (503 + Retry-After) → body read, capped (413) → JSON (400)
//   → search(), inside a deadline (503). Both POST routes share all of it, slots included.
// Health needs no secret, so it must cost nothing per request (PR 5b review): it answers from a
// value refreshed at most every `healthRefreshMs`, one refresh at a time, each with its own short
// time limit, and never takes a search slot. A flood of health requests makes one refresh per interval:
// one query, or two while the last crawl looks dead (PR 11h, readLastCrawl).
// PR 11b: both of health's answers (public and detailed) come from that one cached value, so a
// flood with a secret, without one, or mixed still makes one refresh per interval. Details need the
// health secret (`healthSecret`); unset, they are never served, and any Authorization header gets
// 401, so an alarm sending a stale secret fails loudly instead of reading the public answer.
// PR 11e: the search probe is cached the same way (cachedReply), at most one real probe per
// `searchProbeRefreshMs` (30 s), one at a time, cut at `searchProbeTimeoutMs` (answered `timeout`),
// and outside the search slots. A request inside the window gets the last result and its age. It
// only runs with the health secret, so a flood without one never reaches the corpus.
// Corpus answers the same way, from a value refreshed at most every `corpusRefreshMs`: its counts
// read the whole `jobs` table, and the home page calls it on every visit. Its order of checks is
// route (404) → method (405) → bearer secret (401), and it never takes a search slot either.
// The secret is checked before a byte of the body is read. A response that leaves the body unread
// closes the connection, so the socket stops reading whatever the client still sends.
//
// node:http rather than a framework: two routes, one JSON body, and each bound above is a few lines
// here, where a framework would add a dependency and defaults (body parsers, error pages that echo
// messages) to audit and override.
//
// Errors: a SearchInputError is a 400 with its issues (path and message, never the input). Anything
// else is a 503 `{ "error": "unavailable" }` with no message, stack or SQL. The log line gets the
// error's name or SQLSTATE code, never its message: a Postgres message can quote the input.

import http from "node:http";
import type { Sql } from "postgres";
import { CRAWL_LOCK_HELD_SQL, PARTIAL_OK_SQL, RUN_KIND_SQL } from "../lib/crawl/store";
import { readCorpus } from "../lib/rag/corpus";
import { SearchInputError } from "../lib/rag/filters";
import type { QueryEmbedder } from "../lib/rag/query-cache";
import { readResidencePassages } from "../lib/rag/residence-passages";
import { search } from "../lib/rag/search";
import type { Corpus } from "../lib/rag/search-schema";
import { formatStageLine, StageClock } from "../lib/rag/stage-clock";
import { errorKind } from "../lib/search/error-kind";
import { bearerChecker } from "./auth";
import { createSearchProbe, type SearchProbeResult } from "./search-probe";

export { errorKind };

export interface ServiceLimits {
  /** Largest request body accepted, in bytes. A search request is well under 1 KB; 16 KB is ample. */
  maxBodyBytes: number;
  /** From a slot being taken to the answer. Also the Postgres `statement_timeout` (main.ts). */
  requestTimeoutMs: number;
  /** Requests holding a slot at once (body read and search). The next one gets 503. */
  maxInFlight: number;
  /** Time to receive the request headers. Node answers 408 and closes after it. */
  headersTimeoutMs: number;
  /** Time to receive the whole request, headers and body. */
  receiveTimeoutMs: number;
  /** Idle time a kept-alive connection waits for its next request. */
  keepAliveTimeoutMs: number;
  /** Any socket with no traffic for this long is closed. */
  socketTimeoutMs: number;
  /** How often Node checks the two receive timeouts above. Only tests lower it. */
  connectionsCheckingIntervalMs: number;
  /** Open connections at once; more are refused by Node. */
  maxConnections: number;
  /** Health answers from a value at most this old; older, the next request refreshes it. */
  healthRefreshMs: number;
  /** A refresh slower than this answers `unreachable` (and is cached as such until the next one). */
  healthTimeoutMs: number;
  /** `/v1/corpus` answers from a value at most this old. */
  corpusRefreshMs: number;
  /** A corpus refresh slower than this answers `unreachable`, cached as health's is. */
  corpusTimeoutMs: number;
  /** The search probe runs at most once in this long; a request inside it gets the last result. */
  searchProbeRefreshMs: number;
  /** A probe slower than this answers `timeout` (cached as such until the next one). */
  searchProbeTimeoutMs: number;
}

export const DEFAULT_LIMITS: ServiceLimits = {
  maxBodyBytes: 16 * 1024,
  // The app's client gives up at 5 s; answering by 4 s means it hears why.
  requestTimeoutMs: 4_000,
  // Each search runs up to three queries at once on a pool of 10 connections: 16 requests already
  // queue for connections. More would only wait past their deadline.
  maxInFlight: 16,
  headersTimeoutMs: 5_000,
  receiveTimeoutMs: 10_000,
  keepAliveTimeoutMs: 5_000,
  socketTimeoutMs: 15_000,
  connectionsCheckingIntervalMs: 1_000,
  maxConnections: 256,
  healthRefreshMs: 5_000,
  healthTimeoutMs: 1_000,
  // The home page's line moves once a day, with the crawl; a minute old is fresh enough.
  corpusRefreshMs: 60_000,
  corpusTimeoutMs: 1_000,
  // The alarm asks every 2 hours and once more 35 s later: 30 s lets that second ask probe afresh,
  // and caps what anyone holding the health secret can make the corpus do at 2 probes a minute.
  searchProbeRefreshMs: 30_000,
  // Above the 4 s statement_timeout, so a slow statement is cut by Postgres first; then the reply.
  searchProbeTimeoutMs: 5_000,
};

export interface LastCrawl {
  status: string;
  ageHours: number;
  /** The token ceiling stopped (or prevented) this crawl's embedding (PR 11a). */
  ceilingReached: boolean;
  /**
   * Hours since a crawl last ended `ok`, or since the first one started if none ever did (PR 11h).
   * A crawl of only a few boards doesn't count (PARTIAL_OK_SQL).
   * Without it, each new `running` row hides that the ones before it never finished.
   */
  sinceOkHours: number;
}

/**
 * The last crawl's status, age and ceiling flag, or null when none has run. One query, or two when
 * the last crawl looks dead (below). An `ok` crawl of only a few boards, run by hand, is left out
 * (PARTIAL_OK_SQL): it would cover up the full crawl that failed before it.
 *
 * Crawl rows only (PR 11b): a `pnpm embed` run is not a crawl, and its `aborted` (stopped by its
 * budget) or a week-long `running` would otherwise read as the crawl's. Old rows through RUN_KIND_SQL.
 *
 * A `running` row whose process is gone is reported `failed` (PR 11h): a live run holds the crawl
 * lock from before its row is written until after it is finished. One statement can't settle it,
 * because it sees the rows as they were when it started and the locks as they are: a run ending
 * in between looks dead. So a row that looks dead is read once more. The lock was seen free
 * before that second look, so a run that had ended shows its end, and only a dead one is still
 * `running`. (A new row there is a crawl that just started.) Both are behind the same cache.
 */
export async function readLastCrawl(sql: Sql): Promise<LastCrawl | null> {
  const first = await readLastCrawlRow(sql);
  if (first === null) return null;
  if (!looksDead(first)) return first.crawl;
  const again = await readLastCrawlRow(sql);
  if (again === null) return null;
  const dead = again.id === first.id && again.crawl.status === "running";
  return dead ? { ...again.crawl, status: "failed" } : again.crawl;
}

const looksDead = (row: { crawl: LastCrawl; lockHeld: boolean }) => row.crawl.status === "running" && !row.lockHeld;

async function readLastCrawlRow(sql: Sql): Promise<{ id: string; crawl: LastCrawl; lockHeld: boolean } | null> {
  const rows = await sql<{ id: string; status: string; age_hours: number; ceiling_reached: boolean; since_ok_hours: number; lock_held: boolean }[]>`
    with crawls as (select * from crawl_runs where ${sql.unsafe(RUN_KIND_SQL)} = 'crawl')
    select id::text as id, status,
           round((extract(epoch from now() - coalesce(finished_at, started_at)) / 3600)::numeric, 1)::float8 as age_hours,
           ceiling_reached,
           (select round((extract(epoch from now() - coalesce(max(finished_at) filter (where status = 'ok' and not ${sql.unsafe(PARTIAL_OK_SQL)}), min(started_at))) / 3600)::numeric, 1)::float8
              from crawls) as since_ok_hours,
           case when status = 'running' then ${sql.unsafe(CRAWL_LOCK_HELD_SQL)} else false end as lock_held
    from crawls where not ${sql.unsafe(PARTIAL_OK_SQL)} order by id desc limit 1`;
  const row = rows[0];
  if (!row) return null;
  return {
    id: row.id,
    lockHeld: row.lock_held,
    crawl: { status: row.status, ageHours: row.age_hours, ceilingReached: row.ceiling_reached, sinceOkHours: row.since_ok_hours },
  };
}

export interface ServiceDeps {
  sql: Sql;
  embedder: QueryEmbedder | null;
  secret: string;
  /**
   * The health secret (PR 11b): `Authorization: Bearer <it>` on `/v1/health` adds `lastCrawl`.
   * Null or absent: details are never served. Must differ from `secret` (main.ts checks).
   */
  healthSecret?: string | null;
  /** One line per request but a successful health check: method, route, status, milliseconds; and one per search, its stages (PR 5i). */
  log: (line: string) => void;
  limits?: Partial<ServiceLimits>;
  /** Health's probe; default `readLastCrawl(sql)`. Tests pass a slow or counting one. */
  lastCrawl?: () => Promise<LastCrawl | null>;
  /** Corpus's probe; default `readCorpus(sql)`. Tests pass a slow, failing or counting one. */
  corpus?: () => Promise<Corpus>;
  /** The search probe (PR 11e); default `createSearchProbe(sql)`. Tests pass a slow, failing or counting one. */
  searchProbe?: () => Promise<SearchProbeResult>;
}

export interface SearchService {
  server: http.Server;
  /** Slots taken now (including searches whose caller already got a 503 and that are still stopping). */
  inFlight(): number;
  /** Stops accepting connections, lets requests in flight finish (up to `graceMs`), then closes the rest. */
  close(graceMs?: number): Promise<void>;
}

interface Reply {
  status: number;
  body: unknown;
  headers?: Record<string, string>;
  /** Close the connection after this response: the request body was not (fully) read. */
  close?: boolean;
  /** For the log line only (errorKind); never sent. */
  errorKind?: string;
}

const UNAVAILABLE = { error: "unavailable" } as const;
const ROUTES = new Set(["/v1/search", "/v1/residence", "/v1/health", "/v1/corpus"]);
const METHODS = new Set(["GET", "HEAD", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"]);

/** `application/json`, with or without parameters (`; charset=utf-8`). */
function isJson(contentType: string | undefined): boolean {
  return contentType?.split(";")[0]?.trim().toLowerCase() === "application/json";
}

/** The probe's part of `/v1/health?probe=search`, before its age is added. */
type SearchProbeOutcome = ({ status: "ok" } & SearchProbeResult) | { status: "failed" | "timeout" };

/** `probe=search` in the query string, exactly; any other value is plain health. */
function wantsSearchProbe(url: string | undefined): boolean {
  const at = (url ?? "").indexOf("?");
  return at >= 0 && new URLSearchParams((url ?? "").slice(at + 1)).get("probe") === "search";
}

type BodyResult = { kind: "ok"; body: Buffer } | { kind: "too_large" } | { kind: "gone" };

/** Reads the body up to `max` bytes. Past it, stops reading at once: the rest stays on the wire. */
function readBody(req: http.IncomingMessage, max: number, signal: AbortSignal): Promise<BodyResult> {
  return new Promise((resolve) => {
    const chunks: Buffer[] = [];
    let size = 0;
    let settled = false;
    const finish = (r: BodyResult) => {
      if (settled) return;
      settled = true;
      req.off("data", onData);
      req.off("end", onEnd);
      req.off("close", onGone);
      req.off("error", onGone);
      signal.removeEventListener("abort", onGone);
      if (r.kind !== "ok") req.pause();
      resolve(r);
    };
    const onData = (chunk: Buffer) => {
      size += chunk.length;
      if (size > max) return finish({ kind: "too_large" });
      chunks.push(chunk);
    };
    const onEnd = () => finish({ kind: "ok", body: Buffer.concat(chunks) });
    const onGone = () => finish({ kind: "gone" });
    req.on("data", onData);
    req.on("end", onEnd);
    req.on("close", onGone);
    req.on("error", onGone);
    signal.addEventListener("abort", onGone);
  });
}

export function createSearchService(deps: ServiceDeps): SearchService {
  const limits: ServiceLimits = { ...DEFAULT_LIMITS, ...deps.limits };
  const isAuthorised = bearerChecker(deps.secret);
  const isHealthAuthorised = deps.healthSecret ? bearerChecker(deps.healthSecret) : null;
  let inFlight = 0;
  let closing = false;
  let onIdle: (() => void) | null = null;

  const server = http.createServer(
    {
      headersTimeout: limits.headersTimeoutMs,
      requestTimeout: limits.receiveTimeoutMs,
      connectionsCheckingInterval: limits.connectionsCheckingIntervalMs,
      maxHeaderSize: 8 * 1024,
    },
    (req, res) => {
      handle(req, res).catch((err: unknown) => {
        // handle() maps every error it expects; this is the last line, for a bug in it.
        deps.log(`internal error: ${errorKind(err)}`);
        send(res, { status: 503, body: UNAVAILABLE, close: true });
      });
    },
  );
  server.keepAliveTimeout = limits.keepAliveTimeoutMs;
  server.timeout = limits.socketTimeoutMs;
  server.maxHeadersCount = 50;
  server.maxConnections = limits.maxConnections;

  function send(res: http.ServerResponse, reply: Reply): void {
    if (res.headersSent || res.destroyed) return;
    const body = JSON.stringify(reply.body);
    res.statusCode = reply.status;
    res.setHeader("content-type", "application/json; charset=utf-8");
    res.setHeader("content-length", Buffer.byteLength(body));
    res.setHeader("cache-control", "no-store");
    res.setHeader("x-content-type-options", "nosniff");
    for (const [k, v] of Object.entries(reply.headers ?? {})) res.setHeader(k, v);
    if (reply.close || closing) res.setHeader("connection", "close");
    res.end(body);
  }

  /**
   * Runs `work` in a slot, inside the deadline. The caller gets `timeoutReply` at the deadline even if
   * `work` hasn't finished; the slot stays taken until `work` really settles, so the cap counts the
   * database work still running, not just the answers still owed.
   */
  async function inSlot(work: (signal: AbortSignal) => Promise<Reply>, timeoutReply: Reply): Promise<Reply> {
    if (inFlight >= limits.maxInFlight) {
      return { status: 503, body: UNAVAILABLE, headers: { "retry-after": "1" }, close: true };
    }
    inFlight++;
    const controller = new AbortController();
    let timer: NodeJS.Timeout | undefined;
    const deadline = new Promise<Reply>((resolve) => {
      timer = setTimeout(() => {
        controller.abort();
        resolve(timeoutReply);
      }, limits.requestTimeoutMs);
    });
    const running = work(controller.signal).finally(() => {
      clearTimeout(timer);
      inFlight--;
      if (inFlight === 0) onIdle?.();
    });
    return Promise.race([running, deadline]);
  }

  /** The body as JSON, capped, or the reply that says why not. */
  async function readJson(req: http.IncomingMessage, signal: AbortSignal): Promise<{ ok: true; input: unknown } | { ok: false; reply: Reply }> {
    const read = await readBody(req, limits.maxBodyBytes, signal);
    if (read.kind === "too_large") return { ok: false, reply: { status: 413, body: { error: "too_large" }, close: true } };
    if (read.kind === "gone") return { ok: false, reply: { status: 503, body: UNAVAILABLE, close: true } };
    try {
      return { ok: true, input: JSON.parse(read.body.toString("utf8")) };
    } catch {
      // A fixed message: JSON.parse's own quotes the body.
      return { ok: false, reply: { status: 400, body: { error: "invalid_request", issues: [{ path: [], message: "the body is not valid JSON" }] } } };
    }
  }

  const invalidRequest = (err: SearchInputError): Reply => ({
    status: 400,
    body: { error: "invalid_request", issues: err.issues.map((i) => ({ path: i.path, message: i.message })) },
  });

  async function residenceRoute(req: http.IncomingMessage, signal: AbortSignal): Promise<Reply> {
    const read = await readJson(req, signal);
    if (!read.ok) return read.reply;
    try {
      return { status: 200, body: { passages: await readResidencePassages(deps.sql, read.input, signal) } };
    } catch (err) {
      if (err instanceof SearchInputError) return invalidRequest(err);
      return { status: 503, body: UNAVAILABLE, errorKind: errorKind(err) };
    }
  }

  async function searchRoute(req: http.IncomingMessage, signal: AbortSignal): Promise<Reply> {
    const read = await readJson(req, signal);
    if (!read.ok) return read.reply;
    // One line per search with each stage's milliseconds (PR 5i). At the deadline the caller is
    // answered and the result will be discarded, so the line is written then, from what the clock
    // has seen so far, naming the stages still running.
    const clock = new StageClock();
    const stageLine = (outcome: "ok" | "deadline" | "error") => deps.log(formatStageLine(outcome, clock.elapsed(), clock.read()));
    const onDeadline = () => stageLine("deadline");
    signal.addEventListener("abort", onDeadline, { once: true });
    try {
      const result = await search({ sql: deps.sql, embedder: deps.embedder, signal, clock }, read.input);
      if (!signal.aborted) stageLine("ok");
      return { status: 200, body: result };
    } catch (err) {
      if (err instanceof SearchInputError) return invalidRequest(err);
      if (!signal.aborted) stageLine("error");
      return { status: 503, body: UNAVAILABLE, errorKind: errorKind(err) };
    } finally {
      signal.removeEventListener("abort", onDeadline);
    }
  }

  const UNREACHABLE: Reply = { status: 503, body: { database: "unreachable" } };

  /**
   * A cached reply, refreshed by at most one probe at a time: health's pattern (PR 5b review), also
   * used by corpus and the search probe. A value younger than `refreshMs` is served as is, with the
   * time it was made (`at`). Otherwise the next request starts the probe, or joins the one running,
   * and waits up to `timeoutMs`. A failed probe answers `failed`, one past its limit `timedOut`
   * (both default to `{ database: "unreachable" }`).
   */
  function cachedReply<T>(
    probe: () => Promise<T>,
    toBody: (value: T) => unknown,
    refreshMs: number,
    timeoutMs: number,
    replies: { failed?: Reply; timedOut?: Reply } = {},
  ): () => Promise<{ reply: Reply; at: number }> {
    const failed = replies.failed ?? UNREACHABLE;
    const timedOutReply = replies.timedOut ?? UNREACHABLE;
    let cache: { reply: Reply; at: number } | null = null;
    // The probe itself, cleared only when it settles: never two at once, even when one outlives its
    // time limit (Postgres' statement_timeout ends it).
    let probing: Promise<{ reply: Reply; at: number }> | null = null;

    function refresh(): Promise<{ reply: Reply; at: number }> {
      probing ??= probe()
        .then(
          (value): Reply => ({ status: 200, body: toBody(value) }),
          (err: unknown): Reply => ({ ...failed, errorKind: errorKind(err) }),
        )
        .then((reply) => {
          cache = { reply, at: Date.now() };
          return cache;
        })
        .finally(() => {
          probing = null;
        });
      let timer: NodeJS.Timeout | undefined;
      const timedOut = new Promise<{ reply: Reply; at: number }>((resolve) => {
        timer = setTimeout(() => {
          // Cached too, so requests until the next interval don't each wait out the limit.
          cache = { reply: timedOutReply, at: Date.now() };
          resolve(cache);
        }, timeoutMs);
      });
      return Promise.race([probing, timedOut]).finally(() => clearTimeout(timer));
    }

    return async () => {
      if (cache && Date.now() - cache.at < refreshMs) return cache;
      return refresh();
    };
  }

  const healthRoute = cachedReply(
    deps.lastCrawl ?? (() => readLastCrawl(deps.sql)),
    (last) => ({ database: "ok", lastCrawl: last }),
    limits.healthRefreshMs,
    limits.healthTimeoutMs,
  );
  /** The answer without a secret: whether the database answered, nothing about the corpus. */
  const publicHealth = (r: Reply): Reply => {
    const body = r.body as { database?: unknown };
    return { ...r, body: { database: body.database } };
  };
  const corpusRoute = cachedReply(deps.corpus ?? (() => readCorpus(deps.sql)), (corpus) => corpus, limits.corpusRefreshMs, limits.corpusTimeoutMs);
  const searchProbeRoute = cachedReply(
    deps.searchProbe ?? createSearchProbe(deps.sql),
    (result): SearchProbeOutcome => ({ status: "ok", ...result }),
    limits.searchProbeRefreshMs,
    limits.searchProbeTimeoutMs,
    {
      failed: { status: 503, body: { status: "failed" } satisfies SearchProbeOutcome },
      timedOut: { status: 503, body: { status: "timeout" } satisfies SearchProbeOutcome },
    },
  );
  /**
   * `{ database, searchProbe }`: the database line from health's cached value, the probe's last
   * outcome with its age. 200 only when the probe answered in time; 503 otherwise.
   */
  async function searchProbeReply(): Promise<Reply> {
    const [health, probed] = await Promise.all([healthRoute(), searchProbeRoute()]);
    const database = (health.reply.body as { database?: unknown }).database;
    const searchProbe = { ...(probed.reply.body as SearchProbeOutcome), ageMs: Date.now() - probed.at };
    return { status: probed.reply.status, body: { database, searchProbe }, errorKind: probed.reply.errorKind ?? health.reply.errorKind };
  }

  async function handle(req: http.IncomingMessage, res: http.ServerResponse): Promise<void> {
    const started = performance.now();
    const path = (req.url ?? "").split("?")[0] ?? "";
    const route = ROUTES.has(path) ? path : "other";
    const method = METHODS.has(req.method ?? "") ? req.method! : "OTHER";
    let kind: string | undefined;
    res.on("close", () => {
      const ms = Math.round(performance.now() - started);
      const status = res.writableFinished ? String(res.statusCode) : "aborted";
      // The container's health check asks every 30 s: logged, its successes fill the last 100 lines
      // in under an hour and push the search timings out (PR 1h). Its failures are logged,
      // and so is a 200 with an error behind it (the search probe answered, the database read didn't).
      if (method === "GET" && route === "/v1/health" && status === "200" && !kind) return;
      deps.log(`${method} ${route} ${status} ${ms}ms${kind ? ` error=${kind}` : ""}`);
    });
    const reply = (r: Reply) => {
      kind = r.errorKind;
      send(res, r);
    };

    if (closing) return reply({ status: 503, body: UNAVAILABLE, headers: { "retry-after": "1" }, close: true });

    if (path === "/v1/health") {
      if (req.method !== "GET") return reply({ status: 405, body: { error: "method_not_allowed" }, headers: { allow: "GET" }, close: true });
      const authorization = req.headers.authorization;
      if (authorization === undefined) return reply(publicHealth((await healthRoute()).reply));
      if (!isHealthAuthorised?.(authorization)) {
        return reply({ status: 401, body: { error: "unauthorized" }, headers: { "www-authenticate": "Bearer" }, close: true });
      }
      // Only after the secret: without it, `?probe=search` is plain health and runs nothing more.
      if (wantsSearchProbe(req.url)) return reply(await searchProbeReply());
      return reply((await healthRoute()).reply);
    }
    if (path === "/v1/corpus") {
      if (req.method !== "GET") return reply({ status: 405, body: { error: "method_not_allowed" }, headers: { allow: "GET" }, close: true });
      if (!isAuthorised(req.headers.authorization)) {
        return reply({ status: 401, body: { error: "unauthorized" }, headers: { "www-authenticate": "Bearer" }, close: true });
      }
      return reply((await corpusRoute()).reply);
    }
    const postRoute = path === "/v1/search" ? searchRoute : path === "/v1/residence" ? residenceRoute : null;
    if (!postRoute) return reply({ status: 404, body: { error: "not_found" }, close: true });
    if (req.method !== "POST") return reply({ status: 405, body: { error: "method_not_allowed" }, headers: { allow: "POST" }, close: true });

    // Before anything that reads the body or touches the database.
    if (!isAuthorised(req.headers.authorization)) {
      return reply({ status: 401, body: { error: "unauthorized" }, headers: { "www-authenticate": "Bearer" }, close: true });
    }
    if (!isJson(req.headers["content-type"])) return reply({ status: 415, body: { error: "unsupported_media_type" }, close: true });
    const declared = req.headers["content-length"];
    if (declared !== undefined && !(Number(declared) <= limits.maxBodyBytes)) {
      return reply({ status: 413, body: { error: "too_large" }, close: true });
    }
    return reply(await inSlot((signal) => postRoute(req, signal), { status: 503, body: UNAVAILABLE, close: true }));
  }

  return {
    server,
    inFlight: () => inFlight,
    async close(graceMs = 10_000) {
      closing = true;
      const closed = new Promise<void>((resolve) => server.close(() => resolve()));
      server.closeIdleConnections();
      const idle = inFlight === 0 ? Promise.resolve() : new Promise<void>((resolve) => (onIdle = resolve));
      let timer: NodeJS.Timeout | undefined;
      const grace = new Promise<void>((resolve) => (timer = setTimeout(resolve, graceMs)));
      await Promise.race([Promise.all([closed, idle]), grace]);
      clearTimeout(timer);
      server.closeAllConnections();
      await closed;
    },
  };
}
