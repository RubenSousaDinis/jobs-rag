// The match page's test states: hand-built, synthetic match responses, so every ending of design
// 10 section 6.1 can be seen, screenshotted and tested without a model client. PR 10d.
//
// Two keys, as the search page's (test-states.ts): SEARCH_UI_TEST_STATES=1 on the server, never
// with VERCEL_ENV=production, and a state name in the request's address (`?state=match-…`). With
// both, the route streams the lines below with small real delays instead of calling matchCv: no
// database, no model, no search, no limiter. Every line is checked against wire.ts by the tests.
//
// The page's first load has its own states (`avail-…`): the read-only availability it would get,
// without the database.
//
// Content is invented: the companies, the jobs and the ads (CLAUDE.md: no real job-ad text).

import "server-only";
import type { MatchLine, WireOutcome, WireOutcomeLine } from "../../llm/match/wire";
import type { MatchAvailability } from "./match-availability";
import { testStatesOn } from "./test-states";

export const MATCH_STATES = [
  // refusals before the match (6.1 states 1 to 7)
  "cv-empty",
  "cv-too-long",
  "limit-ip",
  "limit-site",
  "budget-day",
  "budget-month",
  "budget-race",
  "counter",
  "config",
  "call-cap",
  // the first step failed (state 24)
  "profile-refused",
  "profile-timeout",
  "profile-error",
  "profile-invalid",
  // the search failed (state 9), found nothing (state 10)
  "search-down",
  "search-invalid",
  "no-jobs",
  "no-jobs-words",
  // a fault of ours (state 30), after and before the slot
  "internal",
  "internal-early",
  // the jobs without reasons (states 11 to 13, 25, 26)
  "failed-refused",
  "failed-timeout",
  "failed-error",
  "failed-invalid",
  "failed-budget",
  "failed-budget-month",
  "failed-counter",
  // the result (states 14 to 22, 27 to 29, 31 to 33)
  "result",
  "one",
  "none-fit",
  "words-only",
  "cut",
  "fallback",
  "worst",
  // PRD 005: reasons as CV / Job pairs, and citations of a sentence marked in their passage
  "pairs",
  // PRD 009 (PR 10r): the place a match used, one state per origin, and what the search left
  "place-cv",
  "place-unconfirmed",
  "place-choice",
  "place-filters",
  "place-anywhere",
  "place-no-country",
  "place-few",
  "place-no-jobs",
  "place-no-jobs-counted",
  "place-no-jobs-filters",
  "place-no-jobs-no-country",
  "place-failed",
  "search-down-counted",
  // the wait over 20 s (state 23), and a line that does not parse (state 30 without an outcome)
  "slow",
  "garbled",
] as const;
export type MatchTestState = (typeof MATCH_STATES)[number];

export const AVAILABILITY_STATES = ["ok", "last", "ip", "site", "day", "month", "database", "config"] as const;
export type AvailabilityTestState = (typeof AVAILABILITY_STATES)[number];

type Env = Readonly<Record<string, string | undefined>>;

function names(param: string | string[] | null | undefined): string[] {
  const raw = Array.isArray(param) ? param[0] : param;
  return raw ? raw.split(",").map((s) => s.trim()) : [];
}

/** The match state the request names, or null: always null unless the server's flag is on. */
export function readMatchTestState(env: Env, param: string | string[] | null | undefined): MatchTestState | null {
  if (!testStatesOn(env)) return null;
  for (const name of names(param)) {
    const kind = name.startsWith("match-") ? name.slice("match-".length) : null;
    if (kind && (MATCH_STATES as readonly string[]).includes(kind)) return kind as MatchTestState;
  }
  return null;
}

/** The availability state the page's address names, or null (same two keys). */
export function readAvailabilityTestState(env: Env, param: string | string[] | null | undefined): AvailabilityTestState | null {
  if (!testStatesOn(env)) return null;
  for (const name of names(param)) {
    const kind = name.startsWith("avail-") ? name.slice("avail-".length) : null;
    if (kind && (AVAILABILITY_STATES as readonly string[]).includes(kind)) return kind as AvailabilityTestState;
  }
  return null;
}

const DAY = 86_400_000;
const nextDay = (now: Date) => new Date(Math.floor(now.getTime() / DAY) * DAY + DAY);
const nextMonth = (now: Date) => new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 1));

/** What `matchAvailability` would answer, without the database. */
export function testAvailability(state: AvailabilityTestState, now: Date): MatchAvailability {
  const resetsAt = nextDay(now);
  const window = (used: number, max: number) => ({ max, used, resetsAt });
  const ok = (address: number, site: number, budget: Extract<MatchAvailability, { ok: true }>["budget"] = "ok"): MatchAvailability => ({
    ok: true,
    address: window(address, 3),
    site: window(site, 30),
    budget,
  });
  switch (state) {
    case "ok":
      return ok(1, 12);
    case "last":
      return ok(2, 12);
    case "ip":
      return ok(3, 12);
    case "site":
      return ok(0, 30);
    case "day":
      return ok(1, 12, { exhausted: "day", resetsAt });
    case "month":
      return ok(1, 12, { exhausted: "month", resetsAt: nextMonth(now) });
    case "database":
      return { ok: false, unavailable: "database" };
    case "config":
      return { ok: false, unavailable: "config" };
  }
}

// ---- the synthetic jobs ----

/** Markup in every string a model or an employer writes: the page must show it as text (handoff 1). */
export const HOSTILE = ["<script>alert(1)</script>", '<img src=x onerror="alert(2)">', "<b>bold</b>"] as const;
const H = HOSTILE.join(" ");

type Wire = Extract<WireOutcome, { status: "matched" }>;
type Job = Wire["jobs"][number];
type Line = NonNullable<Extract<Job["assessment"], { parsed: true }>["reasons"]>[number];
type Citation = Line["spans"][number]["citations"][number];
type Block = Citation["blocks"][number];

interface Seed {
  id: string;
  title: string;
  company: string;
  location: string;
  workplace: "remote" | "hybrid" | "onsite" | null;
  pay: string | null;
  days: number | null;
  chunksTotal?: number;
  passages: { chunkId: number; section: string; text: string }[];
}

const SEEDS: Seed[] = [
  {
    id: "ql-ledger",
    title: "Senior Backend Engineer, Ledger",
    company: "Quarrylane",
    location: "Remote - European Union",
    workplace: "remote",
    pay: "€105K – €130K",
    days: 11,
    chunksTotal: 11,
    passages: [
      { chunkId: 101, section: "You’ll need", text: "- Six or more years of backend engineering, mostly in Python\n- Real production experience of Django and PostgreSQL\n- You have owned a money-moving system end to end" },
      { chunkId: 102, section: "The job", text: "You will rebuild our ledger as double-entry postings, so that every balance can be explained from its entries." },
      { chunkId: 103, section: "Where", text: "Fully remote inside the EU, with two team weeks a year in Porto." },
    ],
  },
  {
    id: "fh-feeds",
    title: "Backend Engineer, Partner Feeds",
    company: "Fernhollow",
    location: "Lisbon, Portugal",
    workplace: "hybrid",
    pay: "€70K – €85K",
    days: 4,
    chunksTotal: 9,
    passages: [
      { chunkId: 201, section: "What you bring", text: "- Three or more years building backend systems in Python\n- Django in production\n- Comfortable with queues and idempotent webhooks" },
      { chunkId: 202, section: "What you’ll do", text: "Own the feeds our partners send us every hour, and the retries when they fail." },
    ],
  },
  {
    id: "ks-platform",
    title: "Platform Engineer",
    company: "Kestrel Lab",
    location: "Berlin, Germany",
    workplace: "onsite",
    pay: null,
    days: 30,
    chunksTotal: 9,
    passages: [{ chunkId: 301, section: "We expect", text: "Fluency in Go or another typed systems language; you can read Python, because the data team writes it." }],
  },
  {
    id: "pm-billing",
    title: "Staff Engineer, Billing",
    company: "Pinemark",
    location: "Amsterdam, Netherlands",
    workplace: "hybrid",
    pay: "€120K – €150K",
    days: 2,
    chunksTotal: 10,
    passages: [{ chunkId: 401, section: "", text: "Pinemark sells subscriptions to small bakeries. Billing is the team that makes sure every one of them is charged once, and correctly." }],
  },
  {
    id: "cr-python",
    title: "Python Developer",
    company: "Casa Ribeira",
    location: "Porto, Portugal",
    workplace: null,
    pay: "€45K – €60K",
    days: 43,
    chunksTotal: 8,
    passages: [{ chunkId: 501, section: "O que procuramos", text: "- Experiência sólida em backend\n- À-vontade com PostgreSQL: índices, transações e migrações" }],
  },
  {
    id: "nw-mobile",
    title: "Senior iOS Engineer",
    company: "Northwake",
    location: "London, United Kingdom",
    workplace: "remote",
    pay: "£90K – £110K",
    days: 6,
    chunksTotal: 7,
    passages: [{ chunkId: 601, section: "Requirements", text: "Five years of Swift and UIKit, and a shipped app with a large audience." }],
  },
  {
    id: "tw-data",
    title: "Data Engineer",
    company: "Tidewell",
    location: "Madrid, Spain",
    workplace: "hybrid",
    pay: null,
    days: null,
    chunksTotal: 6,
    passages: [{ chunkId: 701, section: "About the role", text: "Batch pipelines in Spark and Airflow, and the warehouse they feed." }],
  },
  {
    id: "om-design",
    title: "Product Designer",
    company: "Olmo Studio",
    location: "Remote - Europe",
    workplace: "remote",
    pay: "€60K – €75K",
    days: 19,
    chunksTotal: 5,
    passages: [{ chunkId: 801, section: "You", text: "A portfolio of shipped product work, and the habit of writing down why." }],
  },
];

function factsOf(s: Seed): string {
  return `${s.title} is a job at ${s.company}. The location is ${s.location}.${s.workplace ? ` The job is ${s.workplace === "onsite" ? "on-site" : s.workplace}.` : ""}${s.pay ? ` The salary is ${s.pay} a year.` : ""}`;
}

function card(s: Seed, now: Date): Job["job"] {
  const url = `https://jobs.example.com/${s.id}`;
  const publishedAt = s.days === null ? null : new Date(now.getTime() - s.days * DAY).toISOString();
  return {
    jobId: s.id,
    title: s.title,
    company: { slug: s.company.toLowerCase().replace(/[^a-z]+/g, "-"), name: s.company },
    location: s.location,
    copies: [{ jobId: s.id, location: s.location, jobUrl: url, publishedAt, applyUrl: `${url}/application` }],
    workplace: s.workplace,
    salary: { published: s.pay, minEur: null, maxEur: null },
    publishedAt,
    jobUrl: url,
    applyUrl: `${url}/application`,
    employmentType: "FullTime",
    function: "engineering",
    seniority: "senior",
    ...(s.chunksTotal ? { chunksTotal: s.chunksTotal } : {}),
  };
}

const adBlock = (s: Seed, i: number): Block => {
  const p = s.passages[i]!;
  return { kind: "ad", chunkId: p.chunkId, section: p.section, text: p.text, cited: { kind: "whole" } };
};
const factsBlock = (s: Seed): Block => ({ kind: "facts", text: factsOf(s) });
/** Passage `i`, the given sentences of it cited: one mark each, found here once, as the server places them. */
const sentenceBlock = (s: Seed, i: number, ...sentences: string[]): Block => {
  const p = s.passages[i]!;
  const marks = sentences.map((x) => {
    const start = p.text.indexOf(x);
    if (start < 0) throw new Error(`"${x}" is not in passage ${p.chunkId}`);
    return { start, end: start + x.length };
  });
  return { kind: "ad", chunkId: p.chunkId, section: p.section, text: p.text, cited: { kind: "sentences", marks } };
};
/** A cited sentence the server could not place in passage `i`: the sentence alone, unmarked. */
const unlocatedBlock = (s: Seed, i: number, sentence: string): Block => {
  const p = s.passages[i]!;
  return { kind: "ad", chunkId: p.chunkId, section: p.section, text: sentence, cited: { kind: "unlocated" } };
};

function cite(of: Seed, blocks: Block[], sameJob = true): Citation {
  return { jobId: of.id, citedText: blocks.map((b) => b.text).join(" "), blocks, includesFacts: blocks.some((b) => b.kind === "facts"), sameJobAsSection: sameJob };
}

/** A line from [text, citations] spans. */
function line(...spans: [string, Citation[]][]): Line {
  return { text: spans.map(([t]) => t).join(""), spans: spans.map(([text, citations]) => ({ text, citations })), uncited: spans.every(([, c]) => c.length === 0), pair: null };
}

/** A "CV: … Job: …" reason (PRD 005): the whole line keeps its labels, `pair` holds the two sides. */
function pairLine(cv: [string, Citation[]][], job: [string, Citation[]][]): Line {
  const whole = line(["CV: ", []], ...cv, [" Job: ", []], ...job);
  const side = (ss: [string, Citation[]][]) => ({ text: ss.map(([t]) => t).join(""), spans: ss.map(([text, citations]) => ({ text, citations })) });
  return { ...whole, pair: { cv: side(cv), job: side(job) } };
}

type Assessment = Job["assessment"];
const fit = (verdict: "strong" | "possible" | "stretch" | "no_fit", reasons: Line[], gaps: Line[] = [], notes: Line[] = []): Assessment => ({ parsed: true, verdict, reasons, gaps, notes });

function job(s: Seed, rank: number, assessment: Assessment, now: Date): Job {
  return { job: card(s, now), rank, queryRanks: [rank, null, rank + 1], excerpts: s.passages.map((p) => ({ ...p })), facts: factsOf(s), assessment };
}

const [QL, FH, KS, PM, CR, NW, TW, OM] = SEEDS as [Seed, Seed, Seed, Seed, Seed, Seed, Seed, Seed];

/** The ordinary result: 4 fits, 2 not a fit, 1 skipped, 1 without a verdict. */
function ordinaryJobs(now: Date): Job[] {
  return [
    job(
      QL,
      1,
      fit(
        "strong",
        [
          line(["You have seven years of backend work in Python and Django; ", []], ["the ad asks for six or more, with Django in production", [cite(QL, [adBlock(QL, 0)])]], [".", []]),
          line(["You rebuilt an invoicing ledger as double-entry postings, ", []], ["which is the job’s main project", [cite(QL, [adBlock(QL, 1)])]], [".", []]),
          line(["You want remote work in the EU, ", []], ["and the job is fully remote inside the EU", [cite(QL, [adBlock(QL, 2)]), cite(QL, [factsBlock(QL)])]], [".", []]),
        ],
        [line(["The ad wants someone who has owned a money-moving system end to end", [cite(QL, [adBlock(QL, 0)])]], ["; the CV shows part of one.", []])],
      ),
      now,
    ),
    job(FH, 2, fit("possible", [line(["Celery workers and idempotent webhooks match ", []], ["the queues and webhooks the ad lists", [cite(FH, [adBlock(FH, 0)])]], [".", []])], [line(["The job is hybrid in Lisbon; the CV says Porto.", []])]), now),
    job(KS, 3, fit("no_fit", [], [], [line(["The job asks for Go first ", [cite(KS, [adBlock(KS, 0)])]], ["and the CV shows none.", []])]), now),
    job(PM, 4, fit("stretch", [line(["Billing experience carries over ", []], ["to a billing team", [cite(PM, [adBlock(PM, 0)])]], [", though the role is staff level.", []])], [line(["Staff scope: the CV shows a senior role.", []])]), now),
    job(CR, 5, fit("strong", [line(["Python and PostgreSQL in production for years, ", []], ["as the ad asks", [cite(CR, [adBlock(CR, 0)])]], [".", []])]), now),
    job(NW, 6, fit("no_fit", [], [], [line(["An iOS role; the CV has no Swift.", []])]), now),
    job(TW, 7, null, now),
    job(OM, 8, { parsed: false, raw: "This is a design role.\nReasons: the CV is about backend work, not product design.\n- No portfolio is mentioned." }, now),
  ];
}

/**
 * PRD 005 on the page: reasons as CV / Job pairs and one paragraph among them (`pair: null`), and
 * every form of a cited ad block: sentences marked in their passage, the passage whole, a sentence
 * that could not be placed. The other six jobs are the ordinary result's.
 */
function pairJobs(now: Date): Job[] {
  const rest = ordinaryJobs(now).slice(2);
  return [
    job(
      QL,
      1,
      fit(
        "strong",
        [
          pairLine([["Seven years of backend work in Python and Django, on PostgreSQL.", []]], [["Six or more years of backend engineering in Python, with Django and PostgreSQL in production.", [cite(QL, [sentenceBlock(QL, 0, "Six or more years of backend engineering, mostly in Python", "Real production experience of Django and PostgreSQL")])]]]),
          pairLine([["Rebuilt an invoicing ledger as double-entry postings.", []]], [["The main project is rebuilding the ledger as double-entry postings.", [cite(QL, [adBlock(QL, 1)])]]]),
          line(["You want remote work in the EU, ", []], ["and the job is fully remote inside the EU", [cite(QL, [sentenceBlock(QL, 2, "Fully remote inside the EU")]), cite(QL, [factsBlock(QL)])]], [".", []]),
        ],
        [pairLine([["Part of a payments system, not all of it.", []]], [["Someone who has owned a money-moving system end to end.", [cite(QL, [unlocatedBlock(QL, 0, "You have owned a money-moving system, end to end.")])]]])],
      ),
      now,
    ),
    job(
      FH,
      2,
      fit(
        "possible",
        [pairLine([["Celery workers and idempotent webhooks.", []]], [["Queues and idempotent webhooks.", [cite(FH, [sentenceBlock(FH, 0, "Comfortable with queues and idempotent webhooks")])]]])],
        [pairLine([["Porto.", []]], [["Hybrid in Lisbon.", [cite(FH, [factsBlock(FH)])]]])],
      ),
      now,
    ),
    ...rest,
  ];
}

/**
 * PRD 009: the same jobs with their location tags, as a search for Portugal returns them. The first ad
 * lists 27 countries and is based in Vilnius, with Portugal 20th; the second is local; the third says
 * "Remote" and nothing else (`unplaced`); one was posted for three locations.
 */
const MANY_COUNTRIES = "LT AT BE BG HR CY CZ DK EE FI FR DE GR HU IE IT LV LU MT PT NL PL RO SK SI ES SE".split(" ");
function placedJobs(now: Date, unplaced: boolean): Job[] {
  const tags: { location: string; countries: string[]; regions: string[]; workplace?: "remote"; copies?: string[] }[] = [
    { location: "Vilnius, Lithuania", countries: MANY_COUNTRIES, regions: [] },
    { location: "Lisbon, Portugal", countries: ["PT"], regions: [] },
    unplaced ? { location: "Remote", countries: [], regions: [], workplace: "remote" } : { location: "Remote - Worldwide", countries: [], regions: ["Worldwide"], workplace: "remote" },
    { location: "Porto", countries: ["PT", "ES"], regions: [] },
    { location: "Porto, Portugal", countries: ["PT"], regions: [], copies: ["Lisbon, Portugal", "Braga, Portugal"] },
    { location: "Remote - EMEA", countries: [], regions: ["EMEA"] },
    { location: "Madrid, Spain", countries: ["ES"], regions: ["Europe"] },
    // Kept on purpose (place.ts, `stillOpen`): the model reads what the ad means by it.
    { location: "US - Anywhere", countries: ["US"], regions: ["Worldwide", "US"], workplace: "remote" },
  ];
  return ordinaryJobs(now).map((j, i) => {
    const { copies = [], ...t } = tags[i]!;
    const first = { ...j.job.copies[0]!, location: t.location };
    const facts = `${j.job.title} is a job at ${j.job.company.name}. The location is ${t.location}.`;
    // The ordinary reasons talk about the seeds' own places; one line about the job is enough here.
    const reason = line(["Python and PostgreSQL in production for years.", []]);
    const assessment = j.assessment?.parsed && j.assessment.verdict !== "no_fit" ? fit(j.assessment.verdict, [reason]) : j.assessment;
    return { ...j, facts, assessment, job: { ...j.job, ...t, copies: [first, ...copies.map((location, k) => ({ ...first, jobId: `${j.job.jobId}-${k + 2}`, location }))] } };
  });
}

/** The worst case: 8 jobs × 4 reasons × 2 gaps, markup in every string, one odd value per job. */
function worstJobs(now: Date): Job[] {
  const longTitle = `Senior Software Engineer, Payments Platform and Ledger Reconciliation Infrastructure (Backend, Python, PostgreSQL) ${H}`.slice(0, 140);
  const longPassage = Array.from({ length: 14 }, (_, i) => `- Requisito ${i + 1}: experiência em operação e manutenção de serviços em produção ${HOSTILE[i % 3]}`).join("\n").slice(0, 1_500);
  const seeds: Seed[] = SEEDS.map((s, i) => ({
    ...s,
    id: `worst-${i + 1}`,
    title: i === 0 ? longTitle : `${s.title} ${HOSTILE[i % 3]}`,
    company: `${s.company} ${HOSTILE[(i + 1) % 3]}`,
    location: `${s.location} ${HOSTILE[(i + 2) % 3]}`,
    passages: s.passages.map((p, k) => ({
      chunkId: 9_000 + i * 10 + k,
      section: i === 2 ? "" : `${p.section} ${HOSTILE[k % 3]} with a section name long enough to be cut at sixty characters`,
      text: i === 5 ? longPassage : `${p.text} ${H} https://evil.example/x`,
    })),
  }));
  const four = (s: Seed, other: Seed | null): Line[] =>
    Array.from({ length: 4 }, (_, k) =>
      line([`Reason ${k + 1} from the model ${HOSTILE[k % 3]} https://evil.example/r${k} `, []], [`what the ad asks ${HOSTILE[(k + 1) % 3]}`, [cite(s, [adBlock(s, 0)])]], k === 3 && other ? [" and another job’s ad", [cite(other, [adBlock(other, 0)], false)]] : [".", []]),
    );
  const two = (s: Seed): Line[] => Array.from({ length: 2 }, (_, k) => line([`Gap ${k + 1}: the job asks for more ${HOSTILE[k]}`, k === 0 ? [cite(s, [adBlock(s, 0)])] : []]));
  const uncited = (k: number): Line => line([`An opinion with no passage ${HOSTILE[k % 3]}`, []]);
  const factsOnly = (s: Seed, k: number): Line => line([`Line ${k + 1} about the facts ${HOSTILE[k % 3]}`, [cite(s, [factsBlock(s)])]]);
  const [a, b, c, d, e, f, g, h] = seeds as [Seed, Seed, Seed, Seed, Seed, Seed, Seed, Seed];
  return [
    job(a, 1, fit("strong", four(a, null), two(a), [line([`A sentence before the reasons ${H}`, []])]), now),
    job(b, 2, fit("possible", four(b, c), two(b)), now),
    job(c, 3, fit("stretch", Array.from({ length: 4 }, (_, k) => uncited(k)), [uncited(4), uncited(5)]), now),
    job(d, 4, fit("strong", [], [], []), now),
    job(e, 5, fit("possible", Array.from({ length: 4 }, (_, k) => factsOnly(e, k)), [factsOnly(e, 4), factsOnly(e, 5)]), now),
    job(f, 6, fit("stretch", four(f, null), two(f)), now),
    job(g, 7, { parsed: false, raw: `Reasons:\n- ${H}\n- a line with https://evil.example/raw\nGaps:\n- ${HOSTILE[0]}` }, now),
    job(h, 8, fit("no_fit", [], [], [line([`Not a fit ${H}`, [cite(h, [adBlock(h, 0)])]])]), now),
  ];
}

// ---- the lines ----

export interface TimedLine {
  /** Wait this long before sending the line. */
  afterMs: number;
  line: MatchLine;
}

const removedSome = { emails: 1, phones: 1, links: 2 };
const removedNone = { emails: 0, phones: 0, links: 0 };
const call = (kind: "cv_profile" | "cv_answer", model: string, costUsd: string, costIsWorstCase = false) => ({ kind, model, costUsd, costIsWorstCase });
const PROFILE_CALL = call("cv_profile", "claude-haiku-5-5", "0.003100");
const total = (...costs: string[]) => (costs.reduce((a, c) => a + Math.round(Number(c) * 1e6), 0) / 1e6).toFixed(6);

interface Plan {
  profileMs?: number;
  searchMs?: number;
  answerMs?: number;
  /** The step that failed, if one did. */
  failedAt?: "profile" | "search" | "answer";
}

/** The step lines of a plan, with the delays that make the wait visible. */
function stepLines(plan: Plan): TimedLine[] {
  const out: TimedLine[] = [];
  const step = (name: "profile" | "search" | "answer", ms: number | undefined) => {
    if (ms === undefined) return false;
    out.push({ afterMs: 150, line: { type: "step", step: name, state: "started" } });
    out.push({ afterMs: ms, line: { type: "step", step: name, state: plan.failedAt === name ? "failed" : "done", ms } });
    return plan.failedAt !== name;
  };
  if (step("profile", plan.profileMs) && step("search", plan.searchMs)) step("answer", plan.answerMs);
  return out;
}

function outcomeOf(outcome: WireOutcome, extra: Omit<WireOutcomeLine, "type" | "outcome">, afterMs = 200): TimedLine {
  return { afterMs, line: { type: "outcome", outcome, ...extra } };
}

/** The lines `?state=match-<state>` streams, in order. */
export function matchTestLines(state: MatchTestState, now: Date): TimedLine[] {
  const resetsAt = nextDay(now).toISOString();
  const limit = { max: 3, used: 2, resetsAt };
  const counted = { counted: true, limit };
  // Some failures on our side give the address its slot back (issues #179 and #43).
  const givenBack = { counted: false, limit: { ...limit, used: limit.used - 1 } };
  const timings = (p: Plan) => ({
    timings: {
      ...(p.profileMs !== undefined ? { profileMs: p.profileMs } : {}),
      ...(p.searchMs !== undefined ? { searchMs: p.searchMs } : {}),
      ...(p.answerMs !== undefined ? { answerMs: p.answerMs } : {}),
      totalMs: (p.profileMs ?? 0) + (p.searchMs ?? 0) + (p.answerMs ?? 0) + 40,
    },
  });
  const refused = (refusal: Extract<WireOutcome, { status: "refused" }>["refusal"], c = false, withLimit?: typeof limit) => [
    outcomeOf({ status: "refused", refusal, message: "A refusal message (shown only for a case the page does not know)." }, { counted: c, ...(withLimit ? { limit: withLimit } : {}) }),
  ];
  const plan = (p: Plan, outcome: WireOutcome, extra: Omit<WireOutcomeLine, "type" | "outcome"> = counted) => [...stepLines(p), outcomeOf(outcome, { ...extra, ...timings(p) })];
  const ok = { profileMs: 1_100, searchMs: 600, answerMs: 2_400 };
  const answerFails = (failure: Extract<Wire["answer"], { ok: false }>["failure"], answerMs: number, calls = [PROFILE_CALL]) =>
    plan(
      { ...ok, answerMs, failedAt: "answer" },
      {
        status: "matched",
        jobs: ordinaryJobs(now).map((j) => ({ ...j, assessment: null })),
        answer: { ok: false, failure, message: "Couldn’t write the reasons this time." },
        removed: removedSome,
        searchMode: { used: "hybrid" },
        spend: { calls, totalUsd: total(...calls.map((c) => c.costUsd)) },
      },
    );
  const answered = (jobs: Job[], over: Partial<Extract<Wire["answer"], { ok: true }>> = {}, more: Partial<Wire> = {}, p: Plan = ok, answerCall = call("cv_answer", "claude-opus-5-5", "0.091200")) =>
    plan(p, {
      status: "matched",
      jobs,
      answer: { ok: true, answeredBy: "claude-opus-5-5", declined: [], truncated: false, droppedSections: 0, droppedCitations: 0, ...over },
      removed: removedSome,
      searchMode: { used: "hybrid" },
      spend: { calls: [PROFILE_CALL, answerCall], totalUsd: total(PROFILE_CALL.costUsd, answerCall.costUsd) },
      ...more,
    });
  const profileFails = (failure: Extract<WireOutcome, { step: "profile" }>["failure"], ms: number, calls: ReturnType<typeof call>[] = []) =>
    plan({ profileMs: ms, failedAt: "profile" }, { status: "failed", step: "profile", failure, message: "Your CV could not be read this time.", removed: removedSome, spend: { calls, totalUsd: total("0", ...calls.map((c) => c.costUsd)) } }, failure.reason === "timeout" || failure.reason === "api_error" ? givenBack : counted);
  // With a place in force the give-back is capped, so an unavailable search can count too (PR 10q).
  const searchFails = (reason: "unavailable" | "invalid_input", place?: NonNullable<Wire["place"]>) =>
    plan(
      { profileMs: 1_100, searchMs: reason === "unavailable" ? 10_000 : 300, failedAt: "search" },
      { status: "failed", step: "search", failure: { reason }, message: "The match could not run: search is unavailable.", removed: removedSome, ...(place ? { place } : {}), spend: { calls: [PROFILE_CALL], totalUsd: total(PROFILE_CALL.costUsd) } },
      reason === "unavailable" && !place ? givenBack : counted,
    );

  const placed = (place: NonNullable<Wire["place"]>, jobs = placedJobs(now, "unplacedIncluded" in place && place.unplacedIncluded)) => answered(jobs, {}, { place });
  const noJobsAt = (place: NonNullable<Wire["place"]>, extra: typeof counted | typeof givenBack) =>
    plan(
      { profileMs: 1_100, searchMs: 600 },
      { status: "no_jobs", message: "No open job matched your CV.", removed: removedSome, searchMode: { used: "hybrid" }, place, spend: { calls: [PROFILE_CALL], totalUsd: total(PROFILE_CALL.costUsd) } },
      extra,
    );

  switch (state) {
    case "place-cv":
      return placed({ from: "cv", country: "PT", unplacedIncluded: true });
    case "place-unconfirmed":
      // Today's live search server: older than PR 5ag, so it says nothing of ads without a place.
      return placed({ from: "cv", country: "PT", unplacedIncluded: false });
    case "place-choice":
      return placed({ from: "choice", country: "PT", unplacedIncluded: true });
    case "place-filters":
      return placed({ from: "filters", countries: ["PT"], regions: ["EU"], unplacedIncluded: true });
    case "place-anywhere":
      return placed({ from: "anywhere" });
    case "place-no-country":
      return placed({ from: "no_country" });
    case "place-few":
      return placed({ from: "cv", country: "PT", unplacedIncluded: true }, placedJobs(now, true).filter((_, i) => i < 2 || i === 7));
    case "place-no-jobs":
      // The place alone is why, so the slot was given back.
      return noJobsAt({ from: "cv", country: "PT", unplacedIncluded: true }, givenBack);
    case "place-no-jobs-counted":
      // The day's cap on that was reached, or another filter was on (match.ts header).
      return noJobsAt({ from: "choice", country: "PT", unplacedIncluded: true }, counted);
    case "place-no-jobs-filters":
      return noJobsAt({ from: "filters", countries: ["PT"], regions: [], unplacedIncluded: true }, counted);
    case "place-no-jobs-no-country":
      return noJobsAt({ from: "no_country" }, counted);
    case "place-failed": {
      const [last, ...rest] = answerFails({ reason: "timeout" }, 3_000).reverse() as [TimedLine, ...TimedLine[]];
      if (last.line.type !== "outcome" || last.line.outcome.status !== "matched") throw new Error("not matched");
      const jobs = placedJobs(now, true).map((j) => ({ ...j, assessment: null }));
      return [...rest.reverse(), { ...last, line: { ...last.line, outcome: { ...last.line.outcome, jobs, place: { from: "cv", country: "PT", unplacedIncluded: true } } } }];
    }
    case "search-down-counted":
      return searchFails("unavailable", { from: "cv", country: "PT", unplacedIncluded: false });
    case "cv-empty":
      return refused({ reason: "cv_empty" });
    case "cv-too-long":
      return refused({ reason: "cv_too_long", length: 15_204, maxChars: 15_000 });
    case "limit-ip":
      return refused({ reason: "rate_limited", action: "cv_match", scope: "ip", retryAt: resetsAt }, false, { max: 3, used: 3, resetsAt });
    case "limit-site":
      return refused({ reason: "rate_limited", action: "cv_match", scope: "global", retryAt: resetsAt });
    case "budget-day":
      return refused({ reason: "budget_exhausted", period: "day", resetsAt });
    case "budget-month":
      return refused({ reason: "budget_exhausted", period: "month", resetsAt: nextMonth(now).toISOString() });
    case "budget-race":
      // The budget refused the first call after the slot was taken, and it was given back.
      return refused({ reason: "budget_exhausted", period: "day", resetsAt }, false, givenBack.limit);
    case "counter":
      return refused({ reason: "unavailable", cause: "database" });
    case "config":
      return refused({ reason: "unavailable", cause: "config" });
    case "call-cap":
      return refused({ reason: "call_exceeds_budget", worstCaseUsd: "2.500000" });
    case "profile-refused":
      return profileFails({ reason: "model_refused", category: "cyber" }, 900, [PROFILE_CALL]);
    case "profile-timeout":
      return profileFails({ reason: "timeout" }, 2_000);
    case "profile-error":
      return profileFails({ reason: "api_error", status: 529 }, 400);
    case "profile-invalid":
      return profileFails({ reason: "invalid_output", detail: "schema" }, 1_200, [PROFILE_CALL]);
    case "search-down":
      return searchFails("unavailable");
    case "search-invalid":
      return searchFails("invalid_input");
    case "no-jobs":
    case "no-jobs-words":
      return plan(
        { profileMs: 1_100, searchMs: 600 },
        {
          status: "no_jobs",
          message: "No open job matched your CV inside these filters.",
          removed: removedSome,
          searchMode: state === "no-jobs" ? { used: "hybrid" } : { used: "words_only", reason: "embedder-failed" },
          spend: { calls: [PROFILE_CALL], totalUsd: total(PROFILE_CALL.costUsd) },
        },
      );
    case "internal":
      return plan({ profileMs: 1_100 }, { status: "failed", step: "internal", message: "Something went wrong on our side." });
    case "internal-early":
      return [outcomeOf({ status: "failed", step: "internal", message: "Something went wrong on our side." }, { counted: false })];
    case "failed-refused":
      return answerFails({ reason: "model_refused", category: null }, 3_100, [PROFILE_CALL, call("cv_answer", "claude-opus-5-5", "0.021400")]);
    case "failed-timeout":
      return answerFails({ reason: "timeout" }, 3_000);
    case "failed-error":
      return answerFails({ reason: "api_error", status: 529 }, 800);
    case "failed-invalid":
      return answerFails({ reason: "invalid_output", detail: "no_text" }, 2_200, [PROFILE_CALL, call("cv_answer", "claude-opus-5-5", "0.021400")]);
    case "failed-budget":
      return answerFails({ reason: "not_allowed", refusal: { reason: "budget_exhausted", period: "day", resetsAt } }, 0);
    case "failed-budget-month":
      return answerFails({ reason: "not_allowed", refusal: { reason: "budget_exhausted", period: "month", resetsAt: nextMonth(now).toISOString() } }, 0);
    case "failed-counter":
      return answerFails({ reason: "not_allowed", refusal: { reason: "unavailable", cause: "database" } }, 0);
    case "result":
      return answered(ordinaryJobs(now));
    case "one":
      return answered([ordinaryJobs(now)[0]!]);
    case "none-fit": {
      const jobs = ordinaryJobs(now).slice(0, 3).map((j) => ({ ...j, assessment: fit("no_fit", [], [], [line([`Not a fit for this CV: ${j.job.title.toLowerCase()}.`, [cite(SEEDS.find((s) => s.id === j.job.jobId)!, [adBlock(SEEDS.find((s) => s.id === j.job.jobId)!, 0)])]])]) }));
      return answered(jobs);
    }
    case "words-only":
      return answered(ordinaryJobs(now).slice(0, 5), {}, { searchMode: { used: "words_only", reason: "embedder-failed" } });
    case "cut": {
      // Cut off after the fifth job's section: the last three were not reached; one section did not parse.
      const jobs = ordinaryJobs(now).map((j, i) => (i >= 5 ? { ...j, assessment: null } : j));
      jobs[3] = { ...jobs[3]!, assessment: { parsed: false, raw: "Stretch, perhaps.\nThe billing work carries over, but the role is staff lev" } };
      return answered(jobs, { truncated: true, droppedSections: 1, droppedCitations: 2 }, {}, { ...ok, answerMs: 9_800 }, call("cv_answer", "claude-opus-5-5", "0.148000"));
    }
    case "fallback":
      return answered(
        ordinaryJobs(now).slice(0, 3),
        { answeredBy: "claude-opus-5", declined: [{ model: "claude-opus-5-5", category: null }] },
        { removed: removedNone },
        { ...ok, answerMs: 3_600 },
        call("cv_answer", "claude-opus-5", "0.058400"),
      );
    case "worst":
      return answered(
        worstJobs(now),
        { answeredBy: `claude-opus-5-5 ${H}`, declined: [{ model: `claude-opus-5 ${HOSTILE[0]}`, category: HOSTILE[1] }, { model: "unknown", category: null }], droppedSections: 1, droppedCitations: 2 },
        { removed: { emails: 3, phones: 0, links: 12 } },
        { ...ok, answerMs: 4_000 },
        call("cv_answer", `claude-opus-5-5 ${HOSTILE[2]}`, "0.412000", true),
      );
    case "pairs":
      return answered(pairJobs(now));
    case "slow":
      return answered(ordinaryJobs(now), {}, {}, { ...ok, answerMs: 23_000 });
    case "garbled":
      return [...stepLines({ profileMs: 1_100 }), { afterMs: 300, line: { type: "step", step: "searching", state: "started" } as unknown as MatchLine }];
  }
}
