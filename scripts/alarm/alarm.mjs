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

import { describeFetchFailure, judgeHealth, judgeSearchProbe, parseMaxAge, parseMaxMs } from "./judge.mjs";

export const TIMEOUT_MS = 20_000;
export const RETRY_AFTER_MS = 30_000;
// Past the service's 30 s probe window (searchProbeRefreshMs), so the second ask runs a fresh probe
// instead of reading the first one's cached result.
export const SEARCH_RETRY_AFTER_MS = 35_000;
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

// ---------------------------------------------------------------------------------------------
// The search alarm (PR 11e, #159), entry search-alarm.mjs. The same secrets and URL rules as the
// crawl alarm; it asks `/v1/health?probe=search`, which times one real retrieval on the corpus.
//   MAX_MS  optional, default 1000; the forced run passes 0
// One bad ask (slow, timed out, failed, no answer) is asked again after SEARCH_RETRY_AFTER_MS; the
// job fails only when both are bad, so one slow moment doesn't e-mail anyone. A 401 is final.
// ---------------------------------------------------------------------------------------------

/** One search check. Returns the exit code (0 ok, 1 alarm). `deps` as runAlarm's. */
export async function runSearchAlarm(deps) {
  const { print } = deps;
  let outcome;
  try {
    outcome = await checkSearch(deps);
  } catch {
    outcome = { reasons: ["the alarm script failed"] };
  }
  if (outcome.reasons.length === 0) {
    print(`ok: ${outcome.summary}`);
    for (const n of outcome.notes) print(`note: ${n}`);
    deps.appendSummary?.(`## Search alarm\n\nok: ${outcome.summary}\n${outcome.notes.map((n) => `\n- note: ${n}`).join("")}\n`);
    return 0;
  }
  for (const r of outcome.reasons) print(`ALARM: ${r}`);
  deps.appendSummary?.(`## Search alarm\n\n${outcome.reasons.map((r) => `- ${r}`).join("\n")}\n`);
  return 1;
}

async function checkSearch({ env, fetch, sleep }) {
  let maxMs;
  try {
    maxMs = parseMaxMs(env.MAX_MS);
  } catch (err) {
    return { reasons: [err.message] };
  }
  if (!env.CRAWL_ALARM_URL?.trim()) return { reasons: ["CRAWL_ALARM_URL is not set (a repository secret)"] };
  const secret = env.CRAWL_ALARM_SECRET?.trim();
  if (!secret) return { reasons: ["CRAWL_ALARM_SECRET is not set (a repository secret)"] };
  const target = healthUrl(env.CRAWL_ALARM_URL);
  if (target.error) return { reasons: [target.error] };
  const url = new URL(target.url);
  url.search = "probe=search";

  const verdict = async () => {
    const answer = await ask(fetch, url, secret);
    if (answer.failure) return { ok: false, reasons: [answer.failure], final: false };
    const v = judgeSearchProbe(answer.status, answer.body, maxMs);
    return { ...v, ms: v.ok ? answer.body.searchProbe.ms : undefined };
  };
  const summary = (ms) => `search took ${ms} ms (limit ${maxMs} ms)`;

  const first = await verdict();
  if (first.ok) return { reasons: [], summary: summary(first.ms), notes: [] };
  if (first.final) return { reasons: first.reasons };
  await sleep(SEARCH_RETRY_AFTER_MS);
  const second = await verdict();
  if (second.ok) return { reasons: [], summary: summary(second.ms), notes: [`the first ask was bad: ${first.reasons.join("; ")}`] };
  return { reasons: [...first.reasons.map((r) => `first ask: ${r}`), ...second.reasons.map((r) => `second ask: ${r}`)] };
}
