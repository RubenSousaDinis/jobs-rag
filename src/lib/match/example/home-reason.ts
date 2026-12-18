// The one example reason the home page shows under its search box (design 14 handoff 5). PR 7c.
//
// It is read, never written: the newest daily example (loadExample, the same read /match/example
// makes), else the committed fallback. No model client, no limiter, no ledger. The Job line is the
// ad's cited sentence cut from the passage by the citation's own marks, never the model's Job text,
// which may paraphrase: the card promises the ad's words.

import "server-only";
import { safeHref } from "../../ui/format";
import { validMarks, type Mark } from "../../ui/match-view";
import { outcomeOf, parseExample, type ExampleFile } from "./example";
import fallback from "./fallback.json";
import { loadExample, readTodayFromAppDb, type LoadOptions } from "./load";

export interface HomeReason {
  /** Today's example on real jobs: the "today" caption and the View the ad link. */
  real: boolean;
  /** Which example it came from: the cache keeps a fallback for minutes, today's for the hour. */
  source: ExampleFile["kind"];
  jobId: string;
  title: string;
  company: string;
  /** The CV side, as the model wrote it. */
  cv: string;
  /** The cited sentence: `passage.slice(mark.start, mark.end)`. */
  sentence: string;
  /** The part of the cited passage shown: the sentence's paragraph and the ones after it (cutPassage). */
  passage: string;
  mark: Mark;
  /** Paragraphs of the passage left out before and after: the card shows an ellipsis for each. */
  cut: { before: boolean; after: boolean };
  /** The passage's section name; "" when it has none. */
  section: string;
  /** The ad, https only, and only when the jobs are real. */
  jobUrl: string | null;
}

/**
 * Handoff 5.2: the first strong fit's first CV / Job reason whose Job side cites a sentence of this
 * job's own ad (no facts sentence, no other job's ad) that /match would mark. Null when none does.
 */
export function pickReason(e: ExampleFile): HomeReason | null {
  const real = e.kind === "today" && e.jobsAreReal;
  for (const j of outcomeOf(e).jobs) {
    const a = j.assessment;
    if (a?.parsed !== true || a.verdict !== "strong") continue;
    for (const line of a.reasons) {
      if (line.pair === null) continue;
      for (const span of line.pair.job.spans) {
        for (const c of span.citations) {
          if (c.includesFacts || !c.sameJobAsSection) continue;
          for (const b of c.blocks) {
            if (b.kind !== "ad" || b.cited.kind !== "sentences") continue;
            // The same check /match makes before it marks: a mark that fails it is never shown.
            const mark = validMarks(b.cited.marks, b.text.length)[0];
            if (!mark) continue;
            const sentence = b.text.slice(mark.start, mark.end).trim();
            if (!sentence) continue;
            const start = b.text.indexOf(sentence, mark.start);
            const shown = cutPassage(b.text, { start, end: start + sentence.length });
            return {
              real,
              source: e.kind,
              jobId: j.job.jobId,
              title: j.job.title,
              company: j.job.company.name,
              cv: line.pair.cv.text,
              sentence,
              passage: shown.text,
              mark: shown.mark,
              cut: shown.cut,
              section: b.section,
              jobUrl: real ? safeHref(j.job.jobUrl) : null,
            };
          }
        }
      }
    }
  }
  return null;
}

/**
 * Above this, paragraphs after the sentence's are left out. The fold holds the card's button at
 * 1280 × 800 with the passage open (handoff 3); a whole passage (the fallback's is 778 characters)
 * pushes it below.
 */
export const PASSAGE_CHARS = 320;

/**
 * The part of a passage the home card shows: the paragraph (blank-line separated) that holds the
 * mark, whole, then the following paragraphs while the text stays within PASSAGE_CHARS. Cut only
 * at blank lines, so no sentence of the ad is ever shown in part.
 */
export function cutPassage(text: string, mark: Mark): { text: string; mark: Mark; cut: { before: boolean; after: boolean } } {
  const gap = "\n\n";
  const prev = text.lastIndexOf(gap, mark.start);
  const from = prev === -1 ? 0 : prev + gap.length;
  let to = text.indexOf(gap, mark.end);
  if (to === -1) to = text.length;
  for (;;) {
    if (to === text.length) break;
    const next = text.indexOf(gap, to + gap.length);
    const end = next === -1 ? text.length : next;
    if (end - from > PASSAGE_CHARS) break;
    to = end;
  }
  return { text: text.slice(from, to), mark: { start: mark.start - from, end: mark.end - from }, cut: { before: from > 0, after: to < text.length } };
}

/** Handoff 5.3: today's reason, else the fallback's. The fallback must yield one (home-reason.test.ts). */
export async function homeReason(now: Date, readToday: () => Promise<unknown> = readTodayFromAppDb, opts: LoadOptions = {}): Promise<HomeReason> {
  const e = await loadExample(now, readToday, opts);
  const r = (e.kind === "today" ? pickReason(e) : null) ?? pickReason(parseExample(fallback)!);
  if (!r) throw new Error("the committed example has no reason the home page can show: run pnpm match:example");
  return r;
}

/** The home page renders per request; the example changes once a day. Hourly, as /match/example. */
export const HOME_REASON_TTL_MS = 3_600_000;
/**
 * A fallback is kept for minutes only: it may stand for a read that failed or timed out (a cold
 * database), and a real example should replace the "invented" caption soon, not in an hour.
 */
export const HOME_FALLBACK_TTL_MS = 5 * 60_000;
/**
 * The landing page waits at most this long for the read on a cold instance, then shows the
 * fallback. /match/example can wait longer: it is revalidated in the background.
 */
export const HOME_READ_MS = 1_000;

let cached: { reason: HomeReason; until: number } | null = null;

/** homeReason, cached in this instance's memory (as homeCorpus caches the corpus). */
export async function cachedHomeReason(now = new Date(), readToday: () => Promise<unknown> = readTodayFromAppDb): Promise<HomeReason> {
  if (cached && cached.until > now.getTime()) return cached.reason;
  const reason = await homeReason(now, readToday, { timeoutMs: HOME_READ_MS });
  cached = { reason, until: now.getTime() + (reason.source === "today" ? HOME_REASON_TTL_MS : HOME_FALLBACK_TTL_MS) };
  return reason;
}

/** Tests only. */
export function resetHomeReasonCache(): void {
  cached = null;
}
