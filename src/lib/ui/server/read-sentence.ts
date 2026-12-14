// Reading the visitor's sentence into filters, for the results page, on the server only. PR 9c;
// design 10 handoff, sections 4 and 5.2. The model step is PR 9a's `parseQuery`.
//
//   address ─ f present? ─ q empty or too long? ─ a model client? ─ parseQuery ─ the search
//               │ yes: no reading     │ yes: no reading   │ no: no reading     (cache, then the
//               ▼ (filters by hand)   ▼ (PR 7's invalid)  ▼ (PR 7 exactly)     parse limit, then
//                                                                              the model)
//
// It runs before the search, in the same server render, so the first response holds the results
// with the filters the model read, with or without JavaScript. What streaming or a client
// navigation shows meanwhile is the loading words of handoff 3.7 (search-state.tsx).
//
// Order of the limits (CTO, PR 9c brief, decision 6): parseQuery reads the cache first (a cached
// sentence is never refused), then asks the parse limit (`checkLimit("parse")`), then reserves in
// the ledger, then calls the model. The search limit is asked afterwards by runSearch, as in PR 7.
// Nothing here runs a query or a call ahead of those limiters.

import "server-only";
import { parseClientFromEnv, type ParseClient } from "../../llm/parse/client-from-env";
import { parseQuery, type ParseDeps, type ParseLimit, type ParseQueryResult } from "../../llm/parse/parse-query";
import { MAX_QUERY_CHARS } from "../../rag/filters";
import type { Address, AddressFilters } from "../address";
import { appSql, checkLimit } from "./search-limit";
import { testParse, testStatesOn, type TestState } from "./test-states";

/** A sentence read for this render, and how long the page waited for it (null: not measured). */
export interface ReadRun {
  result: ParseQueryResult;
  ms: number | null;
}

type Env = Readonly<Record<string, string | undefined>>;

export interface ReadDeps {
  env: Env;
  ip: string | null;
  now: Date;
  testState: TestState | null;
  /** Tests only: the client (default: parseClientFromEnv) and the rest of parseQuery's needs. */
  client?: () => ParseClient | null;
  parseDeps?: (client: ParseClient) => ParseDeps;
  limit?: ParseLimit;
  /** Tests only: a stopwatch. */
  clock?: () => number;
}

/**
 * Whether this server reads sentences at all: a model client, or the test-states flag. The page and
 * its client components follow PR 9's address rule only when it does; otherwise PR 7's, unchanged.
 */
export function readsSentences(env: Env, client: () => ParseClient | null = () => parseClientFromEnv(env)): boolean {
  return client() !== null || testStatesOn(env);
}

/** The reading for this address, or null when no sentence is read (see the diagram above). */
export async function readSentence(address: Address, filtersByHand: boolean, deps: ReadDeps): Promise<ReadRun | null> {
  if (filtersByHand) return null;
  if (address.q === "" || address.q.length > MAX_QUERY_CHARS) return null;
  const state = deps.testState;
  // A forced search outcome sends no search, so nothing would use the reading.
  if (state?.outcome) return null;
  if (state?.parse) return testParse(state.parse, address.q, deps.now);

  const client = (deps.client ?? (() => parseClientFromEnv(deps.env)))();
  if (client === null) return null;

  const clock = deps.clock ?? (() => performance.now());
  const limit: ParseLimit = deps.limit ?? (() => checkLimit({ env: deps.env }, "parse", deps.ip));
  const parseDeps = (deps.parseDeps ?? ((c) => ({ sql: appSql(deps.env), client: c, clock: { now: () => Date.now() } })))(client);
  const start = clock();
  try {
    const result = await parseQuery(parseDeps, address.q, { limit });
    return { result, ms: clock() - start };
  } catch (error) {
    // parseQuery throws only for a programming error; the search still runs, as PR 7's would.
    console.error("query parse:", error instanceof Error ? error.name : typeof error);
    return null;
  }
}

/**
 * The words the search runs on after a reading: the visitor's whole sentence, as in PR 7 (design 10
 * handoff 5.2, P5: the search request has no field for `semanticQuery` or `keywords`).
 *
 * Measured in PR 9b (scripts/parse-measure.ts search-string; fixture gold set, text mode, real
 * readings): sentence 96.5% recall@10, MRR 0.763; semantic_query 98.2%, MRR 0.763; semantic_query +
 * keywords the same as semantic_query. The whole difference is one right answer moving from rank 11
 * to rank 10, and the fixture's queries hold almost no filter words to remove, so this does not
 * settle it, and the sentence stays. Measure again with vectors (PR 4c) and real queries (PR 6b).
 */
export function searchQueryFor(sentence: string, reading: ReadRun | null): string {
  void reading;
  return sentence;
}

/** The filters the search runs with: the reading's when it succeeded, else the address's. */
export function searchFiltersFor(address: Address, reading: ReadRun | null): AddressFilters {
  return reading?.result.ok ? reading.result.filters : address.filters;
}
