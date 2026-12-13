// The home page's corpus numbers, cached for five minutes (handoff 0, item 2, M1). PR 7.
//
// The cache is this server instance's memory: one read per instance per five minutes is all the
// home page costs the search service. A failure is cached for a minute, so a service that is down
// does not add its 5 s timeout to every home page load; the page then shows the heading without a
// number and no corpus line.

import "server-only";
import type { Corpus } from "../../rag/search-schema";
import type { SearchClient } from "../../search/client";
import { sharedSearchClient } from "./client";

export const CORPUS_TTL_MS = 5 * 60_000;
export const CORPUS_FAILURE_TTL_MS = 60_000;

type Env = Readonly<Record<string, string | undefined>>;

let cached: { corpus: Corpus | null; until: number } | null = null;

export async function homeCorpus(env: Env, now = Date.now(), client?: () => SearchClient): Promise<Corpus | null> {
  if (cached && cached.until > now) return cached.corpus;
  let corpus: Corpus | null = null;
  try {
    const outcome = await (client ?? (() => sharedSearchClient(env)))().corpus();
    corpus = outcome.ok ? outcome.corpus : null;
  } catch (error) {
    console.error("corpus:", error instanceof Error ? error.message : typeof error);
  }
  cached = { corpus, until: now + (corpus ? CORPUS_TTL_MS : CORPUS_FAILURE_TTL_MS) };
  return corpus;
}

/** Tests only. */
export function resetCorpusCache(): void {
  cached = null;
}
