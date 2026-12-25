// `GET /api/cron/match-example`: the daily example match (PRD 006 option b, issue #70). PR 10l.
// The route file only wires this handler to Next.
//
//   auth ─ app db ─ today stored? ─ lock ─ model client ─ matchCv (own window) ─ store
//   401/503  503      200 exists     409     503            502 / 503              201
//
// Vercel Cron calls GET with `Authorization: Bearer $CRON_SECRET`. Without CRON_SECRET every call is
// refused: an unset secret must never mean "anyone may spend the budget".
//
// The run is the visitor's match pipeline (matchCv), on the same search service and through the
// same ledger and $2 day budget, with the fallback's synthetic CV. It takes no visitor's match: it
// brings its own window (one a UTC day) instead of the limiter's cv_match slot, so the site's 30
// daily matches stay the visitors'. Its ledger rows carry no address hash.
//
// Idempotent per UTC day: a stored row for today answers 200 before anything is spent, and an
// advisory lock held for the run makes a second overlapping call answer 409 instead of paying for a
// second match. The unique `day` column is the last line: two rows for one day can't exist.
//
// Only a matched outcome with an answer and at least MIN_CITED_JOBS jobs with cited reasons (PRD
// 006) is stored. Anything else stores nothing and answers non-2xx
// with the outcome's kind (Vercel's logs show the status), and the page keeps the fallback.

import { createHash, timingSafeEqual } from "node:crypto";
import type { Sql } from "postgres";
import { matchCv, type MatchClient } from "../../llm/match/match";
import { outcomeLine } from "../../llm/match/serialise";
import type { SearchClient } from "../../search/client";
import { errorKind } from "../../search/error-kind";
import { jobView, layout } from "../../ui/match-view";
import { EXAMPLE_VERSION, exampleFileSchema, outcomeOf, parseExample, type ExampleFile } from "./example";
import fallback from "./fallback.json";
import { saveExample, storedExampleFor, utcDayOf } from "./store";

type Env = Readonly<Record<string, string | undefined>>;

export interface DailyExampleDeps {
  env: Env;
  /** The app database (ledger, match_examples). May throw on a bad configuration. */
  sql: () => Sql;
  search: () => Pick<SearchClient, "search" | "residence" | "corpus">;
  /** The model client, or null when the server has none (no ANTHROPIC_API_KEY). */
  client: () => MatchClient | null;
  clock?: { now(): number };
  /** One line per run that did not store; kinds only. Default console.error. */
  log?: (line: string) => void;
}

/** Two 32-bit keys: "mex", 1. Apart from the ledger's ("llm") and the crawl's 64-bit key. */
const DAILY_LOCK: readonly [number, number] = [0x6d6578, 1];

const DAY_MS = 86_400_000;

/** PRD 006: the example "shows at least 3 jobs with cited reasons". Fewer, and nothing is stored. */
export const MIN_CITED_JOBS = 3;

/**
 * Jobs on the page with at least one reason that cites a passage, counted the way the page lays
 * them out (match-view.ts), so the rule checks what a visitor will see.
 */
export function citedJobs(e: ExampleFile): number {
  const m = outcomeOf(e);
  return layout(m)
    .cards.map((j) => jobView(j, m.jobs))
    .filter((v) => v.reasons.some((r) => r.sources.some((src) => src.text !== ""))).length;
}

const sha256 = (s: string) => createHash("sha256").update(s, "utf8").digest();

/**
 * The Authorization header against CRON_SECRET, in constant time: both sides are hashed to 32 bytes
 * first, so neither the comparison nor an early length check tells a caller how close it got.
 */
export function cronAuth(header: string | null, secret: string | undefined): "ok" | "denied" | "unset" {
  if (!secret?.trim()) return "unset";
  return timingSafeEqual(sha256(header ?? ""), sha256(`Bearer ${secret}`)) ? "ok" : "denied";
}

const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json", "cache-control": "no-store" } });

/** The synthetic CV the fallback was made from (fixtures/cv/backend-payments.txt), bundled with it. */
function exampleCv(): ExampleFile["cv"] {
  const f = parseExample(fallback);
  if (!f) throw new Error("the committed example does not match the schema");
  return f.cv;
}

export async function handleDailyExample(request: Request, deps: DailyExampleDeps): Promise<Response> {
  const log = deps.log ?? ((l: string) => console.error(l));
  const clock = deps.clock ?? { now: () => Date.now() };

  const auth = cronAuth(request.headers.get("authorization"), deps.env.CRON_SECRET);
  if (auth === "unset") {
    log("match example: cron_secret_unset");
    return json(503, { status: "unavailable", reason: "cron_secret_unset" });
  }
  if (auth === "denied") return json(401, { error: "unauthorized" });

  let sql: Sql;
  try {
    sql = deps.sql();
  } catch (error) {
    log(`match example: config_${errorKind(error)}`);
    return json(503, { status: "unavailable", reason: "config" });
  }

  const now = new Date(clock.now());
  const day = utcDayOf(now);
  if (await storedExampleFor(sql, day)) return json(200, { status: "exists", day });

  // A session lock on one reserved connection, held for the run (~40 s): an overlapping call
  // (a retried cron delivery, a manual call) is told so instead of paying for a second match.
  const conn = await sql.reserve();
  try {
    const [got] = await conn<{ locked: boolean }[]>`select pg_try_advisory_lock(${DAILY_LOCK[0]}, ${DAILY_LOCK[1]}) as locked`;
    if (!got?.locked) return json(409, { status: "running", day });
    try {
      // Re-read under the lock: a run that finished between the first read and the lock stored it.
      if (await storedExampleFor(sql, day)) return json(200, { status: "exists", day });
      return await run(sql, deps, clock, now, day, log);
    } finally {
      await conn`select pg_advisory_unlock(${DAILY_LOCK[0]}, ${DAILY_LOCK[1]})`;
    }
  } finally {
    conn.release();
  }
}

async function run(sql: Sql, deps: DailyExampleDeps, clock: { now(): number }, now: Date, day: string, log: (l: string) => void): Promise<Response> {
  let client: MatchClient | null;
  let search: Pick<SearchClient, "search" | "residence" | "corpus">;
  try {
    client = deps.client();
    search = deps.search();
  } catch (error) {
    log(`match example: config_${errorKind(error)}`);
    return json(503, { status: "unavailable", reason: "config" });
  }
  if (!client) {
    log("match example: no_model_client");
    return json(503, { status: "unavailable", reason: "no_model_client" });
  }

  const cv = exampleCv();
  const resetsAt = new Date((Math.floor(now.getTime() / DAY_MS) + 1) * DAY_MS);
  const o = await matchCv(
    { sql, env: deps.env, clock, client, search, ownWindow: { max: 1, used: 1, resetsAt }, onError: (e) => log(`match example: ${e.step} ${e.kind}`) },
    // The person in the CV sees only jobs they could take, as a visitor does (PR 10q).
    { cv: cv.text, ip: null, place: { from: "cv" } },
  );

  if (o.status === "refused") {
    log(`match example: refused ${o.refusal.reason}`);
    return json(503, { status: "refused", reason: o.refusal.reason });
  }
  if (o.status !== "matched" || !o.answer.ok) {
    const outcome = o.status === "matched" ? "matched_without_answer" : o.status;
    log(`match example: failed ${outcome}`);
    return json(502, { status: "failed", outcome });
  }

  const corpus = await search.corpus();
  const file = exampleFileSchema.parse({
    version: EXAMPLE_VERSION,
    kind: "today",
    madeAt: now.toISOString(),
    jobsAreReal: true,
    cv,
    searched: corpus.ok ? corpus.corpus.jobs : null,
    outcome: outcomeLine(o).outcome,
  });
  const cited = citedJobs(file);
  if (cited < MIN_CITED_JOBS) {
    log("match example: failed too_few_cited");
    return json(502, { status: "failed", outcome: "too_few_cited", cited });
  }
  const stored = await saveExample(sql, file);
  if (!stored) return json(200, { status: "exists", day });
  return json(201, { status: "stored", day, jobs: o.jobs.length, costUsd: o.spend.totalUsd });
}
