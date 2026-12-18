// The example match at /match/example (PRD 006, issue #70). PR 10j.
//
// Two sources, one shape (ExampleFile):
//
//   "today"     a synthetic CV matched once a day against the real corpus (PRD 006 option b): the
//               cron route (daily.ts, PR 10l) stores it in the app database (store.ts). Real jobs,
//               so its View ad and Apply links are live.
//   "fallback"  the committed recording (fallback.json), made by scripts/match-example.ts from the
//               replay of fixtures/cv/backend-payments.txt on the synthetic fixture corpus. Invented
//               jobs, so its links go nowhere and the page shows none.
//
// pickExample prefers "today" when it parses and was made today or yesterday (UTC); otherwise the
// fallback. A "today" file that fails the schema is treated as missing, never shown half-valid.
//
// Pure data and zod: no database, no model client, no limiter (example.test.ts walks the imports).

import { z } from "zod";
import { wireOutcomeSchema } from "../../llm/match/wire";

export const EXAMPLE_VERSION = 1;

const matchedOutcome = wireOutcomeSchema.refine((o) => o.status === "matched" && o.answer.ok, { message: "an example is a matched outcome with an answer" });

export const exampleFileSchema = z.strictObject({
  version: z.literal(EXAMPLE_VERSION),
  kind: z.enum(["today", "fallback"]),
  /** When the match ran (ISO). Also the page's "now", so a job's age reads as it did then. */
  madeAt: z.iso.datetime(),
  /** Whether the jobs are real ads with live links (only "today" can say yes). */
  jobsAreReal: z.boolean(),
  cv: z.strictObject({ title: z.string().min(1), text: z.string().min(1) }),
  /** Jobs in the corpus the match searched, for "N jobs searched"; null when unknown. */
  searched: z.number().int().min(0).nullable(),
  outcome: matchedOutcome,
});

export type ExampleFile = z.infer<typeof exampleFileSchema>;
export type ExampleOutcome = Extract<ExampleFile["outcome"], { status: "matched" }>;

// ---- the committed form: long repeated strings stored once ----
//
// A matched outcome repeats each cited passage once per citation, and each citation twice (the
// line's spans and its CV/Job pair's): 105 KB for the fallback, compact. Stored once each, a string
// of PACK_MIN_CHARS or more that appears more than once becomes {"$s": index}. 60 KB. The schema
// checks the unpacked document, so a broken table fails the parse, never the page.

export const PACK_MIN_CHARS = 40;

export interface Packed {
  strings: string[];
  doc: unknown;
}

const isPacked = (raw: unknown): raw is Packed =>
  typeof raw === "object" && raw !== null && Array.isArray((raw as Packed).strings) && "doc" in raw && Object.keys(raw).length === 2;

const isRef = (v: unknown): v is { $s: number } => typeof v === "object" && v !== null && !Array.isArray(v) && Object.keys(v).length === 1 && Number.isInteger((v as { $s: unknown }).$s);

export function packStrings(doc: unknown): Packed {
  const seen = new Map<string, number>();
  const count = (v: unknown): void => {
    if (typeof v === "string") {
      if (v.length >= PACK_MIN_CHARS) seen.set(v, (seen.get(v) ?? 0) + 1);
    } else if (Array.isArray(v)) v.forEach(count);
    else if (typeof v === "object" && v !== null) Object.values(v).forEach(count);
  };
  count(doc);
  const strings = [...seen].filter(([, n]) => n > 1).map(([s]) => s);
  const index = new Map(strings.map((s, i) => [s, i]));
  const pack = (v: unknown): unknown => {
    if (typeof v === "string") return index.has(v) ? { $s: index.get(v) } : v;
    if (Array.isArray(v)) return v.map(pack);
    if (typeof v === "object" && v !== null) {
      if (isRef(v)) throw new Error("a document that already holds a {$s} object can't be packed");
      return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, pack(x)]));
    }
    return v;
  };
  return { strings, doc: pack(doc) };
}

/** The document with every {"$s": i} replaced by its string. An index out of range throws. */
export function unpackStrings(p: Packed): unknown {
  const un = (v: unknown): unknown => {
    if (isRef(v)) {
      const s = p.strings[v.$s];
      if (typeof s !== "string") throw new Error(`no string ${v.$s} in the table`);
      return s;
    }
    if (Array.isArray(v)) return v.map(un);
    if (typeof v === "object" && v !== null) return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, un(x)]));
    return v;
  };
  return un(p.doc);
}

/** The parsed file (packed or plain), or null when it does not match the schema. */
export function parseExample(raw: unknown): ExampleFile | null {
  let doc = raw;
  if (isPacked(raw)) {
    try {
      doc = unpackStrings(raw);
    } catch {
      return null;
    }
  }
  const r = exampleFileSchema.safeParse(doc);
  return r.success ? r.data : null;
}

const DAY_MS = 86_400_000;
const utcDay = (d: Date) => Math.floor(d.getTime() / DAY_MS);

/** Made today or yesterday, UTC (PRD 006: "Its date is today or yesterday"). Never from the future. */
export function isFresh(madeAt: string, now: Date): boolean {
  const made = new Date(madeAt);
  if (made.getTime() > now.getTime()) return false;
  const age = utcDay(now) - utcDay(made);
  return age === 0 || age === 1;
}

/**
 * The example to show: today's when it is valid, of kind "today" and fresh; else the fallback.
 * The fallback is committed and must parse: a broken one throws (the build fails, not the visitor).
 */
export function pickExample(today: unknown, fallback: unknown, now: Date): ExampleFile {
  const t = today === null || today === undefined ? null : parseExample(today);
  if (t && t.kind === "today" && isFresh(t.madeAt, now)) return t;
  const f = parseExample(fallback);
  if (!f) throw new Error("the committed example does not match the schema: run pnpm match:example");
  if (f.kind !== "fallback") throw new Error("the committed example is not of kind fallback");
  return f;
}

/** The matched outcome, narrowed (the schema's refine already guarantees it). */
export function outcomeOf(e: ExampleFile): ExampleOutcome {
  if (e.outcome.status !== "matched") throw new Error("not a matched outcome");
  return e.outcome;
}
