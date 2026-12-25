// Hand-built search results for the UI tests. PR 7. Every text here is invented (spec §20): no job
// ad, company or person is real.

import type { JobCard, SearchResult } from "@/lib/rag/search-schema";

export const NOW = new Date("2026-12-13T12:00:00Z");

let n = 0;
const uuid = () => {
  n += 1;
  return `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
};

export function makeCard(over: Partial<JobCard> = {}): JobCard {
  const jobId = over.jobId ?? uuid();
  return {
    jobId,
    title: "Senior Backend Engineer, Ledger",
    company: { slug: "quarrylane", name: "Quarrylane" },
    location: "Remote - European Union",
    copies: [
      {
        jobId,
        location: "Remote - European Union",
        jobUrl: `https://jobs.example.com/quarrylane/${jobId}`,
        publishedAt: "2026-12-02T09:00:00.000Z",
        applyUrl: `https://jobs.example.com/quarrylane/${jobId}/application`,
      },
    ],
    workplace: "remote",
    salary: { published: "€105K – €130K", minEur: 105_000, maxEur: 130_000 },
    publishedAt: "2026-12-02T09:00:00.000Z",
    jobUrl: `https://jobs.example.com/quarrylane/${jobId}`,
    applyUrl: `https://jobs.example.com/quarrylane/${jobId}/application`,
    employmentType: "FullTime",
    function: "engineering",
    seniority: "senior",
    department: "Engineering",
    countries: [],
    regions: ["EU"],
    bestChunk: {
      id: 11,
      section: "You’ll need",
      heading: "You’ll need",
      text: "- Six or more years of backend engineering, mostly in Python\n- Real production experience of Django",
      vectorRank: 3,
      textRank: 1,
    },
    matchedChunks: [
      {
        id: 11,
        section: "You’ll need",
        heading: "You’ll need",
        text: "- Six or more years of backend engineering, mostly in Python\n- Real production experience of Django",
        vectorRank: 3,
        textRank: 1,
        score: 1 / 63 + 1 / 61,
      },
      { id: 12, section: "The job", heading: "The job", text: "The ledger is a double-entry system written in Python.", vectorRank: 2, textRank: 4, score: 1 / 62 + 1 / 64 },
    ],
    vectorRank: 2, // the job's best vector rank is another passage's: the note must not use it
    textRank: 1,
    score: 1 / 63 + 1 / 61,
    chunksMatched: 2,
    chunksTotal: 9,
    ...over,
  };
}

const NO_FILTERS: SearchResult["filters"] = {
  workplace: [],
  includeUnknownWorkplace: false,
  countries: [],
  regions: [],
  includeUnknownLocation: false,
  functions: [],
  seniority: [],
  employmentTypes: [],
  companies: [],
  salaryMinEur: null,
  includeNoSalary: false,
  postedWithinDays: null,
};

export function makeResult(over: Partial<SearchResult> = {}): SearchResult {
  const jobs = over.jobs ?? [makeCard()];
  return {
    query: "backend engineer, Python",
    mode: { requested: "hybrid", used: "hybrid", degraded: null },
    filters: NO_FILTERS,
    filtersDropped: [],
    terms: {
      kept: [
        { word: "python", df: 0.031, chunks: 49, typed: ["python"] },
        { word: "backend", df: 0.059, chunks: 94, typed: ["backend"] },
      ],
      dropped: [{ word: "engin", df: 0.246, chunks: 391, typed: ["engineer"] }],
      allCommon: false,
      retried: null,
    },
    embedding: { source: "embedder", tokens: 6 },
    vector: { path: "hnsw", candidates: null, hits: 200 },
    text: { hits: 87 },
    counts: { jobsPassingFilters: 199, jobsRetrieved: jobs.length, cards: jobs.length, jobsNoSalary: null },
    corpus: { jobs: 199, chunks: 1592 },
    staleRule: { afterDays: 180, factor: 0.9 },
    timings: { embed: 338, terms: 2.1, count: 1.9, vector: 6.2, text: 3.4, fuse: 0.2, details: 4.8, total: 27 },
    jobs,
    ...over,
  };
}

export const withFilters = (f: Partial<SearchResult["filters"]>): SearchResult["filters"] => ({ ...NO_FILTERS, ...f });
