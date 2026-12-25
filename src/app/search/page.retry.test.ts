// One automatic retry of a search the service didn't answer, through the page's own server path and
// a real Postgres: what the visitor's limit is charged, what the model is asked, what is logged, and
// who gets a retry at all. PR 7j, issue #104.
//
// `load()` drops every module first, so each render is a server instance that has never seen the
// one before: whatever the retry relies on has to be in the database, not in memory.

import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { createTestDatabase, type TestDatabase } from "@/lib/db/test-support/db";
import { PARSE_MODEL } from "@/lib/llm/parse/request";
import type { SearchClient, SearchOutcome } from "@/lib/search/client";
import type { SearchRun } from "@/lib/ui/server/run-search";
import type { ReadRun } from "@/lib/ui/server/read-sentence";
import { makeResult } from "@/test/search-fixtures";

const IP = "203.0.113.9";
const Q = "remote backend engineer";

const down = (detail: string): SearchOutcome => ({ ok: false, reason: "unavailable", cause: "search_service", detail }) as SearchOutcome;
const TIMEOUT = down("timeout");
const OK: SearchOutcome = { ok: true, result: makeResult() };

const world = vi.hoisted(() => ({
  ip: "",
  model: null as null | (() => Promise<unknown>),
  modelCalls: 0,
  outcomes: [] as unknown[],
  modes: [] as (string | undefined)[],
}));

vi.mock("next/headers", () => ({ headers: async () => new Headers({ "x-real-ip": world.ip }) }));
vi.mock("@/lib/llm/parse/client-from-env", () => ({
  parseClientFromEnv: () =>
    world.model && {
      messages: {
        create: () => {
          world.modelCalls++;
          return world.model!();
        },
      },
    },
}));
vi.mock("@/lib/ui/server/client", () => ({
  sharedSearchClient: (): SearchClient => ({
    mode: "remote",
    search: async (input) => {
      world.modes.push(input.mode);
      return (world.outcomes.shift() ?? OK) as SearchOutcome;
    },
    corpus: async () => ({ ok: false, reason: "unavailable", cause: "database" }),
  }),
}));

const reads = async () => ({
  model: PARSE_MODEL,
  usage: { input_tokens: 1_500, output_tokens: 200 },
  stop_reason: "end_turn",
  content: [
    {
      type: "text",
      text: JSON.stringify({
        semantic_query: "backend engineer",
        keywords: [],
        filters: { workplace: ["remote"], countries: [], regions: [], salary_min: null, seniority: [], function: [], employment_type: [], posted_within_days: null, companies: [] },
        not_filterable: [],
      }),
    },
  ],
});

let tdb: TestDatabase;
let log: ReturnType<typeof vi.spyOn>;

async function load(params: Record<string, string> = { q: Q }): Promise<{ run: SearchRun; reading: ReadRun | null }> {
  vi.resetModules();
  const { default: SearchPage } = await import("./page");
  const { appSql } = await import("@/lib/ui/server/search-limit");
  const screen = await SearchPage({ searchParams: Promise.resolve(params) });
  await appSql(process.env).end();
  const props = screen.props as { run: SearchRun; reading: { run: ReadRun | null } };
  return { run: props.run, reading: props.reading.run };
}

/** Slots of the search limit, per address and site-wide. */
async function slots(): Promise<number[]> {
  const rows = await tdb.sql<{ count: number }[]>`select count from rate_limits where key like 'search:%' order by key`;
  return rows.map((r) => r.count);
}
const retryLines = () => log.mock.calls.map((c: unknown[]) => String(c[0])).filter((l: string) => l.startsWith("search retry"));
const offered = (run: SearchRun) => run.kind === "unavailable" && run.retry !== undefined;

beforeAll(async () => {
  tdb = await createTestDatabase("pageretry");
  vi.stubEnv("APP_DATABASE_URL", tdb.url);
  vi.stubEnv("DATABASE_URL", tdb.url);
  vi.stubEnv("IP_HASH_SECRET", "test-only-secret-0123456789abcdef0123456789");
});
afterAll(async () => {
  vi.unstubAllEnvs();
  await tdb?.drop();
});
beforeEach(async () => {
  await tdb.sql`truncate rate_limits, llm_usage, query_cache restart identity`;
  Object.assign(world, { ip: IP, model: reads, modelCalls: 0, outcomes: [], modes: [] });
  log = vi.spyOn(console, "log").mockImplementation(() => {});
});

describe("a search the service didn't answer, then the page's retry", () => {
  it("saves the search: one slot, one reading of the sentence, search by meaning, one line logged", async () => {
    world.outcomes = [TIMEOUT, OK];
    const first = await load();
    expect(offered(first.run)).toBe(true);
    expect(first.reading?.result).toMatchObject({ ok: true, source: "model" });

    const second = await load();
    expect(second.run).toMatchObject({ kind: "result", refusal: null });
    // Another instance, so this cache is query_cache in Postgres.
    expect(second.reading?.result).toMatchObject({ ok: true, source: "cache" });
    expect(world.modelCalls).toBe(1);
    expect(world.modes).toEqual(["hybrid", "hybrid"]);
    expect(await slots()).toEqual([1, 1]);
    expect(retryLines()).toHaveLength(1);
    expect(retryLines()[0]).toMatch(/^search retry: saved \d+ ms$/);
  });

  it("fails again: no other retry is offered, and the line says so without the query or the address", async () => {
    world.outcomes = [TIMEOUT, TIMEOUT];
    await load();
    expect((await load()).run).toEqual({ kind: "unavailable" });
    expect(await slots()).toEqual([1, 1]);
    expect(retryLines()).toHaveLength(1);
    expect(retryLines()[0]).toMatch(/^search retry: failed again \d+ ms$/);
  });

  it("a load after that is a new search: a slot of its own, and no retry within the minute, so nothing can loop", async () => {
    world.outcomes = [TIMEOUT, TIMEOUT, TIMEOUT, TIMEOUT];
    await load();
    await load();
    expect(offered((await load()).run)).toBe(false);
    expect(await slots()).toEqual([2, 2]);
    expect(offered((await load()).run)).toBe(false);
    expect(await slots()).toEqual([3, 3]);
    expect(retryLines()).toHaveLength(1);
  });

  it("a minute later the same search may be retried again", async () => {
    world.outcomes = [TIMEOUT, TIMEOUT, TIMEOUT];
    await load();
    await load();
    await tdb.sql`update rate_limits set window_start = window_start - interval '61 seconds' where key like 'search_retry:%'`;
    expect(offered((await load()).run)).toBe(true);
  });

  it("a script repeating one search gets at most one free search for each slot it pays", async () => {
    world.outcomes = Array.from({ length: 12 }, () => TIMEOUT);
    for (let i = 0; i < 12; i++) await load();
    // Inside one minute only the first failure earned a retry: 12 searches, 11 slots.
    expect(await slots()).toEqual([11, 11]);
  });

  it("the retry is for this search and this address only", async () => {
    world.outcomes = [TIMEOUT];
    await load();
    await load({ q: "data engineer" });
    expect(await slots()).toEqual([2, 2]);
    world.ip = "198.51.100.4";
    await load();
    expect((await slots()).sort()).toEqual([1, 2, 3]);
    expect(retryLines()).toHaveLength(0);
  });

  it("nothing in the address earns one: a made-up retry parameter pays like any search", async () => {
    await load({ q: Q, retry: "1" });
    await load({ q: Q, retry: "1" });
    expect(await slots()).toEqual([2, 2]);
  });

  it("the database holds no query and no address for it", async () => {
    world.outcomes = [TIMEOUT];
    await load();
    const [row] = await tdb.sql<{ key: string }[]>`select key from rate_limits where key like 'search_retry:%'`;
    expect(row!.key).toMatch(/^search_retry:[0-9a-f]{64}$/);
  });
});

describe("who gets a retry", () => {
  it.each(["timeout", "network", "server_error"])("%s: the service didn't answer the search, so yes", async (detail) => {
    world.outcomes = [down(detail)];
    expect(offered((await load()).run)).toBe(true);
  });

  it.each(["unauthorized", "unexpected_status", "bad_response"])("%s: asking again can't change it, so no", async (detail) => {
    world.outcomes = [down(detail)];
    expect((await load()).run).toEqual({ kind: "unavailable" });
  });

  it("an invalid search: no", async () => {
    world.outcomes = [{ ok: false, reason: "invalid_input", issues: [] }];
    expect((await load()).run).toEqual({ kind: "invalid", reason: "rejected" });
    expect(await slots()).toEqual([1, 1]);
  });

  it("a visitor past the search limit: no", async () => {
    await load();
    await tdb.sql`update rate_limits set count = 120 where key like 'search:3600s:%'`;
    world.outcomes = [TIMEOUT];
    expect((await load()).run).toEqual({ kind: "unavailable" });
  });

  it("a sentence the model didn't read (a budget refusal, or a failed call): no, a retry would ask it again", async () => {
    world.model = async () => {
      throw new Error("529");
    };
    world.outcomes = [TIMEOUT];
    const first = await load();
    expect(first.reading?.result.ok).toBe(false);
    expect(first.run).toEqual({ kind: "unavailable" });
    expect(world.modelCalls).toBe(1);
  });

  it("filters set by hand, so no sentence to read: yes", async () => {
    world.outcomes = [TIMEOUT, OK];
    expect(offered((await load({ q: Q, f: "wp:remote" })).run)).toBe(true);
    expect((await load({ q: Q, f: "wp:remote" })).run.kind).toBe("result");
    expect(world.modelCalls).toBe(0);
    expect(await slots()).toEqual([1, 1]);
  });
});
