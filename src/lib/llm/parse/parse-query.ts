// Query → filters, end to end: normalise, cache, call Claude through the budget, validate, map, and
// fall back on every failure. PR 9a, lesson 10. Spec §8.
//
// Search never fails because of this step. Every path returns a result: either filters the search's
// own validation accepts, or no filters, the visitor's query as the semantic query, and one line the
// page can show. Nothing here throws for a reason outside a programming error.
//
// The cache is `query_cache.parsed` in the **app database** (spec §14): this step runs on Vercel,
// which reaches the app database and not the corpus database. A parse row has its own key space
// (`parseCacheKey`), separate from the embedding rows the search service writes, so the two never
// collide even where both databases are one (local, CI, a one-box deploy).

import { createHash } from "node:crypto";
import type { Refusal } from "../../limits/refusal";
import { describeRefusal, searchParsePaused } from "../../limits/messages";
import { MAX_QUERY_CHARS, type Filters } from "../../rag/filters";
import { normaliseQuery, queryHash } from "../../rag/query-cache";
import { callClaude, type BudgetDeps } from "../budget";
import { mapToFilters, readParseResponse, type InvalidOutputDetail } from "./map";
import { PARSE_SYSTEM_PROMPT } from "./prompt";
import { buildParseRequest, PARSE_MODEL, type ParseRequest, type ParseResponse } from "./request";
import { dropUnknownEnums, PARSE_JSON_SCHEMA, parseOutputSchema, type ParseOutput } from "./schema";

/** Spec §8. Counted from the start of the step, so the ledger's reservation is inside it too. */
export const PARSE_TIMEOUT_MS = 2_500;

/**
 * Changes whenever the prompt or the schema does, so a tuned prompt (PR 9b) never serves answers
 * cached under the old one. Part of the cache key, next to the model.
 */
export const PARSE_PROMPT_VERSION = createHash("sha256")
  .update(PARSE_SYSTEM_PROMPT)
  .update("\0")
  .update(JSON.stringify(PARSE_JSON_SCHEMA))
  .digest("hex")
  .slice(0, 12);

/** The cache key: the query cache's own normalisation and hash, in a key space of its own. */
export function parseCacheKey(query: string, model: string = PARSE_MODEL, promptVersion: string = PARSE_PROMPT_VERSION): string {
  return queryHash(query, `parse:${model}:${promptVersion}`);
}

export type ParseFailure =
  /** Empty after normalising, or longer than a search accepts. No call is made. */
  | { reason: "invalid_query" }
  /** The rate limit or the budget said no, or the ledger is unreachable (callClaude's refusals). */
  | { reason: "not_allowed"; refusal: Refusal }
  /** No answer within PARSE_TIMEOUT_MS; the request was aborted. */
  | { reason: "timeout" }
  /** stop_reason "refusal". Haiku 5.5 has no server-side fallback. */
  | { reason: "model_refused"; category: string | null }
  | { reason: "invalid_output"; detail: InvalidOutputDetail }
  /** The API answered with an HTTP error (status), or the connection failed (null). */
  | { reason: "api_error"; status: number | null };

interface ParseFields {
  /** The visitor's query, normalised. */
  query: string;
  semanticQuery: string;
  keywords: string[];
  notFilterable: string[];
  filters: Filters;
  /** Every value dropped on the way, as `field: value (why)`. Shown in the "under the hood" panel. */
  dropped: string[];
}

export type ParseQueryResult =
  | (ParseFields & {
      ok: true;
      source: "cache" | "model";
      model: string;
      /** The llm_usage row and its cost; null on a cache hit, which costs nothing. */
      call: { usageId: number; costUsd: string } | null;
      /** In the cache now, so the same sentence can be read again without a call. */
      cached: boolean;
    })
  | (ParseFields & { ok: false; failure: ParseFailure; message: string });

/** What the page says about a failure (design 10 handoff 6.2): the reason line, and its kind. */
export interface ParseFailureWords {
  /** A limit or a budget: comes back at a known time. Anything else is "unavailable". */
  paused: boolean;
  /** The notice's reason line. Also the result's `message`, so each string has one source. */
  why: string;
  /** Whether reading the sentence again can change the answer. */
  retry: boolean;
}

/** The words for a failure. A reason this code does not know (a newer module) is "unavailable". */
export function parseFailureWords(failure: ParseFailure | { reason: string }): ParseFailureWords {
  const f = failure as ParseFailure;
  switch (f.reason) {
    case "timeout":
      return { paused: false, why: `The model took longer than ${PARSE_TIMEOUT_MS / 1000} seconds to read the sentence.`, retry: true };
    case "model_refused":
      return { paused: false, why: "The model declined to read this sentence.", retry: false };
    case "invalid_output":
      return { paused: false, why: "The model’s answer could not be used.", retry: true };
    case "api_error":
      return { paused: false, why: "The model’s API answered with an error.", retry: true };
    case "not_allowed": {
      const paused = searchParsePaused(f.refusal);
      return { paused, why: describeRefusal("search_parse", f.refusal).message, retry: !paused };
    }
    default:
      return { paused: false, why: "The sentence could not be read.", retry: true };
  }
}

/**
 * Asked after a cache miss and before the model is called: the parse's own rate limit (spec §11,
 * 30 an hour per address, 1,500 a day in all). A sentence in the cache never reaches it, so a
 * visitor past the limit still gets filters for a sentence someone has searched before. Returns the
 * visitor's IP hash for the llm_usage row, or the refusal. Must not throw (the page's limiter turns
 * every error into `unavailable`).
 */
export type ParseLimit = () => Promise<{ ok: true; ipHash: string | null } | Refusal>;

export interface ParseQueryOptions {
  /** The visitor's daily-rotating IP hash, stored on the llm_usage row. `limit`'s hash wins. */
  ipHash?: string | null;
  /** The parse's rate limit. Without it no limit is asked (9a's tests and any script). */
  limit?: ParseLimit;
  /** Read nothing from the cache and write nothing to it (spec §11: CV-derived queries). */
  noCache?: boolean;
  /** Tests only. */
  timeoutMs?: number;
}

export type ParseDeps = BudgetDeps<ParseRequest, ParseResponse>;

const EMPTY_FILTERS: Filters = {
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

/** The typed fallback every failure returns. Exported for the page's test states (PR 9c). */
export function parseFallback(query: string, failure: ParseFailure): ParseQueryResult {
  return {
    ok: false,
    failure,
    message: parseFailureWords(failure).why,
    query,
    semanticQuery: query,
    keywords: [],
    notFilterable: [],
    filters: { ...EMPTY_FILTERS },
    dropped: [],
  };
}

function success(query: string, output: ParseOutput, dropped: string[]): ParseFields {
  const mapped = mapToFilters(output, query);
  return {
    query,
    semanticQuery: output.semantic_query,
    keywords: output.keywords,
    notFilterable: output.not_filterable,
    filters: mapped.filters,
    dropped: [...dropped, ...mapped.dropped],
  };
}

/** What a cache row holds: the validated answer and what validation dropped from it. */
interface CachedParse {
  output: ParseOutput;
  dropped: string[];
}

async function readCache(deps: ParseDeps, key: string): Promise<CachedParse | null> {
  const [row] = await deps.sql<{ parsed: unknown }[]>`select parsed from query_cache where hash = ${key} and parsed is not null`;
  if (!row) return null;
  const stored = row.parsed as { output?: unknown; dropped?: unknown };
  // Validated again on the way out: the closed lists may have changed since the row was written.
  const parsed = parseOutputSchema.safeParse(stored.output);
  if (!parsed.success) return null;
  const again = dropUnknownEnums(parsed.data);
  const before = Array.isArray(stored.dropped) ? stored.dropped.filter((d): d is string => typeof d === "string") : [];
  return { output: again.output, dropped: [...before, ...again.dropped] };
}

async function writeCache(deps: ParseDeps, key: string, query: string, value: CachedParse): Promise<void> {
  // Two requests with the same new query both miss and both pay; the second write changes nothing.
  await deps.sql`
    insert into query_cache (hash, model, text, parsed)
    values (${key}, ${PARSE_MODEL}, ${query}, ${JSON.stringify(value)}::jsonb)
    on conflict (hash) do update set parsed = excluded.parsed where query_cache.parsed is null`;
}

// C0 and C1 control characters, as parseSearchRequest replaces them (filters.ts).
const CONTROL_CHARS = /\p{Cc}/gu;

function statusOf(error: unknown): number | null {
  const status = typeof error === "object" && error !== null ? (error as { status?: unknown }).status : undefined;
  return typeof status === "number" ? status : null;
}

/** Turns a free-text job query into search filters. Never throws for a runtime failure. */
export async function parseQuery(deps: ParseDeps, rawQuery: string, opts: ParseQueryOptions = {}): Promise<ParseQueryResult> {
  const query = normaliseQuery(rawQuery.replace(CONTROL_CHARS, " "));
  if (!query || query.length > MAX_QUERY_CHARS) return parseFallback(query, { reason: "invalid_query" });
  const report = deps.onError ?? ((e: unknown) => console.error("query parse:", e));
  const key = parseCacheKey(query);

  if (!opts.noCache) {
    try {
      const hit = await readCache(deps, key);
      if (hit) return { ok: true, source: "cache", model: PARSE_MODEL, call: null, cached: true, ...success(query, hit.output, hit.dropped) };
    } catch (error) {
      // A broken cache read is not a reason to skip the parse; the ledger decides whether to call.
      report(error);
    }
  }

  let ipHash = opts.ipHash ?? null;
  if (opts.limit) {
    // Before the timer: the limiter has its own time limit (LIMIT_TIMEOUT_MS on the page), and a
    // slow counter must not eat the model's 2.5 seconds.
    const slot = await opts.limit();
    if (!slot.ok) return parseFallback(query, { reason: "not_allowed", refusal: slot });
    ipHash = slot.ipHash ?? ipHash;
  }

  const controller = new AbortController();
  let timedOut = false;
  const timer = setTimeout(() => {
    timedOut = true;
    controller.abort(new DOMException(`query parse took over ${opts.timeoutMs ?? PARSE_TIMEOUT_MS} ms`, "TimeoutError"));
  }, opts.timeoutMs ?? PARSE_TIMEOUT_MS);

  let result: Awaited<ReturnType<typeof callClaude<ParseRequest, ParseResponse>>>;
  try {
    result = await callClaude(deps, { kind: "query_parse", params: buildParseRequest(query), ipHash, signal: controller.signal });
  } catch (error) {
    // callClaude has already settled the ledger row (budget.ts) before rethrowing.
    return parseFallback(query, timedOut ? { reason: "timeout" } : { reason: "api_error", status: statusOf(error) });
  } finally {
    clearTimeout(timer);
  }
  if (!result.ok) return parseFallback(query, { reason: "not_allowed", refusal: result });

  const read = readParseResponse(result.value);
  if (!read.ok) {
    return parseFallback(query, read.reason === "model_refused" ? { reason: "model_refused", category: read.category } : { reason: "invalid_output", detail: read.detail });
  }

  let fields: ParseFields;
  try {
    fields = success(query, read.output, read.dropped);
  } catch (error) {
    report(error);
    return parseFallback(query, { reason: "invalid_output", detail: "filters" });
  }

  // Only a valid parse is cached: every failure above returned before this line.
  let cached = false;
  if (!opts.noCache) {
    try {
      await writeCache(deps, key, query, { output: read.output, dropped: read.dropped });
      cached = true;
    } catch (error) {
      report(error);
    }
  }
  return { ok: true, source: "model", model: result.value.model, call: { usageId: result.usageId, costUsd: result.costUsd }, cached, ...fields };
}
