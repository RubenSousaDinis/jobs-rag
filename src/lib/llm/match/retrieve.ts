// Three CV-derived searches → eight jobs (spec §9.3). PR 10a, lesson 11.
//
//   query 1 ─ search ─ cards ─┐
//   query 2 ─ search ─ cards ─┼─ RRF by job (fuse.ts) ─ at most 2 per company ─ top 8
//   query 3 ─ search ─ cards ─┘
//
// The searches go through the app's one search path (src/lib/search/client.ts), so in production
// they travel to the search service, which embeds them and runs §7. What it receives is exactly
// `searchInput`: one derived query, the filters, `noCache: true` and the page size. The filters are
// the visitor's, and since PR 10q the place they can work from (place.ts), which may be the country
// read from the CV: one code of the closed list. Never the CV, the rest of the profile or an address
// (spec §11), and a test checks the exact payload.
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
import { listedPlaces, MAX_PLACES_NAMED, stillOpen, worldwideUnclear, type WorkPlace } from "./place";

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

/** What the match needs of the search client. */
export type MatchSearch = Pick<SearchClient, "search" | "residence">;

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
  /** Every place the ad lists, as `facts` says them, when its location text doesn't (place.ts). */
  places: string[];
  /**
   * The job's best passages of the ad itself, the facts passage left out. 0 to PASSAGES_PER_JOB, and
   * one more when the ad's residence passage is none of them (`withResidence`).
   */
  passages: MatchPassage[];
}

const WORKPLACES: readonly Workplace[] = ["remote", "hybrid", "onsite"];

/**
 * The facts passage, rebuilt from the card's fields with the chunker's own function, so the text is
 * the one the corpus holds for the job without a second request to the search service, plus every
 * place the ad lists, which the corpus's sentence leaves out (PR 10q). If a card
 * field ever differs from the column the chunker read, the sentence is still this site's own words
 * about the job, which is all the answer needs from it.
 */
export function factsOf(card: JobCard, places: readonly string[] = []): string {
  return factsText({
    company: card.company.name,
    title: card.title,
    location: card.location,
    places,
    maxPlaces: MAX_PLACES_NAMED,
    anywhereUnclear: worldwideUnclear(card),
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
export function fuseJobs(lists: readonly (readonly JobCard[])[], place: WorkPlace | null = null): MatchJob[] {
  const fused = rrf(lists.map((cards) => cards.filter((card) => stillOpen(card, place)).map((card) => ({ id: card.jobId, card }))));
  const perCompany = new Map<string, number>();
  const out: MatchJob[] = [];
  for (const f of fused) {
    if (out.length === MATCH_JOBS) break;
    const company = f.item.card.company.slug;
    const n = perCompany.get(company) ?? 0;
    if (n >= MAX_JOBS_PER_COMPANY) continue;
    perCompany.set(company, n + 1);
    const places = listedPlaces(f.item.card, place);
    out.push({
      card: f.item.card,
      rank: out.length + 1,
      queryRanks: f.ranks,
      score: f.score,
      facts: factsOf(f.item.card, places),
      places,
      passages: adPassages(f.item.card),
    });
  }
  return out;
}

/** "words_only" when any of the searches ran without the meaning side, and why (a closed list). */
export type MatchSearchMode =
  | { used: "hybrid" }
  | { used: "words_only"; reason: NonNullable<SearchResult["mode"]["degraded"]>["reason"] };

/** How the searches went: the queries asked, how many answered, and how many needed their one retry. */
export interface SearchCounts {
  asked: number;
  answered: number;
  retried: number;
}

export type RetrieveResult =
  | { ok: true; jobs: MatchJob[]; mode: MatchSearchMode; jobsPassingFilters: number; unplacedIncluded: boolean; searches: SearchCounts }
  | { ok: false; reason: "unavailable" | "invalid_input"; searches: SearchCounts };

/**
 * Runs the searches together, then once more for each that came back `unavailable`, and fuses what
 * answered. Issue #179: the self-hosted service, busy with a crawl, cut uncached searches at its
 * deadline on some requests and answered the same kind of query on the next (CV-derived searches
 * are always uncached, spec §11), so three at once often all failed while one cached home search
 * answered. A failed query fuses as an empty list: its column of `queryRanks` stays, all null.
 *
 * `invalid_input` is never retried (the same request is refused the same way) and fails the step.
 * No search answering is `unavailable`; so is answers with no job while a search is missing,
 * because "the three searches found no job" would not be true.
 */
export async function retrieve(
  search: Pick<SearchClient, "search">,
  queries: readonly string[],
  filters: VisitorFilters | undefined,
  place: WorkPlace | null = null,
): Promise<RetrieveResult> {
  const run = (q: string) => search.search(searchInput(q, filters));
  const outcomes: SearchOutcome[] = await Promise.all(queries.map(run));
  const again = outcomes.flatMap((o, i) => (!o.ok && o.reason === "unavailable" ? [i] : []));
  const retries = await Promise.all(again.map((i) => run(queries[i]!)));
  again.forEach((i, k) => (outcomes[i] = retries[k]!));

  const answered = outcomes.filter((o) => o.ok).length;
  const searches: SearchCounts = { asked: queries.length, answered, retried: again.length };
  if (outcomes.some((o) => !o.ok && o.reason === "invalid_input")) return { ok: false, reason: "invalid_input", searches };
  if (answered === 0) return { ok: false, reason: "unavailable", searches };

  const results = outcomes.flatMap((o) => (o.ok ? [o.result] : []));
  const jobs = fuseJobs(outcomes.map((o) => (o.ok ? o.result.jobs : [])), place);
  if (jobs.length === 0 && answered < queries.length) return { ok: false, reason: "unavailable", searches };
  const degraded = results.find((r) => r.mode.degraded !== null)?.mode.degraded;
  return {
    ok: true,
    jobs,
    mode: degraded ? { used: "words_only", reason: degraded.reason } : { used: "hybrid" },
    jobsPassingFilters: Math.max(0, ...results.map((r) => r.counts.jobsPassingFilters)),
    // Every search that answered echoed the flag. A service older than PR 5ag strips it, and its
    // schema default reads as false: what wasn't confirmed isn't claimed.
    unplacedIncluded: results.every((r) => r.filters.includeUnknownLocation),
    searches,
  };
}

/**
 * The jobs with each ad's residence passage (PR 5ag) after its best ones, when it isn't one of them:
 * "you must live in Canada" is close to nothing in a CV, so no ranking sends it. About 7 in 10
 * remote ads have none. It is extra, so nothing here fails or holds up a match: an outage, an older
 * service, a client that throws and a slow answer all leave the jobs as they are.
 */
export async function withResidence(search: Pick<SearchClient, "residence">, jobs: readonly MatchJob[], timeoutMs: number): Promise<MatchJob[]> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const late = new Promise<null>((resolve) => (timer = setTimeout(() => resolve(null), timeoutMs)));
  const asked = Promise.resolve()
    .then(() => search.residence(jobs.map((j) => j.card.jobId)))
    .catch(() => null);
  const read = await Promise.race([asked, late]);
  clearTimeout(timer);
  const passages = new Map((read?.ok ? read.passages : []).map((p) => [p.jobId, p]));
  return jobs.map((j) => {
    const p = passages.get(j.card.jobId);
    if (!p || !p.text.trim() || j.passages.some((x) => x.chunkId === p.chunkId)) return j;
    return { ...j, passages: [...j.passages, { chunkId: p.chunkId, section: p.section, text: p.text }] };
  });
}
