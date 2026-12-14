// The crawl alarm: one call to the search service's health endpoint, with the health secret, and a
// verdict (judge.mjs). PR 11b. Plain JavaScript and Node built-ins only, run by the GitHub runner's
// own Node (crawl-alarm.mjs is the entry); everything it does is passed in, so tests run it with a
// fake or a real local service. Types: alarm.d.mts.
//
// Settings (repository secrets, through the workflow's env):
//   CRAWL_ALARM_URL     the service's base URL, as the app's SEARCH_SERVICE_URL (https, path prefix allowed)
//   CRAWL_ALARM_SECRET  the service's SERVICE_HEALTH_SECRET (never the search secret)
//   MAX_AGE_HOURS       optional, default 36; the forced run passes 0
//
// Never printed, anywhere (log, step summary, thrown message): the URL, any part of it, the secret.
// A bad URL is reported by name only; a failed request by its kind (describeFetchFailure).

import { describeFetchFailure, judgeHealth, parseMaxAge } from "./judge.mjs";

export const TIMEOUT_MS = 20_000;
export const RETRY_AFTER_MS = 30_000;
const LOOPBACK = new Set(["localhost", "127.0.0.1", "[::1]"]);

/** The health endpoint under the base URL, or a reason it can't be used (that names no part of it). */
export function healthUrl(raw) {
  let url;
  try {
    url = new URL((raw ?? "").trim());
  } catch {
    return { error: "CRAWL_ALARM_URL is not a URL" };
  }
  if (url.protocol !== "https:" && !(url.protocol === "http:" && LOOPBACK.has(url.hostname))) {
    return { error: "CRAWL_ALARM_URL must use https" };
  }
  if (url.username || url.password || url.search || url.hash) return { error: "CRAWL_ALARM_URL must be a plain base URL" };
  const base = url.pathname.endsWith("/") ? url.pathname : `${url.pathname}/`;
  return { url: new URL(`${base}v1/health`, url) };
}

/**
 * One check. Returns the exit code (0 ok, 1 alarm). `deps`: { env, fetch, print, appendSummary?, sleep }.
 * A request with no answer, or a 5xx, is tried once more after RETRY_AFTER_MS: one dropped packet
 * should not e-mail anyone. A verdict on a real answer is final.
 */
export async function runAlarm(deps) {
  const { print } = deps;
  let reasons;
  try {
    reasons = await check(deps);
  } catch {
    // A bug here must still fail the job, and still without printing anything it held.
    reasons = ["the alarm script failed"];
  }
  if (reasons.length === 0) {
    print("ok: the last crawl is recent and ended well");
    deps.appendSummary?.("## Crawl alarm\n\nok\n");
    return 0;
  }
  for (const r of reasons) print(`ALARM: ${r}`);
  deps.appendSummary?.(`## Crawl alarm\n\n${reasons.map((r) => `- ${r}`).join("\n")}\n`);
  return 1;
}

async function check({ env, fetch, sleep }) {
  let maxAge;
  try {
    maxAge = parseMaxAge(env.MAX_AGE_HOURS);
  } catch (err) {
    return [err.message];
  }
  if (!env.CRAWL_ALARM_URL?.trim()) return ["CRAWL_ALARM_URL is not set (a repository secret)"];
  const secret = env.CRAWL_ALARM_SECRET?.trim();
  if (!secret) return ["CRAWL_ALARM_SECRET is not set (a repository secret)"];
  const target = healthUrl(env.CRAWL_ALARM_URL);
  if (target.error) return [target.error];

  let answer = await ask(fetch, target.url, secret);
  if (answer.retry) {
    await sleep(RETRY_AFTER_MS);
    answer = await ask(fetch, target.url, secret);
  }
  if (answer.failure) return [answer.failure];
  return judgeHealth(answer.status, answer.body, maxAge).reasons;
}

async function ask(fetch, url, secret) {
  let res;
  try {
    res = await fetch(url, {
      headers: { authorization: `Bearer ${secret}`, accept: "application/json" },
      // Never follow a redirect: the secret goes to this URL and nowhere else.
      redirect: "error",
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
  } catch (err) {
    return { failure: describeFetchFailure(err), retry: true };
  }
  let body;
  try {
    body = JSON.parse(await res.text());
  } catch {
    body = undefined;
  }
  return { status: res.status, body, retry: res.status >= 500 };
}
