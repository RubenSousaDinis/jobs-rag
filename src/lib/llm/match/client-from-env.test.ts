// The wiring no fake client covers: which client `matchClientFromEnv` returns, what the real
// Anthropic client sends for each of a match's two calls, when each call is given up, and that
// nothing it does logs the key or the CV. PR 10b.
//
// The live client runs for real here, the SDK included, against a fake `fetch`: no request leaves the
// machine. The deadline tests use fake timers for setTimeout and clearTimeout only: the SDK's own
// timeout is a plain setTimeout per attempt (client.js, fetchWithTimeout), and so is matchCv's
// per-call deadline (match.ts, budgetedCall), so the real constants (15 s, 60 s) are tested, not
// scaled ones. The privacy tests run matchCv end to end against a real Postgres, with the SDK's log
// level set to debug in the environment, and look for a marker in everything written to the
// console, stdout and stderr, and in every table.

import { readFileSync } from "node:fs";
import path from "node:path";
import { inspect } from "node:util";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { createTestDatabase, type TestDatabase } from "../../db/test-support/db";
import { loadFixtureCorpus } from "../../rag/test-support/corpus";
import { expandLocationFilter, passesLocation } from "../../normalise/regions";
import { ReplayMissError } from "../replay";
import { ANSWER_MAX_TOKENS, buildAnswerRequest, DEFAULT_ANSWER_MODEL, FALLBACK_BETA, type AnswerRequest } from "./answer-request";
import { matchClientFromEnv } from "./client-from-env";
import { ANSWER_TIMEOUT_MS, matchCv, PROFILE_TIMEOUT_MS, type MatchClient, type MatchOutcome } from "./match";
import { buildProfileRequest } from "./profile";
import {
  answerFor,
  inProcessSearch,
  MARKED_CV,
  MARKER,
  matchJob,
  PROFILE,
  profileResponse,
  tableHits,
  TEST_IP,
  TEST_IP_SECRET,
} from "./test-support";

// Invented strings: no variation of a real key.
const KEY = "sk-ant-test-MATCHKEYMARKER-0000";

type FakeFetch = typeof fetch & { calls: { url: string; init: RequestInit }[] };
type Respond = (url: string, init: RequestInit) => Promise<Response> | Response;

function fakeFetch(respond: Respond): FakeFetch {
  const calls: FakeFetch["calls"] = [];
  const f = (async (input: string | URL | Request, init: RequestInit = {}) => {
    const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
    calls.push({ url, init });
    return respond(url, init);
  }) as FakeFetch;
  f.calls = calls;
  return f;
}

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
const headerOf = (init: RequestInit, name: string) => new Headers(init.headers).get(name);
const bodyOf = (init: RequestInit) => JSON.parse(String(init.body)) as Record<string, unknown>;

// SDK 1.20 posts the beta namespace's messages to the same path; only the anthropic-beta header and
// the body tell the two calls apart (found by this file, PR 10b).
const MESSAGES_URL = "https://api.anthropic.com/v1/messages";
const isAnswerCall = (init: RequestInit) => headerOf(init, "anthropic-beta") === FALLBACK_BETA;

/** A model that answers both calls: a valid profile, then an answer citing what it was sent. */
const model: Respond = (_url, init) => (isAnswerCall(init) ? json(answerFor(bodyOf(init) as unknown as AnswerRequest)) : json(profileResponse(PROFILE)));

/** Never answers until the request is aborted, as a hung connection would. */
const hangUntilAborted: Respond = (_url, init) =>
  new Promise<Response>((_resolve, reject) => {
    init.signal?.addEventListener("abort", () => reject(init.signal?.reason ?? new Error("aborted")));
  });

// Every client this file builds without a `fetch` option gets this one: the SDK takes
// globalThis.fetch when the client is built, so the stub is in place before any test, and no test
// (nor a mutation of the per-key memo) can reach the network.
let pageRespond: Respond = model;
const pageFetch = fakeFetch((url, init) => pageRespond(url, init));
beforeAll(() => {
  vi.stubGlobal("fetch", pageFetch);
});
afterAll(() => {
  vi.unstubAllGlobals();
});
beforeEach(() => {
  pageFetch.calls.length = 0;
  pageRespond = model;
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
});

// Kept from before any test fakes the timers. Not vi.waitFor: under fake timers it moves the faked
// clock forward on every check, which would use up the deadline under test.
const realSetTimeout = setTimeout;
/** Far more than a slow database needs, and half the test's own 60 s (vitest.config.ts). */
const FETCH_WAIT_MS = 30_000;

/** Waits in real time until the page's fetch has `n` calls; fails at the limit, or as soon as `work` ends. */
async function untilFetched(n: number, work: Promise<unknown>): Promise<void> {
  let ended = false;
  const end = () => void (ended = true);
  work.then(end, end);
  const t0 = performance.now();
  while (pageFetch.calls.length < n && !ended && performance.now() - t0 < FETCH_WAIT_MS) await new Promise((r) => realSetTimeout(r, 5));
  const why = ended ? "the awaited work ended first" : `waited up to ${FETCH_WAIT_MS} ms`;
  expect(pageFetch.calls.length, `calls to the page's fetch (${why})`).toBe(n);
}

const env = { ANTHROPIC_API_KEY: KEY };
const answerParams = () => buildAnswerRequest([matchJob(1), matchJob(2)], "Synthetic CV: eight years of Go.", DEFAULT_ANSWER_MODEL);

describe("matchClientFromEnv: which client", () => {
  it("is null with no key, or a blank one, in live mode", () => {
    expect(matchClientFromEnv({})).toBeNull();
    expect(matchClientFromEnv({ ANTHROPIC_API_KEY: "  " })).toBeNull();
    expect(matchClientFromEnv({ ANTHROPIC_API_KEY: "", LLM_MODE: "live" })).toBeNull();
  });

  it("is the live client with a key, the same one for the same key", () => {
    const a = matchClientFromEnv(env);
    expect(a).not.toBeNull();
    // The page asks once per render and the route once per request.
    expect(matchClientFromEnv(env)).toBe(a);
  });

  it("is the replay reader in replay mode, with no key, and never calls fetch even with one", async () => {
    expect(matchClientFromEnv({ LLM_MODE: "replay" })).not.toBeNull();
    const replay = matchClientFromEnv({ LLM_MODE: "replay", ANTHROPIC_API_KEY: KEY })!;
    await expect(replay.messages.create(buildProfileRequest("a CV nobody recorded"), { maxRetries: 0 })).rejects.toBeInstanceOf(ReplayMissError);
    await expect(replay.messages.create(answerParams(), { maxRetries: 0 })).rejects.toBeInstanceOf(ReplayMissError);
    expect(pageFetch.calls).toHaveLength(0);
  });

  it("refuses an LLM_MODE it does not know", () => {
    expect(() => matchClientFromEnv({ LLM_MODE: "record", ANTHROPIC_API_KEY: KEY })).toThrow(/LLM_MODE/);
  });
});

describe("the live client: what it sends", () => {
  it("the profile: the plain endpoint, exactly the request profile.ts builds, no beta header", async () => {
    vi.stubEnv("ANTHROPIC_BASE_URL", "http://127.0.0.1:9/elsewhere");
    const f = fakeFetch(model);
    const params = buildProfileRequest("Synthetic CV: eight years of Go.");
    await matchClientFromEnv(env, { fetch: f })!.messages.create(params, { maxRetries: 0 });
    expect(f.calls).toHaveLength(1);
    const { url, init } = f.calls[0]!;
    expect(url).toBe(MESSAGES_URL);
    expect(headerOf(init, "authorization")).toBe(`Bearer ${KEY}`);
    expect(headerOf(init, "anthropic-beta")).toBeNull();
    expect(bodyOf(init)).toEqual(params);
  });

  it("the answer: the beta namespace, the fallback beta in a header, `fallbacks` in the body and `betas` not", async () => {
    // An environment that tries to send the key elsewhere is ignored (anthropic.ts sets baseURL).
    vi.stubEnv("ANTHROPIC_BASE_URL", "http://127.0.0.1:9/elsewhere");
    const f = fakeFetch(model);
    const params = answerParams();
    const res = await matchClientFromEnv(env, { fetch: f })!.messages.create(params, { maxRetries: 0 });
    expect(f.calls).toHaveLength(1);
    const { url, init } = f.calls[0]!;
    expect(url).toBe(MESSAGES_URL);
    expect(init.method).toBe("POST");
    expect(headerOf(init, "authorization")).toBe(`Bearer ${KEY}`);
    expect(headerOf(init, "anthropic-beta")).toBe(FALLBACK_BETA);
    const { betas, ...rest } = params;
    expect(betas).toEqual([FALLBACK_BETA]);
    expect(bodyOf(init)).toEqual(rest);
    expect(bodyOf(init).fallbacks).toBe("default");
    // 8,000 tokens with no stream: the SDK's long-request check would throw if no timeout were set.
    expect(bodyOf(init).max_tokens).toBe(ANSWER_MAX_TOKENS);
    expect(res.stop_reason).toBe("end_turn");
  });

  it.each([
    ["a 500", () => json({ type: "error", error: { type: "api_error", message: "boom" } }, 500), 500],
    ["a 529", () => json({ type: "error", error: { type: "overloaded_error", message: "busy" } }, 529), 529],
    ["a 401", () => json({ type: "error", error: { type: "authentication_error", message: "invalid x-api-key" } }, 401), 401],
  ])("sends the answer once on %s: the SDK does not retry", async (_name, respond, status) => {
    const f = fakeFetch(respond);
    await expect(matchClientFromEnv(env, { fetch: f })!.messages.create(answerParams(), { maxRetries: 0 })).rejects.toMatchObject({ status });
    expect(f.calls).toHaveLength(1);
  });
});

describe("the page's own client: no options, the line the route and the page run", () => {
  it(`ends an answer that has no signal after ${ANSWER_TIMEOUT_MS} ms, once, and not before`, async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    pageRespond = hangUntilAborted;
    const client = matchClientFromEnv({ ANTHROPIC_API_KEY: `${KEY}-page-timeout` })!;
    let settled: unknown = "pending";
    const call = client.messages.create(answerParams(), { maxRetries: 0 }).then(
      () => (settled = "answered"),
      (e: unknown) => (settled = e),
    );
    await untilFetched(1, call);
    await vi.advanceTimersByTimeAsync(ANSWER_TIMEOUT_MS - 1);
    expect(settled).toBe("pending");
    await vi.advanceTimersByTimeAsync(1);
    await call;
    expect(String(settled)).toMatch(/timed out/i);
    expect(pageFetch.calls).toHaveLength(1);
    expect(isAnswerCall(pageFetch.calls[0]!.init)).toBe(true);
  });

  it("the same key gets the same client; another key (a rotation) gets a client that sends the other key", async () => {
    const first = { ANTHROPIC_API_KEY: `${KEY}-first` };
    const second = { ANTHROPIC_API_KEY: `${KEY}-second` };
    const a = matchClientFromEnv(first)!;
    expect(matchClientFromEnv(first)).toBe(a);
    await a.messages.create(answerParams(), { maxRetries: 0 });
    const b = matchClientFromEnv(second)!;
    expect(b).not.toBe(a);
    await b.messages.create(answerParams(), { maxRetries: 0 });
    expect(pageFetch.calls.map((c) => headerOf(c.init, "authorization"))).toEqual([`Bearer ${KEY}-first`, `Bearer ${KEY}-second`]);
  });
});

describe("matchCv with the page's client", () => {
  let tdb: TestDatabase;
  const written: string[] = [];

  beforeAll(async () => {
    tdb = await createTestDatabase("match_client");
    await loadFixtureCorpus(tdb.sql);
  }, 180_000);
  afterAll(async () => {
    await tdb?.drop();
  });
  beforeEach(async () => {
    await tdb.sql`truncate llm_usage, rate_limits, query_cache restart identity`;
  });

  /** The route's deps, with words-only search (no embedder) and the client under test. */
  const depsWith = (client: MatchClient, over: { answerMs?: number } = {}) => ({
    sql: tdb.sql,
    env: { IP_HASH_SECRET: TEST_IP_SECRET },
    clock: { now: () => Date.now() },
    client,
    search: inProcessSearch(tdb.sql, null),
    ...(over.answerMs ? { timeouts: { answerMs: over.answerMs } } : {}),
  });

  it(`the profile's own ${PROFILE_TIMEOUT_MS} ms deadline ends a hung profile call, well before the client's ${ANSWER_TIMEOUT_MS} ms`, async () => {
    pageRespond = hangUntilAborted;
    const client = matchClientFromEnv({ ANTHROPIC_API_KEY: `${KEY}-profile-deadline` })!;
    // Faked before matchCv runs, so that the deadline's timer, created when the profile call starts,
    // is a faked one. The database work before that call is socket I/O, and runs in real time.
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    let outcome: MatchOutcome | "pending" = "pending";
    const run = matchCv({ ...depsWith(client), onError: () => {} }, { cv: "Synthetic CV: eight years of Go.", ip: TEST_IP }).then((o) => (outcome = o));
    await untilFetched(1, run);
    expect(isAnswerCall(pageFetch.calls[0]!.init)).toBe(false);
    // The request's own signal shows the deadline to the millisecond. The outcome alone can't: after
    // an abort, matchCv still settles the ledger in the database, so it stays pending a while.
    const aborted = () => pageFetch.calls[0]!.init.signal?.aborted;
    await vi.advanceTimersByTimeAsync(PROFILE_TIMEOUT_MS - 1);
    expect(aborted()).toBe(false);
    expect(outcome).toBe("pending");
    await vi.advanceTimersByTimeAsync(1);
    expect(aborted()).toBe(true);
    vi.useRealTimers();
    await run;
    expect(outcome).toMatchObject({ status: "failed", step: "profile", failure: { reason: "timeout" } });
    expect(pageFetch.calls).toHaveLength(1);
    const rows = await tdb.sql<{ kind: string; outcome: string }[]>`select kind, outcome from llm_usage order by id`;
    // callClaude settles every thrown call as "error"; the outcome above says it was the deadline.
    expect(rows).toEqual([{ kind: "cv_profile", outcome: "error" }]);
  });

  it("replay: the recorded match (fixtures/cv/backend-payments.txt) answers on this fresh build of the fixture corpus, with no network", async () => {
    // Recorded by scripts/match-measure.ts after PR 5f's tie order, words-only search at the corpus
    // date, as here; re-recorded by PR 10q for the place (before: PR 10o). A
    // request that differs by one byte from the recorded one would miss.
    const cv = readFileSync(path.join(process.cwd(), "fixtures", "cv", "backend-payments.txt"), "utf8");
    const client = matchClientFromEnv({ LLM_MODE: "replay" })!;
    const o = await matchCv({ ...depsWith(client), onError: () => {} }, { cv, ip: TEST_IP, place: { from: "cv" } });
    if (o.status !== "matched") throw new Error(`expected matched, got ${o.status}`);
    expect(o.answer.ok).toBe(true);
    // PR 10q: the CV says London, so every job is open to the United Kingdom, by its tags.
    expect(o.place).toEqual({ from: "cv", country: "GB", unplacedIncluded: true });
    const open = expandLocationFilter(["GB"], []);
    expect(o.jobs.filter((j) => (j.job.countries?.length || j.job.regions?.length) && !passesLocation({ countries: j.job.countries ?? [], regions: j.job.regions ?? [] }, open))).toEqual([]);
    expect(o.jobs).toHaveLength(8);
    expect(o.jobs.every((j) => j.assessment?.parsed)).toBe(true);
    expect(pageFetch.calls).toHaveLength(0);
    // PR 10h's recording: sentences cited inside their passages, every reason a CV/Job pair.
    if (!o.answer.ok) throw new Error("expected an answer");
    expect(o.answer.droppedCitations).toBe(0);
    const reasons = o.jobs.flatMap((j) => (j.assessment?.parsed ? j.assessment.reasons : []));
    expect(reasons.length).toBeGreaterThan(0);
    expect(reasons.every((r) => r.pair !== null && r.pair.cv.text !== "" && r.pair.job.text !== "")).toBe(true);
    const ads = o.jobs.flatMap((j) => (j.assessment?.parsed ? [...j.assessment.reasons, ...j.assessment.gaps, ...j.assessment.notes] : []).flatMap((l) => l.spans.flatMap((s) => s.citations.flatMap((c) => c.blocks))));
    expect(ads.length).toBeGreaterThan(0);
    for (const b of ads) {
      if (b.kind !== "ad") continue;
      expect(b.cited.kind).not.toBe("unlocated");
      if (b.cited.kind !== "sentences") continue;
      const [m] = b.cited.marks;
      // Inside the passage and shorter than it (PRD 005: "a marked part shorter than the passage").
      expect(m!.end).toBeLessThanOrEqual(b.text.length);
      expect(m!.end - m!.start).toBeLessThan(b.text.length);
    }
    expect(ads.filter((b) => b.kind === "ad" && b.cited.kind === "sentences").length).toBeGreaterThan(0);
    // PR 10m's recording (#124): gaps are 0 to 2, and a fitting job may have none (here, one does).
    const fits = o.jobs.flatMap((j) => (j.assessment?.parsed && j.assessment.verdict !== "no_fit" ? [j.assessment] : []));
    expect(fits.every((a) => a.gaps.length <= 2 && a.reasons.length > 0)).toBe(true);
    expect(fits.some((a) => a.gaps.length === 0)).toBe(true);
  });

  describe("nothing logs the key or the CV, on either call", () => {
    beforeEach(() => {
      written.length = 0;
      // The SDK reads ANTHROPIC_LOG when its log level is not set: debug would log request bodies,
      // and the answer's body holds the whole CV.
      vi.stubEnv("ANTHROPIC_LOG", "debug");
      const keep = (...args: unknown[]) => {
        written.push(args.map((a) => (typeof a === "string" ? a : inspect(a, { depth: 8 }))).join(" "));
      };
      for (const m of ["log", "info", "warn", "error", "debug", "trace"] as const) vi.spyOn(console, m).mockImplementation(keep);
      const out = (chunk: unknown) => {
        written.push(String(chunk));
        return true;
      };
      vi.spyOn(process.stdout, "write").mockImplementation(out as typeof process.stdout.write);
      vi.spyOn(process.stderr, "write").mockImplementation(out as typeof process.stderr.write);
    });
    afterEach(() => {
      vi.restoreAllMocks();
    });

    async function expectNoMarker() {
      const hits = await tableHits(tdb.sql, MARKER);
      const keyHits = await tableHits(tdb.sql, "MATCHKEYMARKER");
      const everything = written.join("\n");
      expect(everything).not.toContain(MARKER);
      expect(everything).not.toContain("MATCHKEYMARKER");
      expect(hits).toEqual({});
      expect(keyHits).toEqual({});
    }

    const quote = (init: RequestInit) => `bad request: ${String(init.body)} ${KEY}`;
    const answerOnly =
      (respond: Respond): Respond =>
      (url, init) =>
        isAnswerCall(init) ? respond(url, init) : model(url, init);

    it.each<[string, Respond, string]>([
      ["a match that answers", model, "answered"],
      ["a 400 on the answer that quotes the whole request back", answerOnly((_u, init) => json({ type: "error", error: { type: "invalid_request_error", message: quote(init) } }, 400)), "api_error"],
      ["a 400 on the profile that quotes the request back", (url, init) => (!isAnswerCall(init) ? json({ type: "error", error: { type: "invalid_request_error", message: quote(init) } }, 400) : model(url, init)), "profile_failed"],
      ["a 401 on the answer", answerOnly(() => json({ type: "error", error: { type: "authentication_error", message: "invalid x-api-key" } }, 401)), "api_error"],
      ["a 500 on the answer", answerOnly(() => json({ type: "error", error: { type: "api_error", message: "boom" } }, 500)), "api_error"],
      ["a connection failure on the answer", answerOnly((_u, init) => Promise.reject(new TypeError(`fetch failed: ${String(init.body)}`))), "api_error"],
      ["a refusal of the answer", answerOnly(() => json({ model: DEFAULT_ANSWER_MODEL, usage: { input_tokens: 9_000, output_tokens: 3 }, stop_reason: "refusal", stop_details: { type: "refusal", category: null, explanation: null }, content: [] })), "model_refused"],
      ["a timeout of the answer", answerOnly(hangUntilAborted), "timeout"],
    ])("on %s", async (_name, respond, expected) => {
      // No onError: the real default (console.error) is what is under test.
      const client = matchClientFromEnv(env, { fetch: fakeFetch(respond) })!;
      // Short only where the timeout is the subject: on a busy machine it also beat the API errors (PR 5ab).
      const o = await matchCv(depsWith(client, expected === "timeout" ? { answerMs: 300 } : {}), { cv: MARKED_CV, ip: TEST_IP });
      const got = o.status === "matched" ? (o.answer.ok ? "answered" : o.answer.failure.reason) : o.status === "failed" && o.step === "profile" ? "profile_failed" : o.status;
      expect(got).toBe(expected);
      await expectNoMarker();
    });

    it("and the check itself would see a marker that was logged", async () => {
      console.error("cv match:", { params: buildProfileRequest(MARKED_CV) });
      expect(written.join("\n")).toContain(MARKER);
    });

    it("and the marker really is in what the answer call sends", async () => {
      const f = fakeFetch(model);
      const o = await matchCv(depsWith(matchClientFromEnv(env, { fetch: f })!), { cv: MARKED_CV, ip: TEST_IP });
      expect(o.status).toBe("matched");
      expect(f.calls.map((c) => isAnswerCall(c.init))).toEqual([false, true]);
      expect(String(f.calls[1]!.init.body)).toContain(MARKER);
    });
  });
});
