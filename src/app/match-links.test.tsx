// The links to /match and what /match says on arrival (CTO, PR 10d decision 3). PR 10d.
//
// Rendered through the real layout, home page and match page, with the default wiring: the links
// appear only when a model client is configured or the test-states flag is on, and the flag is dead
// on Vercel production. Without either, `/` and `/search` render exactly as before, and `/match`
// shows the form with state 7's "not set up" notice, without reading the database.

import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("next/font/google", () => {
  const font = () => ({ variable: "font-var", className: "font-class" });
  return { IBM_Plex_Mono: font, Newsreader: font, Schibsted_Grotesk: font };
});
const pathname = { value: "/" };
vi.mock("next/navigation", () => ({
  usePathname: () => pathname.value,
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn(), back: vi.fn(), forward: vi.fn(), prefetch: vi.fn() }),
  useSearchParams: () => new URLSearchParams(),
}));
vi.mock("next/server", () => ({ connection: () => Promise.resolve() }));
vi.mock("next/headers", () => ({ headers: () => Promise.resolve(new Headers()) }));
vi.mock("@/lib/ui/server/corpus", () => ({ homeCorpus: () => Promise.resolve({ jobs: 199, companies: 12, lastCrawlAt: null }) }));
// The page must decide without the database when there is no client.
const availability = vi.fn((): Promise<unknown> => Promise.reject(new Error("the match page read the database")));
vi.mock("@/lib/ui/server/match-availability", () => ({ matchAvailability: () => availability() }));
// The one seam a configured client comes through (PR 10b fills it).
const client = { value: null as unknown };
// The home page's example reason reads the app database; here it always finds no row (the fallback).
vi.mock("@/lib/match/example/store", () => ({ exampleSql: () => ({}), readNewestExample: async () => null }));
vi.mock("@/lib/llm/match/client-from-env", () => ({ matchClientFromEnv: () => client.value }));

const { default: RootLayout } = await import("./layout");
const { default: Home } = await import("./page");
const { default: MatchPage } = await import("./match/page");
const { matchLinksShown, firstLoad } = await import("@/lib/ui/server/match-page");

const layoutHtml = () => renderToStaticMarkup(<RootLayout>{null}</RootLayout>);
const homeHtml = async () => renderToStaticMarkup(await Home());
const matchHtml = async (params: Record<string, string> = {}) => renderToStaticMarkup(await MatchPage({ searchParams: Promise.resolve(params) }));

beforeEach(() => {
  pathname.value = "/";
  client.value = null;
  availability.mockClear();
  vi.stubEnv("SEARCH_UI_TEST_STATES", "");
  vi.stubEnv("VERCEL_ENV", "");
});
afterEach(() => {
  vi.unstubAllEnvs();
});

describe("no client, no flag (today, until PR 10b)", () => {
  it("the header has the wordmark only, and the home page has no match line", async () => {
    expect(layoutHtml()).not.toContain('href="/match"');
    expect(layoutHtml()).not.toContain("Match my CV");
    const home = await homeHtml();
    expect(home).not.toContain('href="/match"');
    expect(home).not.toContain("Match my CV");
    // PR 7c: the card's button gives way to the paused line, with the example kept.
    expect(home).toContain('<a class="link" href="/match/example">See the whole example match</a>');
  });

  it("/match reached directly: the form, with state 7's config notice, and no database read", async () => {
    const html = await matchHtml();
    expect(html).toContain("Matching is unavailable right now.");
    expect(html).toContain("This deployment is not set up to run matches, so none can start.");
    expect(html).toContain('id="cv"');
    expect(availability).not.toHaveBeenCalled();
    // Decision 8: without JavaScript, a line that offers search.
    expect(html).toContain('<noscript><p class="notice">Matching needs JavaScript: the page reads the match as it runs. Without it, you can still <a href="/search">search the jobs</a>.</p></noscript>');
  });

  it("an avail- or match- state in the address does nothing", async () => {
    const html = await matchHtml({ state: "avail-ok,match-result" });
    expect(html).toContain("This deployment is not set up to run matches");
  });
});

describe("the test-states flag", () => {
  it("on: the header link and the home page’s Match my CV", async () => {
    vi.stubEnv("SEARCH_UI_TEST_STATES", "1");
    expect(layoutHtml()).toContain('<a href="/match">Match my CV</a>');
    // PR 7c: the home line is the proof card's button (design 14).
    expect(await homeHtml()).toMatch(/<a class="btn btn-line" href="\/match">Match my CV/);
  });

  it("on, on Vercel production: nothing", async () => {
    vi.stubEnv("SEARCH_UI_TEST_STATES", "1");
    vi.stubEnv("VERCEL_ENV", "production");
    expect(layoutHtml()).not.toContain('href="/match"');
    expect(await homeHtml()).not.toContain('href="/match"');
    expect(await matchHtml({ state: "avail-ok" })).toContain("This deployment is not set up to run matches");
  });

  it("on /match: the link is the current page, and the wordmark is a plain link out", () => {
    vi.stubEnv("SEARCH_UI_TEST_STATES", "1");
    pathname.value = "/match";
    const html = layoutHtml();
    expect(html).toContain('<a href="/match" aria-current="page">Match my CV</a>');
    expect(html).toContain('<a class="wordmark" href="/"');
  });

  it("on, no client: the form as if matches were left, from no database", async () => {
    vi.stubEnv("SEARCH_UI_TEST_STATES", "1");
    const html = await matchHtml();
    expect(html).toContain("3 a day per address · 2 left today");
    expect(html).not.toContain("Matching is unavailable");
    expect(availability).not.toHaveBeenCalled();
  });
});

describe("a configured client (PR 10b)", () => {
  it("shows the links, and /match reads the real availability", async () => {
    client.value = {};
    availability.mockImplementationOnce(() =>
      Promise.resolve({ ok: true, address: { max: 3, used: 3, resetsAt: new Date("2026-12-14T00:00:00Z") }, site: { max: 30, used: 4, resetsAt: new Date("2026-12-14T00:00:00Z") }, budget: "ok" }),
    );
    expect(layoutHtml()).toContain('href="/match"');
    const html = await matchHtml();
    expect(availability).toHaveBeenCalledTimes(1);
    expect(html).toContain("Today’s matches are used up for this address.");
    expect(html).toContain("3 a day per address · none left today. Back at 00:00 UTC.");
  });
});

describe("matchLinksShown and firstLoad", () => {
  it("the default client seam is matchClientFromEnv", () => {
    client.value = null;
    expect(matchLinksShown({})).toBe(false);
    client.value = {};
    expect(matchLinksShown({})).toBe(true);
  });

  it("firstLoad: the budget before the address, the address before the site", () => {
    const at = new Date("2026-12-14T00:00:00Z");
    const w = (used: number, max: number) => ({ used, max, resetsAt: at });
    expect(firstLoad({ ok: false, unavailable: "database" })).toEqual({ left: null, refusal: { reason: "unavailable", cause: "database" } });
    expect(firstLoad({ ok: true, address: w(3, 3), site: w(30, 30), budget: { exhausted: "day", resetsAt: at } }).refusal).toMatchObject({ reason: "budget_exhausted", period: "day" });
    expect(firstLoad({ ok: true, address: w(3, 3), site: w(30, 30), budget: "ok" }).refusal).toMatchObject({ reason: "rate_limited", scope: "ip" });
    expect(firstLoad({ ok: true, address: w(1, 3), site: w(30, 30), budget: "ok" })).toEqual({ left: 2, refusal: { reason: "rate_limited", action: "cv_match", scope: "global", retryAt: at.toISOString() } });
    expect(firstLoad({ ok: true, address: w(1, 3), site: w(4, 30), budget: "ok" })).toEqual({ left: 2, refusal: null });
  });
});
