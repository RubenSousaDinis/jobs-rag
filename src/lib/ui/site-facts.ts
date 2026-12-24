// The public facts of /about and the footer (design 12 handoff 5.5). PR 12b.
//
// Plain constants, not environment variables: they are public facts and belong in the diff that sets
// them. One that can be null is left out of the page until it is decided (handoff 6.3, "While a slot
// of SITE is null"): nothing is invented and no empty slot ships.
//
// There is no takedown address, by decision (CEO, 2026-12-24, #76): an employer opens an issue in the
// public repository. So `repoUrl` can't be null: without it /about would have no takedown route.

import { USER_AGENT } from "@/lib/ashby/client";

export interface SiteFacts {
  /** The public repository, with no slash at the end: the addresses of its files and of the
   *  new-issue form are made from it. */
  repoUrl: string;
  /** One sentence on what the provider keeps, and a link to its terms (spec Q4). */
  anthropicRetention: { words: string; href: string } | null;
  voyageRetention: { words: string; href: string } | null;
  /** Who runs the site, as a name and a link. Optional (handoff 9, open point 2). */
  runBy: { name: string; href: string } | null;
}

export const SITE: SiteFacts = {
  repoUrl: "https://github.com/RubenSousaDinis/jobs-rag",
  anthropicRetention: null,
  voyageRetention: null,
  runBy: null,
};

/** The form that opens a new issue: the takedown route. GitHub asks for a login first. */
export function newIssueUrl(repoUrl: string): string {
  return `${repoUrl}/issues/new`;
}

/** True once the crawler's User-Agent carries a link to /about. Read from the crawler's own constant,
 *  not set by hand, so the page can never say the crawler names it while the crawler does not. */
export function namesAbout(userAgent: string): boolean {
  return userAgent.includes("/about");
}

/** Today USER_AGENT is `jobs-rag/<version>`, so this is false; PR 13 adds `(+https://<domain>/about)`
 *  and it turns true with no edit here. */
export const CRAWLER_NAMES_ABOUT = namesAbout(USER_AGENT);
