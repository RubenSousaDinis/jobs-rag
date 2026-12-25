// One search for the results page, on the server only. PR 7.
//
//   address → (empty or too long: invalid, nothing sent) → the search limit → the search client
//
// PR 7j: a search the service didn't answer may be tried once more, by the page (search-state.tsx).
// The first one paid a slot of the search limit; the retry finds the row it left and pays none.
//
// The service secret, the database URL and the limiter stay here: nothing in this file, or in what
// it imports, reaches the browser bundle (`server-only` makes the build fail if a client component
// imports it).

import "server-only";
import type { Refusal } from "../../limits/refusal";
import { MAX_QUERY_CHARS } from "../../rag/filters";
import type { SearchResult } from "../../rag/search-schema";
import type { SearchClient, SearchOutcome } from "../../search/client";
import { requestFilters, type Address } from "../address";
import type { InvalidCase } from "../copy";
import { sharedSearchClient } from "./client";
import { checkSearchLimit } from "./search-limit";
import { searchRetry, worthRetrying, type SearchRetry } from "./search-retry";
import { asDegraded, asLegacy, testRefusal, type TestState } from "./test-states";

export type SearchRun =
  | { kind: "invalid"; reason: InvalidCase }
  /** `retry`: the page may ask once more by itself; an id, so it can tell this offer from another. */
  | { kind: "unavailable"; retry?: string }
  | { kind: "result"; result: SearchResult; refusal: Refusal | null };

type Env = Readonly<Record<string, string | undefined>>;

export interface RunDeps {
  env: Env;
  ip: string | null;
  now: Date;
  /** The test-states flag, already read (test-states.ts); null in normal use. */
  testState: TestState | null;
  client?: () => SearchClient;
  limit?: (ip: string | null) => Promise<Refusal | null>;
  retry?: SearchRetry;
  /**
   * The sentence was not read (a limit, the budget, a failed call). Only a good reading is cached,
   * so a retry would ask the model again: such a search is never offered one.
   */
  readingFailed?: boolean;
}

// The sort is not the search's: the page reorders the cards after (PR 7f).
export async function runSearch(address: Pick<Address, "q" | "filters">, deps: RunDeps): Promise<SearchRun> {
  if (address.q === "") return { kind: "invalid", reason: "empty" };
  if (address.q.length > MAX_QUERY_CHARS) return { kind: "invalid", reason: "too_long" };

  const state = deps.testState;
  if (state?.outcome === "unavailable") return { kind: "unavailable" };
  if (state?.outcome === "invalid") return { kind: "invalid", reason: "rejected" };

  // The limiter is asked only when the search would embed: a forced state skips it.
  let refusal: Refusal | null = null;
  const retry = deps.retry ?? searchRetry(deps.env);
  const same = [address.q, address.filters];
  let retrying = false;
  let paid = false;
  if (state?.paused) refusal = testRefusal(state.paused, deps.now);
  else if (!state?.degraded) {
    const taken = await retry.take(deps.ip, same);
    retrying = taken === true;
    // The database that keeps the retries keeps the limit: if it didn't answer, asking it again
    // would only add a second wait.
    if (taken === null) refusal = { ok: false, reason: "unavailable", cause: "database" };
    else if (!retrying) {
      refusal = await (deps.limit ?? ((ip) => checkSearchLimit({ env: deps.env }, ip)))(deps.ip);
      paid = refusal === null;
    }
  }

  let client: SearchClient;
  try {
    client = (deps.client ?? (() => sharedSearchClient(deps.env)))();
  } catch (error) {
    // A bad SEARCH_SERVICE_URL or secret is a deployment mistake; the visitor sees "unavailable".
    console.error("search client:", error instanceof Error ? error.message : typeof error);
    return { kind: "unavailable" };
  }

  const words = refusal !== null || state?.degraded != null;
  const start = performance.now();
  const outcome: SearchOutcome = await client.search({ query: address.q, mode: words ? "text" : "hybrid", filters: requestFilters(address.filters) });
  // One line per retry, for counting in the logs how often it saves a search. No query, no address.
  if (retrying) console.log(`search retry: ${outcome.ok ? "saved" : "failed again"} ${Math.round(performance.now() - start)} ms`);
  if (!outcome.ok) {
    if (outcome.reason === "invalid_input") return { kind: "invalid", reason: "rejected" };
    const id = paid && !deps.readingFailed && worthRetrying(outcome) ? await retry.grant(deps.ip, same) : null;
    return id === null ? { kind: "unavailable" } : { kind: "unavailable", retry: id };
  }

  let result = outcome.result;
  if (state?.degraded) result = asDegraded(result, state.degraded);
  if (state?.legacy) result = asLegacy(result);
  return { kind: "result", result, refusal };
}
