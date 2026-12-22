// The match page's test states, and the route's branch that streams them (PR 10d, CTO decision 4).
// Each state's lines are valid wire lines; the worst case is as big and as hostile as promised; and
// the branch opens only with the server's flag, never on Vercel production. The route here has a
// database, a search and a client that throw: a test state must reach none of them.

import { describe, expect, it, vi } from "vitest";
import { matchLineSchema, type MatchLine, type WireOutcomeLine } from "../../llm/match/wire";
import { handleMatchPost, type MatchRouteDeps } from "./match-route";
import { AVAILABILITY_STATES, HOSTILE, MATCH_STATES, matchTestLines, readAvailabilityTestState, readMatchTestState, testAvailability } from "./match-test-states";

const NOW = new Date("2026-12-13T14:48:00.000Z");
const ON = { SEARCH_UI_TEST_STATES: "1" };

describe("the states' lines", () => {
  it.each(MATCH_STATES.filter((s) => s !== "garbled"))("%s: every line parses, steps first, then exactly one outcome", (state) => {
    const lines = matchTestLines(state, NOW);
    for (const { line, afterMs } of lines) {
      expect(matchLineSchema.safeParse(line).success, JSON.stringify(line).slice(0, 200)).toBe(true);
      expect(afterMs).toBeGreaterThanOrEqual(0);
    }
    expect(lines.filter((l) => l.line.type === "outcome")).toHaveLength(1);
    expect(lines.at(-1)!.line.type).toBe("outcome");
  });

  it("garbled: a line that does not parse, and no outcome (state 30 without one)", () => {
    const lines = matchTestLines("garbled", NOW);
    expect(lines.some((l) => !matchLineSchema.safeParse(l.line).success)).toBe(true);
    expect(lines.some((l) => l.line.type === "outcome")).toBe(false);
  });

  it("slow: the wait runs past 20 s before the answer", () => {
    const total = matchTestLines("slow", NOW).reduce((a, l) => a + l.afterMs, 0);
    expect(total).toBeGreaterThan(20_000);
  });

  it("the outcomes that counted say so, and the ones that did not say so (decision 2)", () => {
    const out = (s: (typeof MATCH_STATES)[number]) => matchTestLines(s, NOW).at(-1)!.line as WireOutcomeLine;
    for (const s of ["cv-empty", "cv-too-long", "limit-ip", "limit-site", "budget-day", "budget-month", "counter", "config", "call-cap", "internal-early", "search-down", "budget-race", "profile-timeout", "profile-error"] as const) expect(out(s).counted, s).toBe(false);
    for (const s of ["profile-refused", "profile-invalid", "search-invalid", "no-jobs", "internal", "failed-budget", "result", "worst"] as const) expect(out(s).counted, s).toBe(true);
  });

  it("the worst case: 8 jobs × 4 reasons × 2 gaps, markup in every string the model or an ad wrote", () => {
    const o = (matchTestLines("worst", NOW).at(-1)!.line as WireOutcomeLine).outcome;
    if (o.status !== "matched" || !o.answer.ok) throw new Error("not a matched answer");
    expect(o.jobs).toHaveLength(8);
    const parsed = o.jobs.flatMap((j) => (j.assessment?.parsed === true ? [j.assessment] : []));
    expect(parsed.filter((a) => a.reasons.length === 4 && a.gaps.length === 2).length).toBeGreaterThanOrEqual(4);
    const hostile = (t: string) => HOSTILE.some((h) => t.includes(h));
    for (const j of o.jobs) {
      expect(hostile(j.job.title), j.job.jobId).toBe(true);
      expect(hostile(j.job.company.name)).toBe(true);
      expect(hostile(j.job.location)).toBe(true);
      for (const e of j.excerpts) expect(hostile(e.text)).toBe(true);
      const a = j.assessment;
      if (a?.parsed === false) expect(hostile(a.raw)).toBe(true);
      if (a?.parsed === true) for (const l of [...a.reasons, ...a.gaps, ...a.notes]) expect(hostile(l.text), l.text).toBe(true);
    }
    expect(hostile(o.answer.answeredBy)).toBe(true);
    expect(o.answer.declined.some((d) => hostile(d.model))).toBe(true);
  });

  it("synthetic only: every ad URL is on example.com", () => {
    for (const s of MATCH_STATES) {
      const o = matchTestLines(s, NOW).at(-1)!.line;
      if (o.type !== "outcome" || o.outcome.status !== "matched") continue;
      for (const j of o.outcome.jobs) expect(j.job.jobUrl).toMatch(/^https:\/\/jobs\.example\.com\//);
    }
  });
});

describe("the readers: nothing without the server's flag", () => {
  it("the flag and a known name: the state", () => {
    expect(readMatchTestState(ON, "match-result")).toBe("result");
    expect(readMatchTestState(ON, "results,match-cut")).toBe("cut");
    expect(readAvailabilityTestState(ON, "avail-ip")).toBe("ip");
  });
  it.each([
    ["no flag", {}],
    ["the flag set to something else", { SEARCH_UI_TEST_STATES: "true" }],
    ["Vercel production", { SEARCH_UI_TEST_STATES: "1", VERCEL_ENV: "production" }],
  ])("%s: null", (_n, env) => {
    expect(readMatchTestState(env, "match-result")).toBeNull();
    expect(readAvailabilityTestState(env, "avail-ip")).toBeNull();
  });
  it("an unknown name: null", () => {
    expect(readMatchTestState(ON, "match-nope")).toBeNull();
    expect(readMatchTestState(ON, "result")).toBeNull();
    expect(readAvailabilityTestState(ON, "match-result")).toBeNull();
  });
  it("each availability state is a valid availability", () => {
    for (const s of AVAILABILITY_STATES) expect(testAvailability(s, NOW)).toBeTruthy();
    expect(testAvailability("ip", NOW)).toMatchObject({ ok: true, address: { used: 3, max: 3 } });
  });
});

// ---- the route's branch ----

const explode = (what: string) => () => {
  throw new Error(`a test state reached the ${what}`);
};

function deps(env: Record<string, string>, over: Partial<MatchRouteDeps> = {}): MatchRouteDeps {
  return {
    env: { IP_HASH_SECRET: "test-ip-hash-secret-0123456789abcdef0123456789", ...env },
    sql: explode("database"),
    search: explode("search"),
    client: () => null,
    clock: { now: () => NOW.getTime() },
    sleep: () => Promise.resolve(),
    onError: explode("error log"),
    ...over,
  };
}

const post = (url: string, body: unknown = { cv: "An invented CV: eight years of Go and PostgreSQL." }, headers: Record<string, string> = { "content-type": "application/json" }) =>
  new Request(url, { method: "POST", headers, body: typeof body === "string" ? body : JSON.stringify(body) });

async function lines(res: Response): Promise<MatchLine[]> {
  return (await res.text())
    .split("\n")
    .filter(Boolean)
    .map((l) => JSON.parse(l) as MatchLine);
}

describe("the route streams a test state only with the flag", () => {
  it("flag on: the state's lines, in order, and no client, database or search is asked", async () => {
    const client = vi.fn(() => null);
    const res = await handleMatchPost(post("http://localhost/api/match?state=match-result"), deps(ON, { client }));
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toBe("application/x-ndjson; charset=utf-8");
    expect(await lines(res)).toEqual(JSON.parse(JSON.stringify(matchTestLines("result", NOW).map((l) => l.line))));
    expect(client).not.toHaveBeenCalled();
  });

  it("the delays are the state's own", async () => {
    const waits: number[] = [];
    const res = await handleMatchPost(post("http://localhost/api/match?state=match-search-down"), deps(ON, { sleep: (ms) => (waits.push(ms), Promise.resolve()) }));
    await res.text();
    expect(waits).toEqual(matchTestLines("search-down", NOW).map((l) => l.afterMs));
  });

  it.each([
    ["no flag", {}],
    ["Vercel production", { ...ON, VERCEL_ENV: "production" }],
  ])("%s: the parameter is ignored, and the real path answers (no client: refused, config)", async (_n, env) => {
    // The real path logs its missing client; that log is not the point here.
    const res = await handleMatchPost(post("http://localhost/api/match?state=match-result"), deps(env, { onError: () => {} }));
    const out = await lines(res);
    expect(out).toHaveLength(1);
    expect(out[0]).toMatchObject({ type: "outcome", counted: false, outcome: { status: "refused", refusal: { reason: "unavailable", cause: "config" } } });
  });

  it("flag on: a malformed request is still refused before any state (415, 400)", async () => {
    expect((await handleMatchPost(post("http://localhost/api/match?state=match-result", { cv: "x" }, { "content-type": "text/plain" }), deps(ON))).status).toBe(415);
    expect((await handleMatchPost(post("http://localhost/api/match?state=match-result", "{not json"), deps(ON))).status).toBe(400);
    expect((await handleMatchPost(post("http://localhost/api/match?state=match-result", { cv: "x", extra: 1 }), deps(ON))).status).toBe(400);
  });
});
