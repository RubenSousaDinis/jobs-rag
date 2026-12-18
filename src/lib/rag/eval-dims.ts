// The 512 → 256 quality gate (PR 1g, #68): runs scripts/sql/eval-dims.sql, the file the CTO runs
// with psql on the server, so both read the same SQL. Read-only.

import { readFile } from "node:fs/promises";
import path from "node:path";
import type { Sql } from "postgres";

export const EVAL_DIMS_SQL = path.join(import.meta.dirname, "..", "..", "..", "scripts", "sql", "eval-dims.sql");

export interface EvalDimsRow {
  method: "hnsw200" | "exact";
  /** A query's hash prefix, or the summary line. */
  query: string;
  overlap_at_10: number | null;
  spearman: number | null;
}

/** Every row of both statements, in the file's order. A statement that fails throws. */
export async function runEvalDims(sql: Sql): Promise<EvalDimsRow[]> {
  const text = await readFile(EVAL_DIMS_SQL, "utf8");
  const reserved = await sql.reserve();
  try {
    // A simple-protocol multi-statement run, as psql -f sends it: the SET applies to both selects.
    const results = (await reserved.unsafe(text).simple()) as unknown as Record<string, unknown>[][];
    return results
      .filter((r) => Array.isArray(r) && r.length > 0 && "method" in r[0]!)
      .flat()
      .map((r) => ({
        method: r.method as EvalDimsRow["method"],
        query: String(r.query),
        overlap_at_10: r.overlap_at_10 === null ? null : Number(r.overlap_at_10),
        spearman: r.spearman === null ? null : Number(r.spearman),
      }));
  } finally {
    reserved.release();
  }
}
