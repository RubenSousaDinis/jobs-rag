// The query embedder for a search that answers people: Voyage when a key is set, else none (and
// search() runs text-only, saying so). PR 5b.
//
// Unlike the batch embedder (PR 4), it never retries and gives Voyage 2 s: the search service
// answers within 4 s, and Voyage's retry schedule (up to 60 s on a 429) would turn a slow Voyage into
// a failed search instead of a text-only one. A failure here is a degraded search, not an error.

import { QUERY_EMBED_TIMEOUT_MS, voyageQueryEmbedder, type QueryEmbedder } from "../rag/query-cache";

export { QUERY_EMBED_TIMEOUT_MS };

type Env = Readonly<Record<string, string | undefined>>;

export function queryEmbedderFromEnv(env: Env, baseFetch: typeof fetch = fetch): QueryEmbedder | null {
  const apiKey = env.VOYAGE_API_KEY?.trim();
  if (!apiKey) return null;
  // Combined, not replaced (PR 5s): the caller's signal (the embed step's deadline, the request gone)
  // must still reach the request, and the fetch keeps its own limit for callers that pass none.
  const timedFetch: typeof fetch = (input, init) => {
    const timeout = AbortSignal.timeout(QUERY_EMBED_TIMEOUT_MS);
    return baseFetch(input, { ...init, signal: init?.signal ? AbortSignal.any([init.signal, timeout]) : timeout });
  };
  return voyageQueryEmbedder({ apiKey, fetch: timedFetch, retryDelays: [] });
}
