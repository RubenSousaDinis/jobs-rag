// `/v1/health?probe=search` (PR 11e, #159): one real retrieval, timed, behind the health secret.
// Over HTTP against a real Postgres (own database) holding a tiny synthetic corpus. No keys: the
// probe's query vector is a stored chunk embedding, so no Voyage call is possible.

import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createTestDatabase, type TestDatabase } from "../lib/db/test-support/db";
import { startService } from "./main";
import { createSearchService, type ServiceDeps, type ServiceLimits } from "./server";
import { request, testSecret } from "./test-support/http";
import { seedProbeCorpus } from "./test-support/probe-corpus";
import type { SearchProbeResult } from "./search-probe";

let db: TestDatabase;
const secret = testSecret();
const healthSecret = testSecret();

beforeAll(async () => {
  db = await createTestDatabase("be11e_probe");
  await seedProbeCorpus(db.sql);
}, 60_000);

afterAll(async () => {
  await db?.drop();
});

async function serve(opts: { searchProbe?: ServiceDeps["searchProbe"]; limits?: Partial<ServiceLimits> } = {}) {
  const service = createSearchService({
    sql: db.sql,
    embedder: null,
    secret,
    healthSecret,
    log: () => {},
    searchProbe: opts.searchProbe,
    limits: opts.limits,
  });
  await new Promise<void>((r) => service.server.listen(0, "127.0.0.1", r));
  return { service, port: (service.server.address() as { port: number }).port };
}

const probe = (port: number, authorization?: string, path = "/v1/health?probe=search") =>
  request(port, { path, headers: authorization === undefined ? {} : { authorization } });

const counting = (result: SearchProbeResult = { ms: 7, vectorMs: 3, textMs: 4, rows: 9 }, delayMs = 20) => {
  const calls = { n: 0 };
  const fn = async () => {
    calls.n++;
    await new Promise((r) => setTimeout(r, delayMs));
    return result;
  };
  return { calls, fn };
};

describe("the probe runs the real retrieval", () => {
  it("with the health secret: 200, database ok, and the probe's timings and row count from real SQL", async () => {
    const { service, port } = await serve();
    try {
      const res = await probe(port, `Bearer ${healthSecret}`);
      expect(res.status).toBe(200);
      const body = JSON.parse(res.body);
      expect(Object.keys(body).sort()).toEqual(["database", "searchProbe"]);
      expect(body.database).toBe("ok");
      const p = body.searchProbe;
      expect(Object.keys(p).sort()).toEqual(["ageMs", "ms", "rows", "status", "textMs", "vectorMs"]);
      expect(p.status).toBe("ok");
      // 9 chunks, all with a vector: the vector side returns all 9; the text side finds the probe's
      // words in some of them. So more than 9 rows proves both sides ran.
      expect(p.rows).toBeGreaterThan(9);
      for (const k of ["ms", "vectorMs", "textMs"]) expect(p[k], k).toBeGreaterThanOrEqual(0);
      expect(p.ms).toBeGreaterThanOrEqual(Math.max(p.vectorMs, p.textMs));
      expect(p.ageMs).toBeLessThan(50);
      // Never text or hosts.
      expect(res.body).not.toMatch(/synthetic|python|example|127\.0\.0\.1/i);
    } finally {
      await service.close(1_000);
    }
  });

  it("through startService, on the service's own pool: the same answer", async () => {
    const service = await startService(
      { DATABASE_URL: db.url, SEARCH_SERVICE_SECRET: secret, SERVICE_HEALTH_SECRET: healthSecret, SEARCH_SERVICE_PORT: "0" },
      { log: () => {}, prewarm: async () => ({ loaded: [], skipped: [], budgetPages: 0, toast: null }) },
    );
    try {
      const res = await probe(service.port, `Bearer ${healthSecret}`);
      expect(res.status).toBe(200);
      expect(JSON.parse(res.body).searchProbe).toMatchObject({ status: "ok" });
    } finally {
      await service.stop();
    }
  });
});

describe("secret rules: the public answer and 401 are health's, unchanged", () => {
  it("without a secret: exactly {database}, and the probe never runs", async () => {
    const p = counting();
    const { service, port } = await serve({ searchProbe: p.fn });
    try {
      const res = await probe(port);
      expect(res.status).toBe(200);
      expect(res.body).toBe('{"database":"ok"}');
      expect(p.calls.n).toBe(0);
    } finally {
      await service.close(1_000);
    }
  });

  it("a wrong secret, the search secret, a malformed header: 401, and the probe never runs", async () => {
    const p = counting();
    const { service, port } = await serve({ searchProbe: p.fn });
    try {
      for (const auth of [`Bearer ${testSecret()}`, `Bearer ${secret}`, healthSecret, ""]) {
        const res = await probe(port, auth);
        expect(res.status, auth.slice(0, 6)).toBe(401);
        expect(res.body).toBe('{"error":"unauthorized"}');
      }
      expect(p.calls.n).toBe(0);
    } finally {
      await service.close(1_000);
    }
  });

  it("plain /v1/health with the secret (no probe, or another probe value) never runs it", async () => {
    const p = counting();
    const { service, port } = await serve({ searchProbe: p.fn });
    try {
      for (const path of ["/v1/health", "/v1/health?probe=other", "/v1/health?x=search"]) {
        const res = await probe(port, `Bearer ${healthSecret}`, path);
        expect(res.status, path).toBe(200);
        expect(JSON.parse(res.body), path).not.toHaveProperty("searchProbe");
      }
      expect(p.calls.n).toBe(0);
    } finally {
      await service.close(1_000);
    }
  });
});

describe("bounded", () => {
  it("a flood makes one probe; a request inside the window gets the last result with its age", async () => {
    const p = counting();
    const { service, port } = await serve({ searchProbe: p.fn });
    try {
      const flood = await Promise.all(Array.from({ length: 30 }, () => probe(port, `Bearer ${healthSecret}`)));
      expect(flood.map((r) => r.status)).toEqual(new Array(30).fill(200));
      expect(p.calls.n).toBe(1);
      await new Promise((r) => setTimeout(r, 60));
      const later = JSON.parse((await probe(port, `Bearer ${healthSecret}`)).body).searchProbe;
      expect(p.calls.n).toBe(1);
      expect(later).toMatchObject({ status: "ok", ms: 7, vectorMs: 3, textMs: 4, rows: 9 });
      expect(later.ageMs).toBeGreaterThanOrEqual(50);
    } finally {
      await service.close(1_000);
    }
  });

  it("after the window, the next request probes again", async () => {
    const p = counting();
    const { service, port } = await serve({ searchProbe: p.fn, limits: { searchProbeRefreshMs: 50 } });
    try {
      await probe(port, `Bearer ${healthSecret}`);
      await new Promise((r) => setTimeout(r, 80));
      await probe(port, `Bearer ${healthSecret}`);
      expect(p.calls.n).toBe(2);
    } finally {
      await service.close(1_000);
    }
  });

  it("a probe slower than its limit answers 503 timeout, not a hang, and takes no search slot", async () => {
    const p = counting(undefined, 400);
    const { service, port } = await serve({ searchProbe: p.fn, limits: { searchProbeTimeoutMs: 100 } });
    try {
      const started = performance.now();
      const pending = probe(port, `Bearer ${healthSecret}`);
      await new Promise((r) => setTimeout(r, 30));
      expect(service.inFlight()).toBe(0);
      const res = await pending;
      expect(performance.now() - started).toBeLessThan(350);
      expect(res.status).toBe(503);
      const body = JSON.parse(res.body);
      expect(body).toEqual({ database: "ok", searchProbe: { status: "timeout", ageMs: expect.any(Number) } });
      expect(body.searchProbe.ageMs).toBeLessThan(50);
      // Inside the window, the timeout is the last result: no second probe while the first still runs.
      expect(JSON.parse((await probe(port, `Bearer ${healthSecret}`)).body).searchProbe.status).toBe("timeout");
      expect(p.calls.n).toBe(1);
    } finally {
      await service.close(1_000);
    }
  });

  it("a probe that throws answers 503 failed, never the error's message", async () => {
    const { service, port } = await serve({
      searchProbe: async () => {
        throw Object.assign(new Error("MARKER-11e relation does not exist"), { code: "42P01" });
      },
    });
    try {
      const res = await probe(port, `Bearer ${healthSecret}`);
      expect(res.status).toBe(503);
      expect(JSON.parse(res.body)).toEqual({ database: "ok", searchProbe: { status: "failed", ageMs: expect.any(Number) } });
      expect(res.body).not.toContain("MARKER");
    } finally {
      await service.close(1_000);
    }
  });
});
