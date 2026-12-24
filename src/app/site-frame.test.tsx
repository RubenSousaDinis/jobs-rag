// @vitest-environment jsdom
// The header and footer every page shares (design 12 handoff 3.1, 6.1, 8). PR 12b; PR 12c adds /eval.
//
// Rendered through the real layout around the real pages, with the match link off and on: the header
// always carries "Eval", and the footer "How the search is measured", "About, privacy and
// takedown" and "Source code", then the unchanged disclaimer, on every one.
//
// PR 13a: the robots each route ends up with, with SITE_INDEXABLE off and on. Next takes a page's
// own `robots` over the layout's whole (it does not merge the two objects), which `effectiveRobots`
// copies; the real build is checked by hand in the PR (curl of each page's <meta name="robots">).

import type { ReactNode } from "react";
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
vi.mock("@/lib/ui/server/corpus", () => ({ homeCorpus: () => Promise.resolve({ jobs: 199, companies: 19, lastCrawlAt: null }) }));
vi.mock("@/lib/ui/server/match-availability", () => ({ matchAvailability: () => Promise.reject(new Error("no database here")) }));
// The home page's example reason reads the app database; here it always finds no row (the fallback).
vi.mock("@/lib/match/example/store", () => ({ exampleSql: () => ({}), readNewestExample: async () => null }));
vi.mock("@/lib/llm/match/client-from-env", () => ({ matchClientFromEnv: () => null }));
// A next/link renders an <a> too, so the markup alone can't tell them apart: this one marks itself.
vi.mock("next/link", () => ({
  default: ({ href, children, ...rest }: { href: string; children: ReactNode }) => (
    <a data-next-link="" href={href} {...rest}>
      {children}
    </a>
  ),
}));

const { default: RootLayout, generateMetadata: layoutMetadata } = await import("./layout");
const { default: Home } = await import("./page");
const { default: MatchPage, metadata: matchMetadata } = await import("./match/page");
const { generateMetadata: searchMetadata } = await import("./search/page");
const { default: About, metadata: aboutMetadata } = await import("./about/page");
const { default: Eval, metadata: evalMetadata } = await import("./eval/page");
const { siteIndexable } = await import("@/lib/ui/site-indexing");
const { FootNav, SiteNav } = await import("@/components/site-nav");
const { footerLinks, headerLinks } = await import("@/lib/ui/site-links");

const PAGES = {
  "/": async () => Home(),
  "/match": async () => MatchPage({ searchParams: Promise.resolve({}) }),
  "/about": async () => About(),
  "/eval": async () => Eval(),
  // Any other page (search, not found): the layout alone.
  "/search": async () => null,
} as const;

async function page(path: keyof typeof PAGES) {
  pathname.value = path;
  const html = renderToStaticMarkup(<RootLayout>{await PAGES[path]()}</RootLayout>);
  return new DOMParser().parseFromString(html, "text/html");
}

beforeEach(() => {
  vi.stubEnv("SEARCH_UI_TEST_STATES", "");
  vi.stubEnv("VERCEL_ENV", "");
});
afterEach(() => {
  vi.unstubAllEnvs();
});

const DISCLAIMER = "Jobs come from public job boards hosted on Ashby. Not affiliated with or endorsed by Ashby.";

describe.each([
  ["match link off", ""],
  ["match link on", "1"],
])("the footer on every page, %s", (_name, flag) => {
  it.each(Object.keys(PAGES) as (keyof typeof PAGES)[])("%s", async (path) => {
    vi.stubEnv("SEARCH_UI_TEST_STATES", flag);
    const d = await page(path);
    const foot = d.querySelector("footer .foot");
    expect(foot?.children[0]?.matches('nav.foot-nav[aria-label="About this site"]')).toBe(true);
    expect(foot?.children[1]?.outerHTML).toBe(`<p>${DISCLAIMER}</p>`);
    const links = [...d.querySelectorAll("footer nav a")];
    expect(links.map((a) => [a.textContent?.trim(), a.getAttribute("href")])).toEqual([
      ["How the search is measured", "/eval"],
      ["About, privacy and takedown", "/about"],
      ["Source code", "https://github.com/RubenSousaDinis/jobs-rag"],
    ]);
    expect(links.map((a) => a.getAttribute("aria-current"))).toEqual([path === "/eval" ? "page" : null, path === "/about" ? "page" : null, null]);
    // PR 7i: only the link that leaves the site opens a new tab, and its name says so.
    expect(links.map((a) => a.getAttribute("target"))).toEqual([null, null, "_blank"]);
    expect(links[2]?.getAttribute("rel")).toBe("noopener noreferrer");
    expect(links[2]?.getAttribute("aria-label")).toBe("Source code (opens in a new tab)");
    // The header: "Match my CV" only with the link on; "Eval" always, after it.
    const header = [...d.querySelectorAll('header nav[aria-label="Site"] a')];
    expect(header.map((a) => [a.textContent, a.getAttribute("href")])).toEqual([...(flag ? [["Match my CV", "/match"]] : []), ["Eval", "/eval"]]);
    expect(header.at(-1)?.getAttribute("aria-current")).toBe(path === "/eval" ? "page" : null);
    expect(d.body.innerHTML.toLowerCase()).not.toContain("to be confirmed");
  });
});

describe("landmarks on /about and /eval (handoff 8)", () => {
  it.each(["/about", "/eval"] as const)("%s: skip link, banner with the Site nav, main#main, contentinfo with “About this site”", async (path) => {
    vi.stubEnv("SEARCH_UI_TEST_STATES", "1");
    const d = await page(path);
    const top = [...d.body.children].map((e) => e.tagName.toLowerCase() + (e.id ? `#${e.id}` : ""));
    expect(top).toEqual(["a", "header", "main#main", "footer"]);
    expect(d.body.firstElementChild?.getAttribute("href")).toBe("#main");
    expect(d.querySelector('header > nav[aria-label="Site"]')).not.toBeNull();
    expect(d.querySelector('footer nav[aria-label="About this site"]')).not.toBeNull();
  });
});

describe("the link lists (site-links.ts)", () => {
  it("header: the match link only when shown, then “Eval” always", () => {
    expect(headerLinks(false)).toEqual([{ href: "/eval", words: "Eval" }]);
    expect(headerLinks(true)).toEqual([
      { href: "/match", words: "Match my CV" },
      { href: "/eval", words: "Eval" },
    ]);
  });

  it("footer: “Source code” last, marked as leaving the site", () => {
    expect(footerLinks("https://code.example/jobs-rag")).toEqual([
      { href: "/eval", words: "How the search is measured" },
      { href: "/about", words: "About, privacy and takedown" },
      { href: "https://code.example/jobs-rag", words: "Source code", outside: true },
    ]);
  });

  it("header and footer links are plain <a>, never next/link: the match page's leave guard only sees real navigations", () => {
    pathname.value = "/match";
    const html = renderToStaticMarkup(
      <>
        <SiteNav links={headerLinks(true)} />
        <FootNav links={footerLinks("https://code.example/jobs-rag")} />
      </>,
    );
    const d = new DOMParser().parseFromString(html, "text/html");
    expect(d.querySelectorAll("a")).toHaveLength(5);
    expect(d.querySelectorAll("a[data-next-link]")).toHaveLength(0);
  });
});

describe("robots per route (PR 13a, SITE_INDEXABLE)", () => {
  type Robots = { index?: boolean; follow?: boolean } | string | null | undefined;
  const search = (params: Record<string, string>) => async () => (await searchMetadata({ searchParams: Promise.resolve(params) })).robots as Robots;
  // The page's own robots, or undefined when it has none and inherits the layout's.
  const ROUTES: Record<string, () => Promise<Robots>> = {
    "/": async () => undefined,
    "/about": async () => aboutMetadata.robots as Robots,
    "/eval": async () => evalMetadata.robots as Robots,
    "/search": search({}),
    "/search?q=test": search({ q: "test" }),
    "/search?q=test&f=…&state=…": search({ q: "test", f: "remote", state: "error" }),
    "/match": async () => matchMetadata.robots as Robots,
  };
  const OPEN_WHEN_ON = new Set(["/", "/about", "/eval"]);
  const closed = { index: false, follow: false };

  async function effectiveRobots(path: string) {
    return (await ROUTES[path]!()) ?? (layoutMetadata().robots as Robots);
  }

  it.each(Object.keys(ROUTES))("flag off (unset): %s is noindex, nofollow", async (path) => {
    vi.stubEnv("SITE_INDEXABLE", undefined);
    expect(await effectiveRobots(path)).toEqual(closed);
  });

  it.each(Object.keys(ROUTES))("flag on (\"1\"): %s is indexable only if it is one of ours, not a result", async (path) => {
    vi.stubEnv("SITE_INDEXABLE", "1");
    expect(await effectiveRobots(path)).toEqual(OPEN_WHEN_ON.has(path) ? { index: true, follow: true } : closed);
  });

  it("the flag is on for the exact value 1 only", () => {
    expect(siteIndexable({})).toBe(false);
    for (const v of ["", "0", "true", "yes", "on", "2"]) expect(siteIndexable({ SITE_INDEXABLE: v })).toBe(false);
    expect(siteIndexable({ SITE_INDEXABLE: "1" })).toBe(true);
    expect(siteIndexable({ SITE_INDEXABLE: " 1 " })).toBe(true);
  });
});
