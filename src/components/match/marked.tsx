// A passage with its cited parts inside `<mark>` (#match-sentences). Shared by /match and the home
// page's example (PR 7c). Text nodes only: no HTML is set, so the ad's text can't make an element.

import type { ReactNode } from "react";
import type { Mark } from "@/lib/ui/match-view";

export function Marked({ text, marks }: { text: string; marks: readonly Mark[] }) {
  if (marks.length === 0) return <>{text}</>;
  const parts: ReactNode[] = [];
  let at = 0;
  for (const m of marks) {
    if (m.start > at) parts.push(text.slice(at, m.start));
    parts.push(<mark key={m.start}>{text.slice(m.start, m.end)}</mark>);
    at = m.end;
  }
  if (at < text.length) parts.push(text.slice(at));
  return <>{parts}</>;
}
