// The UTC calendar day. Its own file (PR 13e) so that src/proxy.ts, which runs before every page, doesn't
// load the daily example's schemas for one line: they made its code 113 KB bigger.

/** The UTC calendar day of an instant, as Postgres' `date` text: "2026-12-15". */
export const utcDayOf = (d: Date): string => d.toISOString().slice(0, 10);
