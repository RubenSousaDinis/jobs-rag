// PR 5j (#68): the two sides rank by id only and search() reads heading and text for the cards'
// chunks after fusion. The cards must not change. The golden fingerprints below were written by
// this test against the code before 5j (`UPDATE_GOLDEN=1`, commit on origin/main 3bb86bb), so the
// expected values come from the old implementation, not from the new one. PR 1g (256 dimensions)
// rewrote the 5 vector and hybrid entries, as it must; the 5 text entries did not change.
//
// Deterministic by construction: vectors are seeded from each chunk's (job id, hash), not from its
// id, since chunk ids differ between builds (the crawl's two workers, PR 10f); chunk ids are left
// out of the fingerprint for the same reason. Needs the Docker Postgres; fails, never skips.

import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { CORPUS_DATE } from "../../../scripts/corpus/generate";
import { createTestDatabase, type TestDatabase } from "../db/test-support/db";
import type { SearchRequestInput } from "./filters";
import { search, type SearchResult } from "./search";
import { EMBEDDING_REQUEST_DIMENSIONS } from "../embedding-config";
import { loadFixtureCorpus, standInVector } from "./test-support/corpus";

const GOLDEN = path.join(import.meta.dirname, "test-support", "late-text-golden.json");
const seedOf = (s: string) => parseInt(createHash("md5").update(s).digest("hex").slice(0, 8), 16);

// The vector side on the exact path: HNSW is approximate and its graph depends on the order rows
// were inserted, so one hybrid query in ten gave different cards on two builds of the old code.
// Exact runs the same statement (vectorQuery) without the index.
const QUERIES: SearchRequestInput[] = [
  { query: "backend engineer payments", mode: "hybrid", vectorPath: "exact" },
  { query: "remote data scientist python", mode: "hybrid", vectorPath: "exact" },
  { query: "Kotlin backend", mode: "hybrid", vectorPath: "exact", filters: { regions: ["EU"] } },
  { query: "nurse night shifts", mode: "hybrid", vectorPath: "exact" },
  { query: "product manager", mode: "vector", vectorPath: "exact" },
  { query: "OCaml compiler", mode: "text" },
  { query: "hub shift lead", mode: "text", filters: { postedWithinDays: 60 } },
  { query: "Customer Support Associate", mode: "text", filters: { companies: ["trundlepike"] } },
  { query: "delivery driver cargo bike van", mode: "text" },
  { query: "experience", mode: "text" },
];

let db: TestDatabase;

beforeAll(async () => {
  db = await createTestDatabase("late");
  await loadFixtureCorpus(db.sql);
  const rows = await db.sql<{ id: string; key: string }[]>`select id, job_id::text || ':' || hash as key from chunks`;
  for (const r of rows) {
    await db.sql`update chunks set embedding = ${`[${standInVector(seedOf(r.key)).join(",")}]`}::halfvec where id = ${r.id}`;
  }
}, 180_000);

afterAll(async () => {
  await db?.drop();
});

// Reciprocal rank fusion ties often (vector rank 4 alone scores exactly what text rank 4 alone
// does), and fuse() breaks a tie that also has the same best rank by chunk id. Chunk ids differ
// between builds, so tied cards swapped places from one build to the next (CI run 50305093319;
// three local builds swapped cards 5 and 6 of "backend engineer payments"). Within such a tie the
// fingerprint orders cards by job id and chunks by their text: any other change still shows.
type Ranked = { score: number; vectorRank: number | null; textRank: number | null };
const bestRank = (x: Ranked) => Math.min(x.vectorRank ?? Infinity, x.textRank ?? Infinity);
const tieOrder = <T extends Ranked>(key: (x: T) => string) => (a: T, b: T) =>
  b.score - a.score || bestRank(a) - bestRank(b) || key(a).localeCompare(key(b));

/** Everything a card shows, chunk ids and the id-dependent order inside exact ties aside. */
function fingerprint(r: SearchResult): string {
  const strip = <T extends { id: number }>(c: T) => ({ ...c, id: undefined });
  const byText = tieOrder<{ heading: string; text: string } & Ranked>((c) => `${c.heading}\n${c.text}`);
  const jobs = [...r.jobs]
    .sort(tieOrder((j) => j.jobId))
    .map((j) => ({ ...j, bestChunk: strip(j.bestChunk), matchedChunks: [...(j.matchedChunks ?? [])].sort(byText).map(strip) }));
  return createHash("sha256").update(JSON.stringify({ mode: r.mode, counts: r.counts, jobs })).digest("hex");
}

describe("search() cards with the late text fetch (PR 5j)", () => {
  it("are identical to the cards before it, query by query", async () => {
    const embedder = async (text: string) => ({ embedding: standInVector(seedOf(text), EMBEDDING_REQUEST_DIMENSIONS), tokens: 1 });
    const now = () => new Date(CORPUS_DATE);
    const got: Record<string, string> = {};
    for (const q of QUERIES) {
      const r = await search({ sql: db.sql, embedder, now }, q);
      expect(r.jobs.length, q.query).toBeGreaterThan(0);
      got[JSON.stringify(q)] = fingerprint(r);
    }
    if (process.env.UPDATE_GOLDEN === "1") writeFileSync(GOLDEN, `${JSON.stringify(got, null, 2)}\n`);
    expect(got).toEqual(JSON.parse(readFileSync(GOLDEN, "utf8")));
  }, 120_000);

  it("returns each card's chunks with the heading and text stored for them", async () => {
    const embedder = async (text: string) => ({ embedding: standInVector(seedOf(text), EMBEDDING_REQUEST_DIMENSIONS), tokens: 1 });
    const r = await search({ sql: db.sql, embedder, now: () => new Date(CORPUS_DATE) }, { query: "backend engineer payments" });
    const chunks = r.jobs.flatMap((j) => [j.bestChunk, ...(j.matchedChunks ?? [])]);
    const stored = await db.sql<{ id: string; heading: string; text: string }[]>`
      select id, heading, text from chunks where id = any(${chunks.map((c) => c.id)}::int8[])`;
    const byId = new Map(stored.map((s) => [Number(s.id), s]));
    for (const c of chunks) {
      expect(c.heading).toBe(byId.get(c.id)?.heading);
      expect(c.text).toBe(byId.get(c.id)?.text);
    }
  });
});
