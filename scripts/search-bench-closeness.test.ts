// `pnpm search:bench --closeness` (PR 5m): the query set's shape and the report, at the script's
// seam, on stand-in vectors (no Voyage). The rule itself is tested in src/lib/rag/search.test.ts.

import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createTestDatabase, type TestDatabase } from "../src/lib/db/test-support/db";
import type { QueryEmbedder } from "../src/lib/rag/query-cache";
import { fillStandInVectors, loadFixtureCorpus, standInVector, voyageAnswer } from "../src/lib/rag/test-support/corpus";
import { CLOSENESS_QUERIES, runClosenessBench } from "./search-bench-closeness";

describe("the closeness bench", () => {
  let db: TestDatabase;
  beforeAll(async () => {
    db = await createTestDatabase("bench_close");
    await loadFixtureCorpus(db.sql);
    await fillStandInVectors(db.sql);
  }, 120_000);
  afterAll(async () => db?.drop());

  it("carries the brief's mix: 15 or more real queries (5 or more misspelt) and 10 or more junk ones", () => {
    const n = (k: string) => CLOSENESS_QUERIES.filter((q) => q.kind === k).length;
    expect(n("real") + n("typo")).toBeGreaterThanOrEqual(15);
    expect(n("typo")).toBeGreaterThanOrEqual(5);
    expect(n("junk")).toBeGreaterThanOrEqual(10);
    expect(new Set(CLOSENESS_QUERIES.map((q) => q.id)).size).toBe(CLOSENESS_QUERIES.length);
  });

  it("prints one table row per query with its similarity, and the run's tokens", async () => {
    const embedder: QueryEmbedder = async () => ({ embedding: voyageAnswer(standInVector(424_242)), tokens: 3 });
    const lines: string[] = [];
    const rows = await runClosenessBench({ sql: db.sql, embedder, log: (l) => lines.push(l) });
    expect(rows).toHaveLength(CLOSENESS_QUERIES.length);
    const j1 = lines.find((l) => l.startsWith("| J1 |"))!;
    expect(j1).toMatch(/^\| J1 \| junk \| zxqv flurb glorp wibblequat \| \d\.\d{3} \| no \| 0 \| yes \|$/);
    expect(lines.find((l) => l.startsWith("| T1 |"))).toMatch(/\| yes \| \d+ \| no \|$/);
    expect(lines.at(-1)).toBe(`Voyage tokens this run: ${3 * CLOSENESS_QUERIES.length} (${CLOSENESS_QUERIES.length} searches)`);
    expect(lines.join("\n")).not.toContain(db.url);
  });
});
