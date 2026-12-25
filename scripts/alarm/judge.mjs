// The crawl alarm's verdict on one health answer. PR 11b. Pure, and Node built-ins only (none, in
// fact): the alarm runs on a GitHub runner with the runner's own Node and downloads nothing, so
// this is plain JavaScript (no build, no type stripping, which the runner's Node may not have).
// Types for the tests: judge.d.mts.
//
// Nothing here ever puts the URL, the secret or an error's message into a reason: a failed fetch's
// message and cause carry the host name, and the reasons go to the log, the step summary and the
// e-mail. Values read from the answer are checked against closed lists before they are printed.

export const DEFAULT_MAX_AGE_HOURS = 36;
const STATUSES = new Set(["running", "ok", "failed", "aborted"]);

/** MAX_AGE_HOURS from the workflow input: a number of hours, 0 or more (0 forces a failure). */
export function parseMaxAge(raw) {
  const value = (raw ?? "").trim();
  if (value === "") return DEFAULT_MAX_AGE_HOURS;
  const n = Number(value);
  if (!Number.isFinite(n) || n < 0) throw new Error("MAX_AGE_HOURS must be a number of hours, 0 or more");
  return n;
}

/**
 * Why the request got no answer, without the error's message: its kind, and a system error code
 * (ENOTFOUND, ECONNREFUSED...) when there is one, which names no host.
 */
export function describeFetchFailure(err) {
  const name = err && typeof err === "object" ? err.name : undefined;
  if (name === "TimeoutError" || name === "AbortError") return "no answer: the request timed out";
  const code = err && typeof err === "object" && err.cause && typeof err.cause === "object" ? err.cause.code : undefined;
  return typeof code === "string" && /^[A-Z][A-Z0-9_]{1,40}$/.test(code) ? `no answer: network error (${code})` : "no answer: network error";
}

/**
 * The verdict on an answer: `{ ok, reasons }`. `status` is the HTTP status, `body` the parsed JSON
 * (or undefined when it wasn't JSON).
 */
export function judgeHealth(status, body, maxAgeHours) {
  if (status === 401) {
    return fail("health refused the secret (401): CRAWL_ALARM_SECRET is not the service's SERVICE_HEALTH_SECRET, or the service has none");
  }
  if (status === 503 && body && body.database === "unreachable") return fail("the search service answers, but its database does not (503)");
  if (status !== 200) return fail(`health answered HTTP ${Number.isInteger(status) ? status : "?"}`);
  if (!body || typeof body !== "object" || body.database !== "ok") return fail("health gave an answer the alarm doesn't recognise");
  if (!("lastCrawl" in body)) return fail("health gave no crawl details: is SERVICE_HEALTH_SECRET set on the service?");
  const last = body.lastCrawl;
  if (last === null) return fail("no crawl has run yet");
  if (
    !last ||
    typeof last !== "object" ||
    !STATUSES.has(last.status) ||
    typeof last.ageHours !== "number" ||
    !Number.isFinite(last.ageHours) ||
    typeof last.ceilingReached !== "boolean" ||
    // Absent from a service older than PR 11h: the alarm on main runs before the server is deployed.
    ("sinceOkHours" in last && !(typeof last.sinceOkHours === "number" && Number.isFinite(last.sinceOkHours)))
  ) {
    return fail("health gave crawl details the alarm doesn't recognise");
  }
  const reasons = [];
  if (last.status === "failed" || last.status === "aborted") reasons.push(`the last crawl ended ${last.status}`);
  // A limit of 0 is the forced run, and it must fail on its own terms: the service rounds ageHours
  // to 0.1 h, so a crawl under ~3 minutes old reports 0 (or -0, or below 0 with clock skew), and
  // no comparison against the age (> or >=) fails all of those. -0 === 0, so "-0" forces too.
  if (maxAgeHours === 0) {
    reasons.push("forced check (MAX_AGE_HOURS=0)");
  } else if (last.ageHours > maxAgeHours) {
    reasons.push(
      last.status === "running"
        ? `a crawl has been running for ${last.ageHours} h (limit ${maxAgeHours} h)`
        : `the last crawl is ${last.ageHours} h old (limit ${maxAgeHours} h)`,
    );
  }
  // A crawl that just started, or was cut short, says nothing about the ones before it (PR 11h). An
  // `ok` last crawl has the same age by both numbers, and is judged above.
  if (maxAgeHours !== 0 && last.status !== "ok" && last.sinceOkHours > maxAgeHours) {
    reasons.push(`no crawl has ended ok for ${last.sinceOkHours} h (limit ${maxAgeHours} h)`);
  }
  if (last.ceilingReached) reasons.push("the last crawl reached VOYAGE_TOKEN_CEILING: it embedded less than its cap, or nothing");
  return { ok: reasons.length === 0, reasons };
}

const fail = (reason) => ({ ok: false, reasons: [reason] });

// ---------------------------------------------------------------------------------------------
// The search alarm (PR 11e, #159): the verdict on one `/v1/health?probe=search` answer.
// ---------------------------------------------------------------------------------------------

export const DEFAULT_MAX_MS = 1000;

/** MAX_MS from the workflow input: milliseconds, 0 or more (0 forces a failure). */
export function parseMaxMs(raw) {
  const value = (raw ?? "").trim();
  if (value === "") return DEFAULT_MAX_MS;
  const n = Number(value);
  if (!Number.isFinite(n) || n < 0) throw new Error("MAX_MS must be a number of milliseconds, 0 or more");
  return n;
}

const isMs = (x) => typeof x === "number" && Number.isFinite(x) && x >= 0;

/**
 * The verdict on one probe answer: `{ ok, reasons, final }`. `final` means asking again can't
 * change it (a refused secret); every other bad answer may be a moment's stall and is asked again.
 * Only numbers the alarm has checked, and its own words, ever reach a reason.
 */
export function judgeSearchProbe(status, body, maxMs) {
  if (status === 401) {
    return {
      ok: false,
      final: true,
      reasons: ["health refused the secret (401): CRAWL_ALARM_SECRET is not the service's SERVICE_HEALTH_SECRET, or the service has none"],
    };
  }
  const probe = body && typeof body === "object" ? body.searchProbe : undefined;
  const dbDown = body && typeof body === "object" && body.database === "unreachable" ? "; the database does not answer" : "";
  if (status === 503 && probe && probe.status === "timeout") return bad(`the search probe timed out (the service's limit is 5 s)${dbDown}`);
  if (status === 503 && probe && probe.status === "failed") return bad(`the search probe failed${dbDown}`);
  if (status !== 200) return bad(`health answered HTTP ${Number.isInteger(status) ? status : "?"}`);
  if (!body || typeof body !== "object" || body.database !== "ok") return bad("health gave an answer the alarm doesn't recognise");
  if (!probe) return bad("no search probe in the answer: does the service run PR 11e, with SERVICE_HEALTH_SECRET set?");
  if (
    typeof probe !== "object" ||
    probe.status !== "ok" ||
    !isMs(probe.ms) ||
    !isMs(probe.textMs) ||
    !(probe.vectorMs === null || isMs(probe.vectorMs)) ||
    !Number.isInteger(probe.rows) ||
    probe.rows < 0
  ) {
    return bad("the search probe's answer isn't one the alarm recognises");
  }
  const reasons = [];
  if (maxMs === 0) {
    reasons.push("forced check (MAX_MS=0)");
  } else if (probe.ms > maxMs) {
    const vector = probe.vectorMs === null ? "none" : `${probe.vectorMs} ms`;
    reasons.push(`search took ${probe.ms} ms (limit ${maxMs} ms; vector ${vector}, text ${probe.textMs} ms)`);
  }
  if (probe.vectorMs === null) reasons.push("no chunk has a vector: the vector side did not run");
  if (probe.rows === 0) reasons.push("the search probe found no rows: is the corpus empty?");
  return { ok: reasons.length === 0, reasons, final: false };
}

const bad = (reason) => ({ ok: false, reasons: [reason], final: false });
