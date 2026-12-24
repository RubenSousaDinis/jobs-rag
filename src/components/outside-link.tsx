// A link that leaves the site, other than to a job ad: the repository, its files, a provider's
// terms. PR 7i.
//
// A new tab, like the ad links (PR 7b): in the installed app the same tab would replace the app,
// which may have no Back button (PR 7h). The arrow shows it, and the accessible name says it.
// A plain <a>, never next/link (site-links.ts, top comment).

import { ArrowOut } from "./icons";

export function OutsideLink({ href, words, className }: { href: string; words: string; className?: string }) {
  return (
    <a className={className} href={href} target="_blank" rel="noopener noreferrer" aria-label={`${words} (opens in a new tab)`}>
      {words} <ArrowOut />
    </a>
  );
}
