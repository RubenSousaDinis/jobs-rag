// The route file itself: its segment config, and what production answers today. PR 10c. The
// handler's behaviour is tested in src/lib/ui/server/match-route.test.ts.

import { readFileSync } from "node:fs";
import path from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { matchClientFromEnv } from "@/lib/llm/match/client-from-env";
import { MATCH_WORST_CASE_MS } from "@/lib/llm/match/match";
import { DELETE, GET, maxDuration, PATCH, POST, PUT, runtime } from "./route";

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("segment config", () => {
  it("maxDuration is MATCH_WORST_CASE_MS in seconds, rounded up, so every timeout can run out", () => {
    expect(maxDuration).toBe(Math.ceil(MATCH_WORST_CASE_MS / 1_000));
    expect(maxDuration * 1_000).toBeGreaterThanOrEqual(MATCH_WORST_CASE_MS);
  });

  it("is a number literal in the source: Next reads it at build time without running the file", () => {
    const source = readFileSync(path.resolve(__dirname, "route.ts"), "utf8");
    expect(source).toMatch(/^export const maxDuration = \d+;$/m);
  });

  it("runs on Node (the database driver and the search client need it)", () => {
    expect(runtime).toBe("nodejs");
  });
});

describe("what production answers today, with no model client (until PR 10b)", () => {
  const body = JSON.stringify({ cv: "Synthetic CV: ten years of Go." });
  const expected = [
    { type: "outcome", counted: false, outcome: { status: "refused", refusal: { reason: "unavailable", cause: "config" }, message: "Matching is unavailable right now. Search still works." } },
  ];

  it.each<[string, string, Record<string, string>]>([
    ["a plain request", "http://localhost/api/match", {}],
    ["a query asking for a fake", "http://localhost/api/match?client=fake&state=fake&test=1", {}],
    ["headers asking for a fake", "http://localhost/api/match", { "x-test-client": "fake", "x-match-client": "fake", "x-test-state": "1" }],
  ])("%s: one refused line, and the database is never reached", async (_name, url, headers) => {
    // An address nothing listens on, and the search page's test flag on: neither changes the answer.
    vi.stubEnv("DATABASE_URL", "postgres://nobody:nothing@127.0.0.1:1/none");
    vi.stubEnv("SEARCH_UI_TEST_STATES", "1");
    vi.stubEnv("IP_HASH_SECRET", "test-ip-hash-secret-0123456789abcdef0123456789");
    const res = await POST(new Request(url, { method: "POST", headers: { "content-type": "application/json", ...headers }, body }));
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toBe("application/x-ndjson; charset=utf-8");
    const lines = (await res.text()).split("\n").filter(Boolean).map((l) => JSON.parse(l));
    expect(lines).toEqual(expected);
  });

  it("a body field asking for a fake is not a field: 400", async () => {
    const res = await POST(new Request("http://localhost/api/match", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ cv: "x", client: "fake" }) }));
    expect(res.status).toBe(400);
  });

  it("matchClientFromEnv gives no client, whatever the environment holds", () => {
    for (const env of [{}, { ANTHROPIC_API_KEY: "sk-test" }, { MATCH_TEST_CLIENT: "fake", SEARCH_UI_TEST_STATES: "1", NODE_ENV: "test" }]) {
      expect(matchClientFromEnv(env)).toBeNull();
    }
  });
});

describe("other methods", () => {
  it.each([
    ["GET", GET],
    ["PUT", PUT],
    ["PATCH", PATCH],
    ["DELETE", DELETE],
  ])("%s: 405 with Allow: POST", async (_m, handler) => {
    const res = handler();
    expect(res.status).toBe(405);
    expect(res.headers.get("allow")).toBe("POST");
    expect(await res.json()).toEqual({ error: "method_not_allowed" });
  });
});
