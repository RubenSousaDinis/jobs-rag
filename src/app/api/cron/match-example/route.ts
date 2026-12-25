// GET /api/cron/match-example: the daily example match, called by Vercel Cron (vercel.json). PR 10l.
// The handler is src/lib/match/example/daily.ts; this file wires it to Next and declares what the
// platform must know before the first request.

import { handleDailyExample } from "@/lib/match/example/daily";
import { matchClientFromEnv } from "@/lib/llm/match/client-from-env";
import { sharedSearchClient } from "@/lib/ui/server/client";
import { matchSql } from "@/lib/ui/server/match-db";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
/**
 * A match at its worst case (MATCH_WORST_CASE_MS, 90 s) plus the corpus read (one search-service
 * request, REMOTE_TIMEOUT_MS) and the store queries: 100 s. A literal, because Next reads segment
 * config at build time without running the file (see api/match/route.ts). Hobby allows up to 300 s
 * with Fluid compute (PR 10l body cites the page). route.test.ts checks the sum.
 */
export const maxDuration = 102;

export async function GET(request: Request): Promise<Response> {
  const env = process.env;
  return handleDailyExample(request, {
    env,
    sql: () => matchSql(env),
    search: () => sharedSearchClient(env),
    client: () => matchClientFromEnv(env),
  });
}
