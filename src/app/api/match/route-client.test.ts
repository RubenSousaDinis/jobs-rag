// The route's client line, `client: () => matchClientFromEnv(env)` (match-route.ts), with a key
// configured: the built route sends the profile call through the real Anthropic client, and a 401
// ends the match as a failed profile step, counted. PR 10b. Its own file: the route's database pool
// (match-db.ts) is opened once per process, and route.test.ts points DATABASE_URL at nothing.
//
// The key is invented and `fetch` is a stub: no request leaves the machine.

import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { createTestDatabase, type TestDatabase } from "@/lib/db/test-support/db";
import { TEST_IP, TEST_IP_SECRET } from "@/lib/llm/match/test-support";
// Next's `after` needs a request scope; here the work runs at once, as Next would after the response.
vi.mock("next/server", async (importOriginal) => ({
  ...(await importOriginal<typeof import("next/server")>()),
  after: (work: unknown) => void (typeof work === "function" ? work() : work),
}));

const { POST } = await import("./route");

const KEY = "sk-ant-test-ROUTEKEY-0000";
const calls: { url: string; auth: string | null; beta: string | null }[] = [];
let tdb: TestDatabase;

beforeAll(async () => {
  tdb = await createTestDatabase("match_route_client");
  vi.stubGlobal(
    "fetch",
    vi.fn(async (input: string | URL | Request, init: RequestInit = {}) => {
      const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
      const h = new Headers(init.headers);
      calls.push({ url, auth: h.get("authorization"), beta: h.get("anthropic-beta") });
      return new Response(JSON.stringify({ type: "error", error: { type: "authentication_error", message: "invalid x-api-key" } }), {
        status: 401,
        headers: { "content-type": "application/json" },
      });
    }),
  );
}, 120_000);
afterAll(async () => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  await tdb?.drop();
});

describe("with a key", () => {
  it("the profile call goes out through the real client with that key; a 401 is a failed profile step that did not count (#43)", async () => {
    vi.stubEnv("ANTHROPIC_API_KEY", KEY);
    vi.stubEnv("LLM_MODE", "");
    vi.stubEnv("APP_DATABASE_URL", "");
    vi.stubEnv("DATABASE_URL", tdb.url);
    vi.stubEnv("IP_HASH_SECRET", TEST_IP_SECRET);
    vi.stubEnv("SEARCH_UI_TEST_STATES", "");
    const res = await POST(
      new Request("http://localhost/api/match", {
        method: "POST",
        headers: { "content-type": "application/json", "x-real-ip": TEST_IP },
        body: JSON.stringify({ cv: "Synthetic CV: eight years of Go and PostgreSQL." }),
      }),
    );
    const lines = (await res.text()).split("\n").filter(Boolean).map((l) => JSON.parse(l));
    const outcome = lines.find((l) => l.type === "outcome");
    expect(outcome).toMatchObject({ counted: false, limit: { used: 0 }, outcome: { status: "failed", step: "profile", failure: { reason: "api_error", status: 401 } } });
    expect(calls).toEqual([{ url: "https://api.anthropic.com/v1/messages", auth: `Bearer ${KEY}`, beta: null }]);
    const rows = await tdb.sql<{ kind: string; outcome: string; cost_usd: string }[]>`select kind, outcome, cost_usd::text from llm_usage`;
    // A 4xx is settled at $0 (budget-rules.ts).
    expect(rows).toEqual([{ kind: "cv_profile", outcome: "error", cost_usd: "0.000000" }]);
  });
});
