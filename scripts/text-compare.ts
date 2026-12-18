// `pnpm text:compare <eval|scale> <out.json>`: what the text side returns, for comparing two versions of
// it (PR 5h). Run it on main and on a branch, then `pnpm text:compare --diff a.json b.json`.
//
// Per query (the 33 real gold queries and the 50 bench queries, with their filters): the text
// side's 200 chunks as (job_id, hash), which survive a rebuild where chunk ids don't, and the
// text-mode search's cards as job ids. Schema `eval` is the pilot snapshot (33.6k chunks); schema
// `scale` the full-size stand-in (`pnpm scale:standin`). Read-only, no key, no API call.

import { readFileSync, writeFileSync } from "node:fs";
import { GOLD_REAL } from "../eval/gold-real";
import { connect } from "../src/lib/db/client";
import { resolveDatabaseUrl } from "../src/lib/db/config";
import { parseSearchRequest } from "../src/lib/rag/filters";
import { search, termsAndCorpus, textSide } from "../src/lib/rag/search";
import { BENCH_QUERIES } from "./search-bench-queries";

interface Row {
  id: string;
  query: string;
  chunks: string[];
  cards: string[];
}

async function dump(schema: string, outPath: string): Promise<void> {
  if (!/^(eval|scale)$/.test(schema)) throw new Error("schema: eval or scale");
  const handle = connect(resolveDatabaseUrl(process.env), { max: 1, searchPath: `${schema}, public` });
  const { sql } = handle;
  // A fixed clock: "posted within N days" filters must pass the same jobs in both runs.
  const now = () => new Date("2026-12-14T00:00:00Z");
  const queries = [
    ...GOLD_REAL.map((g) => ({ id: g.id, query: g.query, filters: g.filters ?? {} })),
    ...BENCH_QUERIES.map((b, i) => ({ id: `B${String(i + 1).padStart(2, "0")}`, query: b.query, filters: b.filters })),
  ];
  const rows: Row[] = [];
  try {
    for (const q of queries) {
      const { request } = parseSearchRequest({ query: q.query, filters: q.filters });
      const { terms } = await termsAndCorpus(sql, request.query);
      const hits = await textSide(sql, terms.kept, request.filters, now());
      const ids = hits.map((h) => h.id);
      const keys = ids.length === 0 ? [] : await sql<{ id: string; k: string }[]>`select id::text, job_id::text || ':' || hash as k from chunks where id = any(${ids})`;
      const byId = new Map(keys.map((r) => [Number(r.id), r.k]));
      const result = await search({ sql, embedder: null, now }, { query: q.query, filters: q.filters, mode: "text", noCache: true });
      rows.push({ id: q.id, query: q.query, chunks: ids.map((id) => byId.get(id)!), cards: result.jobs.map((j) => j.jobId) });
    }
  } finally {
    await handle.close();
  }
  writeFileSync(outPath, JSON.stringify(rows));
  console.log(`${rows.length} queries written to ${outPath}`);
}

function diff(aPath: string, bPath: string): void {
  const a = JSON.parse(readFileSync(aPath, "utf8")) as Row[];
  const b = new Map((JSON.parse(readFileSync(bPath, "utf8")) as Row[]).map((r) => [r.id, r]));
  let sameCards = 0;
  let sameFirst = 0;
  let cardsShared = 0;
  let cardsTotal = 0;
  let sameChunks = 0;
  const lines: string[] = [];
  const overlaps: number[] = [];
  for (const x of a) {
    const y = b.get(x.id);
    if (!y) throw new Error(`${x.id} missing from ${bPath}`);
    const cardsEqual = JSON.stringify(x.cards) === JSON.stringify(y.cards);
    const chunksEqual = JSON.stringify(x.chunks) === JSON.stringify(y.chunks);
    if (cardsEqual) sameCards++;
    if (x.cards[0] === y.cards[0]) sameFirst++;
    const ycards = new Set(y.cards);
    cardsShared += x.cards.filter((c) => ycards.has(c)).length;
    cardsTotal += x.cards.length;
    if (chunksEqual) sameChunks++;
    const ys = new Set(y.chunks);
    const overlap = x.chunks.length === 0 ? 1 : x.chunks.filter((k) => ys.has(k)).length / x.chunks.length;
    overlaps.push(overlap);
    if (!cardsEqual || !chunksEqual) {
      const yc = new Set(y.cards);
      const kept = x.cards.filter((c) => yc.has(c)).length;
      const top1 = x.cards[0] === y.cards[0] ? "same #1" : "#1 differs";
      lines.push(`  ${x.id} "${x.query}": cards ${kept}/${x.cards.length} shared (${y.cards.length} now), ${top1}; 200 chunks ${(overlap * 100).toFixed(0)}% shared`);
    }
  }
  overlaps.sort((p, q) => p - q);
  console.log(`${sameCards} of ${a.length} queries: identical cards; ${sameChunks} of ${a.length}: identical 200 text chunks`);
  console.log(`same #1 card: ${sameFirst} of ${a.length}; cards kept: ${cardsShared} of ${cardsTotal} (${((cardsShared / cardsTotal) * 100).toFixed(1)}%)`);
  console.log(`chunk overlap: min ${(overlaps[0]! * 100).toFixed(0)}% · median ${(overlaps[Math.floor(overlaps.length / 2)]! * 100).toFixed(0)}%`);
  for (const l of lines) console.log(l);
}

const [cmd, a, b] = process.argv.slice(2);
(cmd === "--diff" ? Promise.resolve(diff(a!, b!)) : dump(cmd!, a!)).catch((err: unknown) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
