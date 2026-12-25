// From the answer's content blocks to one typed assessment per job. PR 10a, lesson 11. Ported from
// vagas (src/lib/rag/answer.ts, `parseAnswer`): citations come from the API, mapped back by
// `search_result_index` with the `source` checked; uncited neighbours are merged; `fallback` blocks
// say who declined. New here: the `### job:<id>` sections, the verdict lines, and the facts flag.
//
// Everything in the answer is untrusted text. An ad or a CV can try to steer the model, and the
// model can write anything, so this code gives no special meaning to anything but its own markers:
//   - a section for a job id that wasn't sent is dropped (counted, never shown);
//   - a second section for the same job is dropped;
//   - a citation whose index or source doesn't match what was sent is dropped;
//   - markup is text: nothing here produces HTML, and the page renders every string escaped.
//
// A citation is never shown as the employer's words unless it is. Block 0 of every search result
// is the facts passage this site writes (answer-request.ts), so a citation covering block 0 carries
// a `facts` part, and the page labels it as the site's (design/07-search/handoff.md, section 0,
// item 8). Text with no citation stays marked uncited (spec §3.2).
//
// PR 10h (PRD 005): the ad goes in one block per sentence (answer-request.ts, `sentBlocks`), so a
// citation names sentences. Each cited passage still comes back whole, with the cited sentences
// as character offsets into it (`cited`), so the page can show the passage and mark the sentence:
//   - some of its sentences cited → `sentences`, with the marks;
//   - every sentence of the passage cited → `whole`, no mark (marking everything marks nothing);
//   - a sentence that is not where the split put it in the passage → `unlocated`: the cited
//     sentences alone, with no offsets. Never a guess, such as the first place the words appear.
// And each reason written "CV: … Job: …" gets a `pair` beside its spans; a line without both
// labels keeps `pair: null` and is shown as the paragraph it is. The line itself never changes.
//
// PR 10o (#8): a line about where the job is goes to the section's other lines (`notes`), whole,
// never under "Gaps:". Three kinds, all read without knowing the answer's language:
//   - the prompt's "Location:" line, wherever the model wrote it;
//   - a gap that is nothing but the job's location field, whatever it cites;
//   - a gap that names that location and cites nothing but the facts block, where the location is.
// Everything else stays a gap, also when it cites only the facts: the title, the level, the contract
// and the pay are there too, and "not a designer" is a real gap. Moved, not dropped: such a line can
// be the only one that says the job is in another city. `movedGaps` counts the lines taken from the
// gaps, a number with none of the text.

import type { MatchResponse, SearchResultCitation } from "./response";
import type { MatchJob } from "./retrieve";
import { jobSource, sentBlocks, type SentBlock } from "./answer-request";

/** Where the cited sentences sit in a passage: `[start, end)` offsets into the passage's text. */
export interface CitedMark {
  start: number;
  end: number;
}

/** What of an ad passage was cited. See the header for the three cases. */
export type CitedPart = { kind: "sentences"; marks: CitedMark[] } | { kind: "whole" } | { kind: "unlocated" };

/**
 * One cited block of a search result: a passage of the ad, or this site's facts sentence. For an ad
 * block, `text` is the whole passage the model was given, except when `cited.kind` is `unlocated`:
 * then it is the cited sentences alone.
 */
export type CitedBlock = { kind: "ad"; chunkId: number; section: string; text: string; cited: CitedPart } | { kind: "facts"; text: string };

export interface MatchCitation {
  jobId: string;
  /** The text the API says was cited (the blocks' text joined), as the API returned it. */
  citedText: string;
  /** What was cited, block by block, from what this code sent. */
  blocks: CitedBlock[];
  /** True when any cited block is the facts passage: never present those words as the ad's. */
  includesFacts: boolean;
  /** False when the citation points at a different job than the section it sits in. */
  sameJobAsSection: boolean;
}

/** A run of answer text and the citations the API attached to it ([] = uncited). */
export interface MatchSpan {
  text: string;
  citations: MatchCitation[];
}

/** One side of a labelled reason: its text without the label, and its spans (citations kept). */
export interface PairSide {
  text: string;
  spans: MatchSpan[];
}

/** One reason, gap or note line, as spans. `uncited` when no span carries a citation. */
export interface MatchLine {
  text: string;
  spans: MatchSpan[];
  uncited: boolean;
  /** A reason written "CV: … Job: …", split in two; null for every other line. */
  pair: { cv: PairSide; job: PairSide } | null;
}

export type Verdict = "strong" | "possible" | "stretch" | "no_fit";

export type JobAssessment =
  | {
      parsed: true;
      verdict: Verdict;
      reasons: MatchLine[];
      gaps: MatchLine[];
      /** Other lines in the section (the one line of a "no fit"; text outside the format). */
      notes: MatchLine[];
    }
  | {
      /** The section had no verdict line: its text, whole, marked uncited (citations dropped). */
      parsed: false;
      raw: string;
    };

export interface ParsedAnswer {
  /** Per job, in the order sent; null when the answer has no section for it. */
  assessments: (JobAssessment | null)[];
  /** Each model that declined and handed over, in order (from `fallback` blocks). */
  declined: { model: string; category: string | null }[];
  /** The model that wrote the returned message. */
  answeredBy: string;
  /** stop_reason "max_tokens": the last section may be cut off. */
  truncated: boolean;
  /** Sections dropped: for an id that wasn't sent, or a repeat. Never shown; counted for the panel. */
  droppedSections: number;
  /** Citations dropped: an index or source that doesn't match what was sent. */
  droppedCitations: number;
  /** Lines written under "Gaps:" that only say where the job is, moved to `notes` (header, PR 10o). */
  movedGaps: number;
}

export type AnswerRead =
  | { ok: true; answer: ParsedAnswer }
  | { ok: false; reason: "model_refused"; category: string | null; declined: ParsedAnswer["declined"] }
  | { ok: false; reason: "invalid_output"; detail: "unexpected_stop" | "no_text" };

const SECTION = /^###\s*job:\s*(\S+)\s*$/;
const VERDICT = /^verdict:\s*(strong|possible|stretch|no[ _-]?fit)\b/i;
const HEADING = /^(reasons|gaps):?\s*$/i;
/** The prompt's line about where the job is (answer-request.ts, rule 6). */
const LOCATION = /^location:/i;
const BULLET = /^\s*[-*•]\s+/;
/** Labels of a pair (PRD 005), case as the prompt writes them, so "a job: …" in a fact is text. */
const PAIR_CV = /^CV:\s*/;
const PAIR_JOB = /(?<=^|[\s.,;:(—–-])Job:\s*/g;
/** What may end the CV side before "Job:": spaces and a separator the model put there. */
const PAIR_TRAIL = /[\s,;—–-]+$/;

const isString = (v: unknown): v is string => typeof v === "string";
const isInt = (v: unknown): v is number => Number.isInteger(v);

/** Maps one API citation onto what was sent, or null if it doesn't match it. */
export function mapCitation(c: SearchResultCitation, jobs: readonly MatchJob[]): Omit<MatchCitation, "sameJobAsSection"> | null {
  if (c?.type !== "search_result_location" || !isInt(c.search_result_index)) return null;
  const job = jobs[c.search_result_index];
  // The index counts search_result blocks in request order (search-results docs), which is `jobs`
  // order. The source is checked too, so a mismatch is dropped, never pinned on the wrong job.
  if (!job || c.source !== jobSource(job.card.jobId)) return null;
  const sent = sentBlocks(job);
  const start = isInt(c.start_block_index) ? c.start_block_index : 0;
  const end = isInt(c.end_block_index) ? c.end_block_index : start + 1;
  if (start < 0 || end <= start || end > sent.length) return null;
  const picked = sent.slice(start, end);
  // Consecutive sentences of one passage become one block of that passage.
  const groups: (SentBlock & { kind: "facts" } | (SentBlock & { kind: "ad" })[])[] = [];
  for (const b of picked) {
    const last = groups.at(-1);
    if (b.kind === "facts") groups.push(b);
    else if (Array.isArray(last) && last[0]!.passage === b.passage) last.push(b);
    else groups.push([b]);
  }
  const blocks: CitedBlock[] = groups.map((g) => {
    if (!Array.isArray(g)) return { kind: "facts", text: job.facts };
    const p = job.passages[g[0]!.passage]!;
    const total = sent.filter((b) => b.kind === "ad" && b.passage === g[0]!.passage).length;
    return { kind: "ad", chunkId: p.chunkId, section: p.section, ...citedPart(p.text, g, total) };
  });
  return {
    jobId: job.card.jobId,
    citedText: isString(c.cited_text) ? c.cited_text : picked.map((b) => b.text).join(""),
    blocks,
    includesFacts: blocks.some((b) => b.kind === "facts"),
  };
}

/**
 * The passage and its mark for a run of its sentences, or the sentences alone when any of them is
 * not at its offsets in the passage. `total` is how many sentences the passage was cut into.
 */
export function citedPart(passage: string, sentences: readonly { start: number; end: number; text: string }[], total: number): { text: string; cited: CitedPart } {
  if (!sentences.every((s) => s.end > s.start && passage.slice(s.start, s.end) === s.text)) {
    return { text: sentences.map((s) => s.text).join(" "), cited: { kind: "unlocated" } };
  }
  if (sentences.length >= total) return { text: passage, cited: { kind: "whole" } };
  // The run is consecutive (a citation is one block range), so it is one mark, gaps between
  // sentences included.
  return { text: passage, cited: { kind: "sentences", marks: [{ start: sentences[0]!.start, end: sentences.at(-1)!.end }] } };
}

/**
 * A reason written "CV: <fact> Job: <requirement>", as its two sides, or null. "CV:" must open the
 * line; the first "Job:" after it (at a word start) splits it; both sides must have text. Other
 * colons are text. A citation on a span the split cuts goes with every piece of it: never dropped.
 */
export function splitPair(spans: readonly MatchSpan[]): MatchLine["pair"] {
  const full = spans.map((s) => s.text).join("");
  const cv = PAIR_CV.exec(full);
  if (!cv) return null;
  PAIR_JOB.lastIndex = cv[0].length;
  const job = PAIR_JOB.exec(full);
  if (!job) return null;
  const side = (from: number, to: number): PairSide | null => {
    const pieces: MatchSpan[] = [];
    let at = 0;
    for (const s of spans) {
      const a = Math.max(from, at);
      const b = Math.min(to, at + s.text.length);
      if (a < b) pieces.push({ text: s.text.slice(a - at, b - at), citations: s.citations });
      at += s.text.length;
    }
    if (pieces[0]) pieces[0] = { ...pieces[0], text: pieces[0].text.trimStart() };
    const last = pieces.at(-1);
    if (last) pieces[pieces.length - 1] = { ...last, text: last.text.replace(PAIR_TRAIL, "") };
    const kept = pieces.filter((p) => p.text);
    const text = kept.map((p) => p.text).join("");
    return text.trim() ? { text, spans: kept } : null;
  };
  const cvSide = side(cv[0].length, job.index);
  const jobSide = side(job.index + job[0].length, full.length);
  return cvSide && jobSide ? { cv: cvSide, job: jobSide } : null;
}

interface RawSpan {
  text: string;
  citations: Omit<MatchCitation, "sameJobAsSection">[];
}

/** Lines of spans: a span's text is split at newlines, and its citations go with each piece. */
function toLines(spans: readonly RawSpan[]): RawSpan[][] {
  const lines: RawSpan[][] = [[]];
  for (const s of spans) {
    const pieces = s.text.split("\n");
    pieces.forEach((piece, i) => {
      if (i > 0) lines.push([]);
      if (piece) lines.at(-1)!.push({ text: piece, citations: s.citations });
    });
  }
  return lines;
}

function lineText(line: readonly RawSpan[]): string {
  return line.map((s) => s.text).join("");
}

function finishLine(line: readonly RawSpan[], jobId: string, stripBullet: boolean, reason = false): MatchLine {
  const spans: MatchSpan[] = line.map((s) => ({ text: s.text, citations: s.citations.map((c) => ({ ...c, sameJobAsSection: c.jobId === jobId })) }));
  if (stripBullet && spans[0]) spans[0] = { ...spans[0], text: spans[0].text.replace(BULLET, "") };
  // Leading and trailing spaces of the line, not inside it: spans keep their own spacing.
  if (spans[0]) spans[0] = { ...spans[0], text: spans[0].text.trimStart() };
  const last = spans.at(-1);
  if (last) spans[spans.length - 1] = { ...last, text: last.text.trimEnd() };
  const kept = spans.filter((s) => s.text || s.citations.length);
  return { text: kept.map((s) => s.text).join(""), spans: kept, uncited: kept.every((s) => s.citations.length === 0), pair: reason ? splitPair(kept) : null };
}

/** Case, spaces, dashes and a final period don't count when a line is compared with a job's field. */
const plain = (s: string) => s.replace(/\s+/g, " ").replace(/\p{Dash}/gu, "-").trim().replace(/\.$/, "").toLowerCase();

/** `field` in `text` as whole words: "US" is not in "customer". Both already `plain`. */
function namesWhole(text: string, field: string): boolean {
  const literal = field.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return new RegExp(`(?<![\\p{L}\\p{N}])${literal}(?![\\p{L}\\p{N}])`, "u").test(text);
}

/** A line under "Gaps:" that only says where the job is (header, PR 10o). */
function isOnlyPlace(line: MatchLine, { card, places }: MatchJob): boolean {
  const names = [card.location].map(plain).filter(Boolean);
  const text = plain(line.text);
  // Or a place the facts sentence lists beside it (PR 10q), but only as the whole line: these are
  // countries and regions, which skills name too ("United States employment law").
  if ([...names, ...places.map(plain)].includes(text)) return true;
  const blocks = line.spans.flatMap((s) => s.citations.flatMap((c) => c.blocks));
  if (blocks.length === 0 || blocks.some((b) => b.kind !== "facts")) return false;
  // The title and the company can hold the location's name ("Remote Support Lead"): not the place.
  const rest = [card.title, card.company.name].map(plain).reduce((t, name) => (name ? t.replaceAll(name, " ") : t), text);
  return names.some((n) => namesWhole(rest, n));
}

function assess(lines: readonly RawSpan[][], job: MatchJob): { assessment: JobAssessment; movedGaps: number } {
  let verdict: Verdict | null = null;
  let mode: "reasons" | "gaps" | null = null;
  const reasons: MatchLine[] = [];
  const gaps: MatchLine[] = [];
  const notes: MatchLine[] = [];
  let movedGaps = 0;
  for (const line of lines) {
    const text = lineText(line).trim();
    if (!text) continue;
    const v = VERDICT.exec(text);
    if (v && verdict === null) {
      const word = v[1]!.toLowerCase();
      verdict = word.startsWith("no") ? "no_fit" : (word as Verdict);
      continue;
    }
    const h = HEADING.exec(text);
    if (h) {
      mode = h[1]!.toLowerCase() as "reasons" | "gaps";
      continue;
    }
    const bullet = BULLET.test(text);
    const listed = mode === "reasons" && bullet ? reasons : mode === "gaps" && bullet ? gaps : notes;
    const finished = finishLine(line, job.card.jobId, bullet, listed === reasons);
    const place = LOCATION.test(finished.text) || (listed === gaps && isOnlyPlace(finished, job));
    if (place && listed === gaps) movedGaps += 1;
    (place ? notes : listed).push(finished);
  }
  if (verdict === null) {
    return { assessment: { parsed: false, raw: lines.map(lineText).join("\n").trim() }, movedGaps: 0 };
  }
  return { assessment: { parsed: true, verdict, reasons, gaps, notes }, movedGaps };
}

/**
 * The answer as one assessment per sent job. Checks stop_reason first: a final refusal (the whole
 * fallback chain declined) is not an answer, and partial text is not shown as one. Never throws.
 */
export function parseAnswer(response: MatchResponse, jobs: readonly MatchJob[]): AnswerRead {
  const content = Array.isArray(response.content) ? response.content : [];
  const declined: ParsedAnswer["declined"] = [];
  for (const b of content) {
    if (b?.type === "fallback") {
      declined.push({ model: isString(b.from?.model) ? b.from.model : "unknown", category: isString(b.trigger?.category) ? b.trigger.category : null });
    }
  }
  if (response.stop_reason === "refusal") {
    return { ok: false, reason: "model_refused", category: response.stop_details?.category ?? null, declined };
  }
  if (response.stop_reason !== "end_turn" && response.stop_reason !== "max_tokens") {
    return { ok: false, reason: "invalid_output", detail: "unexpected_stop" };
  }

  // Text blocks in order, thinking skipped; uncited neighbours merged (the API splits text at
  // citation boundaries, vagas).
  let droppedCitations = 0;
  const spans: RawSpan[] = [];
  for (const b of content) {
    if (b?.type !== "text" || !isString(b.text)) continue;
    const citations: RawSpan["citations"] = [];
    for (const c of Array.isArray(b.citations) ? b.citations : []) {
      const mapped = mapCitation(c, jobs);
      if (!mapped) {
        droppedCitations += 1;
        continue;
      }
      // Two citations of one passage can name different sentences: the marks count, not just the text.
      const dup = citations.some((x) => x.jobId === mapped.jobId && JSON.stringify(x.blocks) === JSON.stringify(mapped.blocks));
      if (!dup) citations.push(mapped);
    }
    const last = spans.at(-1);
    if (last && !citations.length && !last.citations.length) last.text += b.text;
    else spans.push({ text: b.text, citations });
  }
  if (!spans.some((s) => s.text.trim())) return { ok: false, reason: "invalid_output", detail: "no_text" };

  // Sections: a marker line opens one; text before the first marker belongs to none.
  const sections: { jobId: string | null; lines: RawSpan[][] }[] = [{ jobId: null, lines: [] }];
  for (const line of toLines(spans)) {
    const m = SECTION.exec(lineText(line).trim());
    if (m) sections.push({ jobId: m[1]!, lines: [] });
    else sections.at(-1)!.lines.push(line);
  }

  const index = new Map(jobs.map((j, i) => [j.card.jobId, i]));
  const assessments: (JobAssessment | null)[] = jobs.map(() => null);
  let droppedSections = 0;
  let movedGaps = 0;
  for (const s of sections) {
    if (s.jobId === null) continue;
    const i = index.get(s.jobId);
    if (i === undefined || assessments[i] !== null) {
      droppedSections += 1;
      continue;
    }
    const read = assess(s.lines, jobs[i]!);
    assessments[i] = read.assessment;
    movedGaps += read.movedGaps;
  }

  return {
    ok: true,
    answer: {
      assessments,
      declined,
      answeredBy: isString(response.model) ? response.model : "unknown",
      truncated: response.stop_reason === "max_tokens",
      droppedSections,
      droppedCitations,
      movedGaps,
    },
  };
}
