// scripts/crawl-daily.ts, spawned with the command compose.yaml gives the crawler (read from the file,
// PR 1i), against a throwaway database, with every network request fenced or held. PR 11b.
//   - its settings are refused in one line before it connects;
//   - `--once` crawls (the synthetic fixtures) and reports a held lock;
//   - SIGTERM to that command, as `docker compose stop` sends it (tini → node), reaches the script's
//     own handler even when the crawl is busy: it says so, exits 143, and the crawl lock is free.

import { spawn, type ChildProcess } from "node:child_process";
import path from "node:path";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { tryLock } from "../crawl/store";
import { shippedCommand } from "../../service/test-support/shipped-command";
import { BLOCK_LOOP } from "../../service/test-support/stop-in-flight";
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

interface Spawned {
  child: ChildProcess;
  exited: Promise<number | null>;
  output: () => string;
}

/** The container's command, with `--import <preload>` before the script and `args` after it, and exactly `env` (plus PATH). */
function start(preload: string, args: string[], env: Record<string, string>): Spawned {
  // The repo's `tsx` and this Node stand where the image has its own.
  const PATH = [path.resolve("node_modules/.bin"), path.dirname(process.execPath), process.env.PATH ?? ""].join(path.delimiter);
  const childEnv = { PATH, ...env } as unknown as NodeJS.ProcessEnv;
  const command = shippedCommand("crawler");
  const script = command.pop()!;
  const child = spawn(command[0]!, [...command.slice(1), "--import", preload, script, ...args], { cwd: process.cwd(), env: childEnv, stdio: "pipe" });
  let out = "";
  child.stdout?.on("data", (c: Buffer) => (out += c.toString()));
  child.stderr?.on("data", (c: Buffer) => (out += c.toString()));
  const timer = setTimeout(() => child.kill("SIGKILL"), 45_000);
  const exited = new Promise<number | null>((resolve) =>
    child.on("exit", (code) => {
      clearTimeout(timer);
      resolve(code);
    }),
  );
  return { child, exited, output: () => out };
}

async function run(args: string[], env: Record<string, string>): Promise<{ code: number | null; out: string }> {
  const s = start(FENCE, args, env);
  const code = await s.exited;
  return { code, out: s.output() };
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

describe("stopping the crawl", () => {
  it("SIGTERM to the container's command while the crawl is busy: it says it is stopping, exits 143, and the lock is free", async () => {
    // A key, so the crawl embeds; the held fetch keeps it inside its first embed call, lock held.
    const s = start(HANG, ["--once", "--fixtures", FIXTURES], {
      DATABASE_URL: db.url,
      CRAWL_DAILY_MAX_TOKENS: "1000000",
      VOYAGE_TOKEN_CEILING: "1000000",
      VOYAGE_API_KEY: "not-a-real-key",
      NODE_OPTIONS: `--import=${BLOCK_LOOP}`,
      TEST_BLOCK_LOOP_MS: "1000",
    });
    try {
      await waitFor("the crawl to hold the lock and wait on its embed call", async () =>
        s.output().includes("FENCE") && (await db.sql`select 1 from crawl_runs where status = 'running'`).length === 1 ? true : null,
      ).catch((err: Error) => {
        throw new Error(`${err.message}; the child printed:\n${s.output()}`);
      });
      const refused = await tryLock(db.sql);
      expect(refused).toBeNull();

      // Busy for a second, so a wrapper that kills a slow child (the `tsx` command, about 60 ms after
      // the signal) fails here every time, not only on a loaded machine (issues #47, #60).
      process.kill(Number(/TEST: script pid (\d+)/.exec(s.output())![1]), "SIGUSR2");
      await waitFor("the crawl to be busy", async () => (s.output().includes("TEST: blocked") ? true : null));
      s.child.kill("SIGTERM");
      const code = await s.exited;
      expect(s.output()).toMatch(/SIGTERM: stopping now/);
      expect(code).toBe(143);

      const unlock = await waitFor("the lock to be free", () => tryLock(db.sql), 10_000);
      await unlock();
    } finally {
      if (s.child.exitCode === null && s.child.signalCode === null) s.child.kill("SIGKILL");
      await s.exited;
    }
  }, 60_000);
});
