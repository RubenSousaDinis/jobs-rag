// The search service against a real server on a random port and a test database holding the
// synthetic fixture corpus. PR 5b. No keys: no VOYAGE_API_KEY in the service's environment, so
// Voyage is never called; text mode is real, hybrid degrades to text.
//
// Each bound the brief lists has a test here that fails if the bound is removed: auth, auth before
// the body, body size, Content-Type, time limit (and the SQL stopping with it), requests in flight,
// header and idle timeouts, error bodies that echo nothing, logs that hold no query.

import postgres from "postgres";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createTestDatabase, type TestDatabase } from "../lib/db/test-support/db";
import { searchResultSchema } from "../lib/rag/search-schema";
import { loadFixtureCorpus } from "../lib/rag/test-support/corpus";
import { APPLICATION_NAME, startService, type RunningService } from "./main";
import { createSearchService, DEFAULT_LIMITS, readLastCrawl, type ServiceLimits } from "./server";
import { postSearch, rawConnection, request, sleep, testSecret, within } from "./test-support/http";

let db: TestDatabase;
const secret = testSecret();
const running: RunningService[] = [];

beforeAll(async () => {
  db = await createTestDatabase("service");
  await loadFixtureCorpus(db.sql);
}, 120_000);

afterAll(async () => {
  await Promise.all(running.map((s) => s.stop()));
  await db?.drop();
});

/** Starts the real service (startService, as `pnpm service` does) on a random port. */
async function start(
  limits: Partial<ServiceLimits> = {},
  applicationName = APPLICATION_NAME,
): Promise<{ service: RunningService; port: number; logs: string[] }> {
  const logs: string[] = [];
  const service = await startService(
    { DATABASE_URL: db.url, SEARCH_SERVICE_SECRET: secret, SEARCH_SERVICE_PORT: "0" },
    { log: (l) => logs.push(l), limits, applicationName },
  );
  running.push(service);
  return { service, port: service.port, logs };
}

/** Holds an ACCESS EXCLUSIVE lock on `jobs` until released: every search's count query waits on it. */
function lockJobs() {
  let release!: () => void;
  const released = new Promise<void>((r) => (release = r));
  let locked!: () => void;
  const ready = new Promise<void>((r) => (locked = r));
  const done = db.sql.begin(async (tx) => {
    await tx`lock table jobs in access exclusive mode`;
    locked();
    await released;
  });
  return { ready, release: async () => (release(), await done) };
}

/** Queries of the service's own connections in this database, by state. */
async function serviceQueries(name = APPLICATION_NAME): Promise<{ state: string; wait: string | null }[]> {
  return db.sql<{ state: string; wait: string | null }[]>`
    select state, wait_event_type as wait from pg_stat_activity
    where application_name = ${name} and datname = current_database() and state <> 'idle'`;
}

async function until(cond: () => Promise<boolean>, ms: number, what: string): Promise<void> {
  const t0 = Date.now();
  while (!(await cond())) {
    if (Date.now() - t0 > ms) throw new Error(`${what}: not within ${ms} ms`);
    await sleep(25);
  }
}

describe("routes", () => {
  let port: number;
  beforeAll(async () => ({ port } = await start()));

  it("GET /v1/health needs no secret and says only: database reachable, last crawl's status and age", async () => {
    const res = await request(port, { path: "/v1/health" });
    expect(res.status).toBe(200);
    const body = JSON.parse(res.body) as { database: string; lastCrawl: { status: string; ageHours: number } };
    expect(Object.keys(body).sort()).toEqual(["database", "lastCrawl"]);
    expect(body.database).toBe("ok");
    expect(Object.keys(body.lastCrawl).sort()).toEqual(["ageHours", "status"]);
    expect(body.lastCrawl.status).toBe("ok");
    expect(body.lastCrawl.ageHours).toBeGreaterThanOrEqual(0);
    expect(body.lastCrawl.ageHours).toBeLessThan(1);
    // No version or host detail in the headers either.
    expect(res.headers["server"]).toBeUndefined();
    expect(res.headers["x-powered-by"]).toBeUndefined();
  });

  it("anything else is 404, with nothing echoed", async () => {
    for (const path of ["/", "/v1", "/v1/search/", "/v1/searchx", "/v1/health/x", "/V1/SEARCH", "/v1/search%00"]) {
      const res = await request(port, { path });
      expect(res.status, path).toBe(404);
      expect(res.body).toBe('{"error":"not_found"}');
    }
  });

  it("a wrong method is 405 with Allow", async () => {
    const get = await request(port, { path: "/v1/search", headers: { authorization: `Bearer ${secret}` } });
    expect(get.status).toBe(405);
    expect(get.headers.allow).toBe("POST");
    const post = await request(port, { method: "POST", path: "/v1/health" });
    expect(post.status).toBe(405);
    expect(post.headers.allow).toBe("GET");
  });

  it("a query string doesn't change the route", async () => {
    expect((await request(port, { path: "/v1/health?x=1" })).status).toBe(200);
  });
});

describe("auth", () => {
  let port: number;
  beforeAll(async () => ({ port } = await start()));
  const body = { query: "OCaml", mode: "text" };

  it.each([
    ["no header", {}],
    ["wrong scheme", { authorization: `Basic ${secret}` }],
    ["no scheme", { authorization: secret }],
    ["empty bearer", { authorization: "Bearer " }],
    ["wrong secret", { authorization: `Bearer ${testSecret()}` }],
    ["a prefix of the secret", { authorization: `Bearer ${secret.slice(0, 32)}` }],
    ["all but the last character", { authorization: `Bearer ${secret.slice(0, -1)}` }],
    ["the secret plus one character", { authorization: `Bearer ${secret}0` }],
    ["the last character changed", { authorization: `Bearer ${secret.slice(0, -1)}${secret.endsWith("a") ? "b" : "a"}` }],
    ["two spaces", { authorization: `Bearer  ${secret}` }],
    ["the secret twice", { authorization: `Bearer ${secret} ${secret}` }],
  ])("%s → 401 with no detail", async (_label, headers: Record<string, string>) => {
    const res = await postSearch(port, body, null, headers);
    expect(res.status).toBe(401);
    expect(res.body).toBe('{"error":"unauthorized"}');
    expect(res.headers["www-authenticate"]).toBe("Bearer");
  });

  it("the right secret → 200; the scheme is case-insensitive", async () => {
    expect((await postSearch(port, body, secret)).status).toBe(200);
    expect((await postSearch(port, body, null, { authorization: `bearer ${secret}` })).status).toBe(200);
  });

  it("is checked before the body is read: a 401 arrives while the declared body is still unsent", async () => {
    const conn = await rawConnection(port);
    conn.socket.write(
      "POST /v1/search HTTP/1.1\r\nHost: x\r\nContent-Type: application/json\r\n" +
        `Authorization: Bearer ${testSecret()}\r\nContent-Length: 1000\r\n\r\n`,
    );
    expect(await within(conn.firstLine, 2_000, "401")).toBe("HTTP/1.1 401 Unauthorized");
    // And the server hangs up rather than wait for (and read) the 1,000 bytes.
    await within(conn.closed, 2_000, "close after 401");
  });
});

describe("bounds", () => {
  let port: number;
  beforeAll(async () => ({ port } = await start()));

  it("Content-Type must be JSON: none or text/plain → 415; with a charset → accepted", async () => {
    const body = JSON.stringify({ query: "OCaml", mode: "text" });
    const auth = { authorization: `Bearer ${secret}` };
    expect((await request(port, { method: "POST", path: "/v1/search", headers: auth, body })).status).toBe(415);
    expect((await request(port, { method: "POST", path: "/v1/search", headers: { ...auth, "content-type": "text/plain" }, body })).status).toBe(415);
    expect((await request(port, { method: "POST", path: "/v1/search", headers: { ...auth, "content-type": "application/jsonx" }, body })).status).toBe(415);
    const ok = await request(port, { method: "POST", path: "/v1/search", headers: { ...auth, "content-type": "application/json; charset=utf-8" }, body });
    expect(ok.status).toBe(200);
  });

  /** A valid request padded with spaces to exactly `size` bytes. */
  const padded = (size: number) => {
    const base = JSON.stringify({ query: "OCaml", mode: "text" });
    return base + " ".repeat(size - Buffer.byteLength(base));
  };

  it("a body of exactly 16 KB is accepted; one byte more is 413", async () => {
    expect(DEFAULT_LIMITS.maxBodyBytes).toBe(16 * 1024);
    expect((await postSearch(port, padded(16 * 1024), secret)).status).toBe(200);
    const res = await postSearch(port, padded(16 * 1024 + 1), secret);
    expect(res.status).toBe(413);
    expect(res.body).toBe('{"error":"too_large"}');
  });

  it("a declared length over the limit is refused before any body is sent", async () => {
    const conn = await rawConnection(port);
    conn.socket.write(
      "POST /v1/search HTTP/1.1\r\nHost: x\r\nContent-Type: application/json\r\n" +
        `Authorization: Bearer ${secret}\r\nContent-Length: 10000000\r\n\r\n`,
    );
    expect(await within(conn.firstLine, 2_000, "413")).toBe("HTTP/1.1 413 Payload Too Large");
    await within(conn.closed, 2_000, "close after 413");
  });

  it("a chunked body that grows past the limit: 413, and the server stops reading and hangs up", async () => {
    const conn = await rawConnection(port);
    conn.socket.write(
      "POST /v1/search HTTP/1.1\r\nHost: x\r\nContent-Type: application/json\r\n" +
        `Authorization: Bearer ${secret}\r\nTransfer-Encoding: chunked\r\n\r\n`,
    );
    const chunk = "x".repeat(8 * 1024);
    for (let i = 0; i < 3; i++) conn.socket.write(`${(chunk.length).toString(16)}\r\n${chunk}\r\n`);
    // The body is never finished: a server that kept reading would wait for the rest forever.
    expect(await within(conn.firstLine, 2_000, "413")).toBe("HTTP/1.1 413 Payload Too Large");
    await within(conn.closed, 2_000, "close after 413");
  });
});

describe("answers", () => {
  let port: number;
  let logs: string[];
  beforeAll(async () => ({ port, logs } = await start()));

  it("a search answers PR 5's SearchResult, validated by its schema", async () => {
    const res = await postSearch(port, { query: "OCaml", mode: "text" }, secret);
    expect(res.status).toBe(200);
    const result = searchResultSchema.parse(JSON.parse(res.body));
    expect(result.jobs.length).toBeGreaterThan(0);
    expect(result.mode).toEqual({ requested: "text", used: "text", degraded: null });
  });

  it("without VOYAGE_API_KEY, hybrid degrades to text and says so", async () => {
    const res = await postSearch(port, { query: "OCaml" }, secret);
    const result = searchResultSchema.parse(JSON.parse(res.body));
    expect(result.mode.used).toBe("text");
    expect(result.mode.degraded?.reason).toBe("no-embedder");
  });

  it("invalid JSON → 400 with a fixed message, never the parser's (which quotes the body)", async () => {
    const res = await postSearch(port, '{"query": MARKER-json-7f3a', secret);
    expect(res.status).toBe(400);
    expect(res.body).not.toContain("MARKER");
    expect(JSON.parse(res.body)).toEqual({ error: "invalid_request", issues: [{ path: [], message: "the body is not valid JSON" }] });
  });

  it("a wrong shape → 400 with paths and messages, and not the input", async () => {
    const res = await postSearch(port, { query: 42, mode: "MARKER-mode-7f3a", filters: { salaryMinEur: "MARKER-salary-7f3a" } }, secret);
    expect(res.status).toBe(400);
    expect(res.body).not.toContain("MARKER");
    const body = JSON.parse(res.body) as { error: string; issues: { path: unknown[]; message: string }[] };
    expect(body.error).toBe("invalid_request");
    expect(body.issues.map((i) => i.path)).toEqual(expect.arrayContaining([["query"], ["mode"], ["filters", "salaryMinEur"]]));
    for (const issue of body.issues) expect(Object.keys(issue).sort()).toEqual(["message", "path"]);
  });

  it("an empty query → 400", async () => {
    const res = await postSearch(port, { query: "  \u0000 " }, secret);
    expect(res.status).toBe(400);
    expect(JSON.parse(res.body)).toEqual({ error: "invalid_request", issues: [{ path: ["query"], message: "empty after normalising" }] });
  });

  it("logs one line per request (method, route, status, ms) and never the query, body, secret or IP", async () => {
    logs.length = 0;
    const marker = "MARKER-log-c41d";
    await postSearch(port, { query: `${marker} engineer`, mode: "text" }, secret);
    await postSearch(port, { query: 42, mode: marker }, secret);
    await postSearch(port, `{${marker}`, secret);
    await postSearch(port, { query: marker }, null, { authorization: `Bearer ${marker}` });
    await request(port, { path: `/v1/health?q=${marker}` });
    await request(port, { path: `/${marker}` });
    await sleep(50); // the line is written on the response's close event
    expect(logs).toHaveLength(6);
    for (const line of logs) {
      expect(line).toMatch(/^(GET|POST) (\/v1\/search|\/v1\/health|other) \d{3} \d+ms$/);
      expect(line).not.toContain(marker);
      expect(line).not.toContain(secret);
      expect(line).not.toContain("127.0.0.1");
    }
    expect(logs.map((l) => l.split(" ").slice(0, 3).join(" "))).toEqual([
      "POST /v1/search 200",
      "POST /v1/search 400",
      "POST /v1/search 400",
      "POST /v1/search 401",
      "GET /v1/health 200",
      "GET other 404",
    ]);
  });
});

describe("a database error", () => {
  it("→ 503 {error: unavailable} with no message, stack or SQL; health says unreachable; the process lives on", async () => {
    const dead = postgres("postgres://x:y@127.0.0.1:1/none", { connect_timeout: 1, max: 2, onnotice: () => {} });
    const logs: string[] = [];
    const service = createSearchService({ sql: dead, embedder: null, secret, log: (l) => logs.push(l) });
    await new Promise<void>((r) => service.server.listen(0, "127.0.0.1", r));
    const port = (service.server.address() as { port: number }).port;
    try {
      for (let i = 0; i < 3; i++) {
        const res = await postSearch(port, { query: "MARKER-db-91ab engineer", mode: "text" }, secret);
        expect(res.status).toBe(503);
        expect(res.body).toBe('{"error":"unavailable"}');
      }
      const health = await request(port, { path: "/v1/health" });
      expect(health.status).toBe(503);
      expect(health.body).toBe('{"database":"unreachable"}');
      await sleep(50);
      // The kind of error, for whoever reads the logs; not its message.
      expect(logs[0]).toMatch(/^POST \/v1\/search 503 \d+ms error=[A-Za-z0-9_]+$/);
      for (const line of logs) expect(line).not.toContain("MARKER");
    } finally {
      await service.close(1_000);
      await dead.end({ timeout: 1 });
    }
  });
});

describe("the time limit", () => {
  it("answers 503 at the deadline, and Postgres stops the SQL (statement_timeout) while the lock is still held", async () => {
    const { port } = await start({ requestTimeoutMs: 500 });
    const lock = lockJobs();
    await lock.ready;
    try {
      const t0 = Date.now();
      const res = await postSearch(port, { query: "OCaml", mode: "text" }, secret);
      const ms = Date.now() - t0;
      expect(res.status).toBe(503);
      expect(res.body).toBe('{"error":"unavailable"}');
      expect(ms).toBeGreaterThanOrEqual(450);
      expect(ms).toBeLessThan(2_000);
      // Without the statement timeout the count query would wait on the lock for as long as it's
      // held. With it, nothing of the service's is still running a moment later.
      await until(async () => (await serviceQueries()).length === 0, 2_000, "service queries stopped");
    } finally {
      await lock.release();
    }
  });
});

describe("the time limit, for work that isn't SQL", () => {
  async function listen(service: ReturnType<typeof createSearchService>) {
    await new Promise<void>((r) => service.server.listen(0, "127.0.0.1", r));
    return (service.server.address() as { port: number }).port;
  }

  it("a slow embedder: 503 at the deadline; the slot is held until search() has really stopped", async () => {
    let embedderDone!: () => void;
    const settled = new Promise<void>((r) => (embedderDone = r));
    const embedder = async () => {
      await sleep(1_000);
      embedderDone();
      return { embedding: Array.from({ length: 512 }, () => 0.01), tokens: 1 };
    };
    const service = createSearchService({ sql: db.sql, embedder, secret, log: () => {}, limits: { requestTimeoutMs: 300 } });
    const port = await listen(service);
    try {
      const t0 = Date.now();
      const res = await postSearch(port, { query: "OCaml", noCache: true }, secret);
      expect(res.status).toBe(503);
      expect(res.body).toBe('{"error":"unavailable"}');
      expect(Date.now() - t0).toBeLessThan(900);
      // The caller has its answer, but search() is still waiting on the embedder: the slot counts it.
      expect(service.inFlight()).toBe(1);
      await settled;
      // Then search() sees the aborted signal and stops before its next stage.
      await until(async () => service.inFlight() === 0, 2_000, "slot released");
    } finally {
      await service.close(1_000);
    }
  });

  it("a body that stops arriving: 503 at the deadline", async () => {
    const service = createSearchService({ sql: db.sql, embedder: null, secret, log: () => {}, limits: { requestTimeoutMs: 300 } });
    const port = await listen(service);
    try {
      const conn = await rawConnection(port);
      conn.socket.write(
        "POST /v1/search HTTP/1.1\r\nHost: x\r\nContent-Type: application/json\r\n" +
          `Authorization: Bearer ${secret}\r\nContent-Length: 100\r\n\r\n{"query":`,
      );
      expect(await within(conn.firstLine, 1_500, "503")).toBe("HTTP/1.1 503 Service Unavailable");
      await within(conn.closed, 2_000, "close after 503");
      expect(service.inFlight()).toBe(0);
    } finally {
      await service.close(1_000);
    }
  });
});

describe("health costs nothing per request (review round 1)", () => {
  type Probe = () => Promise<{ status: string; ageHours: number } | null>;
  async function serve(lastCrawl: Probe, limits: Partial<ServiceLimits> = {}) {
    const service = createSearchService({ sql: db.sql, embedder: null, secret, log: () => {}, lastCrawl, limits });
    await new Promise<void>((r) => service.server.listen(0, "127.0.0.1", r));
    return { service, port: (service.server.address() as { port: number }).port };
  }
  const health = (port: number) => request(port, { path: "/v1/health" });

  it("a burst of 50 health requests makes one database query", async () => {
    let calls = 0;
    // The real query, counted.
    const { service, port } = await serve(async () => {
      calls++;
      await sleep(50);
      return readLastCrawl(db.sql);
    });
    try {
      const replies = await Promise.all(Array.from({ length: 50 }, () => health(port)));
      expect(replies.map((r) => r.status)).toEqual(Array(50).fill(200));
      expect(JSON.parse(replies[49]!.body)).toMatchObject({ database: "ok", lastCrawl: { status: "ok" } });
      expect(calls).toBe(1);
      // And the next 50, within the interval, none.
      await Promise.all(Array.from({ length: 50 }, () => health(port)));
      expect(calls).toBe(1);
    } finally {
      await service.close(1_000);
    }
  });

  it("an authorised search answers 200 while health is slow and flooded, even with the cap at 1", async () => {
    let release!: () => void;
    const held = new Promise<void>((r) => (release = r));
    const { service, port } = await serve(
      async () => {
        await held;
        return null;
      },
      { maxInFlight: 1, healthTimeoutMs: 5_000 },
    );
    try {
      const flood = Array.from({ length: 50 }, () => health(port));
      await sleep(50);
      const res = await postSearch(port, { query: "OCaml", mode: "text" }, secret);
      expect(res.status).toBe(200);
      expect(service.inFlight()).toBe(0);
      release();
      expect(new Set((await Promise.all(flood)).map((r) => r.status))).toEqual(new Set([200]));
    } finally {
      release();
      await service.close(1_000);
    }
  });

  it("a probe slower than its time limit answers 503 unreachable, and starts no second probe meanwhile", async () => {
    let calls = 0;
    let release!: () => void;
    const held = new Promise<void>((r) => (release = r));
    const { service, port } = await serve(
      async () => {
        calls++;
        await held;
        return null;
      },
      { healthTimeoutMs: 100, healthRefreshMs: 50 },
    );
    try {
      const t0 = Date.now();
      const res = await health(port);
      expect(Date.now() - t0).toBeLessThan(1_000);
      expect(res.status).toBe(503);
      expect(res.body).toBe('{"database":"unreachable"}');
      await sleep(100); // past the refresh interval, with the first probe still running
      expect((await health(port)).status).toBe(503);
      expect(calls).toBe(1);
      release();
      await sleep(20);
      // The late answer is kept.
      expect((await health(port)).status).toBe(200);
    } finally {
      release();
      await service.close(1_000);
    }
  });

  it("a stale value is refreshed after the interval", async () => {
    let calls = 0;
    const { service, port } = await serve(
      async () => {
        calls++;
        return { status: "ok", ageHours: calls };
      },
      { healthRefreshMs: 150 },
    );
    try {
      expect(JSON.parse((await health(port)).body).lastCrawl.ageHours).toBe(1);
      expect(JSON.parse((await health(port)).body).lastCrawl.ageHours).toBe(1);
      await sleep(200);
      expect(JSON.parse((await health(port)).body).lastCrawl.ageHours).toBe(2);
      expect(calls).toBe(2);
    } finally {
      await service.close(1_000);
    }
  });

  it("a failed refresh answers 503 database: unreachable, with nothing else", async () => {
    const { service, port } = await serve(async () => {
      throw Object.assign(new Error("MARKER-health-0b2 connection refused"), { code: "ECONNREFUSED" });
    });
    try {
      const res = await health(port);
      expect(res.status).toBe(503);
      expect(res.body).toBe('{"database":"unreachable"}');
    } finally {
      await service.close(1_000);
    }
  });
});

describe("requests in flight", () => {
  it("past the cap → 503 with Retry-After; the slots free up when the searches finish", async () => {
    const { port } = await start({ maxInFlight: 2, requestTimeoutMs: 5_000 });
    const lock = lockJobs();
    await lock.ready;
    let first: Promise<{ status: number }>[] = [];
    try {
      first = [postSearch(port, { query: "OCaml", mode: "text" }, secret), postSearch(port, { query: "Zig", mode: "text" }, secret)];
      // Both are inside search(), waiting on the lock.
      await until(async () => (await serviceQueries()).filter((q) => q.wait === "Lock").length >= 2, 3_000, "two searches waiting");
      const third = await postSearch(port, { query: "COBOL", mode: "text" }, secret);
      expect(third.status).toBe(503);
      expect(third.headers["retry-after"]).toBe("1");
      expect(third.body).toBe('{"error":"unavailable"}');
      // Health takes no search slot: it still answers while the cap is full.
      expect((await request(port, { path: "/v1/health" })).status).toBe(200);
    } finally {
      await lock.release();
    }
    expect((await Promise.all(first)).map((r) => r.status)).toEqual([200, 200]);
    expect((await postSearch(port, { query: "COBOL", mode: "text" }, secret)).status).toBe(200);
  });
});

describe("slow clients", () => {
  it("headers that never finish: Node answers 408 and closes after the headers timeout", async () => {
    const { port } = await start({ headersTimeoutMs: 300, receiveTimeoutMs: 600, connectionsCheckingIntervalMs: 50 });
    const conn = await rawConnection(port);
    conn.socket.write("POST /v1/search HTTP/1.1\r\nHost: x\r\n");
    const ms = await within(conn.closed, 3_000, "close of a slow-headers socket");
    expect(ms).toBeLessThan(2_000);
  });

  it("an idle kept-alive connection is closed after the keep-alive timeout", async () => {
    const { port } = await start({ keepAliveTimeoutMs: 300 });
    const conn = await rawConnection(port);
    conn.socket.write("GET /v1/health HTTP/1.1\r\nHost: x\r\nConnection: keep-alive\r\n\r\n");
    expect(await within(conn.firstLine, 2_000, "health")).toBe("HTTP/1.1 200 OK");
    const ms = await within(conn.closed, 3_000, "close of an idle socket");
    expect(ms).toBeLessThan(2_000);
  });
});

describe("graceful stop", () => {
  it("stops accepting, lets the request in flight finish, then closes the pool", async () => {
    const name = `${APPLICATION_NAME}-stop`;
    const { service, port } = await start({ requestTimeoutMs: 5_000 }, name);
    const lock = lockJobs();
    await lock.ready;
    const inFlight = postSearch(port, { query: "OCaml", mode: "text" }, secret);
    await until(async () => (await serviceQueries(name)).some((q) => q.wait === "Lock"), 3_000, "search waiting");
    const stopped = service.stop();
    await sleep(100);
    // New connections are refused while the old request still runs.
    await expect(request(port, { path: "/v1/health" })).rejects.toThrow(/ECONNREFUSED/);
    await lock.release();
    expect((await inFlight).status).toBe(200);
    await within(stopped, 5_000, "stop");
    // The pool is closed: none of its connections is left in the database.
    const left = await db.sql`select 1 from pg_stat_activity where application_name = ${name}`;
    expect(left).toHaveLength(0);
  });
});
