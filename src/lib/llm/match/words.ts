// Every sentence the match says to a visitor: design 10 handoff, section 6.1, in one place. PR 10d.
//
// One source (CTO, PR 10d decision 1): the match page shows these words for every case it knows,
// and the server's `message` fields (MESSAGES in match.ts, cvMatchMessage in limits/messages.ts)
// are built from them, so the two can't drift. The page shows an outcome's `message` only for a
// case this file does not know.
//
// Whether an attempt counted is never guessed here: every sentence that says so takes `counted`,
// the route's answer (wire.ts), and has a form for each value. Numbers come from the constants the
// code runs on (LIMITS, BUDGET_CAPS, MAX_CV_CHARS, constants.ts), never from the handoff's text.
//
// Browser-safe: imports only pure modules and types (words.test.ts walks the imports).

import { LIMITS } from "../../limits/rules";
import { BUDGET_CAPS } from "../budget-rules";
import { ANSWER_MAX_TOKENS, ANSWER_TIMEOUT_MS, MATCH_WORST_CASE_MS, PROFILE_MODEL, PROFILE_TIMEOUT_MS, REMOTE_TIMEOUT_MS } from "./constants";
import { MAX_CV_CHARS, MAX_PDF_BYTES } from "./redact";
import type { WireOutcome } from "./wire";

const rule = (scope: "ip" | "global") => {
  const r = LIMITS.cv_match.find((x) => x.scope === scope);
  if (!r) throw new Error(`LIMITS.cv_match has no ${scope} rule`);
  return r.max;
};

/** Matches a day per address (3) and for the whole site (30). */
export const MATCHES_A_DAY = rule("ip");
export const SITE_MATCHES_A_DAY = rule("global");
/** Spec §9's estimate, shown to visitors (design 10, decision 9). PR 10b replaces it with a measured figure. */
export const MATCH_COST = "$0.10";
/** The share of the CV limit at which the count appears (handoff 3.8: 90 %). */
export const CV_COUNT_FROM = Math.round(MAX_CV_CHARS * 0.9);

const n = (x: number) => x.toLocaleString("en");
const s = (ms: number) => Math.round(ms / 1_000);
const usd = (micros: number) => {
  const v = micros / 1_000_000;
  return `$${Number.isInteger(v) ? v : v.toFixed(2)}`;
};
const DAY_CAP = usd(BUDGET_CAPS.dayMicros);
const MONTH_CAP = usd(BUDGET_CAPS.monthMicros);
const TODAYS = `today’s ${MATCHES_A_DAY}`;

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
/** `1 January`, UTC. */
export const dayMonth = (d: Date) => `${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]}`;
const hhmm = (d: Date) => d.toISOString().slice(11, 16);
const isoDay = (d: Date) => d.toISOString().slice(0, 10);

/**
 * `, in 9 h 12 min`, computed from the browser's clock, or nothing when there is no clock yet (the
 * server's render) or it can't be trusted: negative, or over 31 days (handoff section 6).
 */
export function inTime(at: Date, now: Date | null): string {
  if (!now) return "";
  const ms = at.getTime() - now.getTime();
  if (!(ms > 0) || ms > 31 * 86_400_000) return "";
  const min = Math.ceil(ms / 60_000);
  const h = Math.floor(min / 60);
  return h > 0 ? `, in ${h} h ${min % 60} min` : `, in ${min} min`;
}

// ---- the form ----

export const FORM_WORDS = {
  title: "Match my CV",
  lead: "Paste your CV, or choose its PDF. A model reads it against the open jobs closest to it and says which fit, with each reason tied to a passage of the ad.",
  label: "Your CV, as text",
  hint: `Up to ${n(MAX_CV_CHARS)} characters, about five pages. Write in any language: the answer comes in the CV’s language.`,
  placeholder: "Paste the text of your CV here",
  filtersHeading: "Only look at jobs that pass these filters",
  filtersOptional: "(optional)",
  filtersLabel: "Filters for the match, optional",
  editorNote: "Filters narrow the jobs your CV is matched against. Nothing is sent until you press Match my CV.",
  privacyHeading: "Before you send it",
  privacy: [
    ["A PDF stays on this device.", "This browser takes the text out of it and puts it in the box above. The file is never sent: only the text in the box is, when you press Match my CV."],
    ["Where it goes.", "To Anthropic, whose models read it twice. Three search phrases drafted from it go to Voyage AI."],
    ["Where you can work from.", "The country you live in is read from the CV on every match. It filters the search only while “Read it from my CV” is chosen and no country or region filter is on; otherwise it is not used, and your own choice is. The place used goes to Anthropic too, and a country or region also goes to this site’s own search server, with the three phrases."],
    ["What is removed first.", "E-mail addresses, phone numbers and links, and the result says how many of each. Not your name or street address: delete those yourself if you prefer."],
    ["What is stored: nothing of the CV.", "Not its text, not the result. Only counters (tokens, cost, time) and a scramble of your network address that changes daily, for the limit. The result lives in this tab: a reload loses it."],
  ] as const,
  button: "Match my CV",
  margin: ["a match runs 2 model calls and 3 searches", `usually 8 to 20 s · about ${MATCH_COST}, paid by this site`, "kept afterwards: counters and a daily hash of your IP address", "a PDF is read in this browser, never sent"],
  /** Not in the handoff (PR 10d, decision 8): the page reads a stream, so it can't run without JavaScript. */
  noscript: "Matching needs JavaScript: the page reads the match as it runs. Without it, you can still",
  noscriptLink: "search the jobs",
} as const;

/**
 * A CV's PDF, read in this browser (handoff 11.5 and 11.7, PR 10k). `{file}` is File.name as given:
 * untrusted text, always a React text node. One exception to the handoff: a locked PDF has its own
 * sentence, the PRD's (#91), where the handoff folds it into "could not be read".
 */
export const PDF_WORDS = {
  or: "or",
  choose: "Choose a PDF",
  chooseAgain: "Choose another PDF",
  hint: `PDF, up to ${MAX_PDF_BYTES / 1024 / 1024} MB. Read on this device, never sent.`,
  reading: (file: string) => `Reading ${file}…`,
  loadingReader: "loading the PDF reader",
  page: (p: number, t: number) => `page ${p} of ${t}`,
  sourceBefore: "Text from ",
  sourceAfter: ". Check it: two-column CVs can come out in the wrong order. Your file stays on this device.",
  noText: "No text found in this PDF. Paste the text instead.",
  notPdf: (file: string) => `${file} is not a PDF. Save it as a PDF, or paste the text.`,
  tooLarge: (file: string, bytes: number) => `${file} is ${(bytes / 1024 / 1024).toFixed(1)} MB, over the limit of ${MAX_PDF_BYTES / 1024 / 1024} MB. Paste the text instead.`,
  locked: "This PDF is locked with a password. Paste the text instead.",
  unreadable: "This PDF could not be read. Paste the text instead.",
  readerFailed: "The PDF reader did not load. Check your connection and choose the file again, or paste the text.",
  replaceHeading: "Replace the text in the box?",
  replaceSentence: (file: string) => `It has text you wrote or changed. The text from ${file} would take its place, and yours would be lost.`,
  replaceYes: "Replace the text",
  replaceNo: "Keep my text",
  // The status region's words (11.7).
  liveReading: (file: string) => `Reading ${file}.`,
  liveFilled: (file: string, chars: number) => `Text from ${file} is in the box: ${n(chars)} characters. Check it before you match.`,
  liveKept: "Kept your text.",
  liveStillReading: (file: string) => `Still reading ${file}.`,
} as const;

/** Beside the button: `3 a day per address · 2 left today`. `left` null: the count is unknown. */
export function leftLine(left: number | null): string {
  const base = `${MATCHES_A_DAY} a day per address`;
  if (left === null) return base;
  return left <= 0 ? `${base} · none left today. Back at 00:00 UTC.` : `${base} · ${left} left today`;
}

/** The count under the box, from 90 % of the limit up to the limit; null otherwise. */
export function cvCount(length: number): string | null {
  return length >= CV_COUNT_FROM && length <= MAX_CV_CHARS ? `${n(length)} of ${n(MAX_CV_CHARS)} characters` : null;
}

/** What the live region says as the count grows: at 90 %, then every 500, then at the limit. */
export function cvCountAnnouncement(length: number): string | null {
  if (length < CV_COUNT_FROM) return null;
  if (length >= MAX_CV_CHARS) return "At the limit";
  const left = MAX_CV_CHARS - length;
  const step = Math.ceil(left / 500) * 500;
  return `${n(Math.min(step, MAX_CV_CHARS - CV_COUNT_FROM))} characters left`;
}

/** States 1 and 2: the error under the box. Counted as the server counts: String.length. */
export function cvError(cv: string): string | null {
  if (cv.length > MAX_CV_CHARS) return cvTooLong(cv.length, MAX_CV_CHARS);
  if (!cv.trim()) return CV_EMPTY;
  return null;
}
export const CV_EMPTY = "Paste your CV first: there is nothing to match yet.";
/** Beside the disabled button while the box is empty or only spaces (#180; PRD 002: disabled until there is text). */
export const MATCH_NEEDS_CV = "Paste or upload your CV to match.";
export const cvTooLong = (length: number, max: number) => `${n(length)} characters: ${n(length - max)} over the limit of ${n(max)}. Shorten it and match again.`;

// ---- what was removed (state 31) ----

export interface Removed {
  emails: number;
  phones: number;
  links: number;
}

const many = (k: number, word: string) => `${n(k)} ${word}${k === 1 ? "" : word.endsWith("s") ? "es" : "s"}`;
const andList = (l: string[]) => (l.length < 2 ? l.join("") : `${l.slice(0, -1).join(", ")} and ${l[l.length - 1]}`);
const removedParts = (r: Removed) =>
  (
    [
      [r.emails, "e-mail address"],
      [r.phones, "phone number"],
      [r.links, "link"],
    ] as const
  )
    .filter(([k]) => k > 0)
    .map(([k, w]) => many(k, w));

export function removedShort(r: Removed): string {
  const parts = removedParts(r);
  return parts.length ? `removed before sending: ${parts.join(" · ")}` : "removed before sending: nothing. No e-mail address, phone number or link was found";
}

export function removedLong(r: Removed): string {
  const parts = removedParts(r);
  return parts.length
    ? `Removed before your CV was sent: ${andList(parts)}. Everything else went as you wrote it, your name included.`
    : "Nothing was removed before your CV was sent: no e-mail address, phone number or link was found in it. That is not a check for personal details: your name, and anything written in a way the patterns miss, went as you wrote it.";
}

// ---- notices ----

export interface MatchNotice {
  heading: string;
  sentence: string;
  /** Reason lines, in the machine's voice, in order. */
  why: string[];
  /** The control the notice offers: "Try again" / "Match again" start a new match. */
  action: "try_again" | "match_again" | "switch_off" | null;
  /** A sentence in place of the action (state 25). */
  after?: string;
  /** The page's button is refused while this notice stands (limits and budgets). */
  refuses?: boolean;
}

export const countedSentence = (counted: boolean) => (counted ? `This attempt counted as one of ${TODAYS}.` : "This did not use one of your matches.");
const leftSuffix = (left: number | null) => (left === null ? "" : ` · ${left} left today`);

export const HEADINGS = {
  limitIp: "Today’s matches are used up for this address.",
  limitSite: "Today’s matches are used up for everyone.",
  budgetDay: "Matching is paused until tomorrow.",
  budgetMonth: (resetsAt: Date) => `Matching is paused until ${dayMonth(resetsAt)}.`,
  unavailable: "Matching is unavailable right now.",
  cancelled: "Match cancelled.",
  searchDown: "The match could not run: search is unavailable.",
  noJobs: "No open job matched your CV inside these filters.",
  noJobsUnfiltered: "No open job matched your CV.",
  answerFailed: "Couldn’t write the reasons this time.",
  wordsOnly: "Search by meaning was unavailable for this match.",
  profile: "Your CV could not be read this time.",
  cutOff: "The answer was cut off.",
  internal: "Something went wrong on our side.",
  notSaved: "This result is not saved.",
} as const;

type WireRefusal = Extract<WireOutcome, { status: "refused" }>["refusal"];
type LimiterRefusal = Exclude<WireRefusal, { reason: "cv_empty" | "cv_too_long" }>;

export interface NoticeContext {
  counted: boolean;
  /** Matches left today for this address, or null when unknown. */
  left: number | null;
  /** The browser's clock, or null on the server's render (the "in 9 h" part is then left out). */
  now: Date | null;
}

/** States 3 to 7: a refusal by the limiter, the budget or the configuration. */
export function refusalNotice(r: LimiterRefusal, ctx: NoticeContext): MatchNotice {
  switch (r.reason) {
    case "rate_limited": {
      const at = new Date(r.retryAt);
      if (r.scope === "ip") {
        return {
          heading: HEADINGS.limitIp,
          sentence: `Each address gets ${MATCHES_A_DAY} matches a day, because a match costs about ${MATCH_COST} and this site runs on a fixed budget. Search still works.`,
          why: [`${MATCHES_A_DAY} of ${MATCHES_A_DAY} used · back at ${hhmm(at)} UTC${inTime(at, ctx.now)}`],
          action: null,
          refuses: true,
        };
      }
      return {
        heading: HEADINGS.limitSite,
        sentence: `The site runs ${SITE_MATCHES_A_DAY} matches a day in all, because a match costs about ${MATCH_COST} and this site runs on a fixed budget. ${ctx.counted ? `You did nothing wrong, but this attempt counted as one of ${TODAYS}.` : "You did nothing wrong, and this did not use one of yours."} Search still works.`,
        why: [`${SITE_MATCHES_A_DAY} of ${SITE_MATCHES_A_DAY} used across all visitors · back at ${hhmm(at)} UTC${inTime(at, ctx.now)}`],
        action: null,
        refuses: true,
      };
    }
    case "budget_exhausted": {
      const at = new Date(r.resetsAt);
      return r.period === "day"
        ? {
            heading: HEADINGS.budgetDay,
            sentence: `Today’s budget for model calls is spent. ${countedSentence(ctx.counted)} Search still works, with filters set by hand.`,
            why: [`${DAY_CAP} a day · back at ${hhmm(at)} UTC${inTime(at, ctx.now)}`],
            action: null,
            refuses: true,
          }
        : {
            heading: HEADINGS.budgetMonth(at),
            sentence: `This month’s budget for model calls is spent. ${countedSentence(ctx.counted)} Search still works, with filters set by hand.`,
            why: [`${MONTH_CAP} a month · back on ${isoDay(at)} at ${hhmm(at)} UTC`],
            action: null,
            refuses: true,
          };
    }
    case "unavailable":
      return r.cause === "database"
        ? {
            heading: HEADINGS.unavailable,
            // Handoff decision E: the route's `counted` says what the outcome alone could not.
            sentence: `The counter that enforces the limits could not be reached, so no match can start. Nothing was sent anywhere. Search still works. ${countedSentence(ctx.counted)}`,
            why: ["limits unreachable · no model was called"],
            action: "try_again",
          }
        : {
            heading: HEADINGS.unavailable,
            sentence: `This deployment is not set up to run matches, so none can start. ${ctx.counted ? `Nothing was sent anywhere, but this attempt counted as one of ${TODAYS}.` : "Nothing was sent anywhere, and this did not use one of your matches."} Search still works.`,
            why: ["not configured · no model was called"],
            action: null,
          };
    case "call_exceeds_budget":
      return {
        heading: HEADINGS.unavailable,
        // Handoff question B, decided by the CTO: a fault of this site, and no advice to shorten the CV.
        sentence: `One model call of this match would cost more than this site’s budget allows for a single call. That is a fault in this site, not in your CV. Nothing was sent anywhere. Search still works. ${countedSentence(ctx.counted)}`,
        why: [`call refused: worst case $${r.worstCaseUsd} is over the cap`],
        action: null,
      };
  }
}

/** The text of a refusal for the server's `message` field: the heading and the sentence. */
export function refusalMessage(r: LimiterRefusal, counted = false): string {
  const notice = refusalNotice(r, { counted, left: null, now: null });
  return `${notice.heading} ${notice.sentence}`;
}

/**
 * State 8: the visitor cancelled. The match goes on, on the server, and may still give its slot back
 * (match.ts header). The page has stopped listening, so it claims no count and shows no number.
 */
export function cancelledNotice(): MatchNotice {
  return {
    heading: HEADINGS.cancelled,
    sentence: `Your CV is still in the box. The cancelled match usually still counts as one of ${TODAYS}: it goes on without you, and only some failures on our side give it back.`,
    why: [],
    action: null,
  };
}

const withCount = (base: string, counted: boolean, yes: string, no: string) => `${base}${counted ? yes : no}`;

/** State 9: the search failed after the first model read the CV. */
export function searchNotice(reason: "unavailable" | "invalid_input", removed: Removed, ctx: NoticeContext): MatchNotice {
  // Issue #179: when the service couldn't serve the match, the address got its slot back (match.ts).
  const counted = ctx.counted ? `The first model had already read your CV, so this attempt counted as one of ${TODAYS}.` : countedSentence(false);
  const sentence = `The search service gave no usable answer, so there were no jobs to read your CV against. ${counted} Your CV is still in the box.${reason === "invalid_input" ? " If filters are on, switch them off before you match again." : ""}`;
  const why = reason === "invalid_input" ? "search: the request was refused as malformed · a fault in this site or in the filters" : "search: unavailable · 3 searches, each that failed retried once";
  return { heading: HEADINGS.searchDown, sentence, why: [`${why}${leftSuffix(ctx.left)}`, removedShort(removed)], action: "try_again" };
}

/** State 10: no job inside the filters. */
export function noJobsNotice(filtered: boolean, wordsOnly: boolean, removed: Removed, ctx: NoticeContext): MatchNotice {
  const counted = withCount("The first model had already read your CV, ", ctx.counted, `so this attempt counted as one of ${TODAYS}.`, "but this did not use one of your matches.");
  const sentence = filtered
    ? `The three searches drafted from your CV found nothing inside these filters, so there was nothing for the second model to read. ${counted} Switch a filter off and match again.`
    : `The three searches drafted from your CV found no job, so there was nothing for the second model to read. ${counted}`;
  return {
    heading: filtered ? HEADINGS.noJobs : HEADINGS.noJobsUnfiltered,
    sentence: wordsOnly ? `${sentence} Search by meaning was unavailable, so the jobs were looked for by word matching only.` : sentence,
    why: [`0 jobs found by 3 searches · ${wordsOnly ? "words only" : "hybrid"}${leftSuffix(ctx.left)}`, removedShort(removed)],
    action: filtered ? "switch_off" : null,
  };
}

type ProfileFailure = Extract<WireOutcome, { step: "profile" }>["failure"];
type Spend = Extract<WireOutcome, { step: "profile" }>["spend"];

const INVALID_DETAIL: Record<Extract<ProfileFailure, { reason: "invalid_output" }>["detail"], string> = {
  truncated: "cut off at its output limit",
  unexpected_stop: "stopped in a way this site does not handle",
  no_text: "it held no text",
  not_json: "not the expected format",
  schema: "not the expected fields",
};

/** The model a call went to: the one that answered, from `spend`, else the fallback name. */
const modelOf = (spend: Spend, kind: "cv_profile" | "cv_answer", fallback: string) => [...spend.calls].reverse().find((c) => c.kind === kind)?.model ?? fallback;

/** State 24: the first model gave no usable profile. Null for a failure this file does not know. */
export function profileNotice(f: ProfileFailure, removed: Removed, spend: Spend, ctx: NoticeContext): MatchNotice | null {
  const model = modelOf(spend, "cv_profile", PROFILE_MODEL);
  const frame = (what: string, after = "") =>
    `The match stops at its first step, where a small model drafts a profile and three search phrases from your CV: ${what}. No jobs were searched. Your CV is still in the box. ${countedSentence(ctx.counted)}${after}`;
  const left = leftSuffix(ctx.left);
  const notice = (what: string, why: string, action: MatchNotice["action"], after = ""): MatchNotice => ({
    heading: HEADINGS.profile,
    sentence: frame(what, after),
    why: [`${why}${left}`, removedShort(removed)],
    action,
  });
  switch (f.reason) {
    case "model_refused":
      return notice("the model declined to read it", `${model} declined · stop_reason “refusal”${f.category !== null ? ` · category ${f.category}` : ""}`, null, " The same text is likely to be declined again.");
    case "timeout":
      return notice(`the model did not answer within ${s(PROFILE_TIMEOUT_MS)} seconds`, `${model} · no answer after ${s(PROFILE_TIMEOUT_MS)} s · the request was stopped`, "try_again");
    case "api_error":
      return notice("the model’s API answered with an error", f.status === null ? `${model} · the connection failed` : `${model} · API error, status ${f.status}`, "try_again");
    case "invalid_output":
      return notice("the model’s answer could not be used", `${model} · answer not usable: ${INVALID_DETAIL[f.detail]}`, "try_again");
    default:
      return null;
  }
}

/** State 30: a fault of ours. `counted` null: no outcome came back, so the page can't tell. */
export function internalNotice(counted: boolean | null): MatchNotice {
  const tail = counted === null ? `This site cannot tell from here whether the attempt counted as one of ${TODAYS}.` : countedSentence(counted);
  return {
    heading: HEADINGS.internal,
    sentence: `The match stopped on a fault in this site, not because of your CV. Your CV is still in the box, and nothing of it was stored. ${tail}`,
    why: ["internal error · no detail is available"],
    action: "try_again",
  };
}

type Matched = Extract<WireOutcome, { status: "matched" }>;
type AnswerFailure = Extract<Matched["answer"], { ok: false }>["failure"];

/** States 11 to 13, 25 and 26: the jobs came back without reasons. Null for a case not known here. */
export function answerFailedNotice(f: AnswerFailure, jobs: number, removed: Removed, spend: Spend, ctx: NoticeContext): MatchNotice | null {
  const model = modelOf(spend, "cv_answer", "the answer model");
  const one = jobs === 1;
  const sentence = (what: string) =>
    `The search found ${one ? "the one job" : `the ${n(jobs)} jobs`} closest to your CV, but ${what}. ${one ? "It is" : "They are"} listed below with the passage that matched best. Nothing was retried, and ${ctx.counted ? `this attempt counted as one of ${TODAYS}` : "this did not use one of your matches"}.`;
  const build = (what: string, why: string, action: MatchNotice["action"], after?: string): MatchNotice => ({
    heading: HEADINGS.answerFailed,
    sentence: sentence(what),
    why: [why, removedShort(removed)],
    action,
    ...(after ? { after, refuses: true } : {}),
  });
  switch (f.reason) {
    case "model_refused":
      return build("the model declined to answer", `${model} declined · stop_reason “refusal”${f.category !== null ? ` · category ${f.category}` : ""}`, "match_again");
    case "timeout":
      return build(`the model did not answer within ${s(ANSWER_TIMEOUT_MS)} seconds`, `${model} · no answer after ${s(ANSWER_TIMEOUT_MS)} s · the request was stopped`, "match_again");
    case "api_error":
      return build("the model’s API answered with an error", f.status === null ? `${model} · the connection failed` : `${model} · API error, status ${f.status}`, "match_again");
    case "invalid_output":
      return build(
        "the model’s answer could not be used",
        f.detail === "no_text" ? `${model} · the answer held no text` : `${model} · the answer stopped in a way this site does not handle`,
        "match_again",
      );
    case "not_allowed": {
      const r = f.refusal;
      if (r.reason === "budget_exhausted") {
        const at = new Date(r.resetsAt);
        return r.period === "day"
          ? build(
              "today’s budget for model calls ran out before the second model could be asked",
              `${DAY_CAP} a day spent · the second model was not called · matching is back at ${hhmm(at)} UTC${inTime(at, ctx.now)}`,
              null,
              "Matching is paused until tomorrow, so a new match cannot start now. Search still works, with filters set by hand.",
            )
          : build(
              "this month’s budget for model calls ran out before the second model could be asked",
              `${MONTH_CAP} a month spent · the second model was not called · matching is back on ${isoDay(at)} at ${hhmm(at)} UTC`,
              null,
              `Matching is paused until ${dayMonth(at)}, so a new match cannot start now. Search still works, with filters set by hand.`,
            );
      }
      if (r.reason === "unavailable" || r.reason === "call_exceeds_budget") {
        return build("the second model could not be asked, because this site’s budget could not be checked", "budget check failed · the second model was not called", "match_again");
      }
      return null;
    }
    default:
      return null;
  }
}

/** "Match again" on the failed list, beside the button. */
export const matchAgainLine = (left: number | null) =>
  left === null ? `Uses another of ${TODAYS}. Your CV is still held in this tab.` : `Uses 1 of your ${left} left today. Your CV is still held in this tab.`;

// ---- the result ----

/** The "not saved" notice at the top of a result (3.10). */
export function notSavedNotice(left: number | null, removed: Removed): MatchNotice {
  return {
    heading: HEADINGS.notSaved,
    sentence: `It lives in this tab: reload or leave the page and it is gone. Matching again uses another of ${TODAYS}. Ads open in a new tab.`,
    why: [...(left === null ? [] : [`${left <= 0 ? "none" : left} of ${MATCHES_A_DAY} left today`]), removedShort(removed)],
    action: null,
  };
}

/** State 27. `unreached`: jobs after the last section the model wrote. */
export function cutOffNotice(unreached: number): MatchNotice {
  const middle = unreached === 0 ? "The" : `It did not get to ${unreached === 1 ? "the last job" : `the last ${n(unreached)} jobs`}, and the`;
  return {
    heading: HEADINGS.cutOff,
    sentence: `The model reached its output limit before it finished. ${middle} last section it wrote may stop mid-sentence. Matching again uses another of ${TODAYS}, and may be cut off again.`,
    why: [`stopped at the output limit of ${n(ANSWER_MAX_TOKENS)} tokens · stop_reason “max_tokens”`],
    action: null,
  };
}

/** State 14. */
export function wordsOnlyNotice(reason: "no-embedder" | "embedder-failed"): MatchNotice {
  return {
    heading: HEADINGS.wordsOnly,
    sentence: "The jobs below were found by word matching on the three search phrases, so a job that says it in other words may be missing. The reasons are still read from each ad.",
    why: [reason === "embedder-failed" ? "The embedding provider failed on at least one of the three searches." : "No embedding provider is set up on this deployment."],
    action: null,
  };
}

// ---- the wait (3.9) ----

export const WAIT_WORDS = {
  title: "Matching your CV",
  lead: (chars: number) => `${n(chars)} characters, held in this tab only.`,
  steps: (jobs: number | null) =>
    [
      {
        name: "Reading your CV",
        text: `A small model drafts a short profile and three search phrases. E-mail addresses, phone numbers and links are removed first. It gives up after ${s(PROFILE_TIMEOUT_MS)} seconds.`,
      },
      {
        name: jobs === null ? "Searching the jobs" : `Searching ${n(jobs)} jobs`,
        text: `Three searches, by meaning and by words. The 8 closest jobs go to the next step. Each search gives up after ${s(REMOTE_TIMEOUT_MS)} seconds, and one that fails is tried once more.`,
      },
      {
        name: "Writing the reasons",
        text: `A larger model reads those jobs against your CV. This is the long step. The answer arrives whole, not word by word. It gives up after ${s(ANSWER_TIMEOUT_MS)} seconds, and you then get the jobs without reasons.`,
      },
    ] as const,
  usually: `Usually 8 to 20 seconds in all, and ${s(MATCH_WORST_CASE_MS)} at the very most.`,
  slowHeading: "Taking longer than usual.",
  slow: `Writing the reasons gives up ${s(ANSWER_TIMEOUT_MS)} seconds after it started, and the page then shows the jobs without reasons. The whole match takes ${s(MATCH_WORST_CASE_MS)} seconds at the very most.`,
  /** Over this many seconds in all, the wait says it is slow (handoff state 23). */
  slowAfterS: 20,
  keepOpen: "Keep this tab open: the result arrives here and is saved nowhere. Meanwhile you can",
  searchLink: "search the jobs in a new tab",
  cancel: "Cancel",
  cancelNote: `Cancelling stops the wait and brings back the form with your CV. The match usually still counts as one of ${TODAYS}.`,
} as const;
