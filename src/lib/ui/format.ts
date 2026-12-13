// Number, date and money formats of the search screens. PR 7; handoff sections 5 and 6.
// Pure: no server imports, no reading of the clock (callers pass `now`).

/** `4,191`. */
export const count = (n: number) => n.toLocaleString("en");

/** ≥ 10 ms: a whole number with a thousands separator; under 10: one decimal. */
export function ms(n: number): string {
  return `${n >= 10 ? Math.round(n).toLocaleString("en") : n.toFixed(1)} ms`;
}

export const score = (n: number) => n.toFixed(4);

/** A share of passages (0–1) as a percentage with one decimal; null is "none". */
export const share = (df: number | null) => (df === null ? "none" : `${(df * 100).toFixed(1)}%`);

export function ordinal(n: number): string {
  const mod100 = n % 100;
  const suffix = mod100 > 10 && mod100 < 14 ? "th" : (["th", "st", "nd", "rd"][n % 10] ?? "th");
  return `${n}${suffix}`;
}

const DAY_MS = 86_400_000;

/** Whole days between an ISO date and now, never negative (a clock a little behind is "today"). */
export function daysSince(iso: string, now: Date): number {
  return Math.max(0, Math.floor((now.getTime() - Date.parse(iso)) / DAY_MS));
}

/** `today` · `yesterday` · `{d} days ago` (under 60) · `{n} months ago` (under 365) · `over a year ago`. */
export function ageText(days: number): string {
  if (days < 1) return "today";
  if (days === 1) return "yesterday";
  if (days < 60) return `${days} days ago`;
  if (days < 365) return `${Math.round(days / 30)} months ago`;
  return "over a year ago";
}

const k = (eur: number) => `€${Math.round(eur / 1000).toLocaleString("en")}k`;

/**
 * M9: the euro line after the published pay, when the published figure is not already euros a year.
 * Shown when `maxEur` is not null and the published text has no "€" or names an hourly, daily,
 * weekly or monthly rate; alone when nothing was published but `maxEur` is known.
 */
export function euroLine(salary: { published: string | null; minEur: number | null; maxEur: number | null }): string | null {
  const { published, minEur, maxEur } = salary;
  if (maxEur === null && minEur === null) return null;
  if (published !== null && published.includes("€") && !/per (hour|day|week|month)/i.test(published)) return null;
  if (minEur !== null && maxEur !== null) return k(minEur) === k(maxEur) ? `≈ ${k(maxEur)} a year` : `≈ ${k(minEur)} – ${k(maxEur)} a year`;
  return maxEur !== null ? `≈ up to ${k(maxEur)} a year` : `≈ from ${k(minEur!)} a year`;
}

/**
 * The URL a link may point to, or null. Ad URLs come from the employer's board and are untrusted:
 * only `https:` passes (handoff section 1), so `javascript:`, `data:` and plain `http:` render no link.
 */
export function safeHref(url: string | null | undefined): string | null {
  if (!url) return null;
  try {
    const parsed = new URL(url);
    return parsed.protocol === "https:" ? parsed.href : null;
  } catch {
    return null;
  }
}

/** `14:00`, in UTC. */
export function utcTime(d: Date): string {
  return d.toISOString().slice(11, 16);
}

/** `10 Dec 2026, 06:10 UTC`. */
export function utcDateTime(iso: string): string {
  const d = new Date(iso);
  const months = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  return `${d.getUTCDate()} ${months[d.getUTCMonth()]} ${d.getUTCFullYear()}, ${utcTime(d)} UTC`;
}

/** `“a”`, `“a” and “b”`, `“a”, “b” and “c”`. */
export function quotedList(words: readonly string[]): string {
  const q = words.map((w) => `“${w}”`);
  return q.length < 3 ? q.join(" and ") : `${q.slice(0, -1).join(", ")} and ${q[q.length - 1]}`;
}
