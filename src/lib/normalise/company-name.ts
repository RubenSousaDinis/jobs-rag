// The company's display name, decided once per board from its job URLs. PR 3; lesson 01.
//
// Why this matters more than it looks: `Company — Title` starts every chunk heading (spec §6), so
// the name is inside every chunk hash. A name that changes re-embeds every chunk of that board.
// So the rule is deterministic, runs before anything is embedded, and never reads a hand-edited
// list. Hand-fixed display names, if ever needed, belong to the UI only.
//
// Measured on the 24-board real sample (PR 2a): on 18 of 21 boards with jobs the `jobUrl` segment
// is the lowercase slug ("united-talent-agency"), not a display name.

import { companyNameFromJobUrl } from "./identity";

/**
 * "fira-health" → "Fira Health". When the segment is all lowercase or uses `-`/`_`, split on those
 * and capitalise each word's first letter; otherwise keep it as published ("Vale de Lumen",
 * "OpenSesame"). Only the first letter of a word changes, so "openAI_labs" → "OpenAI Labs".
 */
export function prettifyCompanyName(segment: string): string {
  const trimmed = segment.trim();
  const separated = /[-_]/.test(trimmed);
  const allLower = trimmed === trimmed.toLowerCase();
  if (!separated && !allLower) return trimmed;
  return trimmed
    .split(/[-_\s]+/)
    .filter(Boolean)
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join(" ");
}

/**
 * One name for the whole board, so every job's chunks carry the same heading prefix: the most
 * common `jobUrl` segment among the board's jobs (ties: the alphabetically first), prettified.
 * Falls back to the prettified slug when no job URL has a usable segment.
 */
export function boardCompanyName(jobUrls: readonly string[], slug: string): string {
  const counts = new Map<string, number>();
  for (const url of jobUrls) {
    const segment = companyNameFromJobUrl(url);
    if (segment) counts.set(segment, (counts.get(segment) ?? 0) + 1);
  }
  const best = [...counts.entries()].sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0))[0];
  return prettifyCompanyName(best ? best[0] : slug) || slug;
}
