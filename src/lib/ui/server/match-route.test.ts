// The match route's handler against a real Postgres (its own throwaway database, with the synthetic
// fixture corpus), the in-process search and a fake model client. PR 10c. No request leaves the
// machine; nothing touches the `jobsrag` database.
//
// The handler takes a standard Request and returns a standard Response, the objects Next hands a
// route, so these tests read the body exactly as a browser's fetch would.

import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { createTestDatabase, type TestDatabase } from "../../db/test-support/db";
import type { SearchRequestInput } from "../../rag/filters";
import { fillStandInVectors, loadFixtureCorpus } from "../../rag/test-support/corpus";
import type { MatchClient, MatchErrorEvent } from "../../llm/match/match";
import {
  answerFor,
  captureConsole,
  fakeMatchClient,
  searchOnly,
  inProcessSearch,
  isAnswer,
  MARKED_CV,
  MARKED_PROFILE,
  MARKER,
  PROFILE,
  profileResponse,
  tableHits,
  TEST_CV,
  TEST_IP,
  TEST_IP_SECRET,
  type Answer,
} from "../../llm/match/test-support";
import { matchLineSchema, type MatchLine, type WireOutcomeLine } from "../../llm/match/wire";
import { visitorHash } from "../../limits/rate-limit";
import { handleMatchPost, MAX_BODY_BYTES, methodNotAllowed, type MatchRouteDeps } from "./match-route";

let tdb: TestDatabase;
let nowMs = 0;
const clock = { now: () => nowMs };
const events: MatchErrorEvent[] = [];
const pending: Promise<unknown>[] = [];

function deps(client: MatchClient | null, over: Partial<MatchRouteDeps> = {}): MatchRouteDeps {
  return {
    env: { IP_HASH_SECRET: TEST_IP_SECRET },
    sql: () => tdb.sql,
    search: () => inProcessSearch(tdb.sql),
    client: () => client,
    waitUntil: (p) => pending.push(p),
    clock,
    onError: (e) => events.push(e),
    ...over,
  };
}

const URL_ = "http://localhost/api/match";

function post(body: unknown, headers: Record<string, string> = {}): Request {
  return new Request(URL_, {
    method: "POST",
    headers: { "content-type": "application/json", "x-real-ip": TEST_IP, ...headers },
    body: typeof body === "string" ? body : JSON.stringify(body),
  });
}

async function linesOf(res: Response): Promise<MatchLine[]> {
  const text = await res.text();
  expect(text.endsWith("\n")).toBe(true);
  return text
    .split("\n")
    .filter((l) => l !== "")
    .map((l) => matchLineSchema.parse(JSON.parse(l)));
}

const last = (lines: MatchLine[]) => {
  const l = lines.at(-1);
  if (l?.type !== "outcome") throw new Error("the last line is not the outcome");
  return l as WireOutcomeLine;
};

async function usageRows() {
  return tdb.sql<{ kind: string; outcome: string; cost_usd: string }[]>`select kind, outcome, cost_usd::text from llm_usage order by id`;
}
async function limitRows() {
  return tdb.sql<{ key: string; count: number }[]>`select key, count from rate_limits order by key`;
}
async function rowCounts() {
  const [r] = await tdb.sql<{ usage: number; limits: number; cache: number }[]>`
    select (select count(*)::int from llm_usage) as usage, (select count(*)::int from rate_limits) as limits, (select count(*)::int from query_cache) as cache`;
  return r;
}
async function spentToday(usd: string) {
  await tdb.sql`insert into llm_usage (at, kind, model, cost_usd, outcome) values (${new Date(nowMs).toISOString()}::timestamptz, 'cv_answer', 'claude-opus-5-5', ${usd}, 'ok')`;
}

beforeAll(async () => {
  tdb = await createTestDatabase("matchroute");
  await loadFixtureCorpus(tdb.sql);
  await fillStandInVectors(tdb.sql);
}, 180_000);
afterAll(async () => {
  await tdb?.drop();
});
beforeEach(async () => {
  await tdb.sql`truncate llm_usage, rate_limits, query_cache restart identity`;
  nowMs = Date.UTC(2026, 11, 13, 12, 0);
  events.length = 0;
  pending.length = 0;
});
afterEach(async () => {
  await Promise.all(pending);
});

const NDJSON_HEADERS = { "content-type": "application/x-ndjson; charset=utf-8", "cache-control": "no-store", "x-robots-tag": "noindex" };
const headersOf = (res: Response) => Object.fromEntries(res.headers.entries());

describe("a match that works", () => {
  it("streams the steps in order, then one outcome line: matched, counted, the window and the timings", async () => {
    const { client } = fakeMatchClient();
    const res = await handleMatchPost(post({ cv: TEST_CV }), deps(client));
    expect(res.status).toBe(200);
    expect(headersOf(res)).toEqual(NDJSON_HEADERS);
    const lines = await linesOf(res);
    expect(lines.slice(0, -1)).toEqual([
      { type: "step", step: "profile", state: "started" },
      { type: "step", step: "profile", state: "done", ms: 0 },
      { type: "step", step: "search", state: "started" },
      { type: "step", step: "search", state: "done", ms: 0 },
      { type: "step", step: "answer", state: "started" },
      { type: "step", step: "answer", state: "done", ms: 0 },
    ]);
    const end = last(lines);
    expect(end).toMatchObject({
      type: "outcome",
      counted: true,
      limit: { max: 3, used: 1, resetsAt: "2026-12-14T00:00:00.000Z" },
      timings: { profileMs: 0, searchMs: 0, answerMs: 0, totalMs: 0 },
      outcome: { status: "matched", answer: { ok: true, answeredBy: "claude-opus-5-5" }, removed: { emails: 1, phones: 1, links: 1 }, searchMode: { used: "hybrid" } },
    });
    expect(end.outcome.status === "matched" && end.outcome.jobs.length).toBeGreaterThan(0);
    expect(await usageRows()).toEqual([
      { kind: "cv_profile", outcome: "ok", cost_usd: "0.000600" },
      { kind: "cv_answer", outcome: "ok", cost_usd: "0.078000" },
    ]);
    expect(pending).toHaveLength(1);
  });

  it("`place` (PR 10q): from the CV, a country, or anywhere; the outcome line says which was used", async () => {
    const seen: SearchRequestInput[] = [];
    const real = inProcessSearch(tdb.sql);
    const search = () => ({ ...real, search: (i: SearchRequestInput) => (seen.push(structuredClone(i)), real.search(i)) });
    const run = async (place: unknown, country: string | null, filters?: unknown) => {
      seen.length = 0;
      await tdb.sql`truncate rate_limits`;
      const { client } = fakeMatchClient((p) => (isAnswer(p) ? answerFor(p) : profileResponse({ ...PROFILE, country })));
      const end = last(await linesOf(await handleMatchPost(post({ cv: TEST_CV, place, filters }), deps(client, { search }))));
      return { place: "place" in end.outcome ? end.outcome.place : undefined, countries: seen[0]?.filters?.countries };
    };
    expect(await run({ from: "cv" }, "PT")).toEqual({ place: { from: "cv", country: "PT", unplacedIncluded: true }, countries: ["PT"] });
    expect(await run({ from: "cv" }, null)).toEqual({ place: { from: "no_country" }, countries: undefined });
    expect(await run({ from: "country", country: "DE" }, "PT")).toEqual({ place: { from: "choice", country: "DE", unplacedIncluded: true }, countries: ["DE"] });
    expect(await run({ from: "anywhere" }, "PT")).toEqual({ place: { from: "anywhere" }, countries: undefined });
    expect(await run({ from: "cv" }, "PT", { countries: ["ES"] })).toEqual({ place: { from: "filters", countries: ["ES"], regions: [], unplacedIncluded: true }, countries: ["ES"] });
    expect(await run(undefined, "PT")).toEqual({ place: undefined, countries: undefined });
  });

  it.each([
    ["an unknown kind", { from: "ip" }],
    ["a country that isn't one", { from: "country", country: "XX" }],
    ["a country's name", { from: "country", country: "Portugal" }],
    ["a country missing", { from: "country" }],
    ["a country with anywhere", { from: "anywhere", country: "PT" }],
    ["a bare string", "cv"],
    ["null", null],
  ])("a bad `place` is a 400 before any call or slot: %s", async (_n, place) => {
    const { client, calls } = fakeMatchClient();
    const res = await handleMatchPost(post({ cv: TEST_CV, place }), deps(client));
    expect(res.status).toBe(400);
    expect(await res.text()).not.toContain("Portugal");
    expect(calls).toHaveLength(0);
    expect(await limitRows()).toEqual([]);
  });

  it("the filters reach the search as sent; without filters the search gets none", async () => {
    const seen: SearchRequestInput[] = [];
    const recording = () => {
      const real = inProcessSearch(tdb.sql);
      return searchOnly((i: SearchRequestInput) => (seen.push(structuredClone(i)), real.search(i)));
    };
    const { client } = fakeMatchClient();
    await linesOf(await handleMatchPost(post({ cv: TEST_CV, filters: { countries: ["PT"], workplace: ["remote"] } }), deps(client, { search: recording })));
    expect(seen).toHaveLength(3);
    expect(seen[0]!.filters).toMatchObject({ countries: ["PT"], workplace: ["remote"] });
    seen.length = 0;
    await linesOf(await handleMatchPost(post({ cv: TEST_CV }), deps(client, { search: recording })));
    expect(seen.map((s) => s.filters)).toEqual([undefined, undefined, undefined]);
  });

});

describe("the visitor's address, read as the search page reads it (review round 1)", () => {
  /** A post carrying exactly these address headers and no others. */
  const from = (headers: Record<string, string>) =>
    new Request(URL_, { method: "POST", headers: { "content-type": "application/json", ...headers }, body: JSON.stringify({ cv: TEST_CV }) });
  const outcomeFrom = async (headers: Record<string, string>, client: MatchClient) => last(await linesOf(await handleMatchPost(from(headers), deps(client))));

  it("after one address used its three, other addresses still match, through each header; the same address through the other header is refused", async () => {
    const { client } = fakeMatchClient();
    for (let i = 1; i <= 3; i++) expect(await outcomeFrom({ "x-real-ip": "198.51.100.1" }, client)).toMatchObject({ counted: true, limit: { used: i } });
    expect(await outcomeFrom({ "x-real-ip": "198.51.100.1" }, client)).toMatchObject({ counted: false, outcome: { refusal: { reason: "rate_limited", scope: "ip" } } });

    expect(await outcomeFrom({ "x-real-ip": "198.51.100.2" }, client)).toMatchObject({ counted: true, limit: { used: 1 }, outcome: { status: "matched" } });
    expect(await outcomeFrom({ "x-forwarded-for": "198.51.100.3, 10.0.0.1" }, client)).toMatchObject({ counted: true, limit: { used: 1 }, outcome: { status: "matched" } }); // public-hygiene: allow (synthetic private IP)
    // x-real-ip wins over x-forwarded-for: a forged forwarded entry doesn't move the visitor.
    expect(await outcomeFrom({ "x-real-ip": "198.51.100.4", "x-forwarded-for": "198.51.100.1" }, client)).toMatchObject({ counted: true, limit: { used: 1 } });
    expect(await outcomeFrom({ "x-forwarded-for": "198.51.100.1, 10.0.0.1" }, client)).toMatchObject({ counted: false, outcome: { refusal: { reason: "rate_limited", scope: "ip" } } }); // public-hygiene: allow (synthetic private IP)
  });

  it("a request with no address header lands in the shared unknown bucket, with unreadable addresses", async () => {
    const { client } = fakeMatchClient();
    expect(await outcomeFrom({}, client)).toMatchObject({ counted: true, limit: { used: 1 } });
    expect(await outcomeFrom({ "x-forwarded-for": "not-an-address" }, client)).toMatchObject({ counted: true, limit: { used: 2 } });
    expect(await outcomeFrom({}, client)).toMatchObject({ counted: true, limit: { used: 3 } });
    expect(await outcomeFrom({ "x-real-ip": "garbage" }, client)).toMatchObject({ counted: false, outcome: { refusal: { reason: "rate_limited", scope: "ip" } } });
    // One bucket for all of them, under the key the limiter gives an unknown address.
    const unknown = visitorHash({ IP_HASH_SECRET: TEST_IP_SECRET }, null, nowMs)!;
    expect(await limitRows()).toEqual([
      { key: "cv_match:86400s:global", count: 3 },
      { key: `cv_match:86400s:ip:${unknown}`, count: 3 },
    ]);
    // A real address is not in it.
    expect(await outcomeFrom({ "x-real-ip": "198.51.100.9" }, client)).toMatchObject({ counted: true, limit: { used: 1 } });
  });
});

describe("refusals: one line, HTTP 200, the right count", () => {
  it("no model client (today, until PR 10b): refused unavailable/config before the guard, the budget and the slot", async () => {
    const before = await rowCounts();
    const res = await handleMatchPost(post({ cv: TEST_CV }), deps(null));
    expect(res.status).toBe(200);
    expect(headersOf(res)).toEqual(NDJSON_HEADERS);
    expect(await linesOf(res)).toEqual([
      { type: "outcome", counted: false, outcome: { status: "refused", refusal: { reason: "unavailable", cause: "config" }, message: "Matching is unavailable right now. This deployment is not set up to run matches, so none can start. Nothing was sent anywhere, and this did not use one of your matches. Search still works." } },
    ]);
    expect(await rowCounts()).toEqual(before);
    expect(events).toEqual([{ step: "internal", kind: "no_model_client" }]);
    expect(pending).toHaveLength(0);
  });

  it("a database or search the server can't configure: the same refusal, logged by kind", async () => {
    const { client, calls } = fakeMatchClient();
    const broken = deps(client, {
      sql: () => {
        throw new Error("DATABASE_URL is not set (required when NODE_ENV=production)");
      },
    });
    expect(last(await linesOf(await handleMatchPost(post({ cv: TEST_CV }), broken)))).toMatchObject({ counted: false, outcome: { refusal: { reason: "unavailable", cause: "config" } } });
    expect(calls).toHaveLength(0);
    expect(events).toEqual([{ step: "internal", kind: "config_Error" }]);
  });

  it("a CV of 15,001 characters: refused cv_too_long, not counted, no slot", async () => {
    const { client, calls } = fakeMatchClient();
    const lines = await linesOf(await handleMatchPost(post({ cv: "x".repeat(15_001) }), deps(client)));
    expect(lines).toEqual([
      { type: "outcome", counted: false, outcome: { status: "refused", refusal: { reason: "cv_too_long", length: 15_001, maxChars: 15_000 }, message: "15,001 characters: 1 over the limit of 15,000. Shorten it and match again." } },
    ]);
    expect(calls).toHaveLength(0);
    expect(await limitRows()).toEqual([]);
  });

  it("an empty CV: refused cv_empty", async () => {
    const { client } = fakeMatchClient();
    expect(last(await linesOf(await handleMatchPost(post({ cv: " \n " }), deps(client))))).toEqual({ type: "outcome", counted: false, outcome: { status: "refused", refusal: { reason: "cv_empty" }, message: "Paste your CV first: there is nothing to match yet." } });
  });

  it("budget spent: refused, no slot taken, not counted", async () => {
    await spentToday("1.999000");
    const { client, calls } = fakeMatchClient();
    const before = await rowCounts();
    expect(await linesOf(await handleMatchPost(post({ cv: TEST_CV }), deps(client)))).toEqual([
      {
        type: "outcome",
        counted: false,
        outcome: { status: "refused", refusal: { reason: "budget_exhausted", period: "day", resetsAt: "2026-12-14T00:00:00.000Z" }, message: "Matching is paused until tomorrow. Today’s budget for model calls is spent. This did not use one of your matches. Search still works, with filters set by hand." },
      },
    ]);
    expect(await rowCounts()).toEqual(before);
    expect(calls).toHaveLength(0);
  });

  it("the 4th match from an address: refused, not counted, with the full window", async () => {
    const { client } = fakeMatchClient();
    for (let i = 0; i < 3; i++) await linesOf(await handleMatchPost(post({ cv: TEST_CV }), deps(client)));
    expect(await linesOf(await handleMatchPost(post({ cv: TEST_CV }), deps(client)))).toEqual([
      {
        type: "outcome",
        counted: false,
        limit: { max: 3, used: 3, resetsAt: "2026-12-14T00:00:00.000Z" },
        outcome: { status: "refused", refusal: { reason: "rate_limited", action: "cv_match", scope: "ip", retryAt: "2026-12-14T00:00:00.000Z" }, message: "Today’s matches are used up for this address. Each address gets 3 matches a day, because a match costs about $0.10 and this site runs on a fixed budget. Search still works." },
      },
    ]);
  });

  it("the site at 30: refused, not counted, and no address window (this visitor used none)", async () => {
    await tdb.sql`insert into rate_limits (key, window_start, count) values ('cv_match:86400s:global', ${new Date(Date.UTC(2026, 11, 13)).toISOString()}::timestamptz, 30)`;
    const { client, calls } = fakeMatchClient();
    expect(await linesOf(await handleMatchPost(post({ cv: TEST_CV }), deps(client)))).toEqual([
      {
        type: "outcome",
        counted: false,
        outcome: { status: "refused", refusal: { reason: "rate_limited", action: "cv_match", scope: "global", retryAt: "2026-12-14T00:00:00.000Z" }, message: "Today’s matches are used up for everyone. The site runs 30 matches a day in all, because a match costs about $0.10 and this site runs on a fixed budget. You did nothing wrong, and this did not use one of yours. Search still works." },
      },
    ]);
    expect(calls).toHaveLength(0);
  });

  it("no IP_HASH_SECRET: refused unavailable/config, fail closed", async () => {
    const { client, calls } = fakeMatchClient();
    expect(last(await linesOf(await handleMatchPost(post({ cv: TEST_CV }), deps(client, { env: {} }))))).toMatchObject({ counted: false, outcome: { refusal: { reason: "unavailable", cause: "config" } } });
    expect(calls).toHaveLength(0);
  });
});

describe("failures after the slot: steps, then the outcome, and whether it counted", () => {
  it.each<[string, Answer, string[], Record<string, unknown>, { counted: boolean; limit: { used: number } }]>([
    [
      "the profile call fails: the slot is given back (#43)",
      () => {
        throw Object.assign(new Error("overloaded"), { status: 529 });
      },
      ["profile:started", "profile:failed"],
      { status: "failed", step: "profile", failure: { reason: "api_error", status: 529 } },
      { counted: false, limit: { used: 0 } },
    ],
    [
      "the answer is refused",
      (p) => (isAnswer(p) ? { ...answerFor(p), stop_reason: "refusal", content: [] } : profileResponse(PROFILE)),
      ["profile:started", "profile:done", "search:started", "search:done", "answer:started", "answer:failed"],
      { status: "matched", answer: { ok: false, failure: { reason: "model_refused" } } },
      { counted: true, limit: { used: 1 } },
    ],
  ])("%s", async (_name, answer, steps, outcome, window) => {
    const { client } = fakeMatchClient(answer);
    const lines = await linesOf(await handleMatchPost(post({ cv: TEST_CV }), deps(client)));
    expect(lines.slice(0, -1).map((l) => (l.type === "step" ? `${l.step}:${l.state}` : "?"))).toEqual(steps);
    expect(last(lines)).toMatchObject({ ...window, outcome });
  });

  it("the search finds nothing inside the filters: no_jobs, counted", async () => {
    const { client } = fakeMatchClient();
    const lines = await linesOf(await handleMatchPost(post({ cv: TEST_CV, filters: { companies: ["no-such-company"] } }), deps(client)));
    expect(last(lines)).toMatchObject({ counted: true, outcome: { status: "no_jobs" } });
  });
});

describe("before the match: plain JSON with its status, nothing taken", () => {
  const JSON_HEADERS = { "content-type": "application/json", "cache-control": "no-store", "x-robots-tag": "noindex" };

  async function expectNothingTaken(res: Response, status: number, body: unknown) {
    expect(res.status).toBe(status);
    expect(headersOf(res)).toMatchObject(JSON_HEADERS);
    // A 413 leaves the rest of the body unread, so it closes the connection (review round 1: without
    // it the built server kept one socket in CLOSE_WAIT per oversized chunked post). Only the 413:
    // every other answer read the whole body, and the connection can be reused. A test can't see
    // sockets; the PR body has the measurement against `next start`.
    expect(res.headers.get("connection")).toBe(status === 413 ? "close" : null);
    expect(await res.json()).toEqual(body);
    expect(await rowCounts()).toEqual({ usage: 0, limits: 0, cache: 0 });
  }

  it("415 for anything but application/json", async () => {
    const { client, calls } = fakeMatchClient();
    for (const type of ["text/plain", "application/x-www-form-urlencoded", "multipart/form-data; boundary=x", "application/jsonp"]) {
      await expectNothingTaken(await handleMatchPost(post({ cv: TEST_CV }, { "content-type": type }), deps(client)), 415, { error: "unsupported_media_type", expected: "application/json" });
    }
    const bare = new Request(URL_, { method: "POST", body: new Blob([JSON.stringify({ cv: TEST_CV })]) });
    await expectNothingTaken(await handleMatchPost(bare, deps(client)), 415, { error: "unsupported_media_type", expected: "application/json" });
    expect(calls).toHaveLength(0);
  });

  it("application/json with a charset is accepted", async () => {
    const res = await handleMatchPost(post({ cv: TEST_CV }, { "content-type": "Application/JSON; charset=utf-8" }), deps(null));
    expect(res.status).toBe(200);
  });

  it("a body of exactly 64 KiB is read; 64 KiB + 1 is 413", async () => {
    const { client } = fakeMatchClient();
    const sized = (bytes: number) => {
      const shell = JSON.stringify({ cv: "" });
      return JSON.stringify({ cv: "x".repeat(bytes - shell.length) });
    };
    expect(sized(MAX_BODY_BYTES)).toHaveLength(65_536);
    const ok = await handleMatchPost(post(sized(MAX_BODY_BYTES)), deps(client));
    expect(ok.status).toBe(200);
    expect(last(await linesOf(ok))).toMatchObject({ outcome: { refusal: { reason: "cv_too_long" } } });
    await expectNothingTaken(await handleMatchPost(post(sized(MAX_BODY_BYTES + 1)), deps(client)), 413, { error: "body_too_large", maxBytes: 65_536 });
  });

  it("a body with no Content-Length is cut off at the cap: reading stops one chunk past it", async () => {
    let pulled = 0;
    const chunk = new Uint8Array(4_096).fill(0x20);
    const endless = new ReadableStream<Uint8Array>({
      pull(c) {
        pulled += chunk.byteLength;
        c.enqueue(chunk);
      },
    });
    const req = new Request(URL_, { method: "POST", headers: { "content-type": "application/json" }, body: endless, duplex: "half" } as RequestInit);
    expect(req.headers.get("content-length")).toBeNull();
    await expectNothingTaken(await handleMatchPost(req, deps(null)), 413, { error: "body_too_large", maxBytes: 65_536 });
    // What a stream pulls ahead is bounded by its queue; a few chunks past the cap, never the rest.
    expect(pulled).toBeLessThanOrEqual(MAX_BODY_BYTES + 4 * chunk.byteLength);
  });

  it("a declared Content-Length over the cap is refused before reading anything", async () => {
    let pulled = 0;
    const body = new ReadableStream<Uint8Array>({
      pull(c) {
        pulled += 1;
        c.enqueue(new Uint8Array(10));
      },
    });
    const req = new Request(URL_, { method: "POST", headers: { "content-type": "application/json", "content-length": String(MAX_BODY_BYTES + 1) }, body, duplex: "half" } as RequestInit);
    await expectNothingTaken(await handleMatchPost(req, deps(null)), 413, { error: "body_too_large", maxBytes: 65_536 });
    expect(pulled).toBeLessThanOrEqual(1);
  });

  it("400 for a body that isn't JSON, or isn't UTF-8", async () => {
    await expectNothingTaken(await handleMatchPost(post("{ not json"), deps(null)), 400, { error: "invalid_json" });
    const latin1 = new Request(URL_, { method: "POST", headers: { "content-type": "application/json" }, body: new Uint8Array([0x7b, 0x22, 0x63, 0x76, 0x22, 0x3a, 0x22, 0xe9, 0x22, 0x7d]) });
    await expectNothingTaken(await handleMatchPost(latin1, deps(null)), 400, { error: "invalid_json" });
  });

  it("400 with typed issues for a wrong shape, never echoing the values", async () => {
    const { client } = fakeMatchClient();
    const cases: [unknown, { path: string; code: string }[]][] = [
      [{}, [{ path: "cv", code: "invalid_type" }]],
      [{ cv: 42 }, [{ path: "cv", code: "invalid_type" }]],
      [[TEST_CV], [{ path: "", code: "invalid_type" }]],
      [{ cv: TEST_CV, client: "fake" }, [{ path: "", code: "unrecognized_keys" }]],
      [{ cv: TEST_CV, filters: { salaryMinEur: -1 } }, [{ path: "filters.salaryMinEur", code: "too_small" }]],
      [{ cv: TEST_CV, filters: { countries: "PT" } }, [{ path: "filters.countries", code: "invalid_type" }]],
    ];
    for (const [body, issues] of cases) {
      const res = await handleMatchPost(post(body), deps(client));
      const text = await res.clone().text();
      expect(text).not.toContain("Senior mobile engineer");
      await expectNothingTaken(res, 400, { error: "invalid_body", issues });
    }
  });

  it("405 for other methods, with Allow: POST", async () => {
    const res = methodNotAllowed();
    expect(res.status).toBe(405);
    expect(headersOf(res)).toMatchObject({ ...{ "content-type": "application/json", "cache-control": "no-store", "x-robots-tag": "noindex" }, allow: "POST" });
    expect(await res.json()).toEqual({ error: "method_not_allowed" });
  });
});

describe("a visitor who leaves does not stop the match (the money: aborted calls settle at their worst case)", () => {
  it("the client stops reading after the first step: the match still ends, and the answer is settled at its real cost", async () => {
    let release!: () => void;
    const gate = new Promise<void>((r) => (release = r));
    let answerSignal: AbortSignal | undefined;
    const { client, calls } = fakeMatchClient(async (p, o) => {
      if (!isAnswer(p)) return profileResponse(PROFILE);
      answerSignal = o.signal;
      await gate; // the answer is still being written when the visitor leaves
      return answerFor(p);
    });
    const res = await handleMatchPost(post({ cv: TEST_CV }), deps(client));
    const reader = res.body!.getReader();
    const first = await reader.read();
    expect(new TextDecoder().decode(first.value)).toContain('"step":"profile"');
    await reader.cancel(); // the tab is closed
    // Let the profile, the searches and the answer's start run while nobody reads.
    // A wait, not a limit under test: vitest's default is 1 s, too short on a busy machine (PR 5ab).
    await vi.waitFor(() => expect(calls).toHaveLength(2), { timeout: 30_000 });
    release();

    expect(pending).toHaveLength(1);
    await pending[0];
    expect(answerSignal?.aborted).toBe(false);
    expect(await usageRows()).toEqual([
      { kind: "cv_profile", outcome: "ok", cost_usd: "0.000600" },
      { kind: "cv_answer", outcome: "ok", cost_usd: "0.078000" },
    ]);
    // The slot counted, as for any match that ran.
    expect((await limitRows()).map((r) => r.count)).toEqual([1, 1]);
    expect(events).toEqual([]);
  });

  it("the request's own abort signal is ignored: aborting it changes nothing", async () => {
    const controller = new AbortController();
    const req = new Request(URL_, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ cv: TEST_CV }), signal: controller.signal });
    let release!: () => void;
    const gate = new Promise<void>((r) => (release = r));
    const { client } = fakeMatchClient(async (p) => {
      if (!isAnswer(p)) return profileResponse(PROFILE);
      await gate;
      return answerFor(p);
    });
    const res = await handleMatchPost(req, deps(client));
    controller.abort();
    release();
    await pending[0];
    expect((await usageRows()).map((r) => r.outcome)).toEqual(["ok", "ok"]);
    await res.body?.cancel();
  });
});

// Spec §11, extended to the route: a marker in the CV body (and in its e-mail address and URLs)
// appears in no table, no log line and no response header, on every path, and no step line holds
// it. The response body may carry text derived from the CV only on a match that ran: it goes to the
// visitor's own browser. A refusal or a 4xx never echoes it.
describe("privacy: the marker reaches no table, no log line, no header, no step line", () => {
  const logged: string[] = [];
  beforeEach(() => {
    logged.length = 0;
    captureConsole(logged);
  });
  afterEach(() => {
    vi.restoreAllMocks();
  });

  const hostile = (p: unknown) => Object.assign(new Error(`request failed: ${JSON.stringify(p)}`), { status: 400, name: "BadRequestError", request: p });
  const marked: Answer = (p) => (isAnswer(p) ? answerFor(p, `${MARKER} `) : profileResponse(MARKED_PROFILE));

  interface Path {
    name: string;
    request: () => Request;
    client: MatchClient | null;
    before?: () => Promise<void>;
    status: number;
    /** The outcome status/step or error code the path must end at, so a path can't turn into another. */
    ending: string;
    /** The body may hold the marker (a match that ran, to the visitor's own browser). */
    bodyMayHoldMarker: boolean;
  }

  const paths: Path[] = [
    { name: "success", request: () => post({ cv: MARKED_CV }), client: fakeMatchClient(marked).client, status: 200, ending: "matched", bodyMayHoldMarker: true },
    {
      name: "the profile call throws an error quoting the request",
      request: () => post({ cv: MARKED_CV }),
      client: fakeMatchClient((p) => {
        throw hostile(p);
      }).client,
      status: 200,
      ending: "failed:profile",
      bodyMayHoldMarker: false,
    },
    {
      name: "the answer throws an error quoting the request",
      request: () => post({ cv: MARKED_CV }),
      client: fakeMatchClient((p) => {
        if (isAnswer(p)) throw hostile(p);
        return profileResponse(MARKED_PROFILE);
      }).client,
      status: 200,
      ending: "matched",
      bodyMayHoldMarker: true,
    },
    { name: "the CV is too long", request: () => post({ cv: `${MARKED_CV}${" pad".repeat(4_000)}` }), client: fakeMatchClient(marked).client, status: 200, ending: "refused", bodyMayHoldMarker: false },
    { name: "no model client", request: () => post({ cv: MARKED_CV }), client: null, status: 200, ending: "refused", bodyMayHoldMarker: false },
    { name: "the budget is spent", request: () => post({ cv: MARKED_CV }), client: fakeMatchClient(marked).client, before: () => spentToday("1.999000"), status: 200, ending: "refused", bodyMayHoldMarker: false },
    { name: "an unknown field", request: () => post({ cv: MARKED_CV, [MARKER]: MARKER }), client: fakeMatchClient(marked).client, status: 400, ending: "invalid_body", bodyMayHoldMarker: false },
    { name: "a wrong filter", request: () => post({ cv: MARKED_CV, filters: { countries: MARKER } }), client: fakeMatchClient(marked).client, status: 400, ending: "invalid_body", bodyMayHoldMarker: false },
    { name: "not JSON", request: () => post(`{"cv": "${MARKED_CV}`), client: fakeMatchClient(marked).client, status: 400, ending: "invalid_json", bodyMayHoldMarker: false },
    { name: "too large", request: () => post({ cv: `${MARKED_CV}${"x".repeat(MAX_BODY_BYTES)}` }), client: fakeMatchClient(marked).client, status: 413, ending: "body_too_large", bodyMayHoldMarker: false },
    { name: "the wrong content type", request: () => post({ cv: MARKED_CV }, { "content-type": "text/plain" }), client: fakeMatchClient(marked).client, status: 415, ending: "unsupported_media_type", bodyMayHoldMarker: false },
  ];

  it.each(paths.map((p) => [p.name, p] as const))("%s", async (_name, path) => {
    await path.before?.();
    // Default logging (console), as in production: no onError override.
    const res = await handleMatchPost(path.request(), { ...deps(path.client), onError: undefined });
    expect(res.status).toBe(path.status);
    const text = await res.text();
    await Promise.all(pending);

    if (res.status === 200) {
      const lines = text.split("\n").filter(Boolean).map((l) => matchLineSchema.parse(JSON.parse(l)));
      const end = last(lines);
      expect(end.outcome.status === "failed" ? `failed:${end.outcome.step}` : end.outcome.status).toBe(path.ending);
      for (const l of lines.filter((x) => x.type === "step")) expect(JSON.stringify(l)).not.toContain(MARKER);
    } else {
      expect((JSON.parse(text) as { error: string }).error).toBe(path.ending);
    }
    if (!path.bodyMayHoldMarker) expect(text.toLowerCase()).not.toContain(MARKER);
    for (const [name, value] of res.headers.entries()) expect(`${name}: ${value}`.toLowerCase()).not.toContain(MARKER);
    expect(await tableHits(tdb.sql)).toEqual({});
    expect(logged.filter((l) => l.toLowerCase().includes(MARKER))).toEqual([]);
  });

  it("the check can fail: the success path's body does hold the marker (it reached the model and came back)", async () => {
    const res = await handleMatchPost(post({ cv: MARKED_CV }), deps(fakeMatchClient(marked).client));
    expect(await res.text()).toContain(MARKER);
  });
});
