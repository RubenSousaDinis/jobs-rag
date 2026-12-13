// `pnpm measure:hop [--mode text|hybrid] [--count 20]`: what a search through the search service
// costs from where this runs. PR 1b; spec §14 ("to measure: the hop").
//
//   SEARCH_SERVICE_URL=<service base URL> SEARCH_SERVICE_SECRET=<secret> pnpm measure:hop
//
// Times `count` searches through the app's own remote client (src/lib/search/client.ts: the same
// headers, timeout and validation as a page), then `count` corpus reads. The service answers a
// corpus read from a value it caches, so its time is close to the hop alone (network, tunnel, auth);
// the difference to a search is the search itself.
//
// Text mode by default: a hybrid search embeds its query and spends Voyage tokens (a handful each).
// Prints numbers and failure kinds only, never the URL or the secret.

import { createSearchClient, SearchServiceError } from "../src/lib/search/client";
import { failureLine, hopMode, positiveNumber, summaryLine } from "./measure-format";

// Generic queries the fixture corpus and the real one both answer; nothing about a visitor.
const QUERIES = ["data engineer", "backend developer remote", "product designer", "machine learning", "site reliability"];

async function main(): Promise<void> {
  const args = process.argv.slice(2);
  const mode = hopMode(args);
  const count = Math.floor(positiveNumber(args, "--count", 20));
  if (!process.env.SEARCH_SERVICE_URL?.trim()) throw new Error("SEARCH_SERVICE_URL is not set: this measures the remote service only");

  let lastKind = "unknown";
  const client = createSearchClient(process.env, {
    onError: (error) => {
      lastKind = error instanceof SearchServiceError ? error.detail : "other";
    },
  });

  const searchMs: number[] = [];
  const searchFailures: string[] = [];
  for (let i = 0; i < count; i++) {
    const started = performance.now();
    const outcome = await client.search({ query: QUERIES[i % QUERIES.length]!, mode });
    const ms = performance.now() - started;
    if (outcome.ok) searchMs.push(ms);
    else searchFailures.push(outcome.reason === "unavailable" ? lastKind : outcome.reason);
  }

  const corpusMs: number[] = [];
  const corpusFailures: string[] = [];
  for (let i = 0; i < count; i++) {
    const started = performance.now();
    const outcome = await client.corpus();
    const ms = performance.now() - started;
    if (outcome.ok) corpusMs.push(ms);
    else corpusFailures.push(lastKind);
  }

  console.log(`searches (${mode}, ${count}): ${summaryLine(searchMs)}; ${failureLine(searchFailures)}`);
  console.log(`corpus reads (${count}, served from the service's cache: about the hop alone): ${summaryLine(corpusMs)}; ${failureLine(corpusFailures)}`);
}

main().catch((error: unknown) => {
  // A config error names the variable, never its value (search/config.ts).
  console.error(error instanceof Error ? error.message : "failed");
  process.exit(1);
});
