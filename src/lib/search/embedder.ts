// The query embedder for a search that answers people: Voyage when a key is set, else none (and
// search() runs text-only, saying so). PR 5b.
//
// Unlike the batch embedder (PR 4), it never retries and gives Voyage 2 s: the search service
// answers within 4 s, and Voyage's retry schedule (up to 60 s on a 429) would turn a slow Voyage into
// a failed search instead of a text-only one. A failure here is a degraded search, not an error.

import { voyageQueryEmbedder, type QueryEmbedder } from "../rag/query-cache";

export const QUERY_EMBED_TIMEOUT_MS = 2_000;

type Env = Readonly<Record<string, string | undefined>>;

export function queryEmbedderFromEnv(env: Env, baseFetch: typeof fetch = fetch): QueryEmbedder | null {
  const apiKey = env.VOYAGE_API_KEY?.trim();
  if (!apiKey) return null;
  const timedFetch: typeof fetch = (input, init) => baseFetch(input, { ...init, signal: AbortSignal.timeout(QUERY_EMBED_TIMEOUT_MS) });
  return voyageQueryEmbedder({ apiKey, fetch: timedFetch, retryDelays: [] });
}
