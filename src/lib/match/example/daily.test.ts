// The daily example's cron handler (PR 10l), end to end against a real Postgres (its own throwaway
// database with the synthetic fixture corpus), the real matchCv and ledger, and a fake Anthropic
// client. No request leaves the machine.

import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { createTestDatabase, type TestDatabase } from "../../db/test-support/db";
import { answerResponse, fakeMatchClient, inProcessSearch, isAnswer, profileResponse, PROFILE, textBlock } from "../../llm/match/test-support";
import type { AnswerRequest } from "../../llm/match/answer-request";
import { fillStandInVectors, loadFixtureCorpus } from "../../rag/test-support/corpus";
import { citedJobs, cronAuth, handleDailyExample, MIN_CITED_JOBS, type DailyExampleDeps } from "./daily";
import { outcomeOf, parseExample } from "./example";
import fallback from "./fallback.json";
import { readNewestExample } from "./store";

const SECRET = "test-cron-secret-0123456789abcdef";
const URL_ = "http://localhost/api/cron/match-example";
const committed = parseExample(fallback)!;

let tdb: TestDatabase;
let nowMs = 0;
const logs: string[] = [];

const get = (auth?: string) => new Request(URL_, { method: "GET", headers: auth === undefined ? {} : { authorization: auth } });
const bearer = () => get(`Bearer ${SECRET}`);

function deps(client: ReturnType<typeof fakeMatchClient>["client"] | null, over: Partial<DailyExampleDeps> = {}): DailyExampleDeps {
  return {
    env: { CRON_SECRET: SECRET },
    sql: () => tdb.sql,
    search: () => inProcessSearch(tdb.sql),
    client: () => client,
    clock: { now: () => nowMs },
    log: (l) => logs.push(l),
    ...over,
  };
}

async function counts() {
  const [r] = await tdb.sql<{ usage: number; limits: number; examples: number }[]>`
    select (select count(*)::int from llm_usage) as usage, (select count(*)::int from rate_limits) as limits,
           (select count(*)::int from match_examples) as examples`;
  return r!;
}

beforeAll(async () => {
  tdb = await createTestDatabase("daily_example", { max: 8 });
  await loadFixtureCorpus(tdb.sql);
  await fillStandInVectors(tdb.sql);
}, 180_000);
afterAll(async () => {
  await tdb?.drop();
});
beforeEach(async () => {
  await tdb.sql`truncate llm_usage, rate_limits, query_cache, match_examples restart identity`;
  nowMs = Date.UTC(2026, 11, 15, 6, 0);
  logs.length = 0;
});

describe("cronAuth: the Authorization header against CRON_SECRET", () => {
  it.each([
    ["the right bearer", `Bearer ${SECRET}`, SECRET, "ok"],
    ["no header", null, SECRET, "denied"],
    ["a wrong secret", "Bearer nope", SECRET, "denied"],
    ["the secret without the scheme", SECRET, SECRET, "denied"],
    ["a prefix of the secret", `Bearer ${SECRET.slice(0, -1)}`, SECRET, "denied"],
    ["the secret plus a byte", `Bearer ${SECRET}x`, SECRET, "denied"],
    ["no secret set", "Bearer undefined", undefined, "unset"],
    ["an empty secret", "Bearer ", "", "unset"],
    ["a blank secret", "Bearer   ", "  ", "unset"],
  ] as const)("%s → %s", (_name, header, secret, expected) => {
    expect(cronAuth(header, secret)).toBe(expected);
  });
});

describe("who may run it", () => {
  it.each([
    ["no header", get()],
    ["a wrong secret", get("Bearer wrong")],
    ["a Basic header", get(`Basic ${SECRET}`)],
  ])("%s: 401, nothing called, nothing written", async (_name, request) => {
    const { client, calls } = fakeMatchClient();
    const res = await handleDailyExample(request, deps(client));
    expect(res.status).toBe(401);
    expect(calls).toHaveLength(0);
    expect(await counts()).toEqual({ usage: 0, limits: 0, examples: 0 });
  });

  it("CRON_SECRET unset: every call refused (503), even one that sends 'Bearer undefined'", async () => {
    const { client, calls } = fakeMatchClient();
    for (const r of [get(), get("Bearer undefined"), get("Bearer ")]) {
      expect((await handleDailyExample(r, deps(client, { env: {} }))).status).toBe(503);
    }
    expect(calls).toHaveLength(0);
    expect(logs).toContain("match example: cron_secret_unset");
  });
});

describe("a run that works", () => {
  it("matches the fallback's synthetic CV, stores one 'today' example with real-job links, and takes no visitor slot", async () => {
    const { client, profileCalls, answerCalls } = fakeMatchClient();
    const res = await handleDailyExample(bearer(), deps(client));
    expect(res.status).toBe(201);
    expect(await res.json()).toMatchObject({ status: "stored", day: "2026-12-15" });

    // The run asks for the CV's place (PR 10q), and the row says what came of it. This fake profile has
    // no country, so nothing was filtered by place.
    expect((parseExample(await readNewestExample(tdb.sql))!.outcome as { place?: unknown }).place).toEqual({ from: "no_country" });

    // The CV sent is the fallback's (fixtures/cv/backend-payments.txt), after the guard.
    expect(profileCalls()).toHaveLength(1);
    expect(answerCalls()).toHaveLength(1);

    const stored = parseExample(await readNewestExample(tdb.sql))!;
    expect(stored).not.toBeNull();
    expect(stored.kind).toBe("today");
    expect(stored.jobsAreReal).toBe(true);
    expect(stored.madeAt).toBe("2026-12-15T06:00:00.000Z");
    expect(stored.cv).toEqual(committed.cv);
    expect(stored.searched).toBeGreaterThan(0);
    const m = outcomeOf(stored);
    expect(m.answer.ok).toBe(true);
    expect(m.jobs.length).toBeGreaterThan(0);
    expect(m.jobs.every((j) => /^https:\/\//.test(j.job.jobUrl) && /^https:\/\//.test(j.job.applyUrl))).toBe(true);

    // The ledger saw both calls, tied to no address; the limiter saw nothing.
    expect(await counts()).toEqual({ usage: 2, limits: 0, examples: 1 });
  });

  it("a second call the same UTC day spends nothing and writes nothing", async () => {
    const { client, calls } = fakeMatchClient();
    expect((await handleDailyExample(bearer(), deps(client))).status).toBe(201);
    const before = await counts();
    const n = calls.length;
    nowMs += 6 * 3_600_000;
    const again = await handleDailyExample(bearer(), deps(client));
    expect(again.status).toBe(200);
    expect(await again.json()).toEqual({ status: "exists", day: "2026-12-15" });
    expect(calls.length).toBe(n);
    expect(await counts()).toEqual(before);
  });

  it("the next UTC day runs again", async () => {
    const { client } = fakeMatchClient();
    expect((await handleDailyExample(bearer(), deps(client))).status).toBe(201);
    nowMs = Date.UTC(2026, 11, 16, 6, 0);
    expect((await handleDailyExample(bearer(), deps(client))).status).toBe(201);
    expect((await counts()).examples).toBe(2);
  });

  it("two overlapping calls: one match, one row; the other is told it is running or done", async () => {
    let release!: () => void;
    const gate = new Promise<void>((r) => (release = r));
    const { client, calls } = fakeMatchClient(async (p) => {
      await gate;
      return isAnswer(p) ? (await import("../../llm/match/test-support")).answerFor(p) : profileResponse(PROFILE);
    });
    const first = handleDailyExample(bearer(), deps(client));
    // Let the first take the lock before the second arrives.
    await new Promise((r) => setTimeout(r, 200));
    const second = await handleDailyExample(bearer(), deps(client));
    expect(second.status).toBe(409);
    release();
    expect((await first).status).toBe(201);
    expect(calls.filter((c) => !isAnswer(c.params))).toHaveLength(1);
    expect((await counts()).examples).toBe(1);
  });
});

/** Like answerFor, but only the first `cited` jobs get a reason that cites a passage. */
function answerCiting(p: AnswerRequest, cited: number) {
  const results = p.messages[0].content.filter((b) => b.type === "search_result");
  return answerResponse(
    results.flatMap((r, i) => {
      if (r.type !== "search_result") return [];
      const id = r.source.slice("job:".length);
      const cite = i < cited && r.content.length > 1;
      return [
        textBlock(`### job:${id}\nVerdict: possible\nReasons:\n- You have shipped payment APIs; `),
        cite ? textBlock("the ad asks for it", [{ type: "search_result_location", source: r.source, title: r.title, cited_text: r.content[1]!.text, search_result_index: i, start_block_index: 1, end_block_index: 2 }]) : textBlock("the ad asks for it"),
        textBlock("\nGaps:\n- None named.\n"),
      ];
    }),
  );
}

describe("PRD 006: at least 3 jobs with cited reasons, or nothing is stored", () => {
  it(`${MIN_CITED_JOBS - 1} jobs with a cited reason: 502 too_few_cited, no row`, async () => {
    const { client, answerCalls } = fakeMatchClient((p) => (isAnswer(p) ? answerCiting(p, MIN_CITED_JOBS - 1) : profileResponse(PROFILE)));
    const res = await handleDailyExample(bearer(), deps(client));
    expect(answerCalls()).toHaveLength(1);
    expect(res.status).toBe(502);
    expect(await res.json()).toEqual({ status: "failed", outcome: "too_few_cited", cited: MIN_CITED_JOBS - 1 });
    expect((await counts()).examples).toBe(0);
    expect(logs).toContain("match example: failed too_few_cited");
  });

  it(`exactly ${MIN_CITED_JOBS}: stored, and the stored example has ${MIN_CITED_JOBS} cited jobs`, async () => {
    const { client } = fakeMatchClient((p) => (isAnswer(p) ? answerCiting(p, MIN_CITED_JOBS) : profileResponse(PROFILE)));
    expect((await handleDailyExample(bearer(), deps(client))).status).toBe(201);
    expect(citedJobs(parseExample(await readNewestExample(tdb.sql))!)).toBe(MIN_CITED_JOBS);
  });
});

describe("a run that fails stores nothing and answers non-2xx", () => {
  it("the answer fails (API error): 502, no row, the fallback stays", async () => {
    const { client } = fakeMatchClient((p) => {
      if (isAnswer(p)) throw Object.assign(new Error("overloaded"), { status: 529 });
      return profileResponse(PROFILE);
    });
    const res = await handleDailyExample(bearer(), deps(client));
    expect(res.status).toBe(502);
    expect(await res.json()).toEqual({ status: "failed", outcome: "matched_without_answer" });
    expect((await counts()).examples).toBe(0);
    expect(logs.some((l) => l.startsWith("match example: failed"))).toBe(true);
  });

  it("the profile fails: 502, no row", async () => {
    const { client } = fakeMatchClient(() => {
      throw Object.assign(new Error("boom"), { status: 500 });
    });
    const res = await handleDailyExample(bearer(), deps(client));
    expect(res.status).toBe(502);
    expect(await res.json()).toEqual({ status: "failed", outcome: "failed" });
    expect((await counts()).examples).toBe(0);
  });

  it("the day's budget is spent: refused before any call, 503, no row", async () => {
    await tdb.sql`insert into llm_usage (at, kind, model, cost_usd, outcome) values (${new Date(nowMs).toISOString()}::timestamptz, 'cv_answer', 'claude-opus-5-5', '1.999000', 'ok')`;
    const { client, calls } = fakeMatchClient();
    const res = await handleDailyExample(bearer(), deps(client));
    expect(res.status).toBe(503);
    expect(await res.json()).toEqual({ status: "refused", reason: "budget_exhausted" });
    expect(calls).toHaveLength(0);
    expect((await counts()).examples).toBe(0);
  });

  it("no model client (no ANTHROPIC_API_KEY): 503, nothing called", async () => {
    const res = await handleDailyExample(bearer(), deps(null));
    expect(res.status).toBe(503);
    expect(await res.json()).toEqual({ status: "unavailable", reason: "no_model_client" });
    expect(await counts()).toEqual({ usage: 0, limits: 0, examples: 0 });
  });

  it("no app database configured: 503, nothing called", async () => {
    const { client, calls } = fakeMatchClient();
    const res = await handleDailyExample(
      bearer(),
      deps(client, {
        sql: () => {
          throw new Error("APP_DATABASE_URL is not set");
        },
      }),
    );
    expect(res.status).toBe(503);
    expect(calls).toHaveLength(0);
  });
});
