// Splits markdown into chunks for embedding. PR 4a, lesson 02. Ported from the earlier project
// (vagas, src/lib/rag/chunk.ts). The logic is unchanged. The only code edits are four `!`
// assertions this repo's `noUncheckedIndexedAccess` needs (no runtime effect), and comments that
// quoted that project's private files were rewritten.
//
// Three rules, in order of importance:
//   1. Never cross a heading. Each section of a job ad (About us, Requirements) is about one thing;
//      a chunk that ends one section and starts the next embeds as a blur of both.
//   2. Prefer whole paragraphs, then whole sentences, then whole words. Cutting
//      mid-sentence leaves two halves that each mean less than the sentence.
//   3. Repeat a short last paragraph at the start of the next chunk (overlap),
//      so a fact sitting on the boundary is whole in at least one chunk.
//
// Pure and deterministic: the same file always gives the same chunks, which is
// what lets the planner (plan.ts) skip unchanged chunks by hash.

export type ChunkDraft = {
  position: number;
  // Heading path, e.g. "About the role › What you'll do".
  // Stored apart from the text; plan.ts decides how it goes into the embedding.
  heading: string;
  text: string;
};

export type ChunkOptions = { maxChars?: number; overlapChars?: number };

// ~4 characters per token in English, so 1500 chars ≈ 375 tokens: inside the
// 256–512 range most guides start from. Chosen as a starting point in the earlier
// project and never tuned there: with it, that project measured recall@5 88%
// (vector) and 92% (hybrid) on its 20-question gold set, 583 chunks. Untested
// here until the eval (PR 6); lesson 02.
export const MAX_CHARS = 1500;
// Repeat the closing paragraph of a chunk at the start of the next when it is at
// most this long. Same origin as MAX_CHARS: picked, not measured, in the earlier
// project (whose results above include it). Lesson 02 reports how much text it
// duplicates on the five synthetic ads.
export const OVERLAP_CHARS = 300;

const HEADING = /^(#{1,6})\s+(.+?)\s*#*\s*$/;
const FENCE = /^\s*(```|~~~)/;
const RULE = /^(-{3,}|\*{3,}|_{3,})$/;
// The line under a table header: |---|:--:|---|
const TABLE_SEPARATOR = /^\|?\s*:?-{3,}:?\s*(\|\s*:?-{3,}:?\s*)*\|?\s*$/;

type Section = { heading: string; body: string[] };

export function chunkMarkdown(markdown: string, options: ChunkOptions = {}): ChunkDraft[] {
  const maxChars = options.maxChars ?? MAX_CHARS;
  const overlapChars = options.overlapChars ?? OVERLAP_CHARS;

  const chunks: ChunkDraft[] = [];
  for (const section of sections(markdown)) {
    const paragraphs = section.body
      .join("\n")
      .split(/\n\s*\n/)
      .map((p) => p.trim())
      .filter((p) => p && !RULE.test(p))
      // A paragraph that alone exceeds the limit gets cut into pieces that
      // each fit, before packing.
      .flatMap((p) => splitLong(p, maxChars));

    for (const text of pack(paragraphs, maxChars, "\n\n", overlapChars)) {
      chunks.push({ position: chunks.length, heading: section.heading, text });
    }
  }
  return chunks;
}

// One section per heading. The heading line itself is not part of the body:
// it lives in `heading`, with its parents.
function sections(markdown: string): Section[] {
  const out: Section[] = [{ heading: "", body: [] }];
  const path: string[] = [];
  let inFence = false;

  for (const line of markdown.split("\n")) {
    if (FENCE.test(line)) inFence = !inFence;
    const match = inFence ? null : HEADING.exec(line);
    if (!match) {
      out[out.length - 1]!.body.push(line);
      continue;
    }
    // A ## closes every ### and deeper above it: cut the path, then set ours.
    const level = match[1]!.length;
    path.length = level - 1;
    path[level - 1] = match[2]!;
    out.push({ heading: path.filter(Boolean).join(" › "), body: [] });
  }
  return out;
}

// Greedy packing: add pieces to the current chunk until the next one would
// overflow, then start a new chunk. When `overlap` > 0 and the last piece of
// the closed chunk is that short, the new chunk starts with it again.
function pack(pieces: string[], max: number, separator: string, overlap: number): string[] {
  const out: string[] = [];
  let current: string[] = [];
  let size = 0;
  const sizeWith = (piece: string) => (current.length ? size + separator.length + piece.length : piece.length);

  for (const piece of pieces) {
    if (current.length && sizeWith(piece) > max) {
      out.push(current.join(separator));
      const last = current[current.length - 1]!;
      current = last.length <= overlap ? [last] : [];
      size = current.length ? last.length : 0;
      // The overlap is a nicety: drop it if it would push this piece over.
      if (current.length && sizeWith(piece) > max) {
        current = [];
        size = 0;
      }
    }
    size = sizeWith(piece);
    current.push(piece);
  }
  if (current.length) out.push(current.join(separator));
  return out;
}

// A table splits by rows, with its header on every piece; anything else by
// sentences, then words. A single "word" longer than the limit (a long URL) is
// cut by characters.
function splitLong(paragraph: string, max: number): string[] {
  if (paragraph.length <= max) return [paragraph];

  const lines = paragraph.split("\n");
  const header = lines.slice(0, 2).join("\n");
  const budget = max - header.length - 1;
  if (TABLE_SEPARATOR.test(lines[1] ?? "") && budget > 0) {
    // A row without its header is a list of cells with no meaning attached:
    // "| Lisbon | 2 days a week |" needs "Office | Days in the office".
    const rows = lines.slice(2).flatMap((row) => (row.length > budget ? sliceEvery(row, budget) : [row]));
    return pack(rows, budget, "\n", 0).map((piece) => `${header}\n${piece}`);
  }

  const sentences = paragraph.split(/(?<=[.!?])\s+/).flatMap((sentence) => {
    if (sentence.length <= max) return [sentence];
    const words = sentence.split(/\s+/).flatMap((word) => sliceEvery(word, max));
    return pack(words, max, " ", 0);
  });
  return pack(sentences, max, " ", 0);
}

function sliceEvery(text: string, size: number): string[] {
  const out: string[] = [];
  for (let i = 0; i < text.length; i += size) out.push(text.slice(i, i + size));
  return out;
}
