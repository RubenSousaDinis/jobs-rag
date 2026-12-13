// Three CV-derived searches → eight jobs (spec §9.3). PR 10a, lesson 11.
//
//   query 1 ─ search ─ cards ─┐
//   query 2 ─ search ─ cards ─┼─ RRF by job (fuse.ts) ─ at most 2 per company ─ top 8
//   query 3 ─ search ─ cards ─┘
//
// The searches go through the app's one search path (src/lib/search/client.ts), so in production
// they travel to the search service, which embeds them and runs §7. What it receives is exactly
// `searchInput`: one derived query, the visitor's filters, `noCache: true` and the page size.
// Never the CV, the profile or an address (spec §11), and a test checks the exact payload.
//
// `noCache: true` bypasses the query cache in both directions (query-cache.ts): nothing derived
// from a CV is stored, and no stored entry is read for it.
//
// Fusion is over job cards, not chunks: each search has already grouped its chunks by job, and a
// job found by two of the three queries should beat one found by a single query (the same reason
// RRF beats either search alone, fuse.ts). The company cap keeps one employer with many similar
// ads from filling the eight places.

import { factsText, isFactsPassage, type Workplace } from "../../rag/facts";
import { rrf } from "../../rag/fuse";
import type { SearchRequestInput } from "../../rag/filters";
import type { JobCard, SearchResult } from "../../rag/search-schema";
import type { SearchClient, SearchOutcome } from "../../search/client";
import { MATCH_JOBS } from "./constants";

export { MATCH_JOBS } from "./constants";
export const MAX_JOBS_PER_COMPANY = 2;
/** Passages of the ad sent per job, after its facts (spec §9.4: "that job's 3 best chunks"). */
export const PASSAGES_PER_JOB = 3;
/**
 * Cards asked of each search. Deep enough that the fusion has more than eight jobs to choose from
 * after the company cap, and the search's own default (filters.ts). Not tuned.
 */
export const CARDS_PER_SEARCH = 20;

export type VisitorFilters = NonNullable<SearchRequestInput["filters"]>;

/** The whole request one derived query makes. Nothing else from the match reaches the search. */
export function searchInput(query: string, filters: VisitorFilters | undefined): SearchRequestInput {
  return filters === undefined
    ? { query, noCache: true, limit: CARDS_PER_SEARCH }
    : { query, noCache: true, limit: CARDS_PER_SEARCH, filters };
}

/** One passage of an ad, as the answer request carries it. */
export interface MatchPassage {
  chunkId: number;
  /** "Requirements › Must have"; "" for the top of the ad. */
  section: string;
  text: string;
}

export interface MatchJob {
  card: JobCard;
  /** The job's place in the fused list (1-based) and its rank in each query's list (null: absent). */
  rank: number;
  queryRanks: (number | null)[];
  score: number;
  /** The facts sentence this site writes for the job (facts.ts): sent first, never shown as the ad. */
  facts: string;
  /** The job's best passages of the ad itself, the facts passage left out. 0 to PASSAGES_PER_JOB. */
  passages: MatchPassage[];
}

const WORKPLACES: readonly Workplace[] = ["remote", "hybrid", "onsite"];

/**
 * The facts passage, rebuilt from the card's fields with the chunker's own function, so the text is
 * the one the corpus holds for the job without a second request to the search service. If a card
 * field ever differs from the column the chunker read, the sentence is still this site's own words
 * about the job, which is all the answer needs from it.
 */
export function factsOf(card: JobCard): string {
  return factsText({
    company: card.company.name,
    title: card.title,
    location: card.location,
    workplace: card.workplace && WORKPLACES.includes(card.workplace) ? card.workplace : null,
    salaryMinEur: card.salary.minEur,
    salaryMaxEur: card.salary.maxEur,
    compSummary: card.salary.published,
    employmentType: card.employmentType,
  });
}

/** The job's best passages of the ad, best first, the facts passage and repeats left out. */
export function adPassages(card: JobCard): MatchPassage[] {
  const chunks = card.matchedChunks?.length ? card.matchedChunks : [card.bestChunk];
  const out: MatchPassage[] = [];
  for (const c of chunks) {
    if (out.length === PASSAGES_PER_JOB) break;
    if (isFactsPassage(card, c) || out.some((p) => p.chunkId === c.id) || !c.text.trim()) continue;
    out.push({ chunkId: c.id, section: c.section, text: c.text });
  }
  return out;
}

/** RRF over the three lists of cards, one entry per job, the company cap, the top MATCH_JOBS. */
export function fuseJobs(lists: readonly (readonly JobCard[])[]): MatchJob[] {
  const fused = rrf(lists.map((cards) => cards.map((card) => ({ id: card.jobId, card }))));
  const perCompany = new Map<string, number>();
  const out: MatchJob[] = [];
  for (const f of fused) {
    if (out.length === MATCH_JOBS) break;
    const company = f.item.card.company.slug;
    const n = perCompany.get(company) ?? 0;
    if (n >= MAX_JOBS_PER_COMPANY) continue;
    perCompany.set(company, n + 1);
    out.push({
      card: f.item.card,
      rank: out.length + 1,
      queryRanks: f.ranks,
      score: f.score,
      facts: factsOf(f.item.card),
      passages: adPassages(f.item.card),
    });
  }
  return out;
}

/** "words_only" when any of the searches ran without the meaning side, and why (a closed list). */
export type MatchSearchMode =
  | { used: "hybrid" }
  | { used: "words_only"; reason: NonNullable<SearchResult["mode"]["degraded"]>["reason"] };

export type RetrieveResult =
  | { ok: true; jobs: MatchJob[]; mode: MatchSearchMode; jobsPassingFilters: number }
  | { ok: false; reason: "unavailable" | "invalid_input" };

/**
 * Runs the three searches together. One unavailable search makes the step unavailable: the three
 * go to the same service at the same moment, so one failing means the service is in trouble, and
 * a match built from one or two of three queries would look complete when it isn't.
 */
export async function retrieve(
  search: Pick<SearchClient, "search">,
  queries: readonly string[],
  filters: VisitorFilters | undefined,
): Promise<RetrieveResult> {
  const outcomes: SearchOutcome[] = await Promise.all(queries.map((q) => search.search(searchInput(q, filters))));
  const results: SearchResult[] = [];
  for (const o of outcomes) {
    if (!o.ok) return { ok: false, reason: o.reason === "invalid_input" ? "invalid_input" : "unavailable" };
    results.push(o.result);
  }
  const degraded = results.find((r) => r.mode.degraded !== null)?.mode.degraded;
  return {
    ok: true,
    jobs: fuseJobs(results.map((r) => r.jobs)),
    mode: degraded ? { used: "words_only", reason: degraded.reason } : { used: "hybrid" },
    jobsPassingFilters: Math.max(0, ...results.map((r) => r.counts.jobsPassingFilters)),
  };
}
