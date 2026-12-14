// The match page's own wiring with a model client configured (plan, carried from PR 10d): the line
// in page.tsx that asks `matchAvailability` with the visitor's address, run for real against a real
// limiter in a throwaway database. PR 10b.
//
// Nothing is mocked between the page and the database: matchClientFromEnv (the real one, with an
// invented key), matchAvailability, the limiter and the ledger. Only Next's request APIs and the
// corpus count are stubbed. The model is never called by the page; a fetch stub fails the test if
// it is.

import { renderToStaticMarkup } from "react-dom/server";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { createTestDatabase, type TestDatabase } from "@/lib/db/test-support/db";
import { limitRequest } from "@/lib/limits/rate-limit";
import { TEST_IP, TEST_IP_SECRET } from "@/lib/llm/match/test-support";
import { leftLine } from "@/lib/llm/match/words";

vi.mock("next/navigation", () => ({
  usePathname: () => "/match",
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn(), back: vi.fn(), forward: vi.fn(), prefetch: vi.fn() }),
  useSearchParams: () => new URLSearchParams(),
}));
vi.mock("next/server", () => ({ connection: () => Promise.resolve() }));
vi.mock("next/headers", () => ({ headers: () => Promise.resolve(new Headers({ "x-real-ip": TEST_IP })) }));
vi.mock("@/lib/ui/server/corpus", () => ({ homeCorpus: () => Promise.resolve({ jobs: 199, companies: 19, lastCrawlAt: null }) }));

const { default: MatchPage } = await import("./page");
const html = async () => renderToStaticMarkup(await MatchPage({ searchParams: Promise.resolve({}) }));

const fetched: string[] = [];
let tdb: TestDatabase;

beforeAll(async () => {
  tdb = await createTestDatabase("match_page");
  vi.stubGlobal(
    "fetch",
    vi.fn(async (input: unknown) => {
      fetched.push(String(input));
      throw new Error("the match page called the network");
    }),
  );
}, 120_000);
afterAll(async () => {
  vi.unstubAllGlobals();
  await tdb?.drop();
});
beforeEach(async () => {
  fetched.length = 0;
  await tdb.sql`truncate rate_limits, llm_usage restart identity`;
  // CI sets LLM_MODE=replay, which hands the page a client with no key: pin live mode, so the key
  // each test sets (or clears) is what decides.
  vi.stubEnv("LLM_MODE", "");
  vi.stubEnv("SEARCH_UI_TEST_STATES", "");
  vi.stubEnv("VERCEL_ENV", "");
  vi.stubEnv("IP_HASH_SECRET", TEST_IP_SECRET);
  vi.stubEnv("APP_DATABASE_URL", "");
  vi.stubEnv("DATABASE_URL", tdb.url);
});
afterEach(() => {
  vi.unstubAllEnvs();
});

const take = () => limitRequest({ sql: tdb.sql, clock: { now: () => Date.now() }, env: { IP_HASH_SECRET: TEST_IP_SECRET } }, { action: "cv_match", ip: TEST_IP });

describe("with a key: the page reads this address's window from the real limiter", () => {
  it("no match yet: 3 left today", async () => {
    vi.stubEnv("ANTHROPIC_API_KEY", "sk-ant-test-PAGEKEY-0000");
    expect(await html()).toContain(leftLine(3));
    expect(fetched).toEqual([]);
  });

  it("two matches taken for this address: 1 left today, and the page took none", async () => {
    vi.stubEnv("ANTHROPIC_API_KEY", "sk-ant-test-PAGEKEY-0000");
    expect((await take()).ok).toBe(true);
    expect((await take()).ok).toBe(true);
    expect(await html()).toContain(leftLine(1));
    // A read, not a take: rendering again shows the same count.
    expect(await html()).toContain(leftLine(1));
    const counts = await tdb.sql<{ count: number }[]>`select count from rate_limits`;
    expect(counts.length).toBeGreaterThan(0);
    expect(counts.every((r) => r.count === 2)).toBe(true);
    expect(fetched).toEqual([]);
  });
});

describe("without a key", () => {
  it("the not-set-up notice, and the limiter is not asked (two matches taken still show no count)", async () => {
    vi.stubEnv("ANTHROPIC_API_KEY", "");
    await take();
    await take();
    const page = await html();
    expect(page).not.toContain(leftLine(1));
    expect(page).not.toContain(" left today");
  });
});
