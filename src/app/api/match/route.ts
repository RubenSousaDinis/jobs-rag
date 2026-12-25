// POST /api/match. PR 10c. The handler is src/lib/ui/server/match-route.ts; this file wires it to
// Next and declares what the platform must know before the first request.

import { after } from "next/server";
import { handleMatchPost, methodNotAllowed, productionMatchDeps } from "@/lib/ui/server/match-route";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
/**
 * MATCH_WORST_CASE_MS (llm/match/match.ts) in seconds, rounded up. A literal because Next reads this
 * file's segment config at build time without running it: `Math.ceil(MATCH_WORST_CASE_MS / 1_000)`
 * fails `next build` with "It needs to be a static number" (PR 10c). route.test.ts fails when the
 * two disagree, so a change to the match's timeouts can't leave this behind.
 */
export const maxDuration = 92;

export async function POST(request: Request): Promise<Response> {
  return handleMatchPost(request, productionMatchDeps(process.env, (work) => after(work)));
}

export const GET = methodNotAllowed;
export const PUT = methodNotAllowed;
export const PATCH = methodNotAllowed;
export const DELETE = methodNotAllowed;
