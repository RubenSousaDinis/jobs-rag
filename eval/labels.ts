// The real gold set's labels: (query, job, grade) triples, filled by the labelling page that
// `pnpm eval:pool` writes, and committed. PR 6b; lesson 06b. Job ids only: no ad text.
//
// Grades: 2 = a person typing the query would want to apply, or it is exactly what was asked;
// 1 = related, worth a look; 0 = not what was asked. A right answer, for recall@10, hit@10 and
// MRR, is a job graded at least `minGrade` (1 by default; 2 is the strict reading).
//
// The labels belong to one version of eval/gold-real.ts: the file names it, and a run refuses
// labels made for another version (a changed query invalidates its labels).

import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { z } from "zod";
import type { RealGoldQuery } from "./gold-real";

export const GOLD_REAL_FILE = path.join("eval", "gold-real.ts");
export const LABELS_FILE = path.join("eval", "gold-real-labels.json");

export type Grade = 0 | 1 | 2;

export interface Label {
  /** The gold query's id. */
  q: string;
  /** The labelled job's id (one copy of its ad; scoring finds it through any copy). */
  job: string;
  grade: Grade;
}

/** What a grade is for: one question and one job. Every set of graded cards is keyed by this. */
export const labelKey = (q: string, job: string) => `${q} ${job}`;

export interface LabelsFile {
  version: 1;
  /** goldRealVersion() of the gold file the labels were made for. */
  goldVersion: string;
  labels: Label[];
}

const labelSchema = z.object({
  q: z.string().min(1),
  job: z.string().regex(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/),
  grade: z.union([z.literal(0), z.literal(1), z.literal(2)]),
});
const fileSchema = z.object({ version: z.literal(1), goldVersion: z.string(), labels: z.array(labelSchema) });

/** The gold file's version: the first 12 hex of the sha256 of its bytes (as score.ts's goldVersion). */
export function goldRealVersion(file = GOLD_REAL_FILE): string {
  return createHash("sha256").update(readFileSync(file)).digest("hex").slice(0, 12);
}

/**
 * Earlier versions of eval/gold-real.ts whose queries (ids, text, filters, intents) are the same as
 * today's, so a grade given under one still holds: the labelling page reads their localStorage keys
 * too. dc49a8d3d3d7 is the file before PR 6c appended SLIM_IDS (checked: today's file is its bytes
 * plus appended lines). A version that changed a query must never be added here.
 */
export const CARRY_OVER_GOLD_VERSIONS: readonly string[] = ["dc49a8d3d3d7"];

/**
 * The version a saved row carries: the gold file's and the labels' bytes together, so a row says
 * which labels scored it. Changing either starts a new series on /eval.
 */
export function goldAndLabelsVersion(goldFile = GOLD_REAL_FILE, labelsFile = LABELS_FILE): string {
  return createHash("sha256").update(readFileSync(goldFile)).update("\0").update(readFileSync(labelsFile)).digest("hex").slice(0, 12);
}

/** Parses and checks the labels' text against the gold set. Throws naming the first problem. */
export function parseLabels(text: string, gold: readonly RealGoldQuery[]): LabelsFile {
  const parsed = fileSchema.safeParse(JSON.parse(text));
  if (!parsed.success) throw new Error(`labels are malformed: ${parsed.error.issues[0]?.path.join(".")}: ${parsed.error.issues[0]?.message}`);
  const ids = new Set(gold.map((q) => q.id));
  const seen = new Set<string>();
  for (const l of parsed.data.labels) {
    if (!ids.has(l.q)) throw new Error(`labels name a query not in the gold set: ${l.q}`);
    const key = labelKey(l.q, l.job);
    if (seen.has(key)) throw new Error(`labels grade ${l.q} / ${l.job} twice`);
    seen.add(key);
  }
  return parsed.data as LabelsFile;
}

export async function readLabels(gold: readonly RealGoldQuery[], file = LABELS_FILE): Promise<LabelsFile> {
  return parseLabels(await readFile(file, "utf8"), gold);
}

/** The committed form: sorted, one label per line, so a diff shows labels. */
export function encodeLabels(f: LabelsFile): string {
  const sorted = [...f.labels].sort((a, b) => a.q.localeCompare(b.q) || a.job.localeCompare(b.job));
  const lines = sorted.map((l) => `    ${JSON.stringify({ q: l.q, job: l.job, grade: l.grade })}`);
  return `{\n  "version": 1,\n  "goldVersion": ${JSON.stringify(f.goldVersion)},\n  "labels": [${lines.length ? `\n${lines.join(",\n")}\n  ` : ""}]\n}\n`;
}

export interface LabelsChange {
  /** Old grades that are in the new file as they were. */
  kept: number;
  added: Label[];
  /** Old labels the new file doesn't have. */
  lost: Label[];
  /** Labels in both files with another grade, as the new file has them. */
  changed: Label[];
}

/** What replacing `before` with `after` does to the grades: a new round's export may only add (PR 6e). */
export function labelsChange(before: LabelsFile, after: LabelsFile): LabelsChange {
  if (after.goldVersion !== before.goldVersion) throw new Error(`the file's grades are for gold version ${after.goldVersion}, the committed ones for ${before.goldVersion}`);
  const key = (l: Label) => labelKey(l.q, l.job);
  const old = new Map(before.labels.map((l) => [key(l), l]));
  const now = new Set(after.labels.map(key));
  const changed = after.labels.filter((l) => old.has(key(l)) && old.get(key(l))!.grade !== l.grade);
  const lost = before.labels.filter((l) => !now.has(key(l)));
  return { kept: before.labels.length - lost.length - changed.length, added: after.labels.filter((l) => !old.has(key(l))), lost, changed };
}

export type LabelState =
  | { ok: true; answers: Map<string, string[]>; noRelevant: string[]; labelled: number }
  | { ok: false; reason: string };

/**
 * Per gold query, the job ids graded at least `minGrade`. Not ok, with the reason, when there are no
 * labels, when they were made for another gold version, or when a query has none at all (a
 * half-labelled set would score as a bad search). A query whose labels hold no right answer is
 * listed in `noRelevant` and left out of the scores by the caller.
 */
export function answersFromLabels(f: LabelsFile, gold: readonly RealGoldQuery[], goldVersion: string, minGrade: 1 | 2 = 1): LabelState {
  if (f.labels.length === 0) return { ok: false, reason: `no labels yet in ${LABELS_FILE}: run pnpm eval:pool and label the pool first` };
  if (f.goldVersion !== goldVersion) {
    return { ok: false, reason: `${LABELS_FILE} was made for gold version ${f.goldVersion}, and ${GOLD_REAL_FILE} is ${goldVersion}: re-pool and re-label the changed queries` };
  }
  const unlabelled = gold.filter((q) => !f.labels.some((l) => l.q === q.id)).map((q) => q.id);
  if (unlabelled.length) return { ok: false, reason: `${unlabelled.length} gold queries have no labels: ${unlabelled.join(", ")}` };
  const answers = new Map<string, string[]>();
  const noRelevant: string[] = [];
  for (const q of gold) {
    const right = f.labels.filter((l) => l.q === q.id && l.grade >= minGrade).map((l) => l.job);
    if (right.length === 0) noRelevant.push(q.id);
    else answers.set(q.id, right);
  }
  return { ok: true, answers, noRelevant, labelled: f.labels.length };
}
