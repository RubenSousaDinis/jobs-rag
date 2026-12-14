// What a run needs before it may embed. PR 11a.
// The decision as a pure function, then `pnpm crawl` and `pnpm embed` spawned for real, against a
// throwaway database, with every network request fenced off: the scripts must call the decision
// and refuse before they connect, embed, or write a row.

import { spawn } from "node:child_process";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { runCrawl } from "../crawl/crawl";
import { createFileFetch, fixtureSlugs } from "../crawl/file-fetch";
import { instantClock } from "../crawl/test-support/boards";
import { createTestDatabase, type TestDatabase } from "../db/test-support/db";
import { backfillPlan, crawlEmbedPlan, EmbedConfigError, isConfigError } from "./embed-preflight";
import { CeilingConfigError } from "./token-ceiling";

const KEY = "not-a-real-key";
const CEILING = "1_000_000";

describe("crawlEmbedPlan", () => {
  const flags = (f: Partial<{ noEmbed: boolean; dryRun: boolean; maxTokens: number | null }> = {}) => ({
    noEmbed: false,
    dryRun: false,
    maxTokens: null,
    ...f,
  });

  it("a key and a budget: the ceiling is required", () => {
    expect(() => crawlEmbedPlan({ VOYAGE_API_KEY: KEY }, flags({ maxTokens: 1000 }))).toThrow(CeilingConfigError);
    expect(crawlEmbedPlan({ VOYAGE_API_KEY: KEY, VOYAGE_TOKEN_CEILING: CEILING }, flags({ maxTokens: 1000 }))).toEqual({
      apiKey: KEY,
      tokenCeiling: 1_000_000,
    });
  });

  it("a key and no budget is refused before the ceiling is even looked at", () => {
    expect(() => crawlEmbedPlan({ VOYAGE_API_KEY: KEY }, flags())).toThrow(/give it a budget with --max-tokens/);
  });

  it("no key, --no-embed or --dry-run: no ceiling needed", () => {
    expect(crawlEmbedPlan({}, flags())).toEqual({ apiKey: null, tokenCeiling: null });
    expect(crawlEmbedPlan({ VOYAGE_API_KEY: "  " }, flags({ maxTokens: 1000 }))).toEqual({ apiKey: null, tokenCeiling: null });
    expect(crawlEmbedPlan({ VOYAGE_API_KEY: KEY }, flags({ noEmbed: true }))).toEqual({ apiKey: null, tokenCeiling: null });
    // A dry run keeps the key (it reports what it would embed) but never calls Voyage.
    expect(crawlEmbedPlan({ VOYAGE_API_KEY: KEY }, flags({ dryRun: true }))).toEqual({ apiKey: KEY, tokenCeiling: null });
  });

  it("--max-tokens with --no-embed contradicts itself", () => {
    expect(() => crawlEmbedPlan({}, flags({ noEmbed: true, maxTokens: 5 }))).toThrow(EmbedConfigError);
  });
});

describe("backfillPlan", () => {
  it("needs the key, then the ceiling", () => {
    expect(() => backfillPlan({})).toThrow(/VOYAGE_API_KEY is not set/);
    expect(() => backfillPlan({ VOYAGE_API_KEY: KEY })).toThrow(CeilingConfigError);
    expect(backfillPlan({ VOYAGE_API_KEY: KEY, VOYAGE_TOKEN_CEILING: CEILING })).toEqual({ apiKey: KEY, tokenCeiling: 1_000_000 });
  });

  it("isConfigError recognises both kinds of setting error, nothing else", () => {
    expect(isConfigError(new EmbedConfigError("x"))).toBe(true);
    expect(isConfigError(new CeilingConfigError("x"))).toBe(true);
    expect(isConfigError(new Error("x"))).toBe(false);
  });
});

// ---------------------------------------------------------------------------------------------
// The scripts, spawned
// ---------------------------------------------------------------------------------------------

const FIXTURES = path.resolve("fixtures/synthetic");
const FENCE = path.join("src", "lib", "rag", "test-support", "fetch-fence.ts");

let db: TestDatabase;

beforeAll(async () => {
  db = await createTestDatabase("be11a_preflight");
  // Pending chunks, as the crawl writes them without a key: there is something to embed.
  const summary = await runCrawl(
    { sql: db.sql, fetch: createFileFetch(FIXTURES), clock: instantClock() },
    { slugs: await fixtureSlugs(FIXTURES), minGapMs: 0, termStats: false },
  );
  expect(summary.status).toBe("ok");
}, 60_000);

afterAll(async () => {
  await db?.drop();
});

/** Runs a script with the fence preloaded and exactly `env` (plus PATH). */
function run(script: "crawl" | "embed", args: string[], env: Record<string, string>): Promise<{ code: number | null; out: string }> {
  return new Promise((resolve) => {
    const childEnv = { PATH: process.env.PATH ?? "", ...env } as unknown as NodeJS.ProcessEnv;
    const child = spawn(process.execPath, ["--import", "tsx", "--import", `./${FENCE}`, `scripts/${script}.ts`, ...args], {
      cwd: process.cwd(),
      env: childEnv,
      stdio: "pipe",
    });
    let out = "";
    child.stdout.on("data", (c: Buffer) => (out += c.toString()));
    child.stderr.on("data", (c: Buffer) => (out += c.toString()));
    const timer = setTimeout(() => child.kill("SIGKILL"), 30_000);
    child.on("exit", (code) => {
      clearTimeout(timer);
      resolve({ code, out });
    });
  });
}

const counts = async () => {
  const [row] = await db.sql<{ runs: number; pending: number }[]>`
    select (select count(*)::int from crawl_runs) as runs, (select count(*)::int from chunks where embedding is null) as pending`;
  return row!;
};

/** The refusal: one line, the message, no stack; the fence never touched. */
function expectOneLineRefusal(out: string, message: RegExp): void {
  const lines = out.trim().split("\n");
  expect(lines, out).toHaveLength(1);
  expect(lines[0]).toMatch(message);
  expect(out).not.toMatch(/^\s+at /m);
  expect(out).not.toContain("FENCE");
}

const CEILING_MISSING = /^VOYAGE_TOKEN_CEILING is not set: .*lower bound.*query embeddings and runs on other databases/;

describe("pnpm crawl, spawned", () => {
  it("with a key and --max-tokens but no ceiling: refuses in one line, before connecting", async () => {
    // A database that doesn't exist: a run that got as far as connecting would say so instead.
    const nowhere = new URL(db.url);
    nowhere.pathname = "/jobsrag_test_be11a_never_created";
    const r = await run("crawl", ["--fixtures", FIXTURES, "--max-tokens", "1000"], { DATABASE_URL: nowhere.toString(), VOYAGE_API_KEY: KEY });
    expect(r.code).toBe(1);
    expectOneLineRefusal(r.out, CEILING_MISSING);
  }, 40_000);

  it("with a key and --max-tokens but no ceiling, on a real database: no embed call, no row, nothing written", async () => {
    const before = await counts();
    const r = await run("crawl", ["--fixtures", FIXTURES, "--max-tokens", "1000"], { DATABASE_URL: db.url, VOYAGE_API_KEY: KEY });
    expect(r.code).toBe(1);
    expectOneLineRefusal(r.out, CEILING_MISSING);
    expect(await counts()).toEqual(before);
  }, 40_000);

  it("--no-embed, --dry-run, or no key: runs without a ceiling and makes no call", async () => {
    for (const [args, env] of [
      [["--no-embed"], { VOYAGE_API_KEY: KEY }],
      [["--dry-run"], { VOYAGE_API_KEY: KEY }],
      [[], {}],
    ] as const) {
      const r = await run("crawl", ["--fixtures", FIXTURES, ...args], { DATABASE_URL: db.url, ...env });
      expect(r.code, r.out).toBe(0);
      expect(r.out).toMatch(/^run .*: ok$/m);
      expect(r.out).not.toContain("FENCE");
    }
  }, 90_000);
});

describe("pnpm embed, spawned", () => {
  it("--max-tokens with a key but no ceiling: refuses in one line, no call, no row", async () => {
    const before = await counts();
    expect(before.pending).toBeGreaterThan(0);
    const r = await run("embed", ["--max-tokens", "1000"], { DATABASE_URL: db.url, VOYAGE_API_KEY: KEY });
    expect(r.code).toBe(1);
    expectOneLineRefusal(r.out, CEILING_MISSING);
    expect(await counts()).toEqual(before);
  }, 40_000);

  it("--dry-run needs no ceiling (and no key)", async () => {
    const r = await run("embed", ["--dry-run"], { DATABASE_URL: db.url });
    expect(r.code, r.out).toBe(0);
    expect(r.out).toContain("dry run: nothing sent, nothing written");
    expect(r.out).not.toContain("FENCE");
  }, 40_000);
});
