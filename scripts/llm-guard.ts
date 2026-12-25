// Imported on the first line of every script that may call Claude (PR 9b). An ES module's imports
// run in order before its body, so this runs before any other module of the script is loaded.
//
// Two fences, because these scripts get the real keys file (`tsx --env-file=.env`), which also holds
// the Voyage key, and a long embedding run may be using Voyage's whole rate limit:
//   1. VOYAGE_API_KEY is removed from the environment, so no embedder can be built from it.
//   2. fetch refuses every host but api.anthropic.com. A request anywhere else throws before it
//      leaves, and is counted, so the script can say so at the end.
//
// One opening, and a script has to ask for it (`allowSearchService`, PR 10q): the origin of a search
// service on this machine, which holds its own Voyage key.
// Database connections are not fetch and are not affected.

delete process.env.VOYAGE_API_KEY;

export const blockedRequests: string[] = [];

let searchOrigin: string | null = null;

/**
 * Lets this process reach one more origin, exactly (scheme, host and port): the local search service.
 * Throws for a missing or malformed URL, and for one on another machine.
 */
export function allowSearchService(url: string | undefined): void {
  const u = new URL(url ?? "");
  if (u.hostname !== "127.0.0.1" && u.hostname !== "localhost") throw new Error("llm-guard: the search service must be on this machine");
  searchOrigin = u.origin;
}

const realFetch = globalThis.fetch;
globalThis.fetch = ((input: string | URL | Request, init?: RequestInit) => {
  const href = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
  const { hostname: host, origin } = new URL(href);
  if (host !== "api.anthropic.com" && origin !== searchOrigin) {
    blockedRequests.push(host);
    return Promise.reject(new Error(`llm-guard: blocked a request to ${host}`));
  }
  return realFetch(input, init);
}) as typeof fetch;
