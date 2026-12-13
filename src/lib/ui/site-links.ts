// The header's and the footer's links, in one place (design 12 handoff 3.1, 6.1). PR 12b.
//
// Every one is rendered as a plain <a>, never next/link: on /match the leave guard only sees real
// navigations (site-nav.tsx, top comment), and these pages gain nothing from a client transition.
// A link ships in the PR that ships its target, so "Eval" and "How the search is measured" wait for
// PR 12c and /eval: each is one line below.

export const MATCH_PATH = "/match";
export const ABOUT_PATH = "/about";

export interface SiteLink {
  href: string;
  words: string;
}

/** The header's links, in order. "Match my CV" only when a match can run (matchLinksShown). */
export function headerLinks(matchShown: boolean): SiteLink[] {
  const links: SiteLink[] = [];
  if (matchShown) links.push({ href: MATCH_PATH, words: "Match my CV" });
  // PR 12c: links.push({ href: "/eval", words: "Eval" }), always shown.
  return links;
}

/** The footer's links, in order, before the disclaimer. "Source code" only once the repository is public. */
export function footerLinks(repoUrl: string | null): SiteLink[] {
  const links: SiteLink[] = [];
  // PR 12c: links.push({ href: "/eval", words: "How the search is measured" }), first.
  links.push({ href: ABOUT_PATH, words: "About, privacy and takedown" });
  if (repoUrl) links.push({ href: repoUrl, words: "Source code" });
  return links;
}
