// Size statistics for a set of chunks: how many, how big, and how much text the overlap repeats.
// PR 4a, lesson 02. The first data point for the storage estimate of spec §0 (chunk text is the
// larger half of the database). Pure.

export type ChunkStats = {
  chunks: number;
  minChars: number;
  medianChars: number;
  maxChars: number;
  totalChars: number;
  /** Characters that appear twice because the overlap repeated a paragraph. */
  overlapChars: number;
  /** overlapChars / totalChars. */
  overlapShare: number;
};

export function chunkStats(chunks: { heading: string; text: string }[]): ChunkStats {
  const sizes = chunks.map((c) => c.text.length).sort((a, b) => a - b);
  const totalChars = sizes.reduce((a, b) => a + b, 0);
  let overlapChars = 0;
  for (let i = 1; i < chunks.length; i++) {
    const prev = chunks[i - 1]!;
    const next = chunks[i]!;
    // The chunker only overlaps inside one section, by repeating the previous chunk's last
    // paragraph (chunk.ts, pack).
    if (prev.heading !== next.heading) continue;
    const last = prev.text.split("\n\n").at(-1)!;
    if (next.text.startsWith(`${last}\n\n`)) overlapChars += last.length;
  }
  return {
    chunks: chunks.length,
    minChars: sizes[0] ?? 0,
    medianChars: median(sizes),
    maxChars: sizes.at(-1) ?? 0,
    totalChars,
    overlapChars,
    overlapShare: totalChars ? overlapChars / totalChars : 0,
  };
}

function median(sorted: number[]): number {
  if (!sorted.length) return 0;
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[mid]! : (sorted[mid - 1]! + sorted[mid]!) / 2;
}
