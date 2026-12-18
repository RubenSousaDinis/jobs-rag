// Which relations the boot warm-up loads into shared buffers, in what order, and where it stops
// when they don't all fit (PR 1e). Pure: sizes are given, no database.

import { describe, expect, it } from "vitest";
import { planPrewarm, tierOf, type CatalogRelation } from "./prewarm";

const rel = (name: string, table: string, isIndex: boolean, pages: number): CatalogRelation => ({ name, table, isIndex, pages });

// The production shapes (issue #68, measured on the server), in an arbitrary catalog order.
const catalog: CatalogRelation[] = [
  rel("chunks", "chunks", false, 105_600),
  rel("chunks_job_id_idx", "chunks", true, 3_000),
  rel("term_stats", "term_stats", false, 2_500),
  rel("term_stats_pkey", "term_stats", true, 900),
  rel("jobs", "jobs", false, 5_000),
  rel("chunks_tsv_idx", "chunks", true, 16_800),
  rel("jobs_pkey", "jobs", true, 300),
  rel("corpus_stats", "corpus_stats", false, 1),
  rel("chunks_embedding_hnsw_idx", "chunks", true, 73_900),
];

describe("tierOf", () => {
  it("puts the search indexes first, then jobs, the term statistics, the chunk heap, other indexes", () => {
    expect(tierOf(rel("chunks_embedding_hnsw_idx", "chunks", true, 1))).toBe(0);
    expect(tierOf(rel("chunks_tsv_idx", "chunks", true, 1))).toBe(1);
    expect(tierOf(rel("jobs", "jobs", false, 1))).toBe(2);
    expect(tierOf(rel("jobs_pkey", "jobs", true, 1))).toBe(2);
    expect(tierOf(rel("term_stats", "term_stats", false, 1))).toBe(3);
    expect(tierOf(rel("corpus_stats", "corpus_stats", false, 1))).toBe(3);
    expect(tierOf(rel("chunks", "chunks", false, 1))).toBe(4);
    expect(tierOf(rel("chunks_job_id_idx", "chunks", true, 1))).toBe(5);
  });
});

describe("planPrewarm", () => {
  it("loads everything, in priority order, when it fits", () => {
    const plan = planPrewarm(catalog, 262_144); // 2 GB of shared buffers
    expect(plan.load.map((r) => r.name)).toEqual([
      "chunks_embedding_hnsw_idx",
      "chunks_tsv_idx",
      "jobs",
      "jobs_pkey",
      "corpus_stats",
      "term_stats",
      "term_stats_pkey",
      "chunks",
      "chunks_job_id_idx",
    ]);
    expect(plan.skipped).toEqual([]);
  });

  it("stops at the first relation past the budget and skips the rest, even ones that would fit", () => {
    // 73,900 + 16,800 + 5,000 + 300 + 1 + 2,500 + 900 = 99,401; the chunk heap (105,600) is past
    // 128,000, and the small index after it is skipped too: priority, not packing.
    const plan = planPrewarm(catalog, 128_000);
    expect(plan.load.map((r) => r.name)).toEqual([
      "chunks_embedding_hnsw_idx",
      "chunks_tsv_idx",
      "jobs",
      "jobs_pkey",
      "corpus_stats",
      "term_stats",
      "term_stats_pkey",
    ]);
    expect(plan.skipped.map((r) => r.name)).toEqual(["chunks", "chunks_job_id_idx"]);
  });

  it("skips even the HNSW index when it alone is past the budget", () => {
    const plan = planPrewarm(catalog, 16_384); // the 128 MB default
    expect(plan.load).toEqual([]);
    expect(plan.skipped).toHaveLength(catalog.length);
  });
});
