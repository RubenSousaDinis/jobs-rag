// @vitest-environment jsdom
// The header and footer every page shares (design 12 handoff 3.1, 6.1, 8). PR 12b.
//
// Rendered through the real layout around the real pages, with the match link off and on: the footer
// carries "About, privacy and takedown" and then the unchanged disclaimer on every one, and no link
// to /eval exists until PR 12c ships the page.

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
vi.mock("@/lib/llm/match/client-from-env", () => ({ matchClientFromEnv: () => null }));
// A next/link renders an <a> too, so the markup alone can't tell them apart: this one marks itself.
vi.mock("next/link", () => ({
  default: ({ href, children, ...rest }: { href: string; children: ReactNode }) => (
    <a data-next-link="" href={href} {...rest}>
      {children}
    </a>
  ),
}));

const { default: RootLayout } = await import("./layout");
const { default: Home } = await import("./page");
const { default: MatchPage } = await import("./match/page");
const { default: About } = await import("./about/page");
const { FootNav, SiteNav } = await import("@/components/site-nav");
const { footerLinks, headerLinks } = await import("@/lib/ui/site-links");

const PAGES = {
  "/": async () => Home(),
  "/match": async () => MatchPage({ searchParams: Promise.resolve({}) }),
  "/about": async () => About(),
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
    expect(links.map((a) => [a.textContent, a.getAttribute("href")])).toEqual([["About, privacy and takedown", "/about"]]);
    expect(links[0]?.getAttribute("aria-current")).toBe(path === "/about" ? "page" : null);
    // The header: "Match my CV" only with the link on; never "Eval" yet.
    const header = [...d.querySelectorAll('header nav[aria-label="Site"] a')].map((a) => a.textContent);
    expect(header).toEqual(flag ? ["Match my CV"] : []);
    expect(d.querySelector('a[href="/eval"]')).toBeNull();
    expect(d.body.textContent).not.toContain("Source code");
    expect(d.body.innerHTML.toLowerCase()).not.toContain("to be confirmed");
  });
});

describe("landmarks on /about (handoff 8)", () => {
  it("skip link, banner with the Site nav, main#main, contentinfo with “About this site”", async () => {
    vi.stubEnv("SEARCH_UI_TEST_STATES", "1");
    const d = await page("/about");
    const top = [...d.body.children].map((e) => e.tagName.toLowerCase() + (e.id ? `#${e.id}` : ""));
    expect(top).toEqual(["a", "header", "main#main", "footer"]);
    expect(d.body.firstElementChild?.getAttribute("href")).toBe("#main");
    expect(d.querySelector('header > nav[aria-label="Site"]')).not.toBeNull();
    expect(d.querySelector('footer nav[aria-label="About this site"]')).not.toBeNull();
  });
});

describe("the link lists (site-links.ts)", () => {
  it("header: the match link only when shown", () => {
    expect(headerLinks(false)).toEqual([]);
    expect(headerLinks(true)).toEqual([{ href: "/match", words: "Match my CV" }]);
  });

  it("footer: “Source code” only once the repository's address is set, last", () => {
    expect(footerLinks(null).map((l) => l.words)).toEqual(["About, privacy and takedown"]);
    expect(footerLinks("https://code.example/jobs-rag")).toEqual([
      { href: "/about", words: "About, privacy and takedown" },
      { href: "https://code.example/jobs-rag", words: "Source code" },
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
    expect(d.querySelectorAll("a")).toHaveLength(3);
    expect(d.querySelectorAll("a[data-next-link]")).toHaveLength(0);
  });
});
