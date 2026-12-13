// The pure parts of the two PR 1b measuring scripts (measure-hop.ts, measure-cold-limit.ts):
// summaries and argument parsing. They print numbers only: no URL, host or secret ever reaches a
// line built here, because none is passed in.

/** Median and worst of a list of milliseconds, rounded to whole ms. Null for an empty list. */
export function summarise(ms: readonly number[]): { n: number; median: number; worst: number } | null {
  if (ms.length === 0) return null;
  const sorted = [...ms].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  const median = sorted.length % 2 === 1 ? sorted[mid]! : (sorted[mid - 1]! + sorted[mid]!) / 2;
  return { n: sorted.length, median: Math.round(median), worst: Math.round(sorted[sorted.length - 1]!) };
}

/** "median 41 ms, worst 97 ms (n=20)", or "no successful sample". */
export function summaryLine(ms: readonly number[]): string {
  const s = summarise(ms);
  return s ? `median ${s.median} ms, worst ${s.worst} ms (n=${s.n})` : "no successful sample";
}

/** "failed 2 (timeout 1, unauthorized 1)" or "failed 0". Kinds only. */
export function failureLine(kinds: readonly string[]): string {
  if (kinds.length === 0) return "failed 0";
  const counts = new Map<string, number>();
  for (const k of kinds) counts.set(k, (counts.get(k) ?? 0) + 1);
  return `failed ${kinds.length} (${[...counts].map(([k, n]) => `${k} ${n}`).join(", ")})`;
}

/** The value after `flag`, or undefined. */
function flagValue(args: readonly string[], flag: string): string | undefined {
  const i = args.indexOf(flag);
  return i >= 0 ? args[i + 1] : undefined;
}

/** A positive number for `flag`, `fallback` when absent; throws for anything else. */
export function positiveNumber(args: readonly string[], flag: string, fallback?: number): number {
  const raw = flagValue(args, flag);
  if (raw === undefined) {
    if (fallback === undefined) throw new Error(`${flag} is required`);
    return fallback;
  }
  const n = Number(raw);
  if (!Number.isFinite(n) || n <= 0) throw new Error(`${flag} must be a positive number`);
  return n;
}

/** `--mode text|hybrid` for the hop measurement; text by default, so it spends no Voyage tokens. */
export function hopMode(args: readonly string[]): "text" | "hybrid" {
  const raw = flagValue(args, "--mode") ?? "text";
  if (raw !== "text" && raw !== "hybrid") throw new Error("--mode must be text or hybrid");
  return raw;
}
