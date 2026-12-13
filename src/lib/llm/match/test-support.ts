// Synthetic job cards and model responses for the CV match tests. PR 10a. Every company, title and
// passage is invented; none is real ad text (CLAUDE.md, spec §20).

import { FACTS_SECTION, factsText } from "../../rag/facts";
import type { JobCard } from "../../rag/search-schema";
import { searchResultSchema, type SearchResult } from "../../rag/search-schema";
import { PROFILE_MODEL } from "./profile";
import type { MatchContentBlock, MatchResponse, SearchResultCitation } from "./response";
import type { MatchJob } from "./retrieve";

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
    passages: (c.matchedChunks ?? []).map((m) => ({ chunkId: m.id, section: m.section, text: m.text })),
  };
}

export function textBlock(text: string, citations: SearchResultCitation[] | null = null): MatchContentBlock {
  return { type: "text", text, citations };
}

/** A citation of job `i` of `jobs`, blocks [start, end). */
export function cite(jobs: readonly MatchJob[], i: number, start = 1, end = start + 1, source = `job:${jobs[i]!.card.jobId}`): SearchResultCitation {
  const j = jobs[i]!;
  const sent = [j.facts, ...j.passages.map((p) => p.text)];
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
  search_queries: ["senior backend engineer building payment APIs in Go", "payments infrastructure engineer PostgreSQL Kafka", "staff engineer distributed systems fintech"],
};
