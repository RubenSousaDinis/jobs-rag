"use client";

// The results page's client state, shared by the search box, the chips, the toggles and the panel.
// PR 7; handoff 3.2 and section 4.
//
// The address is the search's state: every change here becomes a new address (`searchHref`), and
// the server runs the search for it. What is not in the address lives here: the off chips (until
// the next query), whether the panel is open, and whether a search is on its way (the loading state
// is a pending transition, not a Suspense fallback, so a page loaded without JavaScript still gets
// its results in the first response).

import { useRouter } from "next/navigation";
import { createContext, use, useOptimistic, useState, useTransition, type ReactNode } from "react";
import { searchHref, type AddressFilters } from "@/lib/ui/address";
import { hasChip, withChip, withoutAllChips, withoutChip, chipsOf, type Chip } from "@/lib/ui/chips";

export interface SearchState {
  q: string;
  /** The filters that are on: the address's, or the next address's while a search is pending. */
  filters: AddressFilters;
  offChips: readonly Chip[];
  pending: boolean;
  hoodOpen: boolean;
  toggleHood(): void;
  /** A new query: pushes a history entry and forgets the off chips. */
  submit(q: string): void;
  /** A filter change: replaces the history entry, so Back returns to the previous query. */
  setFilters(next: AddressFilters, change?: { off?: readonly Chip[]; on?: readonly Chip[] }): void;
  switchChip(chip: Chip): void;
  clearChips(): void;
}

const Context = createContext<SearchState | null>(null);

/** The state, or null outside a results page (the home page's search box). */
export function useSearchState(): SearchState | null {
  return use(Context);
}

export function SearchStateProvider({ q, filters, children }: { q: string; filters: AddressFilters; children: ReactNode }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [shown, setShown] = useOptimistic(filters);
  const [offChips, setOffChips] = useState<readonly Chip[]>([]);
  const [hoodOpen, setHoodOpen] = useState(false);
  // A new query (submitted, or reached with Back) forgets the off chips (handoff 3.2).
  const [forQ, setForQ] = useState(q);
  if (forQ !== q) {
    setForQ(q);
    setOffChips([]);
  }

  const navigate = (href: string, nextFilters: AddressFilters, replace: boolean) => {
    startTransition(() => {
      setShown(nextFilters);
      if (replace) router.replace(href, { scroll: false });
      else router.push(href);
    });
  };

  const setFilters: SearchState["setFilters"] = (next, change = {}) => {
    setOffChips((prev) => {
      const on = new Set((change.on ?? []).map((c) => c.id));
      const kept = prev.filter((c) => !on.has(c.id) && !hasChip(next, c));
      const added = (change.off ?? []).filter((c) => !kept.some((k) => k.id === c.id));
      return [...kept, ...added];
    });
    navigate(searchHref(q, next), next, true);
  };

  const state: SearchState = {
    q,
    filters: shown,
    offChips,
    pending,
    hoodOpen,
    toggleHood: () => setHoodOpen((open) => !open),
    submit: (nextQ) => {
      setOffChips([]);
      navigate(searchHref(nextQ, shown), shown, false);
    },
    setFilters,
    switchChip: (chip) => {
      if (hasChip(shown, chip)) setFilters(withoutChip(shown, chip), { off: [chip] });
      else setFilters(withChip(shown, chip), { on: [chip] });
    },
    clearChips: () => setFilters(withoutAllChips(shown), { off: chipsOf(shown) }),
  };
  return <Context value={state}>{children}</Context>;
}

/** Shows `fallback` instead of the children while a search is on its way. */
export function WhenIdle({ children, fallback = null }: { children: ReactNode; fallback?: ReactNode }) {
  const state = useSearchState();
  return <>{state?.pending ? fallback : children}</>;
}
