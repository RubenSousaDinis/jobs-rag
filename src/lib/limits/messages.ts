// What the page does and says when a request is refused. PR 8, lesson 09.
//
// Spec §11's "Past the limit" column, as one pure function, so the UI PRs (7, 9, 10) don't each
// invent their own wording. A search never fails because of a limit: it loses the LLM parse
// (manual chips) or the embedding (text only). A CV match has no such fallback, so it says why.

import type { Refusal } from "./refusal";

/** The feature the refused request was for. */
export type Feature = "search_parse" | "search_embed" | "cv_match";

export interface RefusalNotice {
  /** What the page still does. */
  fallback: "manual_chips" | "text_only" | "none";
  message: string;
}

function day(d: Date): string {
  return d.toISOString().slice(0, 10);
}

export function describeRefusal(feature: Feature, refusal: Refusal): RefusalNotice {
  if (feature === "search_parse") {
    // Whatever stopped the parse, the search itself still runs.
    return { fallback: "manual_chips", message: searchParseMessage(refusal) };
  }
  if (feature === "search_embed") {
    return { fallback: "text_only", message: "Showing keyword matches only right now." };
  }
  return { fallback: "none", message: cvMatchMessage(refusal) };
}

function searchParseMessage(refusal: Refusal): string {
  switch (refusal.reason) {
    case "rate_limited":
      return "Search still runs. Set the filters with the chips for now.";
    case "budget_exhausted":
      return "Search still runs. Automatic filters are paused to keep the demo free; set them with the chips.";
    case "call_exceeds_budget":
    case "unavailable":
      return "Search still runs. Automatic filters are unavailable; set them with the chips.";
  }
}

function cvMatchMessage(refusal: Refusal): string {
  switch (refusal.reason) {
    case "rate_limited":
      return refusal.scope === "ip"
        ? "Today's matches are used up. You can match again tomorrow (UTC)."
        : "Today's matches are used up for everyone. Matching opens again tomorrow (UTC).";
    case "budget_exhausted":
      return refusal.period === "day"
        ? "Today's matches are used up. Matching opens again tomorrow (UTC)."
        : `This month's matching budget is spent. Matching opens again on ${day(refusal.resetsAt)}.`;
    case "call_exceeds_budget":
      return "This CV is too long to match. Try a shorter one.";
    case "unavailable":
      return "Matching is unavailable right now. Search still works.";
  }
}
