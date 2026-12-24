"use client";

// The header's wordmark and links, and the footer's links (design 10 handoff 3.1; design 12 handoff
// 3.1). PR 10d; PR 12b adds the footer's and takes the lists from site-links.ts.
//
// On /match every link out of the page is a plain <a>, never a client-side transition: a result
// there can't be reloaded, and the `beforeunload` guard only sees real navigations (handoff 3.12,
// "Leaving"). The header's and footer's links are plain everywhere, so /match always starts a fresh
// document and the browser's Back leaves it through the same guard.

import Link from "next/link";
import { usePathname } from "next/navigation";
import { MATCH_PATH, type SiteLink } from "@/lib/ui/site-links";
import { OutsideLink } from "./outside-link";

export { MATCH_PATH };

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

function PlainLinks({ links }: { links: SiteLink[] }) {
  const pathname = usePathname();
  return links.map((l) =>
    l.outside ? (
      <OutsideLink key={l.href} href={l.href} words={l.words} />
    ) : (
      <a key={l.href} href={l.href} aria-current={pathname === l.href ? "page" : undefined}>
        {l.words}
      </a>
    ),
  );
}

export function SiteNav({ links }: { links: SiteLink[] }) {
  return (
    <nav className="nav" aria-label="Site">
      <PlainLinks links={links} />
    </nav>
  );
}

export function FootNav({ links }: { links: SiteLink[] }) {
  return (
    <nav className="foot-nav" aria-label="About this site">
      <PlainLinks links={links} />
    </nav>
  );
}
