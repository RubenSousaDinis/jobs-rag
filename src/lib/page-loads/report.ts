// The text `pnpm visits` prints, for the CMO. PR 13e, #10.

import { parseArgs } from "node:util";
import type { DayCount, PageLoadCounts } from "./store";

export function parseDays(args: string[]): number {
  const { values } = parseArgs({ args, options: { days: { type: "string", default: "14" } } });
  const days = Number(values.days);
  if (!/^\d+$/.test(values.days) || days < 1 || days > 3650) throw new Error("--days must be a whole number from 1 to 3650");
  return days;
}

const NOTES = `(none)        no referrer was sent: a typed address, a bookmark, most apps, a link that hides it
(own)         a page of this site: the links in its header and footer, for example
(unreadable)  neither a public website nor an Android app
(other)       sites and apps past the first 200 of that day, about

An Android app shows as its package name, such as com.linkedin.android.

Why approximate:
- Only pages opened as documents count. A search typed on the site and the logo's link stay in the
  open one, so /search here is far from the number of searches.
- Crawlers that name themselves are left out. One that passes for a browser is counted.
- Reloads count again, and nothing here tells one person from another: these are loads, not people.
- A page the browser fetched ahead isn't counted, even if it is shown afterwards.
- A visitor can write any referrer, and a load is lost when the database doesn't answer.
- A day with no line had no counted load: nobody came, or the counter was off or not working.`;

const table = (title: string, counts: readonly DayCount[]) =>
  [title, ...counts.map((c) => `${c.day}  ${String(c.loads).padStart(5)}  ${c.name}`)].join("\n");

export function formatReport({ byPath, byReferrer }: PageLoadCounts, days: number): string {
  const span = days === 1 ? "today (UTC)" : `the last ${days} UTC days, today included`;
  const counts = byPath.length === 0 ? ["No page load was counted in these days."] : [table("By day and path", byPath), table("By day and referring site or app", byReferrer)];
  return [`Page loads in ${span}. The counts are approximate (see the end).`, ...counts, NOTES].join("\n\n");
}
