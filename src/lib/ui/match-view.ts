// The match result, as the page lays it out: design 10 handoff 3.10 to 3.15 and the slot table
// (section 7), as pure functions of the wire's outcome. PR 10d.
//
// Every string here that came from the model or an ad stays a plain string: the components render
// them as React text nodes only (handoff section 1). Nothing here builds markup.
//
// Browser-safe: no server import.

import { MATCH_JOBS } from "../llm/match/constants";
import { listedPlaces, nearestRank, textRank, type UsedPlace } from "../llm/match/ad-places";
import { namesNoPlace } from "../normalise/location";
import type { WireOutcome } from "../llm/match/wire";

export type Matched = Extract<WireOutcome, { status: "matched" }>;
export type MatchedJob = Matched["jobs"][number];
type Assessment = NonNullable<MatchedJob["assessment"]>;
type Parsed = Extract<Assessment, { parsed: true }>;
export type WireLine = Parsed["reasons"][number];
type Citation = WireLine["spans"][number]["citations"][number];
type Block = Citation["blocks"][number];

export type Verdict = "strong" | "possible" | "stretch";
export const VERDICT_WORDS: Record<Verdict, string> = { strong: "Strong fit", possible: "Possible fit", stretch: "Stretch" };
const RANK: Record<Verdict, number> = { strong: 0, possible: 1, stretch: 2 };

export const cut = (t: string, n: number) => (t.length > n ? `${t.slice(0, n).trimEnd()}…` : t);
const num = (x: number) => x.toLocaleString("en");

/** The jobs, sorted into the page's places (3.10, 3.13). */
export interface Layout {
  /** Cards: strong, possible, stretch (search order inside each), then sections that did not parse. */
  cards: MatchedJob[];
  /** The model called them not a fit. */
  notFits: MatchedJob[];
  /** No section in the answer: skipped, or not reached when the answer was cut off. */
  noSection: { job: MatchedJob; unreached: boolean }[];
  fit: number;
  unparsed: number;
  skipped: number;
  unreached: number;
  /** The job whose section the answer was cut off in (state 27), if it is a card. */
  cutIn: string | null;
}

const hasSection = (j: MatchedJob) => j.assessment !== null && !(j.assessment.parsed === false && j.assessment.raw.trim() === "");

export function layout(m: Matched): Layout {
  const truncated = m.answer.ok && m.answer.truncated;
  const lastWithSection = m.jobs.reduce((last, j, i) => (hasSection(j) ? i : last), -1);
  const verdictOf = (j: MatchedJob): Verdict | null => (j.assessment?.parsed === true && j.assessment.verdict !== "no_fit" ? j.assessment.verdict : null);
  const withVerdict = m.jobs.filter((j) => verdictOf(j) !== null);
  // Array.prototype.sort is stable: inside one verdict the search's order stays.
  withVerdict.sort((a, b) => RANK[verdictOf(a)!] - RANK[verdictOf(b)!]);
  const unparsed = m.jobs.filter((j) => hasSection(j) && j.assessment!.parsed === false);
  const notFits = m.jobs.filter((j) => j.assessment?.parsed === true && j.assessment.verdict === "no_fit");
  const noSection = m.jobs.flatMap((j, i) => (hasSection(j) ? [] : [{ job: j, unreached: truncated && i > lastWithSection }]));
  const cards = [...withVerdict, ...unparsed];
  const cutJob = truncated && lastWithSection >= 0 ? m.jobs[lastWithSection]! : null;
  return {
    cards,
    notFits,
    noSection,
    fit: withVerdict.length,
    unparsed: unparsed.length,
    skipped: noSection.filter((x) => !x.unreached).length,
    unreached: noSection.filter((x) => x.unreached).length,
    cutIn: cutJob && cards.includes(cutJob) ? cutJob.job.jobId : null,
  };
}

/** The result's `h1` (3.10). */
/** `cv`: whose CV, "your CV" on a real match, the example's own words on /match/example (PR 10j). */
export function resultHeading(n: number, l: Layout, cv = "your CV"): string {
  if (l.unreached > 0) {
    const fits = l.fit === 0 ? "No job fits" : l.fit === 1 ? "1 job fits" : `${l.fit} jobs fit`;
    return `${fits} ${cv}; ${l.unreached} of the ${n} ${l.unreached === 1 ? "was" : "were"} not reached`;
  }
  if (l.cards.length === 0 && l.notFits.length === 0 && n > 0) return `No answer for any of the ${n} jobs`;
  if (n === 1) return l.fit ? `The one job found fits ${cv}` : `The one job found does not fit ${cv}`;
  if (l.fit === 0) return `None of the ${n} jobs fits ${cv}`;
  return `${l.fit} of ${n} jobs ${l.fit === 1 ? "fits" : "fit"} ${cv}`;
}

/**
 * The lead's first sentence (3.10); the page adds the sentence about numbers and "uncited".
 * `placed`: a country from the CV or the control limited the search (PR 10r). One set as a filter is
 * already in "your filters".
 */
export function resultLead(n: number, filtered: boolean, cv = "your CV", placed = false): string {
  const by = [filtered ? "your filters" : null, placed ? "the place filter" : null].filter((x) => x !== null);
  const inside = by.length ? ` inside ${by.join(" and ")}` : "";
  const short = placed ? " No job that failed the filter was added." : "";
  if (n === MATCH_JOBS) return `A model read the ${n} open jobs closest to ${cv}${inside}.`;
  if (n === 1) return `The search found one open job close to ${cv}${inside}, and a model read it.${short}`;
  return `The search found ${n} open jobs close to ${cv}${inside}, and a model read each.${short}`;
}

// ---- where a job is, on its card (PR 10r, #103) ----

/** Places shown before the rest is counted: enough to recognise a list, one line or two at 360 px. */
const PLACES_SHOWN = 3;

export interface PlacesView {
  /** The first places, the visitor's country before the others. */
  shown: string[];
  /** How many `all` has beyond `shown`; never 1, which would cost more room than the place. */
  more: number;
  all: string[];
  /** The ad's main location as text, when `all` is made of its tags: the only one with its city. */
  main: string | null;
  /** The location names no place at all ("Remote"). */
  unplaced: boolean;
}

const capital = (t: string) => t.charAt(0).toUpperCase() + t.slice(1);

/** Null for an outcome without a place (an old tab, an old row): its cards stay as they were. */
export function placesView(job: MatchedJob["job"], place: UsedPlace | undefined): PlacesView | null {
  if (!place) return null;
  // The model's facts sentence reads the same function, so the card and the reasons can't disagree.
  const tags = listedPlaces(job, place).map(capital);
  const copies = job.copies.map((c) => c.location).filter((l) => l !== job.location);
  const places = [
    // Tags come nearest first, and only the first needs its rank: the sort below is stable.
    ...(tags.length ? tags.map((words, i) => ({ words, rank: i === 0 ? nearestRank(job, place) : 2 })) : [{ words: job.location, rank: nearestRank(job, place) }]),
    ...copies.map((words) => ({ words, rank: textRank(words, place) })),
  ];
  const all = [...new Set(places.sort((a, b) => a.rank - b.rank).map((p) => p.words))];
  const cut = all.length > PLACES_SHOWN + 1;
  return {
    shown: cut ? all.slice(0, PLACES_SHOWN) : all,
    more: cut ? all.length - PLACES_SHOWN : 0,
    all,
    // Beside the tags, never joined to one: which location a tag came from isn't known.
    main: tags.length > 0 && !namesNoPlace(job.location) ? job.location : null,
    unplaced: job.countries?.length === 0 && job.regions?.length === 0 && [job.location, ...copies].every(namesNoPlace),
  };
}

/** The margin note's three lines (3.10). `searched`: the corpus count, when the page has it. */
export function resultNote(m: Matched, l: Layout, searched: number | null, cv = "your CV"): string[] {
  const n = m.jobs.length;
  const mode = m.searchMode.used === "words_only" ? "words only" : "hybrid";
  const parts = [`${n} sent to the model`, `${l.fit} fit`];
  if (l.notFits.length) parts.push(`${l.notFits.length} not`);
  if (l.unparsed) parts.push(`${l.unparsed} without a verdict`);
  if (l.skipped) parts.push(`${l.skipped} not mentioned`);
  if (l.unreached) parts.push(`${l.unreached} not reached`);
  // Issue #179: the jobs may come from fewer searches than were drafted; the note says so.
  const s = m.searches;
  const missing = s && s.answered < s.asked ? ` · ${s.answered} answered, ${s.asked - s.answered} did not after a retry` : "";
  return [`3 search phrases drafted from ${cv}${missing}`, `${searched === null ? "" : `${num(searched)} jobs searched · `}${mode} · ${n} kept, at most 2 per company`, parts.join(" · ")];
}

// ---- one job's lines, numbers and sources (3.11, 3.12) ----

export interface Source {
  /** The number shown after the span and on the row; per job, by first appearance. */
  n: number;
  /** Where the passage is from, on the closed row. */
  where: string;
  /** Under the opened passage. */
  caption: string;
  /** The passage the model was given, whole; "" when none came back. */
  text: string;
  /** This site's facts sentence: sans, never a blockquote. */
  facts: boolean;
  /**
   * The cited parts of `text`, as `text.slice(start, end)`: sorted, apart, never empty, never all of
   * it (#match-sentences). Empty: show `text` unmarked, and the caption says nothing of a mark.
   */
  marks: Mark[];
  /** `text` is the cited sentence alone: it could not be placed in its passage (never a guess). */
  unlocated: boolean;
  key: string;
}

export interface Mark {
  start: number;
  end: number;
}

export interface SpanView {
  text: string;
  numbers: number[];
}

export interface LineView {
  spans: SpanView[];
  /** A reason written "CV: … Job: …" (#match-pairs); null shows `spans` as a paragraph. */
  pair: { cv: SpanView[]; job: SpanView[] } | null;
  sources: Source[];
  uncited: boolean;
}

export interface JobView {
  job: MatchedJob;
  verdict: Verdict | null;
  /** The note's first line. */
  given: string;
  hasGaps: boolean;
  reasons: LineView[];
  gaps: LineView[];
  notes: LineView[];
  /** A section that did not parse: the model's text, whole (state 28). */
  raw: string | null;
  /** Source rows in the job. */
  citations: number;
  /** State 18: lines, and none of them cited. */
  noneCited: boolean;
  /** State 19: every source row is the facts passage. */
  factsOnly: boolean;
  /** State 20: a verdict and no line at all. */
  empty: boolean;
}

const MARKED = " The model cited the marked part.";
const FACTS_CAPTION = "Written by this site from the job’s fields: title, company, location, workplace, pay. Not the employer’s wording.";
const FACTS_WHERE = "job facts, written by this site";

/** The note's first line (3.11, state 33). */
export function givenLine(j: MatchedJob): string {
  const e = j.excerpts.length;
  if (e === 0) return "read by the model: job facts only";
  const total = j.job.chunksTotal;
  if (total !== undefined && total >= 2) return `read by the model: job facts + ${e} of the ad’s ${total - 1} passage${total - 1 === 1 ? "" : "s"}`;
  return `read by the model: job facts + ${e} of the ad’s passages`;
}

/** Numbers passages per job; one instance per job. */
class Numbering {
  private readonly keys = new Map<string, number>();
  constructor(
    private readonly self: MatchedJob,
    private readonly all: readonly MatchedJob[],
  ) {}

  source(c: Citation, b: Block): Source {
    const other = c.sameJobAsSection === false;
    const owner = other ? this.all.find((x) => x.job.jobId === c.jobId) ?? null : this.self;
    const key = b.kind === "facts" ? `${c.jobId}#facts` : `${c.jobId}#${b.chunkId}`;
    let n = this.keys.get(key);
    if (n === undefined) {
      n = this.keys.size + 1;
      this.keys.set(key, n);
    }
    if (b.kind === "facts") {
      return { n, key, where: FACTS_WHERE, caption: FACTS_CAPTION, text: b.text, facts: true, marks: [], unlocated: false };
    }
    // The passage shown is the whole one the model was given (3.12). With sentences cited, the
    // marks index `b.text`, which is that passage; an unlocated sentence is shown alone.
    const unlocated = b.cited.kind === "unlocated";
    const marks = b.cited.kind === "sentences" ? validMarks(b.cited.marks, b.text.length) : [];
    const text = unlocated || marks.length ? b.text : owner?.excerpts.find((e) => e.chunkId === b.chunkId)?.text ?? b.text;
    const base = { n, key, facts: false, text, marks, unlocated };
    if (other) {
      const title = owner?.job.title ?? null;
      return {
        ...base,
        where: title === null ? "another job’s ad" : `another job’s ad: ${cut(title, 40)}`,
        caption: owner ? `From a different job’s ad: ${owner.job.title}, ${owner.job.company.name}. Not this job’s ad.` : "From a different job’s ad. Not this job’s ad.",
      };
    }
    return {
      ...base,
      where: b.section === "" ? "the top of the ad" : `“${cut(b.section, 60)}”`,
      caption: b.section === "" ? "From the top of the ad" : `From the ad, under “${b.section}”`,
    };
  }
}

/**
 * The wire promises sorted, apart, non-empty marks inside the text and never all of it; the page
 * checks rather than trusts. A mark that breaks it is dropped, never moved: a dropped mark shows
 * less, a moved one would point at words the model did not cite.
 */
export function validMarks(marks: readonly Mark[], length: number): Mark[] {
  const out: Mark[] = [];
  for (const m of [...marks].sort((a, b) => a.start - b.start)) {
    if (!Number.isInteger(m.start) || !Number.isInteger(m.end) || m.start < 0 || m.end > length || m.start >= m.end) continue;
    const last = out.at(-1);
    if (last && m.start <= last.end) last.end = Math.max(last.end, m.end);
    else out.push({ start: m.start, end: m.end });
  }
  // Every part cited is the first form: nothing marked (3.12).
  return out.length === 1 && out[0]!.start === 0 && out[0]!.end === length ? [] : out;
}

/**
 * Two citations of one passage in one line are one row (3.12): their marks join. A whole-passage
 * citation covers any mark, so the row goes unmarked; a placed sentence beats an unplaced one,
 * whose words are then inside the passage shown; two unplaced sentences are shown one per line.
 */
function joinSources(a: Source, b: Source): Source {
  if (a.facts) return a;
  const whole = (s: Source) => !s.unlocated && s.marks.length === 0;
  if (whole(a)) return a;
  if (whole(b)) return b;
  if (a.unlocated && b.unlocated) return a.text === b.text ? a : { ...a, text: `${a.text}\n${b.text}` };
  if (a.unlocated) return b;
  if (b.unlocated) return a;
  return { ...a, marks: validMarks([...a.marks, ...b.marks], a.text.length) };
}

/** The caption under an opened passage: it says what the mark means, for a reader that skips a `<mark>`. */
export const captionOf = (s: Source) => (s.marks.length ? `${s.caption}${s.caption.endsWith(".") ? "" : "."}${MARKED}` : s.caption);

function lineView(l: WireLine, numbering: Numbering): LineView | null {
  if (!l.text.trim() && l.spans.every((s) => !s.text.trim())) return null;
  const sources: Source[] = [];
  const spansOf = (ss: WireLine["spans"], collect: boolean): SpanView[] =>
    ss.map((span) => {
      const numbers: number[] = [];
      for (const c of span.citations) {
        for (const b of c.blocks) {
          const src = numbering.source(c, b);
          if (!numbers.includes(src.n)) numbers.push(src.n);
          if (!collect) continue;
          const at = sources.findIndex((x) => x.key === src.key);
          if (at === -1) sources.push(src);
          else sources[at] = joinSources(sources[at]!, src);
        }
      }
      return { text: span.text, numbers };
    });
  // The whole line first: it numbers the passages and gathers the rows. The pair's sides hold the
  // same citations, so they only read their numbers back.
  const spans = spansOf(l.spans, true);
  const pair = l.pair ? { cv: spansOf(l.pair.cv.spans, false), job: spansOf(l.pair.job.spans, false) } : null;
  return { spans, pair, sources, uncited: l.uncited || sources.length === 0 };
}

export function jobView(j: MatchedJob, all: readonly MatchedJob[]): JobView {
  const numbering = new Numbering(j, all);
  const a = j.assessment;
  const lines = (ls: readonly WireLine[]) => ls.map((l) => lineView(l, numbering)).filter((x): x is LineView => x !== null);
  const parsed = a?.parsed === true ? a : null;
  // In the order the page shows them, so numbers run in reading order.
  const reasons = parsed ? lines(parsed.reasons) : [];
  const gaps = parsed ? lines(parsed.gaps) : [];
  const notes = parsed ? lines(parsed.notes) : [];
  const every = [...reasons, ...gaps, ...notes];
  const rows = every.flatMap((l) => l.sources);
  return {
    job: j,
    verdict: parsed && parsed.verdict !== "no_fit" ? parsed.verdict : null,
    given: givenLine(j),
    hasGaps: gaps.length > 0,
    reasons,
    gaps,
    notes,
    raw: a?.parsed === false ? a.raw : null,
    citations: rows.length,
    noneCited: every.length > 0 && rows.length === 0,
    factsOnly: rows.length > 0 && rows.every((r) => r.facts),
    empty: parsed !== null && every.length === 0,
  };
}

// ---- the closing block (3.14) ----

/** The closing sentence's parts, so the page can set model ids in mono. */
export function answeredParts(m: Matched): { model: string; declined: string[] } | null {
  if (!m.answer.ok) return null;
  return {
    model: m.answer.answeredBy,
    // The parser's word when the API names no model (slot table).
    declined: m.answer.declined.map((d) => (d.model === "unknown" ? "another model" : d.model)),
  };
}

/** `2 model calls · $0.0943, paid by this site` (3.14). */
export function spendLine(spend: Matched["spend"]): string {
  const k = spend.calls.length;
  const worst = spend.calls.some((c) => c.costIsWorstCase);
  const usd = `$${Number(spend.totalUsd).toFixed(4)}`;
  return `${k} model call${k === 1 ? "" : "s"} · ${worst ? "at most " : ""}${usd}, paid by this site${worst ? " · booked at the worst case: the model that answered has no price in this site’s table" : ""}`;
}

/** State 32, or null when nothing was dropped. */
export function droppedLine(m: Matched): string | null {
  if (!m.answer.ok) return null;
  const { droppedCitations: c, droppedSections: s } = m.answer;
  const parts = [
    c > 0 ? `${c} citation${c === 1 ? "" : "s"} that matched nothing this site sent` : null,
    s > 0 ? `${s} section${s === 1 ? "" : "s"} for a job not sent, or sent once and answered twice` : null,
  ].filter((x): x is string => x !== null);
  return parts.length ? `dropped from the answer: ${parts.join(" · ")}` : null;
}

/** `14.2`: the answer step's time in seconds, one decimal, or null when the route sent none. */
export const seconds = (ms: number | undefined) => (ms === undefined ? null : (ms / 1_000).toFixed(1));

// ---- copy the result as text (3.12) ----

/** The result as plain text: heading, the place used (PR 10r), then per job its verdict, title, company, URL, lines and passages. */
export function resultAsText(m: Matched, heading: string, place: string | null = null): string {
  const l = layout(m);
  const out: string[] = [heading, "", ...(place ? [place, ""] : [])];
  const lineText = (v: LineView) => v.spans.map((s) => `${s.text}${s.numbers.map((n) => ` [${n}]`).join("")}`).join("") + (v.uncited ? " (uncited)" : "");
  const jobs = [...l.cards, ...l.notFits, ...l.noSection.map((x) => x.job)];
  for (const j of jobs) {
    const v = jobView(j, m.jobs);
    const label = v.verdict ? VERDICT_WORDS[v.verdict] : j.assessment?.parsed === true ? "Not a fit" : j.assessment ? "No verdict given" : "No answer";
    out.push(`${label}: ${j.job.title}, ${j.job.company.name}`, j.job.jobUrl);
    if (v.raw !== null) out.push(v.raw);
    for (const [title, ls] of [
      ["Why it fits", v.reasons],
      ["What the job asks for that your CV does not show", v.gaps],
      ["The model also wrote", v.notes],
    ] as const) {
      if (ls.length) out.push(`${title}:`, ...ls.map((x) => `- ${lineText(x)}`));
    }
    const sources = [...v.reasons, ...v.gaps, ...v.notes].flatMap((x) => x.sources).filter((s, i, all) => all.findIndex((t) => t.key === s.key) === i);
    for (const s of sources) out.push(`[${s.n}] ${captionOf(s)}`, s.text);
    out.push("");
  }
  return out.join("\n").trimEnd() + "\n";
}
