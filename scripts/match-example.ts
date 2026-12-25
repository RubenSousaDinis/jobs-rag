// Writes src/lib/match/example/fallback.json: the example /match/example shows when there is no
// fresh daily one (PRD 006, the fallback). PR 10j.
//
//   pnpm match:example
//
// $0 and no network: the match is the replay of fixtures/llm/cv-match.json (the synthetic CV
// fixtures/cv/backend-payments.txt, recorded by PR 10h), run through matchCv on a fresh build of
// the synthetic fixture corpus in a throwaway database (the local Postgres), words-only search at
// the corpus date, as client-from-env.test.ts replays it. A request that differs by one byte from
// the recording misses and the script fails, so a change to the prompt means re-recording first.
//
// The committed fallback.json is PR 10q's second recording: a match for the place in its London CV.
// Every line of its eight jobs was read against the CV and the full invented ad before it was
// committed, because the page is public.
//
// The output is deterministic: madeAt is the corpus date (the day the invented jobs are dated
// from, so their ages read as they would have), the run's timings are left out, and chunk ids are
// renumbered (stableChunkIds). Run it twice and `git diff` shows nothing.

import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { createTestDatabase } from "../src/lib/db/test-support/db";
import { matchClientFromEnv } from "../src/lib/llm/match/client-from-env";
import { matchCv } from "../src/lib/llm/match/match";
import { outcomeLine } from "../src/lib/llm/match/serialise";
import { EXAMPLE_VERSION, exampleFileSchema, packStrings, parseExample, type ExampleFile } from "../src/lib/match/example/example";
import { loadFixtureCorpus } from "../src/lib/rag/test-support/corpus";
import { createSearchClient } from "../src/lib/search/client";
import { CORPUS_DATE } from "./corpus/generate";

const CV_FILE = path.join(process.cwd(), "fixtures", "cv", "backend-payments.txt");
const OUT = path.join(process.cwd(), "src", "lib", "match", "example", "fallback.json");
// Invented: a documentation address (RFC 5737) and a secret that only hashes it for this run's limiter.
const IP = "192.0.2.10";
const IP_SECRET = "match-example-ip-hash-secret-000000000000000000";

/**
 * Chunk ids are the throwaway database's serials, and the crawl does not assign them in the same
 * order twice. Renumbered by first appearance (1, 2, …), every reference to one chunk keeps
 * pointing at the same passage, and two runs write the same bytes.
 */
function stableChunkIds<T>(doc: T): T {
  const ids = new Map<number, number>();
  const walk = (v: unknown): unknown => {
    if (Array.isArray(v)) return v.map(walk);
    if (typeof v !== "object" || v === null) return v;
    return Object.fromEntries(
      Object.entries(v).map(([k, x]) => {
        if (k !== "chunkId" || typeof x !== "number") return [k, walk(x)];
        if (!ids.has(x)) ids.set(x, ids.size + 1);
        return [k, ids.get(x)];
      }),
    );
  };
  return walk(doc) as T;
}

async function main(): Promise<void> {
  const client = matchClientFromEnv({ LLM_MODE: "replay" });
  if (!client) throw new Error("no replay client");
  const tdb = await createTestDatabase("match_example");
  try {
    await loadFixtureCorpus(tdb.sql);
    const search = createSearchClient({}, { deps: () => ({ sql: tdb.sql, embedder: null, now: () => new Date(CORPUS_DATE) }), onError: () => {} });
    const corpus = await search.corpus();
    const cv = readFileSync(CV_FILE, "utf8");
    const o = await matchCv(
      {
        sql: tdb.sql,
        env: { IP_HASH_SECRET: IP_SECRET },
        clock: { now: () => Date.now() },
        client,
        search,
        onError: (e) => console.error(`match event: ${e.step} ${e.kind}`),
      },
      // The daily example's request (daily.ts): only jobs the person in the CV could take (PR 10q).
      { cv, ip: IP, place: { from: "cv" } },
    );
    if (o.status !== "matched" || !o.answer.ok) throw new Error(`expected a matched outcome with an answer, got ${o.status}`);
    const file: ExampleFile = exampleFileSchema.parse({
      version: EXAMPLE_VERSION,
      kind: "fallback",
      madeAt: CORPUS_DATE,
      jobsAreReal: false,
      cv: { title: "A synthetic backend engineer’s CV", text: cv },
      searched: corpus.ok ? corpus.corpus.jobs : null,
      outcome: stableChunkIds(outcomeLine(o).outcome),
    });
    // Compact and packed (example.ts): 60 KB, where the indented plain file is 135 KB.
    const packed = packStrings(file);
    if (JSON.stringify(parseExample(packed)) !== JSON.stringify(file)) throw new Error("the packed file does not unpack to the same example");
    const text = `${JSON.stringify(packed)}\n`;
    writeFileSync(OUT, text);
    console.log(`wrote ${path.relative(process.cwd(), OUT)}: ${o.jobs.length} jobs, ${Buffer.byteLength(text)} bytes`);
  } finally {
    await tdb.drop();
  }
}

main().catch((e: unknown) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});
