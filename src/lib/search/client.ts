// The one way the app searches. PR 5b; spec §14 ("One code path").
//
//   SEARCH_SERVICE_URL unset → search() in this process (local development, CI, a one-box deploy)
//   SEARCH_SERVICE_URL set   → POST to the search service, bearer secret, 5 s, no retry
//
// `corpus()` (PR 5e) is the home page's read, `GET /v1/corpus`, on the same terms: a `CorpusOutcome`
// in which `unavailable` is a value, the same secret, timeout, size cap and failure kinds.
//
// `residence()` (PR 5ag) is the match's second read, `POST /v1/residence`, on the same terms. A service
// older than the route answers 404, which here means "no passages": the match goes on without them.
//
// Both modes return a `SearchOutcome`, so a page can't tell which mode ran. Failures are values, as PR 8's
// refusals are (limits/refusal.ts): a caller must handle `unavailable` (the page says search is
// temporarily down) and `invalid_input` (the request itself was wrong) separately, and the compiler
// checks it does. Nothing here throws once the client is built; building it throws for a bad
// setting, at start-up.
//
// The service is trusted only as far as its answer passes `searchResultSchema`. A timeout, a network
// error, a redirect, a 401, a 5xx, an oversized or malformed body: all `unavailable`, and no error
// message or log line carries the secret.

import { connect } from "../db/client";
import { resolveDatabaseUrl } from "../db/config";
import { SearchInputError, type SearchRequestInput } from "../rag/filters";
import { search, type SearchDeps } from "../rag/search";
import { readCorpus } from "../rag/corpus";
import { readResidencePassages } from "../rag/residence-passages";
import { corpusSchema, residenceSchema, searchResultSchema, type Corpus, type ResidencePassage, type SearchResult } from "../rag/search-schema";
import { z } from "zod";
import { parseSearchServiceUrl, requireSearchServiceSecret } from "./config";
import { queryEmbedderFromEnv } from "./embedder";
import { errorKind } from "./error-kind";
import { REMOTE_TIMEOUT_MS } from "../llm/match/constants";

export { REMOTE_TIMEOUT_MS } from "../llm/match/constants";
/** A result is ~20 cards of a few KB each; a body past this is not a search result. */
export const MAX_RESPONSE_BYTES = 2 * 1024 * 1024;

export type InputIssue = { path: (string | number)[]; message: string };

/** Mirrors PR 8's `{ ok: false, reason: "unavailable", cause }` refusal. */
export type SearchUnavailable =
  | { ok: false; reason: "unavailable"; cause: "database" }
  | {
      ok: false;
      reason: "unavailable";
      cause: "search_service";
      /** For logs and the factory log; the page shows the same message for all of them. */
      detail: "timeout" | "network" | "unauthorized" | "server_error" | "unexpected_status" | "bad_response";
    };

export type SearchOutcome =
  | { ok: true; result: SearchResult }
  | { ok: false; reason: "invalid_input"; issues: InputIssue[] }
  | SearchUnavailable;

/** The home page's corpus line, or why not. There is no input, so no `invalid_input`. */
export type CorpusOutcome = { ok: true; corpus: Corpus } | SearchUnavailable;

/** At most one passage per job, in the order asked; a job with none is absent. */
export type ResidenceOutcome =
  | { ok: true; passages: ResidencePassage[] }
  | { ok: false; reason: "invalid_input"; issues: InputIssue[] }
  | SearchUnavailable;

export interface SearchClient {
  mode: "in-process" | "remote";
  search(input: SearchRequestInput): Promise<SearchOutcome>;
  /**
   * Jobs, companies, chunks and the last finished crawl, without a search. Remote: the service's
   * value, at most a minute old (its own cache). In-process: read now, uncached; the page that
   * calls it caches it.
   */
  corpus(): Promise<CorpusOutcome>;
  /**
   * For 1 to 8 jobs, the passage of each ad that says where the person must live or may work from.
   * A search service older than PR 5ag has none to give (its 404): `ok` with an empty list. A 404 that
   * isn't the service's JSON (a tunnel's page) is `unavailable`. A caller for whom the passages are
   * extra, as the match is, treats every outcome but a list with passages in it as "none".
   */
  residence(jobIds: readonly string[]): Promise<ResidenceOutcome>;
}

type Env = Readonly<Record<string, string | undefined>>;

export interface SearchClientOptions {
  /** In-process mode: the database and embedder. Default: a pool on DATABASE_URL, opened on first use. */
  deps?: () => SearchDeps;
  /** Remote mode. Tests pass a short timeout; the app uses the default. */
  fetch?: typeof fetch;
  timeoutMs?: number;
  /**
   * Called for every `unavailable` outcome, with the error and the mode, as PR 8's `callClaude`
   * does. In-process: the error search() threw (a database error, or a bug). Remote: a
   * `SearchServiceError` built here, holding the failure kind and HTTP status only: never the secret,
   * the request or the response body. Default: one console line with the error's name or code.
   */
  onError?: (error: unknown, mode: SearchClient["mode"]) => void;
}

type ServiceDetail = Extract<SearchUnavailable, { cause: "search_service" }>["detail"];

/** A failed call to the search service, as the client saw it: the kind and the status, nothing else. */
export class SearchServiceError extends Error {
  constructor(
    readonly detail: ServiceDetail,
    readonly status: number | null,
  ) {
    super(`search service: ${detail}${status === null ? "" : ` (HTTP ${status})`}`);
    this.name = "SearchServiceError";
  }
}

const defaultOnError = (error: unknown, mode: SearchClient["mode"]) => {
  const detail = error instanceof SearchServiceError ? ` ${error.detail}${error.status === null ? "" : ` ${error.status}`}` : "";
  console.error(`search unavailable (${mode}): ${errorKind(error)}${detail}`);
};

const issueSchema = z.object({ path: z.array(z.union([z.string(), z.number()])), message: z.string() });
const inputErrorSchema = z.object({ error: z.literal("invalid_request"), issues: z.array(issueSchema).max(100) });


/** Builds the client from the environment. Throws a SearchConfigError for a bad URL or secret. */
export function createSearchClient(env: Env, options: SearchClientOptions = {}): SearchClient {
  const endpoint = parseSearchServiceUrl(env);
  const onError = options.onError ?? defaultOnError;
  if (!endpoint) return inProcessClient(env, options.deps, onError);
  const secret = requireSearchServiceSecret(env);
  return remoteClient(endpoint, secret, options.fetch ?? fetch, options.timeoutMs ?? REMOTE_TIMEOUT_MS, onError);
}

type OnError = NonNullable<SearchClientOptions["onError"]>;

const invalidInput = (err: SearchInputError) => ({ ok: false as const, reason: "invalid_input" as const, issues: err.issues.map((i) => ({ path: [...i.path], message: i.message })) });

/** Calls the hook, which must never turn an outcome back into a throw. */
function report(onError: OnError, error: unknown, mode: SearchClient["mode"]): void {
  try {
    onError(error, mode);
  } catch {
    // A broken logger is not a reason to fail the search's caller.
  }
}

function inProcessClient(env: Env, depsFactory: (() => SearchDeps) | undefined, onError: OnError): SearchClient {
  let deps: SearchDeps | null = null;
  const getDeps = () =>
    (deps ??= depsFactory?.() ?? { sql: connect(resolveDatabaseUrl(env)).sql, embedder: queryEmbedderFromEnv(env) });
  return {
    mode: "in-process",
    async search(input) {
      try {
        return { ok: true, result: await search(getDeps(), input) };
      } catch (err) {
        if (err instanceof SearchInputError) return invalidInput(err);
        report(onError, err, "in-process");
        return { ok: false, reason: "unavailable", cause: "database" };
      }
    },
    async corpus() {
      try {
        return { ok: true, corpus: await readCorpus(getDeps().sql) };
      } catch (err) {
        report(onError, err, "in-process");
        return { ok: false, reason: "unavailable", cause: "database" };
      }
    },
    async residence(jobIds) {
      try {
        return { ok: true, passages: await readResidencePassages(getDeps().sql, { jobIds }) };
      } catch (err) {
        if (err instanceof SearchInputError) return invalidInput(err);
        report(onError, err, "in-process");
        return { ok: false, reason: "unavailable", cause: "database" };
      }
    },
  };
}

/** The body as text, or null past MAX_RESPONSE_BYTES. Reads under the same abort signal as the request. */
async function readCapped(res: Response): Promise<string | null> {
  if (!res.body) return "";
  const reader = res.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > MAX_RESPONSE_BYTES) {
      await reader.cancel().catch(() => {});
      return null;
    }
    chunks.push(value);
  }
  return Buffer.concat(chunks).toString("utf8");
}

/** What one request to the service gave: a status and a body, or a failed request. */
type Received = { ok: true; status: number; json: unknown } | { ok: false; unavailable: SearchUnavailable };

function remoteClient(endpoint: URL, secret: string, fetchFn: typeof fetch, timeoutMs: number, onError: OnError): SearchClient {
  const authorization = `Bearer ${secret}`;
  // A sibling of /v1/search under the same base, so a path prefix (a tunnel route) is kept.
  const corpusEndpoint = new URL("corpus", endpoint);
  const residenceEndpoint = new URL("residence", endpoint);

  const unavailable = (detail: ServiceDetail, status: number | null): SearchUnavailable => {
    report(onError, new SearchServiceError(detail, status), "remote");
    return { ok: false, reason: "unavailable", cause: "search_service", detail };
  };

  /**
   * One request, the same for every route: the timeout, no redirect, the capped body, JSON. A
   * status outside `expected` (and 401 and 5xx, which no route answers on success) is `unavailable`.
   * Never throws; each call keeps its own status, so concurrent calls share the client safely.
   */
  async function call(url: URL, init: { method: "GET" | "POST"; body?: string }, expected: readonly number[]): Promise<Received> {
    let status: number;
    let text: string | null;
    try {
      const res = await fetchFn(url, {
        method: init.method,
        headers: init.body === undefined ? { authorization, accept: "application/json" } : { authorization, "content-type": "application/json", accept: "application/json" },
        body: init.body,
        signal: AbortSignal.timeout(timeoutMs),
        // A redirect could carry the request (and, across origins, its body) somewhere else. The
        // service never redirects, so one means something between is wrong.
        redirect: "error",
        cache: "no-store",
      });
      status = res.status;
      text = await readCapped(res);
    } catch (err) {
      // Only the error's name is looked at, never its message or cause.
      const name = (err as { name?: unknown } | null)?.name;
      return { ok: false, unavailable: unavailable(name === "TimeoutError" || name === "AbortError" ? "timeout" : "network", null) };
    }
    if (status === 401) return { ok: false, unavailable: unavailable("unauthorized", status) };
    if (status >= 500) return { ok: false, unavailable: unavailable("server_error", status) };
    if (!expected.includes(status)) return { ok: false, unavailable: unavailable("unexpected_status", status) };
    if (text === null) return { ok: false, unavailable: unavailable("bad_response", status) };
    try {
      return { ok: true, status, json: JSON.parse(text) };
    } catch {
      return { ok: false, unavailable: unavailable("bad_response", status) };
    }
  }

  function inputError(res: { status: number; json: unknown }) {
    const parsed = inputErrorSchema.safeParse(res.json);
    return parsed.success ? { ok: false as const, reason: "invalid_input" as const, issues: parsed.data.issues } : unavailable("bad_response", res.status);
  }

  return {
    mode: "remote",
    async search(input) {
      const res = await call(endpoint, { method: "POST", body: JSON.stringify(input) }, [200, 400]);
      if (!res.ok) return res.unavailable;
      if (res.status === 400) return inputError(res);
      const parsed = searchResultSchema.safeParse(res.json);
      return parsed.success ? { ok: true, result: parsed.data } : unavailable("bad_response", res.status);
    },
    async corpus() {
      const res = await call(corpusEndpoint, { method: "GET" }, [200]);
      if (!res.ok) return res.unavailable;
      const parsed = corpusSchema.safeParse(res.json);
      return parsed.success ? { ok: true, corpus: parsed.data } : unavailable("bad_response", res.status);
    },
    async residence(jobIds) {
      const res = await call(residenceEndpoint, { method: "POST", body: JSON.stringify({ jobIds }) }, [200, 400, 404]);
      if (!res.ok) return res.unavailable;
      if (res.status === 404) return { ok: true, passages: [] };
      if (res.status === 400) return inputError(res);
      const parsed = residenceSchema.safeParse(res.json);
      return parsed.success ? { ok: true, passages: parsed.data.passages } : unavailable("bad_response", res.status);
    },
  };
}
