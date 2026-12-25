"use client";

// The results page's client state, shared by the search box, the chips, the toggles and the panel.
// PR 7; handoff 3.2 and section 4. PR 9c adds the reading of the sentence (design 10 handoff 3.3,
// 3.7 and section 4).
//
// The address is the search's state: every change here becomes a new address (`searchHref`), and
// the server runs the search for it. What is not in the address lives here: the off chips (until
// the next query), whether the panel is open, and whether a search is on its way (the loading state
// is a pending transition, not a Suspense fallback, so a page loaded without JavaScript still gets
// its results in the first response).
//
// From PR 9c, when the server reads sentences (`reads`), two more things live here:
//   - the last reading of this sentence: after a change by hand the address carries `f`, the server
//     reads nothing, and the page still says which chips the model set and what it could not filter;
//   - which chips the model set (the square, handoff 3.3). A reload of an `f` address forgets both:
//     the address says what was searched, not who chose it.
// From PR 7j, a search the service didn't answer is asked for once more, here, in the browser: the
// server's answer carries `retry` when it allows that. One id is used once. A new search by the
// visitor may be retried again; whatever the retry itself brings back may not.
//
// When the server reads no sentence (no model client: no key and not replay, PR 9b) everything here behaves
// exactly as PR 7 built it.

import { useRouter } from "next/navigation";
import { createContext, use, useEffect, useLayoutEffect, useOptimistic, useRef, useState, useTransition, type ReactNode } from "react";
import { EMPTY_FILTERS, readingHref, searchHref, type AddressFilters } from "@/lib/ui/address";
import { hasChip, withChip, withoutAllChips, withoutChip, chipsOf, type Chip } from "@/lib/ui/chips";
import type { SortOrder } from "@/lib/ui/order";
import type { ReadingView } from "@/lib/ui/reading";
import { RETRY_WORDS } from "@/lib/ui/reading-words";

export interface SearchState {
  q: string;
  /** The filters that are on: the address's, or the next address's while a search is pending. */
  filters: AddressFilters;
  offChips: readonly Chip[];
  pending: boolean;
  /**
   * A different search is on its way. False while only the sort changes (PR 7f): the same search,
   * reordered, so the header, notices and panel stay and only the list shows the loading state.
   */
  pendingSearch: boolean;
  /** A search is on its way and its sentence will be read first (handoff 3.7). */
  pendingReading: boolean;
  /** The page is asking once more, by itself, for a search the service didn't answer (PR 7j). */
  retrying: boolean;
  /** The server reads sentences: PR 9's address rule applies. */
  reads: boolean;
  /** This sentence's reading: this render's, or the one kept after a change by hand. */
  reading: ReadingView | null;
  /** The reading is kept from before a change by hand (this render read nothing). */
  edited: boolean;
  /** The chips the model set, by id: they carry the square while their value is the model's. */
  modelChipIds: ReadonlySet<string>;
  /** The order the cards are shown in: the address's, or the next address's while it is pending. */
  sort: SortOrder;
  /** Goes to this address (the server's, for that sort) as a replace, like a filter change. */
  setSort(sort: SortOrder, href: string): void;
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

/**
 * The retries this document has seen, so going Back to a failed search doesn't start its retry
 * again: the router shows the answer it kept, id included.
 */
const seenRetries = new Set<string>();

const NO_IDS: ReadonlySet<string> = new Set();

/**
 * The off chips after a filter change: a chip switched back on, or whose value is on again, leaves
 * the list; a chip switched off joins it, in its place. Shared by the search page and the match form.
 */
export function nextOffChips(prev: readonly Chip[], next: AddressFilters, change: { off?: readonly Chip[]; on?: readonly Chip[] } = {}): Chip[] {
  const on = new Set((change.on ?? []).map((c) => c.id));
  const kept = prev.filter((c) => !on.has(c.id) && !hasChip(next, c));
  const added = (change.off ?? []).filter((c) => !kept.some((k) => k.id === c.id));
  return [...kept, ...added];
}

export function SearchStateProvider({
  q,
  filters,
  reads = false,
  reading = null,
  sort = "relevant",
  retry = null,
  children,
}: {
  q: string;
  filters: AddressFilters;
  reads?: boolean;
  sort?: SortOrder;
  /** This render's reading, or null when the server read nothing. */
  reading?: ReadingView | null;
  /** The server's offer to ask once more (run-search.ts), or null. */
  retry?: string | null;
  children: ReactNode;
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [shown, setShown] = useOptimistic(filters);
  const [shownSort, setShownSort] = useOptimistic(sort);
  const [offChips, setOffChips] = useState<readonly Chip[]>([]);
  const [hoodOpen, setHoodOpen] = useState(false);
  const [readingNav, setReadingNav] = useState(false);
  const [sortNav, setSortNav] = useState(false);
  const [kept, setKept] = useState<ReadingView | null>(reading);
  // A new reading arrives as a new prop; the key tells it from the same render seen again. A change
  // by hand renders with no reading (null) in between, so reading the same sentence again after one
  // still counts as new.
  const readingKey = reading ? JSON.stringify(reading) : null;
  const [seenKey, setSeenKey] = useState(readingKey);
  // A new query (submitted, or reached with Back) forgets the off chips (handoff 3.2).
  const [forQ, setForQ] = useState(q);
  if (forQ !== q) {
    setForQ(q);
    setOffChips([]);
    if (!reading) setKept(null);
  }
  if (seenKey !== readingKey) {
    setSeenKey(readingKey);
    if (reading) {
      // A sentence read afresh replaces every chip, hand-set ones included (design 10, decision 3).
      setKept(reading);
      setOffChips([]);
    }
  }

  // True only while the retry is on its way: React drops it when the answer is on the screen.
  const [retrying, setRetrying] = useOptimistic(false);
  // The search whose answer on the screen came after an automatic retry, or null. Forgotten in the
  // visitor's own next search, inside its transition, and when another search's answer is shown
  // (Back and Forward, which don't pass through `navigate`).
  const search = searchHref(q, filters, { sort });
  const [retriedFor, setRetriedFor] = useState<string | null>(null);
  if (retriedFor !== null && retriedFor !== search) setRetriedFor(null);
  const retried = retriedFor === search;
  // A retry takes Try again off the screen. If it had the focus (a full load, before this script
  // ran), `main` holds it meanwhile and the link gets it back if the retry fails.
  const holdsFocus = useRef(false);
  useLayoutEffect(() => {
    if (retrying || !holdsFocus.current) return;
    holdsFocus.current = false;
    if (document.activeElement?.id === "main") document.querySelector<HTMLElement>("[data-try-again]")?.focus({ preventScroll: true });
  }, [retrying]);
  // A layout effect, so the failure is never painted when the page arrives by a client navigation.
  // On a full load the HTML holds the failure screen, which is right if this script never runs.
  useLayoutEffect(() => {
    if (retry === null || seenRetries.has(retry)) return;
    seenRetries.add(retry);
    if (retried) return;
    const main = document.getElementById("main");
    if (main && document.activeElement?.matches("[data-try-again]")) {
      holdsFocus.current = true;
      main.tabIndex = -1;
      main.focus({ preventScroll: true });
    }
    startTransition(() => {
      setRetrying(true);
      setRetriedFor(search);
      router.refresh();
    });
  }, [retry, retried, search, router, setRetrying]);

  const navigate = (href: string, nextFilters: AddressFilters, replace: boolean, nextSort: SortOrder = shownSort, onlySort = false) => {
    setReadingNav(reads && !replace);
    setSortNav(onlySort);
    startTransition(() => {
      setRetrying(false);
      setRetriedFor(null);
      setShown(nextFilters);
      setShownSort(nextSort);
      if (replace) router.replace(href, { scroll: false });
      else router.push(href);
    });
  };

  const setFilters: SearchState["setFilters"] = (next, change = {}) => {
    setOffChips((prev) => nextOffChips(prev, next, change));
    // Once sentences are read, a change by hand always writes `f`, even empty (handoff section 4).
    navigate(searchHref(q, next, { byHand: reads, sort: shownSort }), next, true);
  };

  const reading_ = reading ?? kept;
  const state: SearchState = {
    q,
    filters: shown,
    offChips,
    pending,
    pendingSearch: pending && (retrying || !sortNav),
    pendingReading: pending && readingNav,
    retrying: pending && retrying,
    reads,
    reading: reading_,
    edited: reading === null && kept !== null,
    modelChipIds: reading_?.ok ? new Set(reading_.chipIds) : NO_IDS,
    sort: shownSort,
    setSort: (nextSort, href) => navigate(href, shown, true, nextSort, true),
    hoodOpen,
    toggleHood: () => setHoodOpen((open) => !open),
    submit: (nextQ) => {
      setOffChips([]);
      // A submitted sentence is read afresh: no `f` (handoff section 4). PR 7 kept the filters.
      // The sort is the visitor's way of reading results, so it carries over to the next query.
      if (reads) navigate(readingHref(nextQ, shownSort), EMPTY_FILTERS, false);
      else navigate(searchHref(nextQ, shown, { sort: shownSort }), shown, false);
    },
    setFilters,
    switchChip: (chip) => {
      if (hasChip(shown, chip)) setFilters(withoutChip(shown, chip), { off: [chip] });
      else setFilters(withChip(shown, chip), { on: [chip] });
    },
    clearChips: () => setFilters(withoutAllChips(shown), { off: chipsOf(shown) }),
  };
  return (
    <Context value={state}>
      {children}
      <RetryStatus retrying={state.retrying} />
    </Context>
  );
}

/** Long enough for a screen reader to know the empty region before its words arrive. */
const ANNOUNCE_AFTER_MS = 200;

/**
 * Says the retry to a screen reader. Apart from the visible line, because a live region is read out
 * when its text changes, not when it appears already full, and because `main` is aria-busy during
 * the retry, which lets a screen reader hold back what changes inside it.
 */
function RetryStatus({ retrying }: { retrying: boolean }) {
  const [said, setSaid] = useState(false);
  useEffect(() => {
    if (!retrying) return;
    const timer = setTimeout(() => setSaid(true), ANNOUNCE_AFTER_MS);
    return () => {
      clearTimeout(timer);
      setSaid(false);
    };
  }, [retrying]);
  return (
    <p className="vh" role="status" data-retry-status="">
      {retrying && said ? `${RETRY_WORDS.stage}: ${RETRY_WORDS.then}.` : ""}
    </p>
  );
}

/**
 * The chips' state on the match form (PR 10d): the same chip row and editor as the search page, but
 * a change only updates the form. Nothing navigates, nothing is searched, the address is untouched:
 * the filters are sent with the CV when the visitor presses Match my CV.
 */
export function LocalFiltersProvider({
  filters,
  offChips,
  onChange,
  children,
}: {
  filters: AddressFilters;
  offChips: readonly Chip[];
  onChange(filters: AddressFilters, offChips: readonly Chip[]): void;
  children: ReactNode;
}) {
  const setFilters: SearchState["setFilters"] = (next, change = {}) => onChange(next, nextOffChips(offChips, next, change));
  const state: SearchState = {
    q: "",
    filters,
    offChips,
    pending: false,
    pendingSearch: false,
    pendingReading: false,
    retrying: false,
    reads: false,
    reading: null,
    edited: false,
    modelChipIds: NO_IDS,
    sort: "relevant",
    setSort: () => {},
    hoodOpen: false,
    toggleHood: () => {},
    submit: () => {},
    setFilters,
    switchChip: (chip) => {
      if (hasChip(filters, chip)) setFilters(withoutChip(filters, chip), { off: [chip] });
      else setFilters(withChip(filters, chip), { on: [chip] });
    },
    clearChips: () => setFilters(withoutAllChips(filters), { off: chipsOf(filters) }),
  };
  return <Context value={state}>{children}</Context>;
}

/**
 * Shows `fallback` instead of the children while a search is on its way. `list`: also while only the
 * sort changes, for the results themselves (PR 7f); everything else stays put for a sort.
 */
export function WhenIdle({ children, fallback = null, list = false }: { children: ReactNode; fallback?: ReactNode; list?: boolean }) {
  const state = useSearchState();
  const waiting = list ? state?.pending : state?.pendingSearch;
  return <>{waiting ? fallback : children}</>;
}
