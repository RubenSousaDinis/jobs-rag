// The replay recordings (fixtures/llm/query-parse.json, spec §20.3): what they hold, that every one
// is still reachable by today's request, and that they run through the page's own path with no key
// and no network. PR 9b.

import { readFileSync } from "node:fs";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { filterScoreTable } from "../../../../eval/filter-score";
import { GOLD_FILTERS } from "../../../../eval/gold-filters";
import { GOLD_FIXTURE } from "../../../../eval/gold-fixture";
import { createTestDatabase, type TestDatabase } from "../../db/test-support/db";
import { HOME_EXAMPLES } from "../home-examples";
import { readSentence } from "./read-sentence";
import { parseAddress } from "../address";
import { recordingKey } from "../../llm/mode";
import { readRecordingFile, replayClient } from "../../llm/replay";
import { parseClientFromEnv, PARSE_RECORDINGS_FILE } from "../../llm/parse/client-from-env";
import { parseQuery, type ParseDeps } from "../../llm/parse/parse-query";
import { buildParseRequest, type ParseRequest, type ParseResponse } from "../../llm/parse/request";

const file = readRecordingFile(PARSE_RECORDINGS_FILE);
const entries = Object.entries(file.recordings);
const DESIGN_SENTENCE = "backend engineer, Python, remote in the EU, over €100k, with visa sponsorship";

describe("what a recording holds", () => {
  it("has recordings", () => {
    expect(entries.length).toBeGreaterThan(0);
  });

  it("holds no message id, request id, thinking signature or key", () => {
    const raw = readFileSync(PARSE_RECORDINGS_FILE, "utf8");
    expect(raw).not.toMatch(/msg_|req_|"id"|signature|sk-ant|x-api-key|authorization/i);
    const kept = ["type", "role", "model", "content", "stop_reason", "stop_sequence", "stop_details", "usage"];
    for (const [, r] of entries) {
      for (const k of Object.keys(r.response)) expect(kept).toContain(k);
      for (const block of r.response.content) expect(Object.keys(block)).not.toContain("signature");
    }
  });

  it("is keyed by today's request for its label: a prompt or schema change without a re-record fails here", () => {
    for (const [key, r] of entries) expect(recordingKey(buildParseRequest(r.label)), r.label).toBe(key);
  });

  it.each([
    ["the home page's examples", HOME_EXAMPLES.map((e) => e.q)],
    ["the design's sentence", [DESIGN_SENTENCE]],
    ["the filter gold set", GOLD_FILTERS.map((g) => g.sentence)],
    ["the fixture gold set", GOLD_FIXTURE.map((g) => g.query)],
  ])("covers %s", (_name, sentences) => {
    const labels = new Set(entries.map(([, r]) => r.label));
    for (const s of sentences) expect(labels.has(s), s).toBe(true);
  });
});

describe("replay through the page's path, with no key and no network", () => {
  let tdb: TestDatabase;
  const fetchSpy = vi.fn();

  beforeAll(async () => {
    tdb = await createTestDatabase("replay");
    vi.stubGlobal("fetch", fetchSpy);
  });
  afterAll(async () => {
    vi.unstubAllGlobals();
    await tdb?.drop();
  });

  const deps = (): ParseDeps => ({
    sql: tdb.sql,
    client: replayClient<ParseRequest, ParseResponse>(file.recordings),
    clock: { now: () => Date.now() },
    onError: (e) => {
      throw e;
    },
  });

  it("the filter eval replays to the recorded score (269 of 270 fields, the run of 2026-12-13)", async () => {
    const rows = [];
    for (const g of GOLD_FILTERS) {
      const r = await parseQuery(deps(), g.sentence, { noCache: true });
      expect(r.ok, g.id).toBe(true);
      rows.push({ id: g.id, expected: g.expected, parsed: r.ok ? r.filters : null });
    }
    const t = filterScoreTable(rows);
    expect([t.matched, t.total]).toEqual([269, 270]);
    // Each replayed call still went through the ledger: callClaude, not a shortcut.
    const [n] = await tdb.sql<{ n: number }[]>`select count(*)::int as n from llm_usage where outcome = 'ok'`;
    expect(n?.n).toBeGreaterThanOrEqual(GOLD_FILTERS.length);
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it("the search page's own wiring reads a sentence in replay mode (readSentence's default client)", async () => {
    // No `client` in the deps: the line under test is readSentence's call to parseClientFromEnv.
    const run = await readSentence(parseAddress({ q: DESIGN_SENTENCE }), false, {
      env: { LLM_MODE: "replay" },
      ip: null,
      now: new Date("2026-12-13T12:00:00Z"),
      testState: null,
      limit: async () => ({ ok: true, ipHash: null }),
      parseDeps: (client) => ({ sql: tdb.sql, client, clock: { now: () => Date.now() } }),
    });
    expect(run?.result.ok).toBe(true);
    if (!run?.result.ok) return;
    expect(run.result.filters.workplace).toEqual(["remote"]);
    expect(run.result.filters.regions).toEqual(["EU"]);
    expect(run.result.notFilterable.join(" ")).toMatch(/visa/i);
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it("a sentence with no recording fails loudly and calls nothing", async () => {
    const said = vi.spyOn(console, "error").mockImplementation(() => {});
    const client = parseClientFromEnv({ LLM_MODE: "replay" })!;
    const r = await parseQuery({ ...deps(), client }, "a sentence nobody recorded", { noCache: true });
    expect(r.ok ? "ok" : r.failure.reason).toBe("api_error");
    expect(said).toHaveBeenCalledWith(expect.stringMatching(/no recording for request [0-9a-f]{12}/));
    expect(said.mock.calls.flat().join(" ")).not.toContain("nobody recorded");
    expect(fetchSpy).not.toHaveBeenCalled();
    said.mockRestore();
  });
});
