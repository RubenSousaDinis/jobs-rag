// Prints the chunk-size table of lesson 02 for the five synthetic ads. PR 4a.
// Run: pnpm tsx src/lib/rag/test-fixtures/report.ts   (add --chunks to print every chunk)
// No network, no database, no keys.

import { chunkStats } from "../chunk-stats";
import { htmlToMarkdown } from "../html-to-markdown";
import { planJob } from "../plan";
import { FIXTURE_ADS } from "./ads";

const showChunks = process.argv.includes("--chunks");
const rows: string[][] = [["ad", "HTML chars", "markdown chars", "chunks (incl. facts)", "min", "median", "max", "overlap chars", "overlap share"]];
const all: { heading: string; text: string }[] = [];
let html = 0;
let md = 0;

for (const ad of FIXTURE_ADS) {
  const markdown = htmlToMarkdown(ad.html);
  const planned = planJob({ jobId: ad.jobId, facts: ad.facts, descriptionHtml: ad.html });
  const s = chunkStats(planned);
  html += ad.html.length;
  md += markdown.length;
  all.push(...planned);
  rows.push([ad.name, n(ad.html.length), n(markdown.length), n(s.chunks), n(s.minChars), n(s.medianChars), n(s.maxChars), n(s.overlapChars), pct(s.overlapShare)]);
  if (showChunks) {
    for (const c of planned) console.log(`--- [${c.position}] ${c.heading} (${c.text.length})\n${c.text}\n`);
  }
}
const t = chunkStats(all);
rows.push(["all five", n(html), n(md), n(t.chunks), n(t.minChars), n(t.medianChars), n(t.maxChars), n(t.overlapChars), pct(t.overlapShare)]);

console.log(rows.map((r) => `| ${r.join(" | ")} |`).join("\n"));

function n(x: number): string {
  return Math.round(x).toLocaleString("en-US");
}
function pct(x: number): string {
  return `${(x * 100).toFixed(1)}%`;
}
