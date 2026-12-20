// `pnpm search:bench --live` (PR 5l): its connection and its output, at the script's seam.
// The search itself is tested in src/lib/rag; here only what the bench adds: a connection that
// cannot write, and a report that fits a phone and never names the database.

import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createTestDatabase, type TestDatabase } from "../src/lib/db/test-support/db";
import type { QueryEmbedder } from "../src/lib/rag/query-cache";
import { EMBEDDING_REQUEST_DIMENSIONS } from "../src/lib/embedding-config";
import { BENCH_STATEMENT_TIMEOUT_MS, formatGroupSummary, formatQueryLine, LIVE_QUERIES, openBenchConnection, runLiveBench } from "./search-bench-live";

describe("the bench's connection", () => {
  let db: TestDatabase;
  beforeAll(async () => {
    db = await createTestDatabase("bench_ro");
  });
  afterAll(async () => db?.drop());

  it("refuses a write: every transaction is read-only", async () => {
    const handle = openBenchConnection(db.url);
    try {
      await expect(handle.sql`insert into query_cache (hash, model, text, embedding) values ('h', 'm', 't', null)`).rejects.toMatchObject({
        code: "25006", // read_only_sql_transaction
      });
      // A transaction can't opt back out by default either: the setting is the connection's.
      const [row] = await handle.sql<{ ro: string; timeout: string }[]>`select current_setting('default_transaction_read_only') as ro, current_setting('statement_timeout') as timeout`;
      expect(row).toEqual({ ro: "on", timeout: `${BENCH_STATEMENT_TIMEOUT_MS / 60_000}min` });
    } finally {
      await handle.close();
    }
  });

  it("runs the whole bench through it, and the report names no database", async () => {
    const handle = openBenchConnection(db.url);
    const lines: string[] = [];
    let calls = 0;
    const embedder: QueryEmbedder = async () => {
      calls++;
      return { embedding: Array.from({ length: EMBEDDING_REQUEST_DIMENSIONS }, (_, i) => (i === 0 ? 1 : 0)), tokens: 7 };
    };
    try {
      await runLiveBench({ sql: handle.sql, embedder, log: (l) => lines.push(l) });
    } finally {
      await handle.close();
    }
    const out = lines.join("\n");
    // One warm-up and one timed search per query, each embedded (noCache: nothing read or stored).
    expect(calls).toBe(LIVE_QUERIES.length * 2);
    expect(out).toContain(`Voyage tokens this run: ${calls * 7}`);
    expect(out).toMatch(/EXPLAIN \(ANALYZE, BUFFERS\), text side/);
    expect(out).toMatch(/EXPLAIN \(ANALYZE, BUFFERS\), count/);
    for (const group of ["plain", "cv", "geo", "rare"]) expect(out).toMatch(new RegExp(`^${group} +n=\\d+`, "m"));
    const u = new URL(db.url);
    for (const secret of [db.url, u.hostname, u.password, u.username, u.pathname.slice(1)].filter((s) => s.length > 2)) {
      expect(out).not.toContain(secret);
    }
  }, 60_000);
});

describe("the report's lines", () => {
  it("one line per query: group, id, total and each stage in the order it started", () => {
    const line = formatQueryLine(
      { group: "cv", id: "A1" },
      {
        totalMs: 2385.4,
        stages: [
          { stage: "embed", ms: 310.2, running: false },
          { stage: "terms", ms: 40, running: false },
          { stage: "text", ms: 1999.6, running: false },
        ],
        jobs: 20,
      },
    );
    expect(line).toBe("cv A1 2385ms: embed 310 · terms 40 · text 2000 · 20 jobs");
  });

  it("says when a search fell back to words only, and why", () => {
    const line = formatQueryLine(
      { group: "plain", id: "P2" },
      { totalMs: 90, stages: [{ stage: "terms", ms: 3, running: false }], degraded: "embedder-failed timeout", jobs: 0 },
    );
    expect(line).toBe("plain P2 90ms: terms 3 · 0 jobs · TEXT ONLY (embedder-failed timeout)");
  });

  it("a group's summary: p50, p95 and max of the totals and of the text side", () => {
    const totals = [100, 200, 300, 400, 1000];
    const text = [10, 20, 30, 40, 900];
    expect(formatGroupSummary("cv", totals, text)).toBe("cv     n=5  total p50 300 p95 1000 max 1000 · text p50 30 p95 900 max 900");
  });
});
