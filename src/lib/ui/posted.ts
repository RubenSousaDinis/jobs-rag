// When a result card says its ad was posted (PRD 008, flow 4). PR 7f.
//
// Up to 90 days the date is plain information; past it, the age in words is the warning, so it is
// set muted and says how long ("Posted 8 months ago"). Pure: callers pass `now`.

import { ageText, daysSince } from "./format";

/** An ad older than this many whole days shows its age in words instead of its date. */
export const OLD_AFTER_DAYS = 90;

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

export interface PostedLabel {
  text: string;
  /** Older than OLD_AFTER_DAYS: shown muted. */
  old: boolean;
}

export function postedLabel(publishedAt: string | null, now: Date): PostedLabel | null {
  if (publishedAt === null) return null;
  const days = daysSince(publishedAt, now);
  if (days > OLD_AFTER_DAYS) return { text: `Posted ${ageText(days)}`, old: true };
  const d = new Date(publishedAt);
  return { text: `Posted ${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]}`, old: false };
}
