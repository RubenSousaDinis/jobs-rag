// The search's constants the page prints (handoff 5.7, "Also not in the result, by design"). PR 7.
//
// Read from the same files the search runs, so the page and the search agree as long as both are
// deployed from one commit. This file reaches the search's server code, so only server components
// may import it: a client component importing it fails the build (`server-only`).

import "server-only";

export { MATCHED_CHUNKS_MAX, MAX_DF, SEARCH_DEPTH } from "../rag/search";
export { RRF_K } from "../rag/fuse";
export { STALE_AFTER_DAYS, STALE_FACTOR } from "../rag/group";
export { QUERY_EMBED_TIMEOUT_MS } from "../search/embedder";
export { EMBEDDING_DIMENSIONS, EMBEDDING_MODEL } from "../embedding-config";
