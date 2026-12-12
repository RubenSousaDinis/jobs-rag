// Company display name, change detection and duplicate detection. PR 2a; lesson 01.
//
// - The API returns no company name, so it comes from the `jobUrl` path segment
//   (`https://jobs.ashbyhq.com/<Name>/<job id>`), case preserved (spec §4).
// - `content_hash` tells the crawl (PR 3) whether a known job changed: any difference in the text
//   or in a stored column means the row is rewritten.
// - `dedupe_key` collapses multi-location copies of one ad (3.5% of descriptions are exact
//   duplicates, spec §6): same company, same title, same text.

import { createHash } from "node:crypto";

/** The board's display name from a job URL, or null when the URL has no usable first segment. */
export function companyNameFromJobUrl(jobUrl: string): string | null {
  let segment: string | undefined;
  try {
    segment = new URL(jobUrl).pathname.split("/").filter(Boolean)[0];
  } catch {
    return null;
  }
  if (!segment) return null;
  try {
    return decodeURIComponent(segment).trim() || null;
  } catch {
    // A malformed escape ("%E0%A4%A") is not worth losing the name over.
    return segment;
  }
}

/**
 * sha256 of a list of values, JSON-encoded. JSON keeps the field boundaries, so ["ab", "c"] and
 * ["a", "bc"] hash differently, which joining with a separator would not guarantee.
 */
export function sha256Of(values: readonly unknown[]): string {
  return createHash("sha256").update(JSON.stringify(values)).digest("hex");
}

/** Whitespace runs → one space, so re-wrapped but identical text dedupes. */
function collapseWhitespace(s: string): string {
  return s.replace(/\s+/g, " ").trim();
}

export function dedupeKey(companySlug: string, title: string, descriptionPlain: string): string {
  return sha256Of([companySlug, collapseWhitespace(title).toLowerCase(), collapseWhitespace(descriptionPlain)]);
}
