// Imported on the first line of every script that may call Claude (PR 9b). An ES module's imports
// run in order before its body, so this runs before any other module of the script is loaded.
//
// Two fences, because these scripts get the real keys file (`tsx --env-file=.env`), which also holds
// the Voyage key, and a long embedding run may be using Voyage's whole rate limit:
//   1. VOYAGE_API_KEY is removed from the environment, so no embedder can be built from it.
//   2. fetch refuses every host but api.anthropic.com and this machine (PR 10q: a local search
//      service, which holds its own Voyage key). A request anywhere else throws before it
//      leaves, and is counted, so the script can say so at the end.
// Database connections are not fetch and are not affected.

delete process.env.VOYAGE_API_KEY;

export const blockedRequests: string[] = [];

const realFetch = globalThis.fetch;
globalThis.fetch = ((input: string | URL | Request, init?: RequestInit) => {
  const href = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
  const host = new URL(href).hostname;
  if (host !== "api.anthropic.com" && host !== "127.0.0.1") {
    blockedRequests.push(host);
    return Promise.reject(new Error(`llm-guard: blocked a request to ${host}`));
  }
  return realFetch(input, init);
}) as typeof fetch;
