// The header's and the footer's links, in one place (design 12 handoff 3.1, 6.1). PR 12b; PR 12c
// adds the two links to /eval.
//
// Every one is rendered as a plain <a>, never next/link: on /match the leave guard only sees real
// navigations (site-nav.tsx, top comment), and these pages gain nothing from a client transition.

export const MATCH_PATH = "/match";
export const ABOUT_PATH = "/about";
export const EVAL_PATH = "/eval";

export interface SiteLink {
  href: string;
  words: string;
  /** True for a link that leaves the site: it opens a new tab (PR 7i). */
  outside?: true;
}

/** The header's links, in order. "Match my CV" only when a match can run (matchLinksShown); "Eval" always. */
export function headerLinks(matchShown: boolean): SiteLink[] {
  const links: SiteLink[] = [];
  if (matchShown) links.push({ href: MATCH_PATH, words: "Match my CV" });
  links.push({ href: EVAL_PATH, words: "Eval" });
  return links;
}

/** The footer's links, in order, before the disclaimer. "Source code" leaves the site. */
export function footerLinks(repoUrl: string): SiteLink[] {
  const links: SiteLink[] = [];
  links.push({ href: EVAL_PATH, words: "How the search is measured" });
  links.push({ href: ABOUT_PATH, words: "About, privacy and takedown" });
  links.push({ href: repoUrl, words: "Source code", outside: true });
  return links;
}
