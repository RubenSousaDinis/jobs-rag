// The public facts of /about and the footer (design 12 handoff 5.5). PR 12b.
//
// Plain constants, not environment variables: they are public facts and belong in the diff that sets
// them. Every one is null until it is decided, and the page says so in words while it is (handoff
// 6.3, "While a slot of SITE is null"): nothing is invented and no empty slot ships. PR 13's checklist
// fails while `takedownEmail` or `repoUrl` is null.

import { USER_AGENT } from "@/lib/ashby/client";

export interface SiteFacts {
  /** Where an employer writes to take a board off the site. Rúben decides it. */
  takedownEmail: string | null;
  /** The public repository. Private until launch. */
  repoUrl: string | null;
  /** One sentence on what the provider keeps, and a link to its terms (spec Q4). */
  anthropicRetention: { words: string; href: string } | null;
  voyageRetention: { words: string; href: string } | null;
  /** Who runs the site, as a name and a link. Optional (handoff 9, open point 2). */
  runBy: { name: string; href: string } | null;
}

export const SITE: SiteFacts = {
  takedownEmail: null,
  repoUrl: null,
  anthropicRetention: null,
  voyageRetention: null,
  runBy: null,
};

/** True once the crawler's User-Agent carries a link to /about. Read from the crawler's own constant,
 *  not set by hand, so the page can never say the crawler names it while the crawler does not. */
export function namesAbout(userAgent: string): boolean {
  return userAgent.includes("/about");
}

/** Today USER_AGENT is `jobs-rag/<version>`, so this is false; PR 13 adds `(+https://<domain>/about)`
 *  and it turns true with no edit here. */
export const CRAWLER_NAMES_ABOUT = namesAbout(USER_AGENT);
