// The example match's words (PRD 006), shared by /match, its refusals and /match/example. PR 10j.
// Browser-safe: no server module.

import { utcDateTime } from "../../ui/format";

export const EXAMPLE_PATH = "/match/example";

export type ExampleKind = "today" | "fallback";

/** Under the /match form. PRD 006's wording for today's; the fallback says its jobs are invented. */
export function exampleLinkText(kind: ExampleKind): string {
  return kind === "today" ? "See an example: a synthetic backend engineer’s CV, matched today" : "See an example: a synthetic backend engineer’s CV, matched on invented jobs";
}

/** In a "matches used up" refusal. */
export const EXAMPLE_REFUSAL_LINK = "See an example match instead";

/** Whose CV the example's heading and lead name, in place of "your CV". */
export const EXAMPLE_CV = "the invented CV";

export interface ExampleNoticeWords {
  heading: string;
  sentence: string;
  why: string[];
  action: null;
}

/** The notice at the top of /match/example: what it is and when it was made. */
export function exampleNotice(e: { kind: ExampleKind; madeAt: string; jobsAreReal: boolean }): ExampleNoticeWords {
  const why = [`made ${utcDateTime(e.madeAt)} · opening it uses none of your matches`];
  if (e.kind === "today" && e.jobsAreReal) {
    return {
      heading: "An example match on today’s open jobs.",
      sentence: "The CV is invented: no real person wrote it. The jobs are real open ads, and their links open them.",
      why,
      action: null,
    };
  }
  return {
    heading: "An example on invented jobs.",
    sentence: "The CV is invented, and so are the jobs: they come from this site’s test set, so there is no ad to open or apply to. The verdicts, reasons and cited passages are what a real match shows.",
    why,
    action: null,
  };
}

export function cvSummary(chars: number): string {
  return `Read the invented CV (${chars.toLocaleString("en-GB")} characters)`;
}

export const EXAMPLE_FOOTER = "That cost was paid once, when the example was made. Opening it calls no model and uses none of your matches.";
