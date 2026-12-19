"use client";

// Most relevant | Newest, above the results (PRD 008, flow 2). PR 7f.
//
// Two links, not a radio group: a sort is a new address (`sort=newest`), so each option is a link to
// it and the control works without JavaScript, like Try again. `aria-current="true"` marks the shown
// order, which screen readers announce as "current". With JavaScript the click becomes a replace in
// a transition, so the list shows the loading state of a filter change while this control, outside
// the idle-only parts, stays where it is.

import type { MouseEvent } from "react";
import { withSort } from "@/lib/ui/address";
import type { SortOrder } from "@/lib/ui/order";
import { useSearchState } from "./search-state";

const OPTIONS: readonly { sort: SortOrder; label: string }[] = [
  { sort: "relevant", label: "Most relevant" },
  { sort: "newest", label: "Newest" },
];

export function SortControl({ href }: { href: string }) {
  const state = useSearchState();
  const current = state?.sort ?? "relevant";
  return (
    <div className="sort" role="group" aria-label="Sort results">
      {OPTIONS.map((o) => {
        const to = withSort(href, o.sort);
        const onClick = (e: MouseEvent<HTMLAnchorElement>) => {
          // A new tab or window is the browser's business.
          if (!state || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
          e.preventDefault();
          if (o.sort !== current) state.setSort(o.sort, to);
        };
        return (
          <a key={o.sort} className="sort-opt" href={to} aria-current={o.sort === current ? "true" : undefined} onClick={onClick}>
            <span>{o.label}</span>
          </a>
        );
      })}
    </div>
  );
}
