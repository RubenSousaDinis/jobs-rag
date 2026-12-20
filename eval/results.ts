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
import { CORPORA, GROUPS, MODES, type PooledRound, type ResultRow, type SavedQuery } from "./score";

export const RESULTS_JSON = path.join("eval", "results.json");

/** A saved row as the page reads it: `corpus` and `mode` widened to strings. */
export type SavedRow = Omit<ResultRow, "corpus" | "mode" | "pooled"> & { corpus: string; mode: string; pooled?: Omit<PooledRound, "mode"> & { mode: string } };

const share = z.number().min(0).max(1);
const count = z.number().int().min(0);
const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "a date as YYYY-MM-DD");

const savedQuerySchema = z
  .object({
    id: z.string().min(1),
    ranks: z.array(z.number().int().min(1).nullable()),
    returned: count,
    unjudged: count.optional(),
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
  pooled: z
    .object({
      round: z.string().min(1),
      mode: z.string().min(1),
      top: z.number().int().min(1),
      dimensions: z.number().int().min(1),
      gradedDimensions: z.number().int().min(1).optional(),
    })
    .optional(),
};

const EXAMPLE_FIXTURE_ONLY = "example is saved for the fixture corpus only: on any other corpus its titles are real ads' titles";

/** What both schemas check across fields. */
function crossChecks(
  row: { corpus: string; example?: unknown; perQuery?: SavedQuery[]; pooled?: { top: number }; gold: { queries: number } },
  ctx: z.RefinementCtx,
): void {
  if (row.pooled !== undefined && row.perQuery === undefined) {
    ctx.addIssue({ code: "custom", path: ["pooled"], message: "a pooled row needs perQuery: its headline is computed from the ranks" });
  }
  if (row.pooled && row.perQuery) {
    const top = row.pooled.top;
    for (const q of row.perQuery) {
      if (q.unjudged === undefined) continue;
      const right = q.ranks.filter((r) => r !== null && r <= top).length;
      const shown = Math.min(top, q.returned);
      if (right + q.unjudged > shown) {
        ctx.addIssue({ code: "custom", path: ["perQuery"], message: `${q.id}: ${right} right and ${q.unjudged} ungraded in a top ${top} of ${shown}` });
      }
    }
  }
  if (row.example !== undefined && row.corpus !== "fixture") ctx.addIssue({ code: "custom", path: ["example"], message: EXAMPLE_FIXTURE_ONLY });
  if (row.perQuery !== undefined && row.perQuery.length !== row.gold.queries) {
    ctx.addIssue({ code: "custom", path: ["perQuery"], message: `${row.perQuery.length} entries for ${row.gold.queries} gold queries` });
  }
}

/** The reader's row: open on `corpus` and `mode`, closed on `example`. */
export const savedRowSchema = z.object(rowShape).superRefine(crossChecks);

/** The writer's row: the reader's, with `corpus` and `mode` closed to what this code knows. */
const writerRowSchema = z
  .object({ ...rowShape, corpus: z.enum(CORPORA), mode: z.enum(MODES), pooled: rowShape.pooled.unwrap().extend({ mode: z.enum(MODES) }).optional() })
  .superRefine(crossChecks);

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

/** The cards a pooled row's headline looks at: the depth its run was labelled to (PR 6c's slim round). */
export const POOLED_TOP = 5;

export interface PooledMetrics {
  questions: number;
  /** Cards shown in the top `top`, summed: `top` a question, fewer when the search returned fewer. */
  shown: number;
  /** Of those, the ones graded right (1 or 2). */
  right: number;
  /** "Right in the top 5": per question, right ÷ shown; then the mean over the questions. */
  rightInTop: number;
  /** Share of questions with at least one right card in the top `top`. */
  hitAtTop: number;
  /** As everywhere on the page: 1 ÷ the rank of the first right card among all returned, 0 if none. */
  mrr: number;
  /** Cards in the top never graded, summed; null unless every question saved its count. */
  unjudged: number | null;
  /** `rightInTop` with every ungraded card counted right: the most the grades allow. Null as `unjudged`. */
  ceiling: number | null;
}

/**
 * The real row's headline (PR 6d, #72), from the saved ranks alone. When only one run's top 5 was
 * graded, every right job is in that run's top 5 by construction, so its recall@10 is 100% and says
 * nothing; what the labels can measure is how many of the cards a person sees were worth seeing.
 *
 *   - A rank is the first card carrying one right answer, and a card carries at most one (copies of
 *     an ad collapse into one card and one answer: real.ts, scorableGold), so the ranks ≤ top are the
 *     right cards in the top.
 *   - A question whose search returned fewer than `top` cards is judged on what it showed (F01
 *     returns one job): a person saw one card, not five.
 *   - A question with no right answer stays in, at 0: with only the pooled run's cards graded, "the
 *     corpus has none" and "the search missed them" look the same, and dropping it would flatter the
 *     search. A question with nothing returned is 0 too.
 *   - Averaged per question, so each question weighs the same, as hit and MRR do.
 */
export function pooledMetrics(perQuery: readonly SavedQuery[], top = POOLED_TOP): PooledMetrics {
  let shown = 0;
  let right = 0;
  let share = 0;
  let hits = 0;
  let rr = 0;
  let unjudged = 0;
  let best = 0;
  const known = perQuery.length > 0 && perQuery.every((q) => q.unjudged !== undefined);
  for (const q of perQuery) {
    const ranks = q.ranks.filter((r): r is number => r !== null);
    const s = Math.min(top, q.returned);
    const inTop = ranks.filter((r) => r <= top).length;
    shown += s;
    right += inTop;
    share += s === 0 ? 0 : inTop / s;
    unjudged += q.unjudged ?? 0;
    best += s === 0 ? 0 : Math.min(s, inTop + (q.unjudged ?? 0)) / s;
    if (inTop > 0) hits += 1;
    rr += ranks.length === 0 ? 0 : 1 / Math.min(...ranks);
  }
  const mean = (x: number) => (perQuery.length === 0 ? 0 : x / perQuery.length);
  return {
    questions: perQuery.length,
    shown,
    right,
    rightInTop: mean(share),
    hitAtTop: mean(hits),
    mrr: mean(rr),
    unjudged: known ? unjudged : null,
    ceiling: known ? mean(best) : null,
  };
}

const pct1 = (x: number) => `${(x * 100).toFixed(1)}%`;

/**
 * docs/eval-results.md's line for a pooled row: the same columns as markdownRow (score.ts), with the
 * recall cells left out, since recall is 100% for the pooled run by construction, and the headline
 * spelled out in the last cell.
 */
export function pooledMarkdownRow(r: ResultRow): string {
  if (!r.pooled || !r.perQuery) throw new Error("not a pooled row");
  const m = pooledMetrics(r.perQuery, r.pooled.top);
  const no = "— (pooled)";
  const floor =
    m.unjudged !== null && m.ceiling !== null ? ` (a floor: ${m.unjudged} of ${m.shown} cards ungraded; ${pct1(m.ceiling)} if all were right)` : "";
  const graded = r.pooled.gradedDimensions !== undefined ? ` · graded at ${r.pooled.gradedDimensions} dims` : "";
  const head = `right in top ${r.pooled.top} ${pct1(m.rightInTop)}${floor} · hit@${r.pooled.top} ${pct1(m.hitAtTop)} · ${m.questions} questions · ${r.pooled.dimensions} dims${graded}`;
  return (
    `| ${r.date} | ${r.commit} | ${r.corpus} (${r.pooled.round} round, labels: ${r.pooled.mode} top ${r.pooled.top}) | ${r.mode} | ${r.gold.version} | ${r.gold.queries} | ` +
    `${no} | ${no} | ${r.mrr.toFixed(3)} | — | — | — | — | ${head} · ${r.vectors} |`
  );
}
