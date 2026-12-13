"use client";

// The home page's pending search (handoff 3.13). PR 7, review round 1.
//
// A search started on the home page (the box or an example) is a navigation to /search, which waits
// for the search on the server. Until it lands, the home page says so: the status line under the box
// and aria-busy on main. No skeleton here: there is no list on the home page to stand in for.

import { useRouter } from "next/navigation";
import { createContext, use, useTransition, type MouseEvent, type ReactNode } from "react";

interface HomeNav {
  pending: boolean;
  go(href: string): void;
}
const Context = createContext<HomeNav | null>(null);

export function useHomeNav(): HomeNav | null {
  return use(Context);
}

/** `main` on the home page, with the navigation state its search box and examples share. */
export function HomeMain({ children }: { children: ReactNode }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const go = (href: string) => startTransition(() => router.push(href));
  return (
    <Context value={{ pending, go }}>
      <main className="frame hero" id="main" aria-busy={pending || undefined}>
        {children}
      </main>
    </Context>
  );
}

export function HomeStatus() {
  const nav = useHomeNav();
  if (!nav?.pending) return null;
  return (
    <p className="stages" role="status">
      <b>Searching the jobs</b>
      <span>then ranking them</span>
    </p>
  );
}

/** An example: a plain link (it works without JavaScript) that, with it, shows the pending state. */
export function ExampleLink({ href, children }: { href: string; children: ReactNode }) {
  const nav = useHomeNav();
  const onClick = (e: MouseEvent<HTMLAnchorElement>) => {
    // A new tab or window is the browser's business.
    if (!nav || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    e.preventDefault();
    nav.go(href);
  };
  return (
    <a href={href} onClick={onClick}>
      {children}
    </a>
  );
}
