// MatchOutcome → the wire's outcome line (wire.ts). PR 10c.
//
// Field by field, never a spread of the outcome: a field added to MatchOutcome reaches the browser
// only when someone writes it here, and the wire's strict schema rejects anything this file did not
// mean to send. The switch is exhaustive, so a new variant does not compile until it is handled.

import type { JobCard } from "../../rag/search-schema";
import type { Refusal } from "../../limits/refusal";
import type { AnswerFailure, MatchedJob, MatchOutcome, MatchStepEvent, ProfileFailure, UsedPlace } from "./match";
import type { CvRefusal } from "./redact";
import type { WireOutcome, WireOutcomeLine, WireStepEvent } from "./wire";

/**
 * Did the attempt use one of the visitor's daily matches? One that ended with jobs did. The others say
 * so themselves: a refusal or a failure can end before the slot is taken, some failures on our side
 * give it back (match.ts header, issues #179 and #43), and so does a place that alone left no jobs (PR 10q).
 */
export function countedOf(o: MatchOutcome): boolean {
  switch (o.status) {
    case "refused":
    case "failed":
    case "no_jobs":
      return o.counted;
    case "matched":
      return true;
  }
}

type WireRefusal = Extract<WireOutcome, { status: "refused" }>["refusal"];
type WireLimiterRefusal = Exclude<WireRefusal, { reason: "cv_empty" | "cv_too_long" }>;
type WireProfileFailure = Extract<WireOutcome, { step: "profile" }>["failure"];
type WireAnswerFailure = Extract<Extract<WireOutcome, { status: "matched" }>["answer"], { ok: false }>["failure"];
type WirePlace = NonNullable<Extract<WireOutcome, { status: "matched" }>["place"]>;
type WireCallFailure = Exclude<WireAnswerFailure, { reason: "invalid_output" }>;

function limiterRefusal(r: Refusal): WireLimiterRefusal {
  switch (r.reason) {
    case "rate_limited":
      return { reason: r.reason, action: r.action, scope: r.scope, retryAt: r.retryAt.toISOString() };
    case "budget_exhausted":
      return { reason: r.reason, period: r.period, resetsAt: r.resetsAt.toISOString() };
    case "call_exceeds_budget":
      return { reason: r.reason, worstCaseUsd: r.worstCaseUsd };
    case "unavailable":
      return { reason: r.reason, cause: r.cause };
  }
}

function refusal(r: ({ ok: false } & CvRefusal) | Refusal): WireRefusal {
  if (r.reason === "cv_empty") return { reason: r.reason };
  if (r.reason === "cv_too_long") return { reason: r.reason, length: r.length, maxChars: r.maxChars };
  return limiterRefusal(r);
}

function callFailure(f: Exclude<ProfileFailure | AnswerFailure, { reason: "invalid_output" }>): WireCallFailure {
  switch (f.reason) {
    case "not_allowed":
      return { reason: f.reason, refusal: limiterRefusal(f.refusal) };
    case "timeout":
      return { reason: f.reason };
    case "model_refused":
      return { reason: f.reason, category: f.category };
    case "api_error":
      return { reason: f.reason, status: f.status };
  }
}

function profileFailure(f: ProfileFailure): WireProfileFailure {
  return f.reason === "invalid_output" ? { reason: f.reason, detail: f.detail } : callFailure(f);
}

function answerFailure(f: AnswerFailure): WireAnswerFailure {
  return f.reason === "invalid_output" ? { reason: f.reason, detail: f.detail } : callFailure(f);
}

function card(c: JobCard) {
  return {
    jobId: c.jobId,
    title: c.title,
    company: { slug: c.company.slug, name: c.company.name },
    location: c.location,
    copies: c.copies.map((k) => ({ jobId: k.jobId, location: k.location, jobUrl: k.jobUrl, publishedAt: k.publishedAt, applyUrl: k.applyUrl })),
    workplace: c.workplace,
    salary: { published: c.salary.published, minEur: c.salary.minEur, maxEur: c.salary.maxEur },
    publishedAt: c.publishedAt,
    jobUrl: c.jobUrl,
    applyUrl: c.applyUrl,
    employmentType: c.employmentType,
    function: c.function,
    seniority: c.seniority,
    department: c.department,
    countries: c.countries,
    regions: c.regions,
    chunksTotal: c.chunksTotal,
  };
}

function job(j: MatchedJob) {
  return { job: card(j.job), rank: j.rank, queryRanks: j.queryRanks, excerpts: j.excerpts, facts: j.facts, assessment: j.assessment };
}

/** Nothing at all for a request without `place`: its outcome line is the one it always was. */
function place(p: UsedPlace | undefined): { place?: WirePlace } {
  if (!p) return {};
  switch (p.from) {
    case "filters":
      return { place: { from: p.from, countries: p.countries, regions: p.regions, unplacedIncluded: p.unplacedIncluded } };
    case "choice":
    case "cv":
      return { place: { from: p.from, country: p.country, unplacedIncluded: p.unplacedIncluded } };
    case "anywhere":
    case "no_country":
      return { place: { from: p.from } };
  }
}

function outcome(o: MatchOutcome): WireOutcome {
  switch (o.status) {
    case "refused":
      return { status: o.status, refusal: refusal(o.refusal), message: o.message };
    case "failed":
      switch (o.step) {
        case "profile":
          return { status: o.status, step: o.step, failure: profileFailure(o.failure), message: o.message, removed: o.removed, spend: o.spend };
        case "search":
          return { status: o.status, step: o.step, failure: { reason: o.failure.reason }, message: o.message, removed: o.removed, ...place(o.place), spend: o.spend };
        case "internal":
          return { status: o.status, step: o.step, message: o.message };
      }
      break;
    case "no_jobs":
      return { status: o.status, message: o.message, removed: o.removed, searchMode: o.searchMode, ...place(o.place), spend: o.spend };
    case "matched":
      return {
        status: o.status,
        jobs: o.jobs.map(job),
        answer: o.answer.ok
          ? {
              ok: true,
              answeredBy: o.answer.answeredBy,
              declined: o.answer.declined,
              truncated: o.answer.truncated,
              droppedSections: o.answer.droppedSections,
              droppedCitations: o.answer.droppedCitations,
            }
          : { ok: false, failure: answerFailure(o.answer.failure), message: o.answer.message },
        removed: o.removed,
        searchMode: o.searchMode,
        searches: o.searches,
        ...place(o.place),
        spend: o.spend,
      };
  }
}

/** The response's last line, as an object (JSON.stringify drops the undefined optionals). */
export function outcomeLine(o: MatchOutcome): WireOutcomeLine {
  const limit = "limit" in o && o.limit ? { max: o.limit.max, used: o.limit.used, resetsAt: o.limit.resetsAt.toISOString() } : undefined;
  const t = "timings" in o ? o.timings : undefined;
  const timings = t ? { profileMs: t.profileMs, searchMs: t.searchMs, answerMs: t.answerMs, totalMs: t.totalMs } : undefined;
  return { type: "outcome", outcome: outcome(o), counted: countedOf(o), ...(limit ? { limit } : {}), ...(timings ? { timings } : {}) };
}

export function stepLine(e: MatchStepEvent): WireStepEvent {
  return e.ms === undefined ? { type: "step", step: e.step, state: e.state } : { type: "step", step: e.step, state: e.state, ms: e.ms };
}
