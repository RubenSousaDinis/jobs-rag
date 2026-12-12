// What the embed step (PR 4b) has to do for one job, worked out before any API call or write.
// PR 4a, lesson 02. Ported from the earlier project (vagas, src/lib/rag/plan.ts): the hash and diff
// logic are the same; the source is a job instead of a markdown file, and the parts for contextual
// retrieval (which tied there) and for dropping a file-specific section are not ported.
//
// A chunk is identified by (job, sha256 of what gets embedded). Re-planning an unchanged job plans
// zero embeddings; editing one paragraph plans one, or two if the edit moves a chunk boundary.
// Pure, so these rules are tested without a database or Voyage.

import { createHash } from "node:crypto";
import { chunkMarkdown } from "./chunk";
import { FACTS_SECTION, factsText, type JobFacts } from "./facts";
import { htmlToMarkdown } from "./html-to-markdown";

export type JobSource = {
  jobId: string;
  facts: JobFacts;
  descriptionHtml: string;
};

export type PlannedChunk = {
  jobId: string;
  position: number;
  /** `Company — Title › Section`. */
  heading: string;
  text: string;
  /** Heading path + text: what the hash covers, and what Voyage embeds. */
  input: string;
  hash: string;
};

/** A row already in `chunks` for this job. */
export type ExistingChunk = { id: number; hash: string; model: string; position: number };

export type JobPlan = {
  /** New rows to write. */
  toInsert: PlannedChunk[];
  /** The subset of toInsert with no stored vector for this model anywhere: what Voyage is called for. */
  toEmbed: PlannedChunk[];
  /** Kept rows whose position changed (a chunk was added or removed above them). */
  toMove: { id: number; position: number }[];
  /**
   * Row ids to delete: edited away, or embedded with another model. Apply before toInsert:
   * (job_id, hash) is unique, and a model change re-inserts the same hash.
   */
  toDelete: number[];
  /** Kept rows with nothing to do. */
  unchanged: number;
};

/** `Company — Title`: the start of every chunk's heading (spec §6). */
export function headingPrefix(facts: JobFacts): string {
  const one = (s: string) => s.replace(/\s+/g, " ").trim();
  return `${one(facts.company)} — ${one(facts.title)}`;
}

/**
 * The job's chunks, in order: the facts chunk first, then the description's. Every heading starts
 * with `Company — Title`, so a chunk like "- Kubernetes" is embedded as a requirement of one job
 * at one company, not as "something about Kubernetes".
 */
export function planJob({ jobId, facts, descriptionHtml }: JobSource): PlannedChunk[] {
  const prefix = headingPrefix(facts);
  const drafts = [
    { heading: `${prefix} › ${FACTS_SECTION}`, text: factsText(facts) },
    ...chunkMarkdown(htmlToMarkdown(descriptionHtml)).map((d) => ({
      heading: d.heading ? `${prefix} › ${d.heading}` : prefix,
      text: d.text,
    })),
  ];

  const seen = new Set<string>();
  const out: PlannedChunk[] = [];
  for (const { heading, text } of drafts) {
    const input = embeddingInput(heading, text);
    const hash = chunkHash(heading, text);
    // (job_id, hash) is unique in the table. Two identical chunks in one job would be the same
    // vector twice anyway; keep the first.
    if (seen.has(hash)) continue;
    seen.add(hash);
    out.push({ jobId, position: out.length, heading, text, input, hash });
  }
  return out;
}

// The heading path goes in front of the text. The hash covers this whole string, so renaming a
// heading (or the job's title, or the company) re-embeds the chunks under it.
export function embeddingInput(heading: string, text: string): string {
  return [heading, text].filter(Boolean).join("\n\n");
}

/** sha256(heading + text), as the embedded input: the key for "is this vector still valid?". */
export function chunkHash(heading: string, text: string): string {
  return createHash("sha256").update(embeddingInput(heading, text)).digest("hex");
}

/**
 * Compares one job's planned chunks with its rows in the table.
 *
 * `embedded` holds the hashes that already have a vector for `model` anywhere in the table
 * (the `(hash, model)` index of spec §4). A new row whose hash is in it reuses that vector instead
 * of calling Voyage: multi-location copies of a job share their text.
 */
export function diff(
  planned: PlannedChunk[],
  existing: ExistingChunk[],
  model: string,
  embedded: ReadonlySet<string> = new Set(),
): JobPlan {
  const current = new Map<string, ExistingChunk>();
  const toDelete: number[] = [];
  for (const row of existing) {
    // An embedding from another model lives in another vector space: its distances to a query
    // from the current model mean nothing. Delete and re-embed.
    if (row.model !== model) toDelete.push(row.id);
    else current.set(row.hash, row);
  }

  const toInsert: PlannedChunk[] = [];
  const toMove: JobPlan["toMove"] = [];
  let unchanged = 0;
  for (const chunk of planned) {
    const row = current.get(chunk.hash);
    if (!row) {
      toInsert.push(chunk);
      continue;
    }
    current.delete(chunk.hash);
    if (row.position !== chunk.position) toMove.push({ id: row.id, position: chunk.position });
    else unchanged++;
  }
  // What's left was edited away.
  for (const row of current.values()) toDelete.push(row.id);

  const toEmbed = toInsert.filter((c) => !embedded.has(c.hash));
  return { toInsert, toEmbed, toMove, toDelete, unchanged };
}
