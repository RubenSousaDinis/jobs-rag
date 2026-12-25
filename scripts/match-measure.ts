import { blockedRequests } from "./llm-guard"; // first: removes VOYAGE_API_KEY, fences fetch to api.anthropic.com
// Measurements of the CV match against the real models. PR 10b; lesson 11. PR 10h: the combined
// run of A (one block per sentence) and B (CV:/Job: reasons), both now in the code; lesson 10h.
//
//   tsx scripts/match-measure.ts setup                    creates the run's ledger database (a
//                                                         migrated jobsrag_test_match_* with the
//                                                         fixture corpus) and prints its name
//   tsx scripts/match-measure.ts models                   the /v1/models entries of the two models:
//                                                         lifecycle and allowed fallback models
//   tsx scripts/match-measure.ts run <cv> [--record]                
//                                                         one match on fixtures/cv/<cv>.txt
//   tsx scripts/match-measure.ts place <a|b|c> <version>  PR 10o: one match of the Montréal CV on a set
//                                                         of invented ads (match/place-ads.ts); the
//                                                         answer is added to
//                                                         fixtures/match/place-<version>.json
//   tsx scripts/match-measure.ts place-report             counts the saved answers' gap lines about
//                                                         place: no key, no database, $0
//   tsx scripts/match-measure.ts residence                how many passages the ads that say where you
//                                                         must live have, and how many hold that
//                                                         line: the run's database, no key, $0
//   tsx scripts/match-measure.ts forced-401               one match with an invented key: the API's
//                                                         401, end to end
//   tsx scripts/match-measure.ts report                   every ledger row of the run, and the sums
//   tsx scripts/match-measure.ts drop                     drops the ledger database
//
// The key reaches this script only as `tsx --env-file=<keys file>`; nothing here prints it. Every
// call goes through matchCv, so through callClaude and the ledger of the database DATABASE_URL
// names: one database for the whole measurement (`setup` makes it), never `jobsrag`. The ledger
// caps every call's reservation at RUN_CAPS and at MAX_LEDGER_ROWS rows; BUDGET_CAPS is not
// changed. The run's budget (PR 10q: $3.00 in all, the CTO's approval) is RUN_BUDGET_USD: a match is
// refused before any call when the ledger's total plus MATCH_MAX_USD would pass it. The ledger cap
// can't be the budget itself, because one answer reserves its worst case (~$0.65), not its cost.
// Search is words only (no embedder: no Voyage call), on the fixture corpus.
//
// PR 10b's variants (a: one block per sentence, b: labelled reasons) are gone: PR 10h wrote both
// into answer-request.ts and parse-answer.ts, so every run measures the shipped request.

import { existsSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import postgres from "postgres";
import { connect } from "../src/lib/db/client";
import { runMigrations } from "../src/lib/db/migrate";
import { retrieveModelInfo } from "../src/lib/llm/budget";
import type { BudgetCaps } from "../src/lib/llm/budget-rules";
import { FALLBACK_BETA, type AnswerRequest } from "../src/lib/llm/match/answer-request";
import { MATCH_RECORDINGS_FILE, matchClientFromEnv } from "../src/lib/llm/match/client-from-env";
import { matchCv, type MatchClient, type MatchOutcome, type MatchRequest } from "../src/lib/llm/match/match";
import { PROFILE_MODEL } from "../src/lib/llm/match/profile";
import { PASSAGES_PER_JOB } from "../src/lib/llm/match/retrieve";
import type { MatchResponse } from "../src/lib/llm/match/response";
import { llmModeFrom, recordingKey } from "../src/lib/llm/mode";
import { readRecordingFile, recordableResponse, writeRecordingFile } from "../src/lib/llm/replay";
import { FACTS_SECTION } from "../src/lib/rag/facts";
import { loadFixtureCorpus } from "../src/lib/rag/test-support/corpus";
import type { SearchResult } from "../src/lib/rag/search-schema";
import { createSearchClient, type SearchOutcome } from "../src/lib/search/client";
import { CORPUS_DATE } from "./corpus/generate";
import { placeCards, type PlaceSet } from "./match/place-ads";
import { describePlaceRows, placeRows, placeTotals } from "./match/place-count";

const USAGE = "usage: tsx scripts/match-measure.ts setup | models | run <cv> [--record] | place <a|b|c> <before|lost|final> | place-report | residence | forced-401 | report | drop";

/**
 * A backstop: RUN_BUDGET_USD plus one answer's worst-case reservation (~$0.65), or the run's last
 * matches are refused while the budget still has room (PR 10o). The budget is RUN_BUDGET_USD.
 */
const RUN_CAPS: BudgetCaps = { dayMicros: 2_650_000, monthMicros: 2_650_000 };
/** The CTO's cap for PR 10q: $3.00 in all, less round 1's $1.5492; shared with match-place.ts. PR 10o's was $1.20. */
const RUN_BUDGET_USD = 1.4;
/** What one match may cost before the run stops (10b's dearest was $0.087; the bar is $0.11). */
const MATCH_MAX_USD = 0.12;
/** 20 matches are two rows each; a few more for the 401 and failures. */
const MAX_LEDGER_ROWS = 100;
/** Stop rule for the first answered match (the CTO's): over either, stop and report. */
const FIRST_MATCH_MAX_USD = MATCH_MAX_USD;
const FIRST_MATCH_MAX_MS = 40_000;
/** A synthetic secret for the limiter's address hash; the addresses are documentation ones. */
const IP_SECRET = "match-measure-ip-hash-secret-0123456789abcdef";
/** PR 10o's prompts: main's before it, its first version (which lost), and the one shipped. */
const PLACE_VERSIONS = ["before", "lost", "final"] as const;
type PlaceVersion = (typeof PLACE_VERSIONS)[number];
const isPlaceVersion = (v: string | undefined): v is PlaceVersion => PLACE_VERSIONS.some((x) => x === v);
/** The saved answers to the invented place ads, one line per run, for `place-report`. */
const placeFile = (version: PlaceVersion) => path.join(process.cwd(), "fixtures", "match", `place-${version}.json`);
const PLACE_CV = "gameplay-programmer";
const CV_DIR = path.join(process.cwd(), "fixtures", "cv");

function dbUrl(): string {
  const url = process.env.DATABASE_URL?.trim();
  if (!url) throw new Error("DATABASE_URL must name the run's ledger database (setup prints it)");
  return url;
}

async function openLedger() {
  const handle = connect(dbUrl(), { max: 4 });
  const [row] = await handle.sql<{ name: string }[]>`select current_database() as name`;
  if (!row || !row.name.startsWith("jobsrag_test_match_")) {
    await handle.close();
    throw new Error(`refusing database ${row?.name}: only a jobsrag_test_match_* ledger made by setup`);
  }
  return handle;
}

async function setup(): Promise<void> {
  const admin = dbUrl();
  const name = `jobsrag_test_match_${Date.now().toString(36)}`;
  const a = postgres(admin, { max: 1, onnotice: () => {} });
  await a.unsafe(`create database ${name}`);
  await a.end({ timeout: 5 });
  const u = new URL(admin);
  u.pathname = `/${name}`;
  await runMigrations(u.toString());
  const handle = connect(u.toString(), { max: 2 });
  await loadFixtureCorpus(handle.sql);
  const [jobs] = await handle.sql<{ n: number }[]>`select count(*)::int as n from jobs`;
  await handle.close();
  console.log(`created ${name} with ${jobs?.n} fixture jobs`);
}

async function drop(): Promise<void> {
  const u = new URL(dbUrl());
  const name = u.pathname.slice(1);
  if (!name.startsWith("jobsrag_test_match_")) throw new Error(`refusing to drop ${name}`);
  u.pathname = "/postgres";
  const a = postgres(u.toString(), { max: 1, onnotice: () => {} });
  await a.unsafe(`drop database if exists ${name} with (force)`);
  await a.end({ timeout: 5 });
  console.log(`dropped ${name}`);
}

async function models(): Promise<void> {
  const apiKey = process.env.ANTHROPIC_API_KEY?.trim();
  if (!apiKey) throw new Error("no ANTHROPIC_API_KEY");
  for (const model of ["claude-opus-5-5", PROFILE_MODEL]) {
    for (const betas of [[], [FALLBACK_BETA]]) {
      const facts = await retrieveModelInfo({ apiKey, timeoutMs: 30_000 }, model, betas);
      console.log(`betas ${JSON.stringify(betas)}: ${JSON.stringify(facts)}`);
    }
  }
}

// ---- one match -----------------------------------------------------------------------------------

interface Call {
  kind: "profile" | "answer";
  params: MatchRequest;
  response: MatchResponse | null;
  ms: number;
  error: string | null;
}

const isAnswer = (p: MatchRequest): p is AnswerRequest => "fallbacks" in p;

function wrap(base: MatchClient, calls: Call[]): MatchClient {
  return {
    messages: {
      async create(params, options) {
        const kind = isAnswer(params) ? "answer" : "profile";
        const t0 = performance.now();
        try {
          const response = await base.messages.create(params, options);
          calls.push({ kind, params, response, ms: performance.now() - t0, error: null });
          return response;
        } catch (error) {
          // The status and the class only: an error's message can quote the request (the CV).
          const status = (error as { status?: unknown }).status;
          calls.push({ kind, params, response: null, ms: performance.now() - t0, error: `${(error as Error).constructor?.name} ${typeof status === "number" ? status : ""}`.trim() });
          throw error;
        }
      },
    },
  };
}

/**
 * List prices per million tokens, typed here from the pricing page and NOT read from prices.ts, so
 * a pricing error in the app shows as a disagreement with the ledger (CTO, PR 10b).
 */
const LIST_PRICES: Record<string, { input: number; output: number }> = {
  "claude-opus-5-5": { input: 4, output: 20 },
  "claude-haiku-5-5": { input: 0.1, output: 0.5 },
  "claude-opus-5": { input: 5, output: 25 },
  "claude-opus-4-8": { input: 5, output: 25 },
};

/** The call's list price from its usage: each iteration at its model (null: the request's). */
function listPriceUsd(c: Call): number | null {
  if (!c.response) return 0;
  const u = c.response.usage;
  if ((u.cache_read_input_tokens ?? 0) > 0 || (u.cache_creation_input_tokens ?? 0) > 0) return null;
  const parts = Array.isArray(u.iterations) && u.iterations.length ? u.iterations.map((it) => ({ model: it.model ?? c.params.model, t: it })) : [{ model: c.response.model, t: u }];
  let usd = 0;
  for (const { model, t } of parts) {
    const p = LIST_PRICES[model.replace(/-\d{8}$/, "")];
    if (!p) return null;
    usd += (t.input_tokens * p.input + t.output_tokens * p.output) / 1_000_000;
  }
  return usd;
}

function describeCall(c: Call): string {
  if (!c.response) return `${c.kind}: error ${c.error} after ${Math.round(c.ms)} ms`;
  const r = c.response;
  const fallbacks = r.content.filter((b) => b.type === "fallback").map((b) => `${b.from?.model}→${b.to?.model} (${b.trigger?.category ?? "no category"})`);
  const usage = r.usage as unknown as Record<string, unknown>;
  return [
    `${c.kind}: model ${r.model}, stop_reason ${r.stop_reason}, ${Math.round(c.ms)} ms`,
    `  usage ${JSON.stringify(usage)}`,
    `  list price $${listPriceUsd(c)?.toFixed(6) ?? "unknown"}${fallbacks.length ? `, fallbacks: ${fallbacks.join("; ")}` : ""}`,
    `  content blocks: ${r.content.map((b) => b.type).join(",")}`,
  ].join("\n");
}

function describeOutcome(o: MatchOutcome): string[] {
  const lines = [`outcome: ${o.status}${"step" in o ? ` (${o.step})` : ""}`];
  if ("timings" in o) lines.push(`timings: ${JSON.stringify(o.timings)}`);
  if ("spend" in o) lines.push(`spend (ledger): $${o.spend.totalUsd} ${JSON.stringify(o.spend.calls)}`);
  if ("profile" in o) lines.push(`profile queries: ${JSON.stringify(o.profile.searchQueries)}`);
  if (o.status === "failed" && "failure" in o) lines.push(`failure: ${JSON.stringify(o.failure)}`);
  if (o.status !== "matched") return lines;
  lines.push(`answer: ${JSON.stringify(o.answer)}`);
  let reasons = 0;
  let uncited = 0;
  let labelled = 0;
  let facts = 0;
  let sections = 0;
  let parsedSections = 0;
  /** PR 10h: what each cited ad block carries (marked sentence, whole passage, unlocated). */
  const marks: Record<string, number> = { sentences: 0, whole: 0, unlocated: 0 };
  const markedLengths: number[] = [];
  const citedLengths: number[] = [];
  for (const j of o.jobs) {
    const a = j.assessment;
    const head = `  #${j.rank} ${j.job.company.name} · ${j.job.title}`;
    if (!a) {
      lines.push(`${head}: no section`);
      continue;
    }
    if (!a.parsed) {
      sections += 1;
      lines.push(`${head}: UNPARSED ${JSON.stringify(a.raw.slice(0, 200))}`);
      continue;
    }
    sections += 1;
    parsedSections += 1;
    lines.push(`${head}: ${a.verdict}, ${a.reasons.length} reasons, ${a.gaps.length} gaps, ${a.notes.length} notes`);
    for (const l of [...a.reasons, ...a.gaps, ...a.notes]) {
      const isReason = a.reasons.includes(l);
      if (isReason) {
        reasons += 1;
        if (l.pair) labelled += 1;
      }
      if (l.uncited) uncited += 1;
      for (const s of l.spans) {
        for (const c of s.citations) {
          citedLengths.push(c.citedText.length);
          if (c.includesFacts) facts += 1;
          for (const b of c.blocks) {
            if (b.kind !== "ad") continue;
            marks[b.cited.kind]! += 1;
            if (b.cited.kind === "sentences") {
              const m = b.cited.marks[0]!;
              // The mark must be shorter than its passage and inside it (PRD 005's acceptance).
              if (m.end - m.start >= b.text.length || m.end > b.text.length) lines.push(`      BAD MARK ${JSON.stringify(m)} in ${b.text.length} chars`);
              markedLengths.push(m.end - m.start);
            }
          }
        }
      }
      lines.push(`      ${isReason ? "R" : a.gaps.includes(l) ? "G" : "N"}${l.uncited ? " (uncited)" : ""}: ${l.text}`);
    }
  }
  const sorted = [...citedLengths].sort((x, y) => x - y);
  const median = sorted.length ? sorted[Math.floor(sorted.length / 2)] : null;
  lines.push(
    `marks: ${JSON.stringify(marks)}, median marked ${[...markedLengths].sort((x, y) => x - y)[Math.floor(markedLengths.length / 2)] ?? null} chars; sections parsed ${parsedSections} of ${sections}`,
    `summary: ${o.jobs.length} jobs, ${reasons} reasons (${labelled} labelled CV:/Job:), ${uncited} uncited lines, ${citedLengths.length} citations (median cited text ${median} chars, ${facts} on the facts block)`,
  );
  return lines;
}

async function ledger(sql: postgres.Sql) {
  const [r] = await sql<{ rows: number; maxId: number; usd: string }[]>`select count(*)::int as rows, coalesce(max(id), 0)::int as "maxId", coalesce(sum(cost_usd), 0)::text as usd from llm_usage`;
  return { rows: r?.rows ?? 0, maxId: r?.maxId ?? 0, usd: r?.usd ?? "0" };
}

async function runMatch(cvName: string | null, opts: { record: boolean; key?: string; place?: { set: PlaceSet; version: PlaceVersion } }): Promise<void> {
  if (llmModeFrom(process.env) !== "live") throw new Error("live mode only: LLM_MODE must be unset or live");
  const handle = await openLedger();
  try {
    const before = await ledger(handle.sql);
    if (before.rows + 2 > MAX_LEDGER_ROWS) throw new Error(`the ledger has ${before.rows} rows; a match would pass ${MAX_LEDGER_ROWS}`);
    console.log(`ledger before: ${before.rows} rows, $${before.usd}`);
    if (Number(before.usd) + MATCH_MAX_USD > RUN_BUDGET_USD) throw new Error(`STOP: $${before.usd} spent; one more match could pass the run's $${RUN_BUDGET_USD}`);
    const base = matchClientFromEnv(opts.key ? { ANTHROPIC_API_KEY: opts.key } : process.env);
    if (!base) throw new Error("no client: ANTHROPIC_API_KEY is not set");
    const calls: Call[] = [];
    const cv = cvName ? readFileSync(path.join(CV_DIR, `${cvName}.txt`), "utf8") : "Synthetic CV: eight years of Go and PostgreSQL.";
    // One documentation address per match, so the per-address limit (3 a day) never decides.
    const ip = `198.51.100.${(before.rows % 250) + 1}`;
    const t0 = performance.now();
    const outcome = await matchCv(
      {
        sql: handle.sql,
        env: { IP_HASH_SECRET: IP_SECRET },
        clock: { now: () => Date.now() },
        client: wrap(base, calls),
        // The search the service runs, in this process, words only (no embedder), at the corpus date.
        search: opts.place ? placeSearch(opts.place.set) : createSearchClient({}, { deps: () => ({ sql: handle.sql, embedder: null, now: () => new Date(CORPUS_DATE) }), onError: (e) => console.error("search:", e instanceof Error ? e.name : typeof e) }),
        caps: RUN_CAPS,
        onError: (e) => console.error(`match event: ${e.step} ${e.kind}`),
      },
      // As the example match runs it (PR 10q). The place sets keep 10o's request, with none.
      { cv, ip, ...(opts.place ? {} : { place: { from: "cv" } as const }) },
    );
    const totalMs = performance.now() - t0;
    console.log(`cv: ${cvName ?? "(inline)"} (${cv.length} chars)`);
    for (const c of calls) console.log(describeCall(c));
    for (const l of describeOutcome(outcome)) console.log(l);
    const after = await ledger(handle.sql);
    const rows = await handle.sql<{ id: number; kind: string; model: string; outcome: string; cost_usd: string; input_tokens: number | null; output_tokens: number | null; ms: number | null }[]>`
      select id, kind, model, outcome, cost_usd::text, input_tokens, output_tokens, ms from llm_usage where id > ${before.maxId} order by id`;
    console.log(`ledger rows of this match: ${JSON.stringify(rows)}`);
    const matchUsd = Number(after.usd) - Number(before.usd);
    const lists = calls.map(listPriceUsd);
    const listUsd = lists.every((x) => x !== null) ? lists.reduce<number>((a, b) => a + (b ?? 0), 0) : null;
    console.log(
      `this match: $${matchUsd.toFixed(6)} in the ledger, $${listUsd?.toFixed(6) ?? "unknown"} at list price, ${Math.round(totalMs)} ms wall clock; ledger after: ${after.rows} rows, $${after.usd}`,
    );
    // The CTO's rule: a second pricing error must stop the run.
    if (listUsd === null || Math.abs(listUsd - matchUsd) > 0.01) {
      console.log("STOP: the ledger and the list price disagree by more than a cent (or the list price is unknown)");
      process.exitCode = 4;
    }
    if (blockedRequests.length) console.log(`BLOCKED requests to: ${blockedRequests.join(", ")}`);
    const answered = outcome.status === "matched" && outcome.answer.ok;
    const answeredBefore = await handle.sql<{ n: number }[]>`select count(*)::int as n from llm_usage where kind = 'cv_answer' and outcome = 'ok' and id <= ${before.maxId}`;
    if (answered && answeredBefore[0]!.n === 0 && (matchUsd > FIRST_MATCH_MAX_USD || totalMs > FIRST_MATCH_MAX_MS)) {
      console.log(`STOP: the first answered match cost $${matchUsd.toFixed(4)} and took ${Math.round(totalMs)} ms (limits $${FIRST_MATCH_MAX_USD}, ${FIRST_MATCH_MAX_MS} ms)`);
      process.exitCode = 3;
    }
    if (opts.place) {
      const answer = calls.find((c) => c.kind === "answer")?.response;
      if (!answered || !answer) throw new Error("not saved: the match did not answer");
      // Only the fields the parser reads, so the file stays small.
      const { model, stop_reason, usage } = answer;
      const content = answer.content.flatMap((b) => {
        if (b.type !== "text") return b.type === "fallback" ? [b] : [];
        const citations = b.citations?.map((c) => ({ ...c, title: undefined }));
        return [{ type: b.type, text: b.text, ...(citations?.length ? { citations } : {}) }];
      });
      const response = { model, stop_reason, content, usage: { input_tokens: usage.input_tokens, output_tokens: usage.output_tokens } } satisfies MatchResponse;
      const { set, version } = opts.place;
      writeFileSync(placeFile(version), `[\n${[...readPlaceAnswers(version), { set, usd: matchUsd.toFixed(6), response }].map((r) => JSON.stringify(r)).join(",\n")}\n]\n`);
      for (const l of describePlaceRows(placeRows(set, answer).rows)) console.log(l);
    }
    if (opts.record) {
      if (!answered) throw new Error("not recorded: the match did not answer");
      const file = readRecordingFile(MATCH_RECORDINGS_FILE);
      for (const c of calls) {
        if (!c.response) throw new Error("not recorded: a call failed");
        file.recordings[recordingKey(c.params)] = { label: `${c.kind}: fixtures/cv/${cvName}.txt`, response: recordableResponse(c.response) };
      }
      writeRecordingFile(MATCH_RECORDINGS_FILE, file);
      console.log(`recorded ${calls.length} responses into ${path.relative(process.cwd(), MATCH_RECORDINGS_FILE)}`);
    }
  } finally {
    await handle.close();
  }
}

interface PlaceAnswer {
  set: PlaceSet;
  usd: string;
  response: MatchResponse;
}

const readPlaceAnswers = (v: PlaceVersion): PlaceAnswer[] => (existsSync(placeFile(v)) ? (JSON.parse(readFileSync(placeFile(v), "utf8")) as PlaceAnswer[]) : []);

/** Stands in for the search: every derived query finds the invented place ads, in the same order. */
const placeSearch = (set: PlaceSet) => ({
  residence: async () => ({ ok: true as const, passages: [] }),
  async search(): Promise<SearchOutcome> {
    const jobs = placeCards(set);
    // Only what retrieve.ts reads of a result.
    return { ok: true, result: { mode: { requested: "hybrid", used: "text", degraded: null }, counts: { jobsPassingFilters: jobs.length }, jobs } as unknown as SearchResult };
  },
});

function placeReport(): void {
  for (const version of PLACE_VERSIONS) {
    const read = readPlaceAnswers(version).map((a) => ({ ...a, ...placeRows(a.set, a.response) }));
    for (const a of read) {
      console.log(`${version}, set ${a.set} ($${a.usd})`);
      for (const l of describePlaceRows(a.rows)) console.log(l);
    }
    console.log(`${version}, ${read.length} answers: ${JSON.stringify(placeTotals(read.flatMap((a) => a.rows), read.reduce((n, a) => n + a.movedGaps, 0)))}`);
  }
}

/** The match sends PASSAGES_PER_JOB passages of an ad: how likely is the residence line among them? */
async function residence(): Promise<void> {
  const handle = await openLedger();
  try {
    // One row per company and title: the corpus holds copies of one ad in several cities.
    const rows = await handle.sql<{ company: string; title: string; passages: number; holding: number }[]>`
      select distinct on (company, title) company, title, passages, holding from (
        select j.company_slug as company, j.title,
          count(*) filter (where k.heading not like ${`%› ${FACTS_SECTION}`})::int as passages,
          count(*) filter (where k.text ~* ${"(you live in|right to work)"})::int as holding
        from jobs j join chunks k on k.job_id = j.id group by j.id, j.company_slug, j.title) t
      where holding > 0 order by company, title, passages`;
    for (const r of rows) console.log(`  ${r.company}, ${r.title}: ${r.holding} of ${r.passages} passages`);
    const n = rows.map((r) => r.passages).sort((a, b) => a - b);
    const median = (n[Math.floor((n.length - 1) / 2)]! + n[Math.floor(n.length / 2)]!) / 2;
    console.log(`${rows.length} ads say where you must live or work; ${rows.filter((r) => r.holding === 1).length} say it in one passage; passages per ad ${n[0]} to ${n.at(-1)}, median ${median}; the match sends at most ${PASSAGES_PER_JOB}`);
  } finally {
    await handle.close();
  }
}

async function report(): Promise<void> {
  const handle = await openLedger();
  try {
    const rows = await handle.sql`select id, at, kind, model, outcome, cost_usd::text, input_tokens, output_tokens, ms from llm_usage order by id`;
    for (const r of rows) console.log(JSON.stringify(r));
    const sums = await handle.sql`select kind, outcome, count(*)::int as calls, sum(cost_usd)::text as usd, sum(input_tokens)::int as input, sum(output_tokens)::int as output from llm_usage group by 1, 2 order by 1, 2`;
    for (const s of sums) console.log(JSON.stringify(s));
    console.log(JSON.stringify(await ledger(handle.sql)));
  } finally {
    await handle.close();
  }
}

async function main(): Promise<void> {
  const [command, ...rest] = process.argv.slice(2);
  switch (command) {
    case "setup":
      return setup();
    case "drop":
      return drop();
    case "models":
      return models();
    case "report":
      return report();
    case "place": {
      const [set, version] = rest;
      if ((set !== "a" && set !== "b" && set !== "c") || !isPlaceVersion(version)) throw new Error(USAGE);
      return runMatch(PLACE_CV, { record: false, place: { set, version } });
    }
    case "place-report":
      return placeReport();
    case "residence":
      return residence();
    case "forced-401":
      // An invented string, not a variation of a real key: the API answers 401 before any model runs.
      return runMatch(null, { record: false, key: "sk-ant-api03-invented-for-a-forced-401-0000000000" });
    case "run": {
      const cv = rest[0];
      if (!cv || cv.startsWith("--")) throw new Error(USAGE);
      return runMatch(cv, { record: rest.includes("--record") });
    }
    default:
      throw new Error(USAGE);
  }
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? `${error.name}: ${error.message}` : error);
  process.exitCode = 1;
});
