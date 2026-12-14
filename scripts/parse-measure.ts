import { blockedRequests } from "./llm-guard"; // first: removes VOYAGE_API_KEY, fences fetch to api.anthropic.com
// Measurements of the query → filters step against the real model, or against the recordings.
// PR 9b; lesson 10.
//
//   tsx scripts/parse-measure.ts a5                       one request, printed whole (spec A5)
//   tsx scripts/parse-measure.ts latency                  ten synthetic sentences: latency, tokens, cost
//   tsx scripts/parse-measure.ts filters [--record]       the filter gold set (eval/gold-filters.ts),
//                                                         exact match per field
//   tsx scripts/parse-measure.ts search-string [--record] which words the search gets after a reading,
//                                                         on the fixture gold set, text mode
//   tsx scripts/parse-measure.ts examples --record        the home page's examples, for replay
//
// The client is the page's own (parseClientFromEnv), so LLM_MODE decides:
//   live    needs ANTHROPIC_API_KEY, given only as `tsx --env-file=<keys file>`. Every call goes
//           through callClaude against the database DATABASE_URL names, so its llm_usage is the
//           ledger of the run; the database named `jobsrag` is refused. The run is capped at $1.00
//           in that ledger (the budget's own caps, lowered) and at 300 rows.
//   replay  needs no key and no network: the recordings in fixtures/llm/query-parse.json. The
//           ledger is a throwaway jobsrag_test_* database, dropped at the end. A sentence with no
//           recording stops the run.
// --record writes every response of a live run into fixtures/llm/query-parse.json (replay.ts says
// what a recording keeps), and drops recordings the current request no longer produces.
// Nothing here prints the key. The sentences printed are this repo's own synthetic ones.

import { writeFileSync } from "node:fs";
import type { Sql } from "postgres";
import { CORPUS_DATE } from "./corpus/generate";
import { filterScoreTable, formatFilterTable, SCORED_FIELDS, normaliseExpected, type FilterScoreRow } from "../eval/filter-score";
import { GOLD_FILTERS } from "../eval/gold-filters";
import { GOLD_FIXTURE } from "../eval/gold-fixture";
import { cardIds, fixtureDatabase } from "../eval/run";
import { DEPTH, GROUPS, K, scoreQuery, summarise } from "../eval/score";
import { connect } from "../src/lib/db/client";
import { createTestDatabase } from "../src/lib/db/test-support/db";
import { callClaude, type BudgetDeps } from "../src/lib/llm/budget";
import { llmModeFrom, recordingKey } from "../src/lib/llm/mode";
import { costMicros, microsToUsd, priceOf } from "../src/lib/llm/prices";
import { readRecordingFile, recordableResponse, ReplayMissError, writeRecordingFile, type RecordingFile } from "../src/lib/llm/replay";
import { PARSE_RECORDINGS_FILE, parseClientFromEnv, type ParseClient } from "../src/lib/llm/parse/client-from-env";
import { parseQuery, type ParseQueryResult } from "../src/lib/llm/parse/parse-query";
import { buildParseRequest, type ParseRequest, type ParseResponse } from "../src/lib/llm/parse/request";
import type { Filters } from "../src/lib/rag/filters";
import { search } from "../src/lib/rag/search";
import { HOME_EXAMPLES } from "../src/lib/ui/home-examples";

const USAGE = "usage: tsx scripts/parse-measure.ts a5|latency|filters|search-string|examples [--record] [--out file.json]";
const COMMANDS = ["a5", "latency", "filters", "search-string", "examples"] as const;
type Command = (typeof COMMANDS)[number];

/** The CTO's limits for PR 9b, enforced from the ledger itself. */
const LIVE_CAPS = { dayMicros: 1_000_000, monthMicros: 1_000_000 };
const MAX_LEDGER_ROWS = 300;

/** Ten synthetic sentences for latency and cost: no real ad text, no real company. */
export const LATENCY_SENTENCES = [
  "remote backend engineer in the EU over €120k",
  "junior data analyst jobs in Lisbon",
  "help small clinics manage patient records",
  "senior product designer, hybrid, London, £90k+",
  "Rust",
  "part-time customer success role, remote, posted this week",
  "staff site reliability engineer in Germany or the Netherlands",
  "sales development representative at Quillfern Labs",
  "contract data engineer, $80 an hour, US remote",
  "marketing manager jobs in Spain posted in the last 2 weeks",
] as const;

/** The sentence the design and the page tests use for a reading (design 10). */
const DESIGN_SENTENCE = "backend engineer, Python, remote in the EU, over €100k, with visa sponsorship";

interface Captured {
  params: ParseRequest;
  response: ParseResponse;
  httpMs: number;
}

interface Run {
  sql: Sql;
  client: ParseClient;
  captured: Captured[];
  /** Replay keys that had no recording. */
  misses: string[];
  live: boolean;
  close(): Promise<void>;
}

/**
 * Experiments: a change to the request, applied after parseQuery built it, so a variant can be
 * measured before it is written into prompt.ts or request.ts. The ledger's reservation is planned on
 * the unchanged request (a little low for `cache`, whose worst case prices input as a cache write);
 * the settled cost is from the real usage. A variant's responses are never recorded.
 */
const VARIANTS: Record<string, (p: ParseRequest) => ParseRequest> = {
  // Tried in PR 9b and adopted, so no longer here: "entry-level" or "graduate" is junior (rule 1 of
  // the prompt). Tried and not adopted, kept so the measurement can be repeated:
  // Latency: the system prompt (about 3,600 tokens with the schema) marked for the 5-minute cache.
  cache: (p) => ({ ...p, system: [{ type: "text", text: p.system, cache_control: { type: "ephemeral" } }] as unknown as string }),
};

async function open(command: Command, variant: string | null): Promise<Run> {
  const live = llmModeFrom(process.env) === "live";
  // A5 asks whether the request is accepted, so it waits up to 30 s for the answer; every other
  // command uses the page's own client and deadline.
  const base = parseClientFromEnv(process.env, command === "a5" ? { timeoutMs: 30_000 } : {});
  if (!base) throw new Error("no client: set ANTHROPIC_API_KEY (live) or LLM_MODE=replay");
  const captured: Captured[] = [];
  const misses: string[] = [];
  const change = variant ? VARIANTS[variant] : null;
  if (variant && !change) throw new Error(`unknown --variant ${variant}; known: ${Object.keys(VARIANTS).join(", ")}`);
  // Wraps the page's client only to keep each response for the report and the recordings, and, for
  // an experiment, to change the request on its way out.
  const client: ParseClient = {
    messages: {
      async create(params, options) {
        const t0 = performance.now();
        let response: ParseResponse;
        try {
          response = await base.messages.create(change ? change(params) : params, options);
        } catch (error) {
          if (error instanceof ReplayMissError) misses.push(error.key);
          throw error;
        }
        captured.push({ params, response, httpMs: performance.now() - t0 });
        return response;
      },
    },
  };
  if (!live) {
    const db = await createTestDatabase("ai9b_replay");
    return { sql: db.sql, client, captured, misses, live, close: () => db.drop() };
  }
  const url = process.env.DATABASE_URL?.trim();
  if (!url) throw new Error("live runs need DATABASE_URL: a migrated throwaway database, the ledger of the run");
  const handle = connect(url, { max: 2 });
  const [row] = await handle.sql<{ name: string }[]>`select current_database() as name`;
  if (!row || row.name === "jobsrag") {
    await handle.close();
    throw new Error("refusing the jobsrag database: use a throwaway one");
  }
  return { sql: handle.sql, client, captured, misses, live, close: () => handle.close() };
}

async function ledger(sql: Sql): Promise<{ calls: number; usd: string }> {
  const [r] = await sql<{ calls: number; usd: string }[]>`select count(*)::int as calls, coalesce(sum(cost_usd), 0)::text as usd from llm_usage`;
  return { calls: r?.calls ?? 0, usd: r?.usd ?? "0" };
}

function deps(run: Run): BudgetDeps<ParseRequest, ParseResponse> {
  return {
    sql: run.sql,
    client: run.client,
    clock: { now: () => Date.now() },
    ...(run.live ? { caps: LIVE_CAPS } : {}),
    // Ledger errors only; parseQuery never passes the sentence here.
    onError: (e) => console.error("ledger:", e instanceof Error ? e.message : e),
  };
}

async function assertRoom(run: Run, planned: number): Promise<void> {
  if (!run.live) return;
  const l = await ledger(run.sql);
  if (l.calls + planned > MAX_LEDGER_ROWS) throw new Error(`ledger has ${l.calls} rows; ${planned} more would pass ${MAX_LEDGER_ROWS}`);
  console.log(`ledger before: ${l.calls} calls, $${l.usd}`);
}

interface Measured {
  sentence: string;
  result: ParseQueryResult;
  /** The llm_usage row of the call, when one was made. */
  row: { ms: number; input_tokens: number; output_tokens: number; cost_usd: string; outcome: string } | null;
  captured: Captured | null;
}

async function measure(run: Run, sentence: string): Promise<Measured> {
  const before = run.captured.length;
  const lastId = async () => (await run.sql<{ id: number | null }[]>`select max(id)::int as id from llm_usage`)[0]?.id ?? 0;
  const idBefore = await lastId();
  const result = await parseQuery(deps(run), sentence, { noCache: true });
  // The page falls back quietly on a missing recording; a measurement must not score the fallback.
  if (run.misses.length) throw new Error(`replay: no recording for ${JSON.stringify(sentence)}; record it with a live run (--record)`);
  const captured = run.captured[before] ?? null;
  // The row this parse wrote, if it reserved one (a timed-out call has a row and no response).
  const [row] = await run.sql<NonNullable<Measured["row"]>[]>`
    select ms, input_tokens, output_tokens, cost_usd::text as cost_usd, outcome from llm_usage where id > ${idBefore} order by id desc limit 1`;
  return { sentence, result, row: row ?? null, captured };
}

const recomputed = (c: Captured | null): string => {
  if (!c) return "-";
  const p = priceOf(c.response.model);
  return p ? microsToUsd(costMicros(p, c.response.usage)) : `unpriced ${c.response.model}`;
};
const thinking = (c: Captured | null): number | string => {
  const d = (c?.response.usage as { output_tokens_details?: { thinking_tokens?: number } } | undefined)?.output_tokens_details;
  return d?.thinking_tokens ?? "-";
};
const outcomeOf = (r: ParseQueryResult) => (r.ok ? "ok" : r.failure.reason);

function percentile(xs: readonly number[], p: number): number {
  // Nearest rank: with 10 samples, p95 is the largest.
  const s = [...xs].sort((a, b) => a - b);
  return s[Math.min(s.length - 1, Math.ceil((p / 100) * s.length) - 1)]!;
}

function record(run: Run): void {
  if (!run.live) throw new Error("--record needs a live run");
  let file: RecordingFile;
  try {
    file = readRecordingFile(PARSE_RECORDINGS_FILE);
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code !== "ENOENT") throw e;
    file = { version: 1, recordings: {} };
  }
  for (const c of run.captured) {
    // The label is the normalised query the request was built from, so the key can be rebuilt.
    const label = c.params.messages[0].content.replace(/^<query>|<\/query>$/g, "").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&");
    file.recordings[recordingKey(c.params)] = { label, response: recordableResponse(c.response) };
  }
  // A recording the current request can no longer produce would never be served again.
  const stale = Object.entries(file.recordings).filter(([key, r]) => recordingKey(buildParseRequest(r.label)) !== key);
  for (const [key] of stale) delete file.recordings[key];
  writeRecordingFile(PARSE_RECORDINGS_FILE, file);
  console.log(`recorded ${run.captured.length} responses into ${PARSE_RECORDINGS_FILE}; dropped ${stale.length} stale; ${Object.keys(file.recordings).length} in the file`);
}

async function a5(run: Run): Promise<void> {
  await assertRoom(run, 1);
  const sentence = "remote senior backend engineer in the EU, over €120k";
  const params = buildParseRequest(sentence);
  const t0 = performance.now();
  try {
    // Straight through callClaude with a long deadline: A5 asks whether the request is accepted,
    // so the answer is printed whole whatever its latency.
    const r = await callClaude(deps(run), { kind: "query_parse", params, signal: AbortSignal.timeout(30_000) });
    const ms = Math.round(performance.now() - t0);
    if (!r.ok) {
      console.log("refused by the budget:", r);
      return;
    }
    const v = r.value;
    console.log(JSON.stringify({ ms, ledgerCostUsd: r.costUsd, recomputedUsd: recomputed(run.captured.at(-1) ?? null), model: v.model, stop_reason: v.stop_reason, stop_details: v.stop_details ?? null, usage: v.usage, content: v.content }, null, 2));
  } catch (error) {
    const e = error as { status?: number; error?: unknown; name?: string; message?: string };
    console.log("A5 REJECTED:", JSON.stringify({ name: e.name, status: e.status ?? null, body: e.error ?? null, message: e.message }, null, 2));
  }
}

async function latency(run: Run): Promise<void> {
  await assertRoom(run, LATENCY_SENTENCES.length);
  const rows: Measured[] = [];
  console.log("| # | Sentence | Outcome | Ledger ms | HTTP ms | In | Out | Thinking | Ledger $ | Recomputed $ |");
  console.log("|---|---|---|---|---|---|---|---|---|---|");
  for (const [i, s] of LATENCY_SENTENCES.entries()) {
    const m = await measure(run, s);
    rows.push(m);
    console.log(
      `| ${i + 1} | ${s} | ${outcomeOf(m.result)} | ${m.row?.ms ?? "-"} | ${m.captured ? Math.round(m.captured.httpMs) : "-"} | ${m.row?.input_tokens ?? "-"} | ${m.row?.output_tokens ?? "-"} | ${thinking(m.captured)} | ${m.row?.cost_usd ?? "-"} | ${recomputed(m.captured)} |`,
    );
  }
  const ms = rows.flatMap((r) => (r.row ? [r.row.ms] : []));
  const http = rows.flatMap((r) => (r.captured ? [r.captured.httpMs] : []));
  if (ms.length) console.log(`\nledger ms (reserve → settle): p50 ${percentile(ms, 50)} · p95 ${percentile(ms, 95)} · n ${ms.length}`);
  if (http.length) console.log(`HTTP ms (the request alone): p50 ${Math.round(percentile(http, 50))} · p95 ${Math.round(percentile(http, 95))} · n ${http.length}`);
}

function showFilters(f: Filters): string {
  const parts: string[] = [];
  for (const k of SCORED_FIELDS) {
    const v = f[k];
    if (Array.isArray(v) ? v.length > 0 : v !== null) parts.push(`${k}=${JSON.stringify(v)}`);
  }
  return parts.join(" ") || "(none)";
}

async function filters(run: Run, out: string | null): Promise<void> {
  await assertRoom(run, GOLD_FILTERS.length);
  const measured: (Measured & { id: string; split: string })[] = [];
  for (const g of GOLD_FILTERS) {
    const m = await measure(run, g.sentence);
    measured.push({ ...m, id: g.id, split: g.split });
  }
  const rows: FilterScoreRow[] = GOLD_FILTERS.map((g, i) => {
    const r = measured[i]!.result;
    return { id: g.id, expected: g.expected, parsed: r.ok ? r.filters : null };
  });
  const table = filterScoreTable(rows);
  console.log("\nPer sentence (✗ = a field that missed: expected → read):");
  for (const [i, q] of table.perQuery.entries()) {
    const g = GOLD_FILTERS[i]!;
    const r = measured[i]!.result;
    const misses = SCORED_FIELDS.filter((f) => !q.matches[f]);
    const exp = normaliseExpected(g.expected);
    const got = r.ok ? r.filters : null;
    console.log(`${misses.length ? "✗" : "✓"} ${g.id} [${g.split}] ${q.matched}/${SCORED_FIELDS.length} ${outcomeOf(r)} · ${g.sentence}`);
    for (const f of misses) console.log(`    ${f}: ${JSON.stringify(exp[f])} → ${got ? JSON.stringify(got[f]) : "(fallback)"}`);
    if (r.ok && r.dropped.length) console.log(`    dropped: ${r.dropped.join("; ")}`);
  }
  const split = (s: string) => filterScoreTable(rows.filter((_, i) => GOLD_FILTERS[i]!.split === s));
  console.log(`\n## All 30\n${formatFilterTable(table)}`);
  console.log(`\n## Tuning set (F01–F20)\n${formatFilterTable(split("tune"))}`);
  console.log(`\n## Held out (F21–F30)\n${formatFilterTable(split("held-out"))}`);
  const perfect = table.perQuery.filter((q) => q.matched === SCORED_FIELDS.length).length;
  console.log(`\nsentences with every field right: ${perfect} / ${table.perQuery.length}; fallbacks: ${table.perQuery.filter((q) => q.fallback).length}`);
  const ms = measured.flatMap((m) => (m.row ? [m.row.ms] : []));
  if (ms.length) console.log(`ledger ms: p50 ${percentile(ms, 50)} · p95 ${percentile(ms, 95)} · n ${ms.length}`);
  if (out) {
    writeFileSync(
      out,
      JSON.stringify(
        measured.map((m) => ({
          id: m.id,
          split: m.split,
          sentence: m.sentence,
          outcome: outcomeOf(m.result),
          semanticQuery: m.result.semanticQuery,
          keywords: m.result.keywords,
          notFilterable: m.result.notFilterable,
          filters: m.result.ok ? showFilters(m.result.filters) : null,
          row: m.row,
          thinking: thinking(m.captured),
        })),
        null,
        2,
      ),
    );
  }
}

/** The words searched for each variant, after a reading. Exported for its test. */
export function searchWords(variant: "sentence" | "semantic" | "semantic+keywords", sentence: string, r: ParseQueryResult): string {
  if (variant === "sentence" || !r.ok) return sentence;
  const s = r.semanticQuery.trim();
  if (variant === "semantic") return s || sentence;
  const extra = r.keywords.filter((k) => !s.toLowerCase().includes(k.toLowerCase()));
  return [s, ...extra].join(" ").trim() || sentence;
}

async function searchString(run: Run): Promise<void> {
  await assertRoom(run, GOLD_FIXTURE.length);
  const db = await fixtureDatabase("ai9b");
  try {
    const now = () => new Date(CORPUS_DATE);
    const reads: ParseQueryResult[] = [];
    for (const q of GOLD_FIXTURE) reads.push((await measure(run, q.query)).result);
    const variants = [
      { name: "sentence, no filters (no reading: PR 7)", words: "sentence", useFilters: false },
      { name: "sentence + read filters (today)", words: "sentence", useFilters: true },
      { name: "semantic_query + read filters", words: "semantic", useFilters: true },
      { name: "semantic_query + keywords + read filters", words: "semantic+keywords", useFilters: true },
    ] as const;
    const ranks = new Map<string, string[]>();
    for (const v of variants) {
      const scores = [];
      for (const [i, q] of GOLD_FIXTURE.entries()) {
        const r = reads[i]!;
        const query = searchWords(v.words, q.query, r);
        // A failed reading searches with no filters, as the page does (searchFiltersFor).
        const filters = v.useFilters && r.ok ? r.filters : undefined;
        const result = await search({ sql: db.sql, embedder: null, now }, { query, filters, mode: "text", limit: DEPTH, noCache: true });
        if (result.mode.used !== "text") throw new Error(`${q.id}: search ran ${result.mode.used}`);
        const s = scoreQuery(q, result.jobs.map(cardIds));
        scores.push(s);
        ranks.set(q.id, [...(ranks.get(q.id) ?? []), `${s.ranks.map((x) => x ?? "-").join(",")}`]);
      }
      const sum = summarise(scores);
      const groups = GROUPS.map((g) => `${g} ${(100 * (sum.perGroup[g]?.recall ?? 0)).toFixed(1)}%`).join(" · ");
      console.log(`${v.name}: recall@${K} ${(100 * sum.recallAtK).toFixed(1)}% · hit@${K} ${(100 * sum.hitAtK).toFixed(1)}% · MRR ${sum.mrr.toFixed(3)} · ${groups}`);
    }
    console.log("\nQueries whose ranks differ between variants (ranks of each right answer, per variant in the order above):");
    for (const [i, q] of GOLD_FIXTURE.entries()) {
      const rs = ranks.get(q.id)!;
      if (new Set(rs).size > 1) {
        const r = reads[i]!;
        console.log(`  ${q.id} [${q.group}] ${rs.join(" | ")} · semantic=${JSON.stringify(r.semanticQuery)} keywords=${JSON.stringify(r.keywords)} filters=${r.ok ? showFilters(r.filters) : outcomeOf(r)}`);
      }
    }
    console.log(`\nreadings: ${reads.filter((r) => r.ok).length} ok of ${reads.length}`);
  } finally {
    await db.drop();
  }
}

async function examples(run: Run): Promise<void> {
  const sentences = [...HOME_EXAMPLES.map((e) => e.q), DESIGN_SENTENCE];
  await assertRoom(run, sentences.length);
  for (const s of sentences) {
    const m = await measure(run, s);
    console.log(`${outcomeOf(m.result)} · ${s} · semantic=${JSON.stringify(m.result.semanticQuery)} · ${m.result.ok ? showFilters(m.result.filters) : ""}`);
  }
}

async function main() {
  const argv = process.argv.slice(2);
  const command = argv[0] as Command;
  if (!COMMANDS.includes(command)) throw new Error(USAGE);
  const doRecord = argv.includes("--record");
  const outAt = argv.indexOf("--out");
  const out = outAt >= 0 ? (argv[outAt + 1] ?? null) : null;
  const variantAt = argv.indexOf("--variant");
  const variant = variantAt >= 0 ? (argv[variantAt + 1] ?? null) : null;
  if (variant && doRecord) throw new Error("--record records the page's own request only, not a --variant");
  if (variant) {
    const p = buildParseRequest("x");
    if (JSON.stringify(VARIANTS[variant]?.(p)) === JSON.stringify(p)) throw new Error(`--variant ${variant} changes nothing`);
  }
  const run = await open(command, variant);
  if (variant) console.log(`variant: ${variant}`);
  console.log(`mode: ${run.live ? "live" : "replay"} · command: ${command}`);
  try {
    if (command === "a5") await a5(run);
    else if (command === "latency") await latency(run);
    else if (command === "filters") await filters(run, out);
    else if (command === "search-string") await searchString(run);
    else await examples(run);
    if (doRecord) record(run);
    const l = await ledger(run.sql);
    console.log(`\nledger after: ${l.calls} calls, $${l.usd}${run.live ? "" : " (replay: a throwaway ledger, no money spent)"}`);
  } finally {
    await run.close();
    console.log(`requests blocked by llm-guard: ${blockedRequests.length}${blockedRequests.length ? ` (${blockedRequests.join(", ")})` : ""}`);
  }
}

if (process.argv[1]?.endsWith("parse-measure.ts")) {
  main().catch((err: unknown) => {
    console.error(err instanceof Error ? err.message : err);
    process.exit(1);
  });
}
