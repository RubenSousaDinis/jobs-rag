"use client";

// The header's wordmark and its one link, "Match my CV" (design 10 handoff 3.1). PR 10d.
//
// On /match every link out of the page is a plain <a>, never a client-side transition: a result
// there can't be reloaded, and the `beforeunload` guard only sees real navigations (handoff 3.12,
// "Leaving"). The link to /match is plain everywhere, so /match always starts a fresh document and
// the browser's Back leaves it through the same guard.

import Link from "next/link";
import { usePathname } from "next/navigation";

export const MATCH_PATH = "/match";

export function Wordmark() {
  const onMatch = usePathname() === MATCH_PATH;
  const children = (
    <>
      jobs<i>-</i>rag
    </>
  );
  return onMatch ? (
    // A real navigation on purpose, so the page's leave guard sees it (see the top of this file).
    // eslint-disable-next-line @next/next/no-html-link-for-pages
    <a className="wordmark" href="/" aria-label="jobs-rag, home">
      {children}
    </a>
  ) : (
    <Link className="wordmark" href="/" aria-label="jobs-rag, home">
      {children}
    </Link>
  );
}

export function SiteNav() {
  const onMatch = usePathname() === MATCH_PATH;
  return (
    <nav className="nav" aria-label="Site">
      <a href={MATCH_PATH} aria-current={onMatch ? "page" : undefined}>
        Match my CV
      </a>
    </nav>
  );
}
