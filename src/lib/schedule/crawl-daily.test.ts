// scripts/crawl-daily.ts, spawned with the command compose.yaml gives the crawler (read from the file,
// PR 1i), against a throwaway database, with every network request fenced or held. PR 11b.
//   - its settings are refused in one line before it connects;
//   - `--once` crawls (the synthetic fixtures) and reports a held lock;
//   - SIGTERM to that command, as `docker compose stop` sends it (tini → node), reaches the script's
//     own handler even when the crawl is busy: it says so, exits 143, and the crawl lock is free.

import path from "node:path";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { tryLock } from "../crawl/store";
import { spawnShipped, type ShippedProcess } from "../../service/test-support/shipped-process";
import { createTestDatabase, type TestDatabase } from "../db/test-support/db";

const FIXTURES = path.resolve("fixtures/synthetic");
const FENCE = `./${path.join("src", "lib", "rag", "test-support", "fetch-fence.ts")}`;
const HANG = `./${path.join("src", "lib", "rag", "test-support", "fetch-hang.ts")}`;

let db: TestDatabase;

beforeAll(async () => {
  db = await createTestDatabase("be11b_daily");
}, 60_000);

afterAll(async () => {
  await db?.drop();
});

beforeEach(async () => {
  await db.reset();
});

/** The crawler's shipped command with one preload, killed if it runs for 45 s. */
function start(preload: string, args: string[], env: Record<string, string>): ShippedProcess {
  const s = spawnShipped("crawler", { env, args, imports: [preload] });
  const timer = setTimeout(() => void s.cleanUp(), 45_000);
  void s.exited.then(() => clearTimeout(timer));
  return s;
}

async function run(args: string[], env: Record<string, string>): Promise<{ code: number | null; out: string }> {
  const s = start(FENCE, args, env);
  const code = await s.exited;
  await s.cleanUp();
  return { code, out: s.out() };
}

const nowhere = () => {
  const u = new URL(db.url);
  u.pathname = "/jobsrag_test_be11b_never_created";
  return u.toString();
};

async function waitFor<T>(what: string, probe: () => Promise<T | null>, timeoutMs = 20_000): Promise<T> {
  const until = Date.now() + timeoutMs;
  for (;;) {
    const value = await probe();
    if (value !== null) return value;
    if (Date.now() > until) throw new Error(`timed out waiting for ${what}`);
    await new Promise((r) => setTimeout(r, 100));
  }
}

describe("settings, refused before connecting", () => {
  it("without CRAWL_DAILY_MAX_TOKENS: one line, exit 1", async () => {
    const r = await run(["--once"], { DATABASE_URL: nowhere() });
    expect(r.code).toBe(1);
    expect(r.out.trim()).toMatch(/^CRAWL_DAILY_MAX_TOKENS is not set: [^\n]+$/);
    expect(r.out).not.toContain("does not exist");
  }, 40_000);

  it("with a Voyage key but no VOYAGE_TOKEN_CEILING: one line, exit 1, no call", async () => {
    const r = await run(["--once"], { DATABASE_URL: nowhere(), CRAWL_DAILY_MAX_TOKENS: "1000", VOYAGE_API_KEY: "not-a-real-key" });
    expect(r.code).toBe(1);
    expect(r.out.trim()).toMatch(/^VOYAGE_TOKEN_CEILING is not set: [^\n]+$/);
    expect(r.out).not.toContain("FENCE");
  }, 40_000);
});

describe("--once", () => {
  it("crawls the fixtures without a key and writes a crawl row", async () => {
    const r = await run(["--once", "--fixtures", FIXTURES], { DATABASE_URL: db.url, CRAWL_DAILY_MAX_TOKENS: "1000" });
    expect(r.code, r.out).toBe(0);
    expect(r.out).toMatch(/Z run 1: ok$/m);
    expect(r.out).not.toContain("FENCE");
    const rows = await db.sql<{ kind: string; status: string }[]>`select kind, status from crawl_runs`;
    expect(rows).toEqual([{ kind: "crawl", status: "ok" }]);
  }, 40_000);

  it("says so and exits 1 while another run holds the lock, writing no row", async () => {
    const unlock = await tryLock(db.sql);
    try {
      const r = await run(["--once", "--fixtures", FIXTURES], { DATABASE_URL: db.url, CRAWL_DAILY_MAX_TOKENS: "1000" });
      expect(r.code).toBe(1);
      expect(r.out).toMatch(/could not crawl: another crawl or `pnpm embed` holds the lock/);
      expect(await db.sql`select 1 from crawl_runs`).toHaveLength(0);
    } finally {
      await unlock?.();
    }
  }, 40_000);
});

describe("the schedule, after a crawl was killed (PR 11h)", () => {
  it("SIGKILL mid-crawl, then a new start: it crawls again at once, and the first row is marked interrupted", async () => {
    const env = { DATABASE_URL: db.url, CRAWL_DAILY_MAX_TOKENS: "1000000" };
    // Held inside its first embed call: mid-crawl, lock held, row `running`.
    const first = start(HANG, ["--fixtures", FIXTURES], { ...env, VOYAGE_TOKEN_CEILING: "1000000", VOYAGE_API_KEY: "not-a-real-key" });
    try {
      await waitFor("the first crawl to be mid-way", async () =>
        first.out().includes("FENCE") && (await db.sql`select 1 from crawl_runs where status = 'running'`).length === 1 ? true : null,
      );
    } finally {
      await first.cleanUp(); // SIGKILL
    }
    await waitFor("Postgres to end the dead session", async () => {
      const unlock = await tryLock(db.sql);
      await unlock?.();
      return unlock;
    });

    const second = start(FENCE, ["--fixtures", FIXTURES], env);
    try {
      await waitFor("the schedule to wait for 03:17", async () => (second.out().includes("next crawl at") ? true : null));
      expect(second.out()).toContain("the last crawl (started 0.0 h ago) was interrupted: crawling now");
      expect(second.out()).not.toContain("FENCE");
      const rows = await db.sql`select status, error from crawl_runs order by id`;
      expect(rows).toEqual([
        { status: "failed", error: "interrupted: the process ended before the run finished" },
        { status: "ok", error: null },
      ]);
    } finally {
      await second.cleanUp();
    }
  }, 60_000);
});

describe("stopping the crawl", () => {
  it("SIGTERM to the container's command while the crawl is busy: it says it is stopping, exits 143, and the lock is free", async () => {
    // A key, so the crawl embeds; the held fetch keeps it inside its first embed call, lock held.
    const s = start(HANG, ["--once", "--fixtures", FIXTURES], {
      DATABASE_URL: db.url,
      CRAWL_DAILY_MAX_TOKENS: "1000000",
      VOYAGE_TOKEN_CEILING: "1000000",
      VOYAGE_API_KEY: "not-a-real-key",
    });
    try {
      await waitFor("the crawl to hold the lock and wait on its embed call", async () =>
        s.out().includes("FENCE") && (await db.sql`select 1 from crawl_runs where status = 'running'`).length === 1 ? true : null,
      ).catch((err: Error) => {
        throw new Error(`${err.message}; the child printed:\n${s.out()}`);
      });
      const refused = await tryLock(db.sql);
      expect(refused).toBeNull();

      // Blocked when the signal is sent and for a second after, so a wrapper that kills a slow child
      // (the `tsx` command, about 60 ms after the signal) fails here on an idle machine too
      // (issues #47, #60).
      await s.block();
      await s.sigtermWhileBlocked();
      const code = await s.exited;
      expect(s.out()).toMatch(/SIGTERM: stopping now/);
      expect(code).toBe(143);

      const unlock = await waitFor("the lock to be free", () => tryLock(db.sql), 10_000);
      await unlock();
    } finally {
      await s.cleanUp();
    }
  }, 60_000);
});
