"use client";

// The interactive parts of the results: the list's keys, each card's note and copies, the panel's
// two buttons, the toggles under the count line and the empty state's ways out. PR 7.
//
// Everything they show is rendered on the server and passed in as children; these components only
// hold which card is selected, which notes and copy lists are open, and whether the panel is open.
// Opening a note changes aria-expanded, hidden and data-open, nothing else, so focus and scroll stay
// put (handoff 3.10).

import { createContext, use, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { withoutChip, chipsOf } from "@/lib/ui/chips";
import { CheckToggle } from "./filter-chips";
import { useSearchState } from "./search-state";

interface ListState {
  selected: number;
  select(index: number, focus: boolean): void;
}
const ListContext = createContext<ListState | null>(null);

export function ResultList({ children, label = "Results, best first" }: { children: ReactNode; label?: string }) {
  const ref = useRef<HTMLOListElement>(null);
  const [selected, setSelected] = useState(0);
  const select = (index: number, focus: boolean) => {
    const cards = ref.current ? [...ref.current.querySelectorAll<HTMLElement>(":scope > li.card")] : [];
    if (cards.length === 0) return;
    const i = Math.max(0, Math.min(cards.length - 1, index));
    setSelected(i);
    if (focus) {
      const card = cards[i]!;
      card.focus({ preventScroll: true });
      const reduced = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
      card.scrollIntoView?.({ block: "nearest", behavior: reduced ? "auto" : "smooth" });
    }
  };
  return (
    <ListContext value={{ selected, select }}>
      <ol ref={ref} className="results" aria-label={label}>
        {children}
      </ol>
    </ListContext>
  );
}

interface CardState {
  open: boolean;
  toggle(): void;
}
const CardContext = createContext<CardState | null>(null);

const isField = (el: EventTarget | null) => el instanceof HTMLElement && el.closest("input, textarea, select") !== null;

/**
 * One result. `j`/`k` (and ↓/↑ on the card itself) move between results, `e` (and Enter on the card
 * itself) opens its note; only while the card or something in it has the focus (WCAG 2.1.4).
 */
export function CardItem({ index, label, children }: { index: number; label: string; children: ReactNode }) {
  const list = use(ListContext);
  const [open, setOpen] = useState(false);
  const toggle = () => setOpen((o) => !o);
  const onKeyDown = (e: KeyboardEvent<HTMLLIElement>) => {
    if (e.metaKey || e.ctrlKey || e.altKey || isField(e.target)) return;
    const onCard = e.target === e.currentTarget;
    if (e.key === "j" || e.key === "k" || (onCard && (e.key === "ArrowDown" || e.key === "ArrowUp"))) {
      e.preventDefault();
      e.stopPropagation();
      list?.select(index + (e.key === "j" || e.key === "ArrowDown" ? 1 : -1), true);
    } else if (e.key === "e" || (onCard && e.key === "Enter")) {
      e.preventDefault();
      e.stopPropagation();
      toggle();
    }
  };
  return (
    <CardContext value={{ open, toggle }}>
      <li
        className="card"
        tabIndex={0}
        aria-label={label}
        data-selected={list?.selected === index ? "" : undefined}
        data-open={open ? "" : undefined}
        onKeyDown={onKeyDown}
        onFocus={() => {
          if (list && list.selected !== index) list.select(index, false);
        }}
      >
        {children}
      </li>
    </CardContext>
  );
}

/** The note's button and its detail. `narrow` is the folded row's text, `wide` the margin's. */
export function NoteToggle({ id, narrow, wide, children }: { id: string; narrow: ReactNode; wide: string; children: ReactNode }) {
  const card = use(CardContext);
  const open = card?.open ?? false;
  return (
    <>
      <button className="note-sum machine" type="button" aria-expanded={open} aria-controls={id} onClick={() => card?.toggle()}>
        {narrow}
        <span className="wide">{wide}</span>
        <i className="chev" aria-hidden="true" />
      </button>
      <div className="note-more machine" id={id} hidden={!open}>
        {children}
      </div>
    </>
  );
}

export function CopiesToggle({ id, label, children }: { id: string; label: string; children: ReactNode }) {
  const [open, setOpen] = useState(false);
  return (
    <div className="copies">
      <button className="link" type="button" aria-expanded={open} aria-controls={id} onClick={() => setOpen((o) => !o)}>
        {label} <i className="chev" aria-hidden="true" />
      </button>
      <ul className="copies-list" id={id} hidden={!open}>
        {children}
      </ul>
    </div>
  );
}

/** "How it ran" under the count line (below 1180 px), or "How this search ran" in the margin note. */
export function HoodButton({ place }: { place: "tools" | "margin" }) {
  const state = useSearchState();
  const open = state?.hoodOpen ?? false;
  return place === "tools" ? (
    <button className="hood-btn" type="button" aria-expanded={open} aria-controls="hood" aria-label="How this search ran" onClick={() => state?.toggleHood()}>
      <span className="narrow">How it ran</span>
      <span className="wide">How this search ran</span> <i className="chev" aria-hidden="true" />
    </button>
  ) : (
    <button className="hood-btn" type="button" aria-expanded={open} aria-controls="hood" onClick={() => state?.toggleHood()}>
      How this search ran <i className="chev" aria-hidden="true" />
    </button>
  );
}

/** The panel, shown while open and no new search is on its way. */
export function HoodRegion({ children }: { children: ReactNode }) {
  const state = useSearchState();
  return state?.hoodOpen && !state.pendingSearch ? <>{children}</> : null;
}

/** The two "include" toggles under the count line (handoff 3.5). */
export function CountToggles({ noSalaryLabel }: { noSalaryLabel: string }) {
  const state = useSearchState();
  if (!state) return null;
  const f = state.filters;
  return (
    <>
      {f.salaryMinEur !== null ? <CheckToggle pressed={f.includeNoSalary} label={noSalaryLabel} onToggle={() => state.setFilters({ ...f, includeNoSalary: !f.includeNoSalary })} /> : null}
      {f.workplace.length > 0 && f.includeUnknownWorkplace ? (
        <CheckToggle pressed label="Include no-workplace jobs" onToggle={() => state.setFilters({ ...f, includeUnknownWorkplace: false })} />
      ) : null}
    </>
  );
}

export type WayAction = { kind: "include-no-salary" } | { kind: "chip"; chipId: string } | { kind: "clear" };

/** One of the empty state's ways out: it does what it says, and the focus stays on it. */
export function WayButton({ action, label }: { action: WayAction; label: string }) {
  const state = useSearchState();
  const onClick = () => {
    if (!state) return;
    const f = state.filters;
    if (action.kind === "include-no-salary") state.setFilters({ ...f, includeNoSalary: true });
    else if (action.kind === "clear") state.clearChips();
    else {
      const chip = chipsOf(f).find((c) => c.id === action.chipId);
      if (chip) state.setFilters(withoutChip(f, chip), { off: [chip] });
    }
  };
  return (
    <button className="btn btn-line" type="button" onClick={onClick}>
      {label}
    </button>
  );
}
