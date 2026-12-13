"use client";

// `main`, marked busy while a search is on its way (handoff 3.13). PR 7.

import type { ReactNode } from "react";
import { useSearchState } from "./search-state";

export function PendingMain({ children }: { children: ReactNode }) {
  const pending = useSearchState()?.pending ?? false;
  return (
    <main className="frame" id="main" aria-busy={pending || undefined}>
      {children}
    </main>
  );
}
