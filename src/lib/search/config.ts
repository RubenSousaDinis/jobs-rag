// The search service's two settings shared by both ends: the bearer secret and the service URL.
// PR 5b; spec §14 ("Decided (2026-12-12)").
//
// Read once at start-up, and a bad value stops the process there, never per request: a service
// that starts without a secret would be an open endpoint, and an app pointed at a plain-http URL
// would send the secret in clear text through the internet.

import { MIN_SECRET_LENGTH } from "../limits/ip-hash";

export const SEARCH_SERVICE_SECRET_ENV = "SEARCH_SERVICE_SECRET";
export const SEARCH_SERVICE_URL_ENV = "SEARCH_SERVICE_URL";
export { MIN_SECRET_LENGTH };

type Env = Readonly<Record<string, string | undefined>>;

/** Thrown at start-up for a missing or unsafe setting. The message names the variable, never its value. */
export class SearchConfigError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "SearchConfigError";
  }
}

/**
 * The bearer secret, trimmed. Same rule as `IP_HASH_SECRET` (PR 8): 32 characters at least
 * (`openssl rand -hex 32` prints 64); anything shorter is a typo or a placeholder.
 */
export function requireSearchServiceSecret(env: Env): string {
  const value = env[SEARCH_SERVICE_SECRET_ENV]?.trim();
  if (!value) throw new SearchConfigError(`${SEARCH_SERVICE_SECRET_ENV} is not set`);
  if (value.length < MIN_SECRET_LENGTH) {
    throw new SearchConfigError(`${SEARCH_SERVICE_SECRET_ENV} is shorter than ${MIN_SECRET_LENGTH} characters`);
  }
  return value;
}

export const SERVICE_HEALTH_SECRET_ENV = "SERVICE_HEALTH_SECRET";

/**
 * The health secret (PR 11b), or null when unset: then health never serves its details. It opens
 * only the crawl's status on `/v1/health`, for the alarm in CI, so it must not be the search
 * secret: CI never holds the secret that opens search. Same length rule as the others.
 */
export function optionalHealthSecret(env: Env, searchSecret: string): string | null {
  const value = env[SERVICE_HEALTH_SECRET_ENV]?.trim();
  if (!value) return null;
  if (value.length < MIN_SECRET_LENGTH) {
    throw new SearchConfigError(`${SERVICE_HEALTH_SECRET_ENV} is shorter than ${MIN_SECRET_LENGTH} characters`);
  }
  if (value === searchSecret) {
    throw new SearchConfigError(`${SERVICE_HEALTH_SECRET_ENV} must differ from ${SEARCH_SERVICE_SECRET_ENV}`);
  }
  return value;
}

// Plain http only to this machine itself: tests, and a service run next to a local app.
const LOOPBACK_HOSTS = new Set(["localhost", "127.0.0.1", "[::1]"]);

/**
 * The service's search endpoint from `SEARCH_SERVICE_URL`, or null when unset (in-process search).
 * Must be `https:`, or `http:` to a loopback host. No credentials, query or fragment in it: the
 * only credential is the bearer header, and a URL ends up in error messages and logs.
 */
export function parseSearchServiceUrl(env: Env): URL | null {
  const raw = env[SEARCH_SERVICE_URL_ENV]?.trim();
  if (!raw) return null;
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    throw new SearchConfigError(`${SEARCH_SERVICE_URL_ENV} is not a URL`);
  }
  if (url.protocol !== "https:" && !(url.protocol === "http:" && LOOPBACK_HOSTS.has(url.hostname))) {
    throw new SearchConfigError(`${SEARCH_SERVICE_URL_ENV} must use https (plain http is allowed only for localhost)`);
  }
  if (url.username || url.password) throw new SearchConfigError(`${SEARCH_SERVICE_URL_ENV} must not contain credentials`);
  if (url.search || url.hash) throw new SearchConfigError(`${SEARCH_SERVICE_URL_ENV} must not contain a query or fragment`);
  // The base may carry a path prefix (a tunnel route); the endpoint goes under it.
  const base = url.pathname.endsWith("/") ? url : new URL(`${url.pathname}/`, url);
  return new URL("v1/search", base);
}
