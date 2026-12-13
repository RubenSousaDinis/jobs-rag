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

import type { MatchResponse, SearchResultCitation } from "./response";
import type { MatchJob } from "./retrieve";
import { jobSource } from "./answer-request";

/** One cited block of a search result: the ad's own passage, or this site's facts sentence. */
export type CitedBlock = { kind: "ad"; chunkId: number; section: string; text: string } | { kind: "facts"; text: string };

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

/** One reason, gap or note line, as spans. `uncited` when no span carries a citation. */
export interface MatchLine {
  text: string;
  spans: MatchSpan[];
  uncited: boolean;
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
}

export type AnswerRead =
  | { ok: true; answer: ParsedAnswer }
  | { ok: false; reason: "model_refused"; category: string | null; declined: ParsedAnswer["declined"] }
  | { ok: false; reason: "invalid_output"; detail: "unexpected_stop" | "no_text" };

const SECTION = /^###\s*job:\s*(\S+)\s*$/;
const VERDICT = /^verdict:\s*(strong|possible|stretch|no[ _-]?fit)\b/i;
const HEADING = /^(reasons|gaps):?\s*$/i;
const BULLET = /^\s*[-*•]\s+/;

const isString = (v: unknown): v is string => typeof v === "string";
const isInt = (v: unknown): v is number => Number.isInteger(v);

/** Maps one API citation onto what was sent, or null if it doesn't match it. */
export function mapCitation(c: SearchResultCitation, jobs: readonly MatchJob[]): Omit<MatchCitation, "sameJobAsSection"> | null {
  if (c?.type !== "search_result_location" || !isInt(c.search_result_index)) return null;
  const job = jobs[c.search_result_index];
  // The index counts search_result blocks in request order (search-results docs), which is `jobs`
  // order. The source is checked too, so a mismatch is dropped, never pinned on the wrong job.
  if (!job || c.source !== jobSource(job.card.jobId)) return null;
  const sent = [job.facts, ...job.passages.map((p) => p.text)];
  const start = isInt(c.start_block_index) ? c.start_block_index : 0;
  const end = isInt(c.end_block_index) ? c.end_block_index : start + 1;
  if (start < 0 || end <= start || end > sent.length) return null;
  const blocks: CitedBlock[] = [];
  for (let i = start; i < end; i++) {
    if (i === 0) blocks.push({ kind: "facts", text: job.facts });
    else {
      const p = job.passages[i - 1]!;
      blocks.push({ kind: "ad", chunkId: p.chunkId, section: p.section, text: p.text });
    }
  }
  return {
    jobId: job.card.jobId,
    citedText: isString(c.cited_text) ? c.cited_text : blocks.map((b) => b.text).join(""),
    blocks,
    includesFacts: blocks.some((b) => b.kind === "facts"),
  };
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

function finishLine(line: readonly RawSpan[], jobId: string, stripBullet: boolean): MatchLine {
  const spans: MatchSpan[] = line.map((s) => ({ text: s.text, citations: s.citations.map((c) => ({ ...c, sameJobAsSection: c.jobId === jobId })) }));
  if (stripBullet && spans[0]) spans[0] = { ...spans[0], text: spans[0].text.replace(BULLET, "") };
  // Leading and trailing spaces of the line, not inside it: spans keep their own spacing.
  if (spans[0]) spans[0] = { ...spans[0], text: spans[0].text.trimStart() };
  const last = spans.at(-1);
  if (last) spans[spans.length - 1] = { ...last, text: last.text.trimEnd() };
  const kept = spans.filter((s) => s.text || s.citations.length);
  return { text: kept.map((s) => s.text).join(""), spans: kept, uncited: kept.every((s) => s.citations.length === 0) };
}

function assess(lines: readonly RawSpan[][], jobId: string): JobAssessment {
  let verdict: Verdict | null = null;
  let mode: "reasons" | "gaps" | null = null;
  const reasons: MatchLine[] = [];
  const gaps: MatchLine[] = [];
  const notes: MatchLine[] = [];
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
    const target = mode === "reasons" && bullet ? reasons : mode === "gaps" && bullet ? gaps : notes;
    target.push(finishLine(line, jobId, bullet));
  }
  if (verdict === null) {
    return { parsed: false, raw: lines.map(lineText).join("\n").trim() };
  }
  return { parsed: true, verdict, reasons, gaps, notes };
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
      const dup = citations.some((x) => x.jobId === mapped.jobId && x.blocks.length === mapped.blocks.length && x.blocks.every((bl, i) => bl.text === mapped.blocks[i]!.text));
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
  for (const s of sections) {
    if (s.jobId === null) continue;
    const i = index.get(s.jobId);
    if (i === undefined || assessments[i] !== null) {
      droppedSections += 1;
      continue;
    }
    assessments[i] = assess(s.lines, s.jobId);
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
    },
  };
}
