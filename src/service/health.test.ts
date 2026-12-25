// `/v1/health` after PR 11b: a public answer that says only whether the database answered, and the
// crawl details for the alarm behind their own secret. Plus what "the last crawl" means (crawl rows
// only) and the home page's `lastCrawlAt`. A real Postgres (own database), no keys.

import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { createTestDatabase, type TestDatabase } from "../lib/db/test-support/db";
import { finishRun, startRun, tryLock } from "../lib/crawl/store";
import { readCorpus } from "../lib/rag/corpus";
import { startService } from "./main";
import { createSearchService, readLastCrawl, type LastCrawl } from "./server";
import { request, testSecret } from "./test-support/http";

let db: TestDatabase;
const secret = testSecret();
const healthSecret = testSecret();

beforeAll(async () => {
  db = await createTestDatabase("be11b_health");
}, 60_000);

afterAll(async () => {
  await db?.drop();
});

beforeEach(async () => {
  await db.reset();
});

async function serve(opts: { healthSecret?: string | null; lastCrawl?: () => Promise<LastCrawl | null> } = {}) {
  const service = createSearchService({
    sql: db.sql,
    embedder: null,
    secret,
    healthSecret: opts.healthSecret === undefined ? healthSecret : opts.healthSecret,
    log: () => {},
    lastCrawl: opts.lastCrawl,
  });
  await new Promise<void>((r) => service.server.listen(0, "127.0.0.1", r));
  return { service, port: (service.server.address() as { port: number }).port };
}

const health = (port: number, authorization?: string) =>
  request(port, { path: "/v1/health", headers: authorization === undefined ? {} : { authorization } });

/** A run row, as the code since PR 11a writes it (or with kind null, as before it). */
async function run(r: { kind: "crawl" | "embed" | null; status: string; hoursAgo: number; tenants?: number; ceiling?: boolean; finished?: boolean }) {
  const at = new Date(Date.now() - r.hoursAgo * 3_600_000);
  await db.sql`
    insert into crawl_runs (kind, status, started_at, finished_at, tenants, ceiling_reached)
    values (${r.kind}, ${r.status}, ${at.toISOString()}, ${r.finished === false ? null : at.toISOString()}, ${r.tenants ?? (r.kind === "embed" ? 0 : 3)}, ${r.ceiling ?? false})`;
}

describe("the two answers", () => {
  it("without a secret: exactly {database}, even when the details secret is configured", async () => {
    await run({ kind: "crawl", status: "ok", hoursAgo: 2 });
    const { service, port } = await serve();
    try {
      const res = await health(port);
      expect(res.status).toBe(200);
      expect(res.body).toBe('{"database":"ok"}');
    } finally {
      await service.close(1_000);
    }
  });

  it("with the health secret: the last crawl's status, age and ceiling flag, and nothing else", async () => {
    await run({ kind: "crawl", status: "ok", hoursAgo: 2, ceiling: true });
    const { service, port } = await serve();
    try {
      const res = await health(port, `Bearer ${healthSecret}`);
      expect(res.status).toBe(200);
      expect(JSON.parse(res.body)).toEqual({ database: "ok", lastCrawl: { status: "ok", ageHours: 2, ceilingReached: true, sinceOkHours: 2 } });
    } finally {
      await service.close(1_000);
    }
  });

  it("401 for a wrong secret, for the search secret, and for a malformed header", async () => {
    const { service, port } = await serve();
    try {
      for (const auth of [`Bearer ${testSecret()}`, `Bearer ${secret}`, healthSecret, `Basic ${healthSecret}`, ""]) {
        const res = await health(port, auth);
        expect(res.status, auth.slice(0, 6)).toBe(401);
        expect(res.body).toBe('{"error":"unauthorized"}');
      }
    } finally {
      await service.close(1_000);
    }
  });

  it("with no health secret configured, details are never served: any Authorization is 401", async () => {
    const { service, port } = await serve({ healthSecret: null });
    try {
      expect((await health(port, `Bearer ${healthSecret}`)).status).toBe(401);
      expect((await health(port, `Bearer ${secret}`)).status).toBe(401);
      expect((await health(port)).body).toBe('{"database":"ok"}');
    } finally {
      await service.close(1_000);
    }
  });

  it("a mixed flood (with the secret, without, wrong) makes one database query", async () => {
    let calls = 0;
    const { service, port } = await serve({
      lastCrawl: async () => {
        calls++;
        await new Promise((r) => setTimeout(r, 50));
        return readLastCrawl(db.sql);
      },
    });
    try {
      const flood = [
        ...Array.from({ length: 20 }, () => health(port, `Bearer ${healthSecret}`)),
        ...Array.from({ length: 20 }, () => health(port)),
        ...Array.from({ length: 10 }, () => health(port, `Bearer ${testSecret()}`)),
      ];
      const statuses = (await Promise.all(flood)).map((r) => r.status);
      expect(statuses.filter((s) => s === 200)).toHaveLength(40);
      expect(statuses.filter((s) => s === 401)).toHaveLength(10);
      expect(calls).toBe(1);
    } finally {
      await service.close(1_000);
    }
  });

  it("a database that doesn't answer is 503 {database: unreachable} with or without the secret", async () => {
    const { service, port } = await serve({
      lastCrawl: async () => {
        throw Object.assign(new Error("MARKER-11b refused"), { code: "ECONNREFUSED" });
      },
    });
    try {
      for (const auth of [undefined, `Bearer ${healthSecret}`]) {
        const res = await health(port, auth);
        expect(res.status).toBe(503);
        expect(res.body).toBe('{"database":"unreachable"}');
      }
    } finally {
      await service.close(1_000);
    }
  });
});

describe("readLastCrawl: crawl rows only", () => {
  it("is null with no crawl, even when embed runs exist", async () => {
    await run({ kind: "embed", status: "ok", hoursAgo: 1 });
    expect(await readLastCrawl(db.sql)).toBeNull();
  });

  it("skips a newer embed run (aborted by its budget, or a week-long running one)", async () => {
    await run({ kind: "crawl", status: "ok", hoursAgo: 5 });
    await run({ kind: "embed", status: "aborted", hoursAgo: 1 });
    await run({ kind: "embed", status: "running", hoursAgo: 0.5, finished: false });
    expect(await readLastCrawl(db.sql)).toEqual({ status: "ok", ageHours: 5, ceilingReached: false, sinceOkHours: 5 });
  });

  it("reads rows from before PR 11a by the old rule: tenants = 0 is an embed run", async () => {
    await run({ kind: null, status: "failed", hoursAgo: 4, tenants: 3 });
    await run({ kind: null, status: "aborted", hoursAgo: 2, tenants: 0 });
    expect(await readLastCrawl(db.sql)).toMatchObject({ status: "failed", ageHours: 4 });
  });

  it("a crawl still running, its process holding the lock, is aged from its start", async () => {
    const unlock = await tryLock(db.sql);
    try {
      await run({ kind: "crawl", status: "running", hoursAgo: 40, finished: false });
      expect(await readLastCrawl(db.sql)).toMatchObject({ status: "running", ageHours: 40 });
    } finally {
      await unlock?.();
    }
  });

  it("a `running` crawl whose process is gone is `failed`, however young; the row is not changed (PR 11h)", async () => {
    await run({ kind: "crawl", status: "running", hoursAgo: 0.5, finished: false });
    expect(await readLastCrawl(db.sql)).toMatchObject({ status: "failed", ageHours: 0.5 });
    expect(await db.sql`select status from crawl_runs`).toEqual([{ status: "running" }]);
  });

  it("another advisory lock is not the crawl's", async () => {
    const conn = await db.sql.reserve();
    try {
      await conn`select pg_advisory_lock(1), pg_advisory_lock(0, 1785684595)`; // the second: the crawl's number as a two-part key
      await run({ kind: "crawl", status: "running", hoursAgo: 0.5, finished: false });
      expect(await readLastCrawl(db.sql)).toMatchObject({ status: "failed" });
    } finally {
      await conn`select pg_advisory_unlock_all()`;
      conn.release();
    }
  });

  const counters = { tenants: 3, ok: 3, notModified: 0, failed: 0, jobsAdded: 0, jobsUpdated: 0, jobsDeleted: 0, chunksEmbedded: 0, embedTokens: 0 };
  /** `db.sql`, with `between` run once, right after the first query has answered. */
  const interleaved = (between: () => Promise<void>) => {
    let queries = 0;
    const sql = new Proxy(db.sql, {
      apply: (target, _self, args: unknown[]) => {
        const query = Reflect.apply(target as unknown as (...a: unknown[]) => unknown, undefined, args);
        // sql(...) as a helper is not a query; only tagged templates are.
        if (!Array.isArray(args[0]) || !("raw" in (args[0] as object))) return query;
        return queries++ === 0 ? (query as Promise<unknown>).then(async (rows) => (await between(), rows)) : query;
      },
    });
    return { sql, count: () => queries };
  };

  it("a run that ended while its lock was being looked up is reported as it ended, not `failed`", async () => {
    // The first look saw `running` (its snapshot) and no lock (read a moment later): what a run
    // finishing in between shows. Here the row really is without a lock for that look.
    const id = await startRun(db.sql, "crawl");
    const f = interleaved(() => finishRun(db.sql, id, "ok", counters, null));
    expect(await readLastCrawl(f.sql)).toMatchObject({ status: "ok" });
    expect(f.count()).toBe(2);
  });

  it("a crawl that starts right after a dead one was seen is `running`, not `failed`", async () => {
    await startRun(db.sql, "crawl");
    let unlock: Awaited<ReturnType<typeof tryLock>> = null;
    const f = interleaved(async () => {
      unlock = await tryLock(db.sql);
      await startRun(db.sql, "crawl");
    });
    try {
      expect(await readLastCrawl(f.sql)).toMatchObject({ status: "running" });
    } finally {
      await (unlock as (() => Promise<void>) | null)?.();
    }
  });

  it("asks once unless the row looks dead", async () => {
    await run({ kind: "crawl", status: "ok", hoursAgo: 5 });
    const f = interleaved(async () => {});
    await readLastCrawl(f.sql);
    expect(f.count()).toBe(1);
  });

  it("an ok crawl of a few boards, by hand, neither covers a failed one nor resets sinceOkHours (PR 11h)", async () => {
    await db.sql`insert into companies (slug, name, status, source) select 'board-' || i, 'Board', 'live', 'seed' from generate_series(1, 10) i`;
    await run({ kind: "crawl", status: "ok", hoursAgo: 40, tenants: 10 });
    await run({ kind: "crawl", status: "failed", hoursAgo: 6, tenants: 0 });
    await run({ kind: "crawl", status: "ok", hoursAgo: 1, tenants: 4 });
    expect(await readLastCrawl(db.sql)).toMatchObject({ status: "failed", ageHours: 6, sinceOkHours: 40 });
    await run({ kind: "crawl", status: "ok", hoursAgo: 0.5, tenants: 5 });
    expect(await readLastCrawl(db.sql)).toMatchObject({ status: "ok", ageHours: 0.5, sinceOkHours: 0.5 });
  });

  it("sinceOkHours: since a crawl last ended ok, under any later rows; since the first one started if none did (PR 11h)", async () => {
    await run({ kind: "crawl", status: "failed", hoursAgo: 90 });
    await run({ kind: "crawl", status: "running", hoursAgo: 70, finished: false });
    expect(await readLastCrawl(db.sql)).toMatchObject({ sinceOkHours: 90 });
    await run({ kind: "crawl", status: "ok", hoursAgo: 50 });
    await run({ kind: "embed", status: "ok", hoursAgo: 10 });
    await run({ kind: "crawl", status: "aborted", hoursAgo: 1 });
    expect(await readLastCrawl(db.sql)).toMatchObject({ status: "aborted", ageHours: 1, sinceOkHours: 50 });
  });
});

it("the home page's lastCrawlAt counts ok crawl rows only, not an ok embed run", async () => {
  await run({ kind: "crawl", status: "ok", hoursAgo: 10 });
  await run({ kind: "embed", status: "ok", hoursAgo: 1 });
  await run({ kind: null, status: "ok", hoursAgo: 0.5, tenants: 0 });
  const corpus = await readCorpus(db.sql);
  const hours = (Date.now() - Date.parse(corpus.lastCrawlAt!)) / 3_600_000;
  expect(hours).toBeGreaterThan(9.9);
  expect(hours).toBeLessThan(10.1);
});

describe("startService and SERVICE_HEALTH_SECRET", () => {
  const env = (extra: Record<string, string>) => ({ DATABASE_URL: db.url, SEARCH_SERVICE_SECRET: secret, SEARCH_SERVICE_PORT: "0", ...extra });

  it("refuses a short one, or the search secret, naming the variable and never the value", async () => {
    await expect(startService(env({ SERVICE_HEALTH_SECRET: "short" }), { log: () => {} })).rejects.toThrow(
      /^SERVICE_HEALTH_SECRET is shorter than 32 characters$/,
    );
    const same = startService(env({ SERVICE_HEALTH_SECRET: secret }), { log: () => {} });
    await expect(same).rejects.toThrow(/^SERVICE_HEALTH_SECRET must differ from SEARCH_SERVICE_SECRET$/);
    await same.catch((err: Error) => expect(err.message).not.toContain(secret));
  });

  it("serves the details for it once started", async () => {
    await run({ kind: "crawl", status: "ok", hoursAgo: 1 });
    const service = await startService(env({ SERVICE_HEALTH_SECRET: healthSecret }), { log: () => {} });
    try {
      const res = await health(service.port, `Bearer ${healthSecret}`);
      expect(JSON.parse(res.body)).toMatchObject({ database: "ok", lastCrawl: { status: "ok" } });
    } finally {
      await service.stop();
    }
  });
});
