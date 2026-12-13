// One search client per server instance, shared by the home page and the results page. PR 7.
// In-process mode opens a database pool on first use; building one per request would open a pool
// per request.

import "server-only";
import { createSearchClient, type SearchClient } from "../../search/client";

let shared: SearchClient | null = null;

/** Throws a SearchConfigError for a bad SEARCH_SERVICE_URL or secret (a deployment mistake). */
export function sharedSearchClient(env: Readonly<Record<string, string | undefined>>): SearchClient {
  return (shared ??= createSearchClient(env));
}
