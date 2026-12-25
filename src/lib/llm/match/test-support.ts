// Synthetic job cards and model responses for the CV match tests. PR 10a. Every company, title and
// passage is invented; none is real ad text (CLAUDE.md, spec §20).

import type { Sql } from "postgres";
import { vi } from "vitest";
import { CORPUS_DATE } from "../../../../scripts/corpus/generate";
import { FACTS_SECTION, factsText } from "../../rag/facts";
import type { QueryEmbedder } from "../../rag/query-cache";
import type { JobCard } from "../../rag/search-schema";
import { searchResultSchema, type SearchResult } from "../../rag/search-schema";
import { EMBEDDING_REQUEST_DIMENSIONS } from "../../embedding-config";
import { standInVector } from "../../rag/test-support/corpus";
import { createSearchClient, type SearchClient } from "../../search/client";
import type { LlmRequestOptions } from "../budget";
import { sentBlocks, type AnswerRequest } from "./answer-request";
import type { MatchClient, MatchRequest } from "./match";
import { PROFILE_MODEL } from "./profile";
import type { MatchContentBlock, MatchResponse, SearchResultCitation } from "./response";
import type { MatchJob, MatchSearch } from "./retrieve";

let seq = 0;

/** A uuid-shaped id from a small number, so tests can read it: 00000000-0000-4000-8000-000000000007. */
export const jobId = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;

type Chunk = NonNullable<JobCard["matchedChunks"]>[number];

export function chunk(id: number, text: string, section = "Requirements"): Chunk {
  return { id, section, heading: `Co — Job › ${section}`, text, vectorRank: null, textRank: id, score: 1 / (60 + id) };
}

/** A card that passes searchResultSchema's jobCardSchema. `n` makes the job id; `company` its slug. */
export function card(n: number, over: Partial<JobCard> & { company?: JobCard["company"] } = {}): JobCard {
  seq += 1;
  const company = over.company ?? { slug: `company-${n}`, name: `Company ${n}` };
  const title = over.title ?? `Backend Engineer ${n}`;
  const facts = chunk(9_000 + n, factsText({ company: company.name, title }), FACTS_SECTION);
  const matched = over.matchedChunks ?? [chunk(n * 10 + 1, `Job ${n}: you will build payment APIs in Go.`), chunk(n * 10 + 2, `Job ${n}: 5+ years with PostgreSQL.`, "Must have")];
  const base: JobCard = {
    jobId: jobId(n),
    title,
    company,
    location: "Lisbon, Portugal",
    copies: [{ jobId: jobId(n), location: "Lisbon, Portugal", jobUrl: `https://jobs.example.test/${n}`, publishedAt: null, applyUrl: `https://jobs.example.test/${n}/apply` }],
    workplace: "remote",
    salary: { published: null, minEur: null, maxEur: null },
    publishedAt: null,
    jobUrl: `https://jobs.example.test/${n}`,
    applyUrl: `https://jobs.example.test/${n}/apply`,
    employmentType: "FullTime",
    function: "engineering",
    seniority: "senior",
    department: null,
    countries: ["PT"],
    regions: [],
    bestChunk: matched[0] ?? facts,
    matchedChunks: matched,
    vectorRank: null,
    textRank: seq,
    score: 0.03,
    chunksMatched: matched.length,
    chunksTotal: 6,
  };
  return { ...base, ...over, company };
}

/** A search result holding `cards`, valid against searchResultSchema. */
export function searchResult(query: string, cards: JobCard[], degraded: SearchResult["mode"]["degraded"] = null): SearchResult {
  return searchResultSchema.parse({
    query,
    mode: { requested: "hybrid", used: degraded ? "text" : "hybrid", degraded },
    filters: {
      workplace: [],
      includeUnknownWorkplace: false,
      countries: [],
      regions: [],
      functions: [],
      seniority: [],
      employmentTypes: [],
      companies: [],
      salaryMinEur: null,
      includeNoSalary: false,
      postedWithinDays: null,
    },
    filtersDropped: [],
    terms: { kept: [], dropped: [], allCommon: false },
    embedding: { source: degraded ? "none" : "embedder", tokens: degraded ? 0 : 12 },
    vector: { path: degraded ? null : "exact", candidates: null, hits: 0 },
    text: { hits: cards.length },
    counts: { jobsPassingFilters: 100, jobsRetrieved: cards.length, cards: cards.length },
    timings: {},
    jobs: cards,
  });
}

/** A MatchJob as fuseJobs builds it, for the request and parser tests. */
export function matchJob(n: number, over: Partial<JobCard> = {}): MatchJob {
  const c = card(n, over);
  return {
    card: c,
    rank: n,
    queryRanks: [n, null, null],
    score: 1 / (60 + n),
    facts: factsText({ company: c.company.name, title: c.title, location: c.location, workplace: "remote", employmentType: "FullTime" }),
    places: [],
    passages: (c.matchedChunks ?? []).map((m) => ({ chunkId: m.id, section: m.section, text: m.text })),
  };
}

export function textBlock(text: string, citations: SearchResultCitation[] | null = null): MatchContentBlock {
  return { type: "text", text, citations };
}

/** A citation of job `i` of `jobs`, blocks [start, end) of what was sent (one per sentence, PR 10h). */
export function cite(jobs: readonly MatchJob[], i: number, start = 1, end = start + 1, source = `job:${jobs[i]!.card.jobId}`): SearchResultCitation {
  const j = jobs[i]!;
  const sent = sentBlocks(j).map((b) => b.text);
  return {
    type: "search_result_location",
    source,
    title: `${j.card.company.name} — ${j.card.title}`,
    cited_text: sent.slice(start, end).join(""),
    search_result_index: i,
    start_block_index: start,
    end_block_index: end,
  };
}

export function answerResponse(content: MatchContentBlock[], over: Partial<MatchResponse> = {}): MatchResponse {
  return {
    model: "claude-opus-5-5",
    usage: { input_tokens: 12_000, output_tokens: 1_500 },
    stop_reason: "end_turn",
    stop_details: null,
    content,
    ...over,
  };
}

export function profileResponse(body: unknown, over: Partial<MatchResponse> = {}): MatchResponse {
  return {
    model: PROFILE_MODEL,
    usage: { input_tokens: 4_000, output_tokens: 400 },
    stop_reason: "end_turn",
    stop_details: null,
    content: [{ type: "text", text: typeof body === "string" ? body : JSON.stringify(body) }],
    ...over,
  };
}

export const PROFILE_OUTPUT = {
  titles: ["Senior Backend Engineer"],
  seniority: "senior",
  skills: ["Go", "PostgreSQL", "Kafka"],
  domains: ["payments"],
  years: 8,
  languages: ["Portuguese", "English"],
  country: null as string | null,
  search_queries: ["senior backend engineer building payment APIs in Go", "payments infrastructure engineer PostgreSQL Kafka", "staff engineer distributed systems fintech"],
};

// ---------------------------------------------------------------------------------------------
// The end-to-end harness: shared by match.test.ts (PR 10a) and the route's tests (PR 10c). A real
// Postgres with the synthetic fixture corpus, the in-process search, a fake model client.

export const TEST_IP_SECRET = "test-ip-hash-secret-0123456789abcdef0123456789";
export const TEST_IP = "203.0.113.7";

/** A query embedder that turns any text into a stand-in vector: meaningless, but deterministic. */
export const standInEmbedder: QueryEmbedder = async (text) => ({ embedding: standInVector([...text].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7), EMBEDDING_REQUEST_DIMENSIONS), tokens: 5 });

/** The search the service runs, in this process, against `sql` (no SEARCH_SERVICE_URL). */
export function inProcessSearch(sql: Sql, embedder: QueryEmbedder | null = standInEmbedder, onError: (e: unknown) => void = () => {}): SearchClient {
  return createSearchClient({}, { deps: () => ({ sql, embedder, now: () => new Date(CORPUS_DATE) }), onError });
}

/** A search with this `search` and no residence passages: what a service older than PR 5ag gives. */
export const searchOnly = (search: SearchClient["search"]): MatchSearch => ({ search, residence: async () => ({ ok: true, passages: [] }) });

/** Queries that find jobs in the synthetic corpus by their words. */
export const QUERIES = ["Flutter developer building mobile apps in Dart", "Kotlin or Swift platform channel mobile", "OCaml compiler engineer"];
export const PROFILE = { ...PROFILE_OUTPUT, search_queries: QUERIES };

export type Answer = (p: MatchRequest, o: LlmRequestOptions) => Promise<MatchResponse> | MatchResponse;

export const isAnswer = (p: MatchRequest): p is AnswerRequest => "fallbacks" in p;

/** An answer that writes a section for every job it was sent, citing passage 1 when there is one. */
export function answerFor(p: AnswerRequest, extra = ""): MatchResponse {
  const results = p.messages[0].content.filter((b) => b.type === "search_result");
  const content = results.flatMap((r, i) => {
    const id = r.type === "search_result" ? r.source.slice("job:".length) : "";
    const hasPassage = r.type === "search_result" && r.content.length > 1;
    return [
      textBlock(`### job:${id}\nVerdict: possible\nReasons:\n- ${extra}You have shipped mobile apps; `),
      hasPassage && r.type === "search_result"
        ? textBlock("the ad asks for it", [{ type: "search_result_location", source: r.source, title: r.title, cited_text: r.content[1]!.text, search_result_index: i, start_block_index: 1, end_block_index: 2 }])
        : textBlock("the ad asks for it"),
      textBlock("\nGaps:\n- No Dart in the CV.\n"),
    ];
  });
  return answerResponse(content);
}

/**
 * A model call that never answers and fails when its signal aborts, as the SDK's fetch does: at
 * once if the signal has already aborted (#219). The call's timer starts before the ledger
 * reservation, so on a slow runner a 50 ms limit can fire before the client is called, and a fake
 * that only listened for "abort" then waited forever (the 20 s test timeout on PR #197's CI).
 */
export function hangsUntilAborted(signal: AbortSignal | undefined): Promise<never> {
  return new Promise((_, reject) => {
    if (signal?.aborted) return reject(signal.reason);
    signal?.addEventListener("abort", () => reject(signal.reason), { once: true });
  });
}

/** A fake client that records every call; by default a valid profile, then a valid answer. */
export function fakeMatchClient(answer: Answer = (p) => (isAnswer(p) ? answerFor(p) : profileResponse(PROFILE))) {
  const calls: { params: MatchRequest; options: LlmRequestOptions }[] = [];
  const client: MatchClient = {
    messages: {
      create: async (params, options) => {
        calls.push({ params, options });
        return answer(params, options);
      },
    },
  };
  return { client, calls, profileCalls: () => calls.filter((c) => !isAnswer(c.params)), answerCalls: () => calls.filter((c) => isAnswer(c.params)) };
}

export const TEST_CV = [
  "Senior mobile engineer, 8 years.",
  "Contact: ana.exemplo+cv@mail.example.org · +351 912 345 678 · linkedin.com/in/ana-exemplo",
  "Built Flutter apps in Dart for a ferry operator; Kotlin platform channels; some OCaml.",
].join("\n");

/** The privacy marker: in the CV's body, in an e-mail address and in URLs. */
export const MARKER = "zqxmarker7731";
export const MARKED_CV = [
  `Senior mobile engineer ${MARKER}, 8 years.`,
  `Contact: ${MARKER}.x+cv@mail.${MARKER}.example.org · https://${MARKER}.example.dev/cv · linkedin.com/in/${MARKER}`,
  "Built Flutter apps in Dart for a ferry operator; Kotlin platform channels; some OCaml.",
].join("\n");
/** A profile that copies the marker into a title and a search query, as a real model may. */
export const MARKED_PROFILE = { ...PROFILE, titles: [`Engineer ${MARKER}`], search_queries: [`${QUERIES[0]} ${MARKER}`, QUERIES[1], QUERIES[2]] };

/** Rows holding `marker` anywhere, per table, across every base table of the database. */
export async function tableHits(sql: Sql, marker = MARKER): Promise<Record<string, number>> {
  const tables = await sql<{ schema: string; name: string }[]>`
    select table_schema as schema, table_name as name from information_schema.tables
    where table_type = 'BASE TABLE' and table_schema not in ('pg_catalog', 'information_schema')`;
  if (tables.length <= 5) throw new Error(`expected the app's tables, found ${tables.length}`);
  const hits: Record<string, number> = {};
  for (const t of tables) {
    const [row] = await sql.unsafe<{ n: number }[]>(`select count(*)::int as n from "${t.schema}"."${t.name}" x where x::text ilike $1`, [`%${marker}%`]);
    if (row && row.n > 0) hits[`${t.schema}.${t.name}`] = row.n;
  }
  return hits;
}

/** Captures every console line (all levels) into `into`, errors with their stack. Undo with vi.restoreAllMocks. */
export function captureConsole(into: string[]): void {
  for (const level of ["log", "info", "warn", "error", "debug", "trace"] as const) {
    vi.spyOn(console, level).mockImplementation((...args: unknown[]) => {
      into.push(args.map((a) => (a instanceof Error ? `${a.name}: ${a.message} ${a.stack}` : typeof a === "string" ? a : JSON.stringify(a))).join(" "));
    });
  }
}
