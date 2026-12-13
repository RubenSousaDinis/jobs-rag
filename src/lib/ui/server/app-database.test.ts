// Which database each app-side store opens. PR 1b; spec §14.
//
// On Vercel the app holds APP_DATABASE_URL (the managed app database) and never the corpus
// database's URL. These tests fail if any store the app writes (rate_limits, llm_usage, the parse
// cache) is opened from DATABASE_URL while APP_DATABASE_URL is set, and if a page's corpus read
// opens a database at all in remote mode.
//
// `connect` is replaced by a recorder, so nothing here reaches a database: each test sees the URL
// every pool was built from. Modules are re-imported per test because each pool is a per-instance
// singleton.

import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { beforeEach, describe, expect, it, vi } from "vitest";

const opened: string[] = [];

vi.mock("../../db/client", () => ({
  connect: (url: string) => {
    opened.push(url);
    // Any query on this pool fails: the tests look only at which URL was used.
    const sql = Object.assign(
      () => Promise.reject(Object.assign(new Error("recorder: no database"), { code: "ECONNREFUSED" })),
      { begin: () => Promise.reject(Object.assign(new Error("recorder: no database"), { code: "ECONNREFUSED" })), end: async () => {} },
    );
    return { sql, db: {}, close: async () => {} };
  },
}));

const APP = "postgres://app-user:app-pass@app-db.invalid:5432/app";
const CORPUS = "postgres://corpus-user:corpus-pass@corpus-db.invalid:5432/corpus";
const SECRET = "s".repeat(40);

/** Vercel's environment: the app database, the service, no corpus URL. */
const VERCEL = {
  NODE_ENV: "production",
  APP_DATABASE_URL: APP,
  SEARCH_SERVICE_URL: "https://service.invalid",
  SEARCH_SERVICE_SECRET: SECRET,
  IP_HASH_SECRET: "i".repeat(40),
} as const;

/** A misconfigured deploy that also holds the corpus URL: the app side must still ignore it. */
const BOTH = { ...VERCEL, DATABASE_URL: CORPUS } as const;

beforeEach(() => {
  opened.length = 0;
  vi.resetModules();
});

const quiet = () => {};

describe("app-side stores open APP_DATABASE_URL, never DATABASE_URL", () => {
  it.each([
    ["Vercel (DATABASE_URL unset)", VERCEL],
    ["DATABASE_URL also set", BOTH],
  ])("the search limit's pool (rate_limits) and the parse cache's pool: %s", async (_name, env) => {
    const { appSql, checkLimit } = await import("./search-limit");
    appSql(env);
    // The default path the pages use: no `sql` handed in.
    await checkLimit({ env, onError: quiet }, "search", "203.0.113.7");
    expect(opened.length).toBeGreaterThan(0);
    expect(new Set(opened)).toEqual(new Set([APP]));
  });

  it.each([
    ["Vercel (DATABASE_URL unset)", VERCEL],
    ["DATABASE_URL also set", BOTH],
  ])("the match's pool (rate_limits, llm_usage), the route's wiring and the page's availability read: %s", async (_name, env) => {
    const { matchSql } = await import("./match-db");
    const { productionMatchDeps } = await import("./match-route");
    const { matchAvailability } = await import("./match-availability");
    matchSql(env);
    productionMatchDeps(env, () => {}).sql();
    await matchAvailability({ env, onError: quiet }, "203.0.113.7");
    expect(opened.length).toBeGreaterThan(0);
    expect(new Set(opened)).toEqual(new Set([APP]));
  });

  it("the sentence reader's default wiring puts the parse cache on the app database", async () => {
    const { readSentence } = await import("./read-sentence");
    const client = { messages: { create: () => Promise.reject(new Error("not called")) } };
    await readSentence({ q: "remote data engineer", filters: {} } as never, false, {
      env: BOTH,
      ip: "203.0.113.7",
      now: new Date(),
      testState: null,
      client: () => client as never,
      limit: async () => ({ ok: false, reason: "unavailable", cause: "database" }) as never,
    }).catch(() => null);
    expect(opened).toContain(APP);
    expect(opened).not.toContain(CORPUS);
  });

  it("one-box deploy (APP_DATABASE_URL unset): the app side uses DATABASE_URL", async () => {
    const env = { NODE_ENV: "production", DATABASE_URL: CORPUS };
    const { appSql } = await import("./search-limit");
    const { matchSql } = await import("./match-db");
    appSql(env);
    matchSql(env);
    expect(opened).toEqual([CORPUS, CORPUS]);
  });

  it("neither URL in production: the limiter fails closed without trying localhost", async () => {
    const env = { NODE_ENV: "production", IP_HASH_SECRET: "i".repeat(40) };
    const { checkLimit } = await import("./search-limit");
    const result = await checkLimit({ env, onError: quiet }, "search", "203.0.113.7");
    expect(result).toEqual({ ok: false, reason: "unavailable", cause: "database" });
    expect(opened).toEqual([]);
  });
});

describe("the app without the corpus database (remote mode)", () => {
  it("the home page's corpus read and a search go over HTTP and open no database", async () => {
    const { createSearchClient } = await import("../../search/client");
    const urls: string[] = [];
    const fetchFn = (async (url: URL | string) => {
      urls.push(new URL(String(url)).pathname);
      return new Response("{}", { status: 503 });
    }) as unknown as typeof fetch;
    const client = createSearchClient(VERCEL, { fetch: fetchFn, onError: quiet });
    expect(client.mode).toBe("remote");
    await client.corpus();
    await client.search({ query: "data engineer" });
    expect(urls).toEqual(["/v1/corpus", "/v1/search"]);
    expect(opened).toEqual([]);
  });

  it("SEARCH_SERVICE_URL forgotten in production: the log line names a configuration mistake, and no database is tried", async () => {
    const { createSearchClient } = await import("../../search/client");
    const lines: string[] = [];
    const spy = vi.spyOn(console, "error").mockImplementation((...args: unknown[]) => void lines.push(args.join(" ")));
    try {
      const env = { NODE_ENV: "production", APP_DATABASE_URL: APP };
      const client = createSearchClient(env);
      expect(client.mode).toBe("in-process");
      expect(await client.search({ query: "data engineer" })).toEqual({ ok: false, reason: "unavailable", cause: "database" });
    } finally {
      spy.mockRestore();
    }
    expect(lines).toEqual(["search unavailable (in-process): DatabaseConfigError"]);
    expect(opened).toEqual([]);
  });

  it("POST /api/match with no model client answers 'not set up' without opening any database", async () => {
    const { handleMatchPost, productionMatchDeps } = await import("./match-route");
    const res = await handleMatchPost(
      new Request("http://app.invalid/api/match", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ cv: "x".repeat(400) }) }),
      { ...productionMatchDeps(VERCEL, () => {}), onError: quiet },
    );
    const line = JSON.parse((await res.text()).trim());
    expect(line).toMatchObject({ type: "outcome", outcome: { status: "refused", refusal: { reason: "unavailable", cause: "config" } } });
    expect(opened).toEqual([]);
  });
});

/** Every non-test .ts/.tsx file under `dir`. */
function sources(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const full = path.join(dir, name);
    if (statSync(full).isDirectory()) return sources(full);
    return /\.tsx?$/.test(name) && !/\.test\.tsx?$/.test(name) ? [full] : [];
  });
}

describe("no app-side file resolves the corpus URL", () => {
  // The app side: pages, routes, the UI's server helpers, the LLM steps and the limits. The search
  // client (src/lib/search/client.ts) is the one app module allowed DATABASE_URL: its in-process
  // mode is the corpus itself, used only when SEARCH_SERVICE_URL is unset.
  const roots = ["src/app", "src/lib/ui", "src/lib/llm", "src/lib/limits"].map((r) => path.resolve(r));

  it("none of them imports resolveDatabaseUrl or reads process.env.DATABASE_URL", () => {
    const offenders = roots
      .flatMap(sources)
      .filter((file) => /\bresolveDatabaseUrl\b|env\.DATABASE_URL\b|env\[["']DATABASE_URL["']\]/.test(readFileSync(file, "utf8")))
      .map((file) => path.relative(process.cwd(), file));
    expect(offenders).toEqual([]);
  });
});
