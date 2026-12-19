// One search for the results page, on the server only. PR 7.
//
//   address → (empty or too long: invalid, nothing sent) → the search limit → the search client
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
import { asDegraded, asLegacy, testRefusal, type TestState } from "./test-states";

export type SearchRun =
  | { kind: "invalid"; reason: InvalidCase }
  | { kind: "unavailable" }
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
  if (state?.paused) refusal = testRefusal(state.paused, deps.now);
  else if (!state?.degraded) refusal = await (deps.limit ?? ((ip) => checkSearchLimit({ env: deps.env }, ip)))(deps.ip);

  let client: SearchClient;
  try {
    client = (deps.client ?? (() => sharedSearchClient(deps.env)))();
  } catch (error) {
    // A bad SEARCH_SERVICE_URL or secret is a deployment mistake; the visitor sees "unavailable".
    console.error("search client:", error instanceof Error ? error.message : typeof error);
    return { kind: "unavailable" };
  }

  const words = refusal !== null || state?.degraded != null;
  const outcome: SearchOutcome = await client.search({ query: address.q, mode: words ? "text" : "hybrid", filters: requestFilters(address.filters) });
  if (!outcome.ok) return outcome.reason === "invalid_input" ? { kind: "invalid", reason: "rejected" } : { kind: "unavailable" };

  let result = outcome.result;
  if (state?.degraded) result = asDegraded(result, state.degraded);
  if (state?.legacy) result = asLegacy(result);
  return { kind: "result", result, refusal };
}
