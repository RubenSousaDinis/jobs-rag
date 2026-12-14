// `/v1/health` after PR 11b: a public answer that says only whether the database answered, and the
// crawl details for the alarm behind their own secret. Plus what "the last crawl" means (crawl rows
// only) and the home page's `lastCrawlAt`. A real Postgres (own database), no keys.

import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { createTestDatabase, type TestDatabase } from "../lib/db/test-support/db";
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
      expect(JSON.parse(res.body)).toEqual({ database: "ok", lastCrawl: { status: "ok", ageHours: 2, ceilingReached: true } });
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
    expect(await readLastCrawl(db.sql)).toEqual({ status: "ok", ageHours: 5, ceilingReached: false });
  });

  it("reads rows from before PR 11a by the old rule: tenants = 0 is an embed run", async () => {
    await run({ kind: null, status: "failed", hoursAgo: 4, tenants: 3 });
    await run({ kind: null, status: "aborted", hoursAgo: 2, tenants: 0 });
    expect(await readLastCrawl(db.sql)).toMatchObject({ status: "failed", ageHours: 4 });
  });

  it("a crawl still running is aged from its start", async () => {
    await run({ kind: "crawl", status: "running", hoursAgo: 40, finished: false });
    expect(await readLastCrawl(db.sql)).toMatchObject({ status: "running", ageHours: 40 });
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
