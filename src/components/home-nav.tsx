"use client";

// The home page's pending search (handoff 3.13). PR 7, review round 1; the reading words PR 9b.
//
// A search started on the home page (the box or an example) is a navigation to /search, which waits
// for the search on the server. Until it lands, the home page says so: the status line under the box
// and aria-busy on main. No skeleton here: there is no list on the home page to stand in for.
//
// Once the server reads sentences (`reads`, from readsSentences), a navigation whose address has no
// `f` waits for the model first, so the line says "Reading your sentence" (design 10 handoff 3.7),
// as the results page's own loading line does (reading-parts.tsx, Stages). An example with filters
// set by hand carries `f` and is read by nobody: it keeps PR 7's words.

import { useRouter } from "next/navigation";
import { createContext, use, useState, useTransition, type MouseEvent, type ReactNode } from "react";
import { READING_WORDS } from "@/lib/ui/reading-words";

interface HomeNav {
  pending: boolean;
  /** The pending navigation will read its sentence before it searches. */
  pendingReading: boolean;
  go(href: string): void;
}
const Context = createContext<HomeNav | null>(null);

export function useHomeNav(): HomeNav | null {
  return use(Context);
}

/** Whether an address will have its sentence read: no `f` in it (handoff section 4). */
export function readsHref(href: string): boolean {
  return !new URL(href, "http://home.invalid").searchParams.has("f");
}

/** `main` on the home page, with the navigation state its search box and examples share. */
export function HomeMain({ children, reads = false }: { children: ReactNode; reads?: boolean }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [reading, setReading] = useState(false);
  const go = (href: string) => {
    setReading(reads && readsHref(href));
    startTransition(() => router.push(href));
  };
  return (
    <Context value={{ pending, pendingReading: pending && reading, go }}>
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
      <b>{nav.pendingReading ? READING_WORDS.readingStage : "Searching the jobs"}</b>
      <span>{nav.pendingReading ? READING_WORDS.readingThen : "then ranking them"}</span>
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
