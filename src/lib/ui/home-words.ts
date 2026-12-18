// The home page's words (design 14 handoff 9). PR 7c.
//
// The strings marked CMO are placeholders from the mock, until the CMO's copy from #122 lands: it
// changes this file only. The first screen may claim only what /about states (PRD 001 amendment):
// free, no accounts, the CV not kept. The others are design's, which the CMO may edit.

import { utcTime } from "./format";

export const HOME_WORDS = {
  /** CMO copy from #122. */
  h1: "Search open jobs the way you’d describe them.",
  /** CMO copy from #122. `count` is set bold; `updated` is null when the crawl time is unknown. */
  sub: (updated: string | null) => ({ afterCount: " open jobs from companies hiring on Ashby.", updated: updated === null ? "" : ` Updated ${updated}.` }),
  /** CMO copy from #122: with no corpus numbers. */
  subNoCorpus: "Open jobs from companies hiring on Ashby, searched by meaning.",
  /** CMO copy from #122: the edge line, its last words in the machine's colour. */
  edge: { lead: "Or paste your CV. Every reason quotes the ad’s own sentence, ", em: "checked against the ad." },
  /** CMO copy from #122: before the link to /about#data. */
  claims: { lead: "Free · no sign-up · ", link: "your CV isn’t stored" },
  /** CMO copy from #122. The time is said only when the pause is the daily cap's. */
  paused: (untilMidnight: boolean) => (untilMidnight ? "CV matching is paused until 00:00 UTC." : "CV matching is paused."),
  pausedLink: "See the whole example match",

  // Design's (the CMO may edit).
  captionToday: "Example: an invented CV, today’s open ad.",
  captionFallback: "Example on invented jobs: CV and ad are made up.",
  figureLabel: "An example reason from the example match",
  check: "Checked · show it in the ad",
  from: (section: string) => (section === "" ? "From the ad" : `From the ad, under “${section}”`),
  viewAd: "View the ad",
  match: "Match my CV",
  whyRanked: "Why each result ranked where it did",
  whyRankedSmall: "every result carries a note",
  whyRankedLead: "Two searches run on your sentence, one by meaning and one by words. Each result’s note says where it came in each, and how the two were combined.",
} as const;

/** "today, 06:10 UTC" on the crawl's UTC day, else "15 Dec, 06:10 UTC". */
export function updatedWords(iso: string, now: Date): string {
  const d = new Date(iso);
  const sameDay = d.toISOString().slice(0, 10) === now.toISOString().slice(0, 10);
  const months = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  return `${sameDay ? "today" : `${d.getUTCDate()} ${months[d.getUTCMonth()]}`}, ${utcTime(d)} UTC`;
}
