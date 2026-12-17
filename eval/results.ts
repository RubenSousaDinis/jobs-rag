// The saved eval rows, read and checked: what the /eval page imports (design 12, handoff 5). PR 12a.
//
// No database and no network, so the page builds with neither: only the file system, and only to
// read eval/results.json. The writer (`appendResults` in run.ts) and the reader disagree on purpose
// about two fields:
//   - the writer is strict: a new row's `corpus` and `mode` must be values this code knows;
//   - the reader takes `corpus` and `mode` as any string, so a row saved by a newer version of the
//     code (a new mode, the snapshot corpus) still renders as saved instead of breaking the page
//     (handoff 9, CTO round 1, point 9).
// Both refuse `example` on any corpus but `fixture`: its titles are the ads' titles, and on the real
// snapshot those are real ads (spec 20: never commit real job-ad text).
//
// A malformed row is an error that names its index. Never a dropped row: the page claims every
// saved run is on it.

import { readFileSync } from "node:fs";
import path from "node:path";
import { z } from "zod";
import { CORPORA, GROUPS, MODES, type ResultRow, type SavedQuery } from "./score";

export const RESULTS_JSON = path.join("eval", "results.json");

/** A saved row as the page reads it: `corpus` and `mode` widened to strings. */
export type SavedRow = Omit<ResultRow, "corpus" | "mode"> & { corpus: string; mode: string };

const share = z.number().min(0).max(1);
const count = z.number().int().min(0);
const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "a date as YYYY-MM-DD");

const savedQuerySchema = z
  .object({
    id: z.string().min(1),
    ranks: z.array(z.number().int().min(1).nullable()),
    returned: count,
  })
  .refine((q) => q.ranks.every((r) => r === null || r <= q.returned), {
    message: "a rank is beyond the number of cards returned",
  });

const savedExampleSchema = z.object({
  id: z.string().min(1),
  cards: z.array(z.object({ rank: z.number().int().min(1), title: z.string(), company: z.string(), right: z.boolean() })),
  missing: z.array(z.object({ title: z.string(), company: z.string(), rank: z.number().int().min(1).nullable() })),
});

const rowShape = {
  date: day,
  commit: z.string().min(1),
  corpus: z.string().min(1),
  mode: z.string().min(1),
  gold: z.object({ file: z.string(), version: z.string(), queries: count, answers: count }),
  vectors: z.string(),
  k: z.number().int().min(1),
  depth: z.number().int().min(1),
  recallAtK: share,
  hitAtK: share,
  mrr: share,
  perGroupRecall: z.object(Object.fromEntries(GROUPS.map((g) => [g, share])) as Record<(typeof GROUPS)[number], typeof share>),
  perQuery: z.array(savedQuerySchema).optional(),
  example: savedExampleSchema.optional(),
  corpusStats: z.object({ jobs: count, boards: count, capturedOn: day.optional() }).optional(),
};

const EXAMPLE_FIXTURE_ONLY = "example is saved for the fixture corpus only: on any other corpus its titles are real ads' titles";

/** What both schemas check across fields. */
function crossChecks(row: { corpus: string; example?: unknown; perQuery?: unknown[]; gold: { queries: number } }, ctx: z.RefinementCtx): void {
  if (row.example !== undefined && row.corpus !== "fixture") ctx.addIssue({ code: "custom", path: ["example"], message: EXAMPLE_FIXTURE_ONLY });
  if (row.perQuery !== undefined && row.perQuery.length !== row.gold.queries) {
    ctx.addIssue({ code: "custom", path: ["perQuery"], message: `${row.perQuery.length} entries for ${row.gold.queries} gold queries` });
  }
}

/** The reader's row: open on `corpus` and `mode`, closed on `example`. */
export const savedRowSchema = z.object(rowShape).superRefine(crossChecks);

/** The writer's row: the reader's, with `corpus` and `mode` closed to what this code knows. */
const writerRowSchema = z.object({ ...rowShape, corpus: z.enum(CORPORA), mode: z.enum(MODES) }).superRefine(crossChecks);

// Compile-time: what the schema reads is what the page is told it gets.
type Assignable<A, B extends A> = B;
export type _ReaderMatchesSavedRow = Assignable<SavedRow, z.infer<typeof savedRowSchema>>;

const describeIssues = (error: z.ZodError) =>
  error.issues.map((i) => `${i.path.length ? i.path.join(".") : "(row)"}: ${i.message}`).join("; ");

/** Checks parsed JSON as the saved rows. Throws, naming the row's index, on the first malformed row. */
export function parseResultRows(data: unknown, source = RESULTS_JSON): SavedRow[] {
  if (!Array.isArray(data)) throw new Error(`${source}: expected an array of rows`);
  return data.map((raw, index) => {
    const parsed = savedRowSchema.safeParse(raw);
    if (!parsed.success) throw new Error(`${source}: row ${index} is malformed: ${describeIssues(parsed.error)}`);
    return parsed.data;
  });
}

/**
 * Reads and checks eval/results.json. An absent file throws: it is committed, so a missing one is a
 * broken checkout, not "nothing measured yet" (an empty array is that).
 */
export function readResultRows(file = RESULTS_JSON): SavedRow[] {
  // Not traced on purpose: /eval imports results.json statically and never calls this. It is for the
  // CLI and the tests, which run from the repository, so no deployed route needs the file.
  const text = readFileSync(/*turbopackIgnore: true*/ file, "utf8");
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch (err) {
    throw new Error(`${file}: not JSON (${err instanceof Error ? err.message : String(err)})`);
  }
  return parseResultRows(data, file);
}

/**
 * How many questions a row's numbers rest on: its saved per-question ranks, counted. Null for a row
 * saved before per-question ranks existed, where the page shows no count rather than one borrowed
 * from the gold file, which may have changed since that run (PR 12d).
 */
export function questionCount(row: Pick<SavedRow, "perQuery">): number | null {
  return row.perQuery ? row.perQuery.length : null;
}

/** Throws unless `row` may be appended to the saved rows. The one gate every save goes through. */
export function assertSavable(row: ResultRow): void {
  const parsed = writerRowSchema.safeParse(row);
  if (!parsed.success) throw new Error(`refusing to save the ${row.corpus} ${row.mode} row: ${describeIssues(parsed.error)}`);
}

/**
 * recall@k, hit@k and MRR from the saved ranks alone, by the same rules as `summarise` (score.ts):
 * recall averaged per answer, hit and MRR per query, MRR looking at every returned card. A query's
 * first right card is its best-ranked answer, since each rank is the first card carrying it.
 */
export function metricsFromRanks(perQuery: readonly SavedQuery[], k: number): { recallAtK: number; hitAtK: number; mrr: number } {
  if (perQuery.length === 0) return { recallAtK: 0, hitAtK: 0, mrr: 0 };
  let answers = 0;
  let found = 0;
  let hits = 0;
  let rr = 0;
  for (const q of perQuery) {
    const ranks = q.ranks.filter((r): r is number => r !== null);
    const inTop = ranks.filter((r) => r <= k).length;
    answers += q.ranks.length;
    found += inTop;
    if (inTop > 0) hits += 1;
    rr += ranks.length === 0 ? 0 : 1 / Math.min(...ranks);
  }
  return { recallAtK: answers === 0 ? 0 : found / answers, hitAtK: hits / perQuery.length, mrr: rr / perQuery.length };
}
