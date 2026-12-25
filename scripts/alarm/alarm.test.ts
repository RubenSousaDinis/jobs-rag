// The crawl alarm (PR 11b): its verdicts, what it never prints, and the entry run by bare Node
// against a real local service on a throwaway database. No network beyond 127.0.0.1.

import { spawn } from "node:child_process";
import { mkdtemp, readdir, readFile, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { createTestDatabase, type TestDatabase } from "../../src/lib/db/test-support/db";
import { createSearchService } from "../../src/service/server";
import { testSecret } from "../../src/service/test-support/http";
import { healthUrl, RETRY_AFTER_MS, runAlarm, type AlarmDeps } from "./alarm.mjs";
import { describeFetchFailure, judgeHealth, parseMaxAge } from "./judge.mjs";

const crawl = (status: string, ageHours: number, ceilingReached = false) => ({ database: "ok", lastCrawl: { status, ageHours, ceilingReached } });

describe("judgeHealth", () => {
  it("passes a recent ok crawl, and a crawl running for less than the limit", () => {
    expect(judgeHealth(200, crawl("ok", 3), 36)).toEqual({ ok: true, reasons: [] });
    expect(judgeHealth(200, crawl("running", 0.5), 36)).toEqual({ ok: true, reasons: [] });
  });

  it("fails a crawl older than the limit, failed, aborted, stuck running, or flagged by the ceiling", () => {
    expect(judgeHealth(200, crawl("ok", 36.1), 36).reasons).toEqual(["the last crawl is 36.1 h old (limit 36 h)"]);
    expect(judgeHealth(200, crawl("failed", 2), 36).reasons).toEqual(["the last crawl ended failed"]);
    expect(judgeHealth(200, crawl("aborted", 2), 36).reasons).toEqual(["the last crawl ended aborted"]);
    expect(judgeHealth(200, crawl("running", 40), 36).reasons).toEqual(["a crawl has been running for 40 h (limit 36 h)"]);
    expect(judgeHealth(200, crawl("ok", 2, true), 36).reasons).toEqual([
      "the last crawl reached VOYAGE_TOKEN_CEILING: it embedded less than its cap, or nothing",
    ]);
    expect(judgeHealth(200, crawl("aborted", 50, true), 36).reasons).toHaveLength(3);
  });

  const since = (status: string, ageHours: number, sinceOkHours: unknown) => ({ database: "ok", lastCrawl: { status, ageHours, ceilingReached: false, sinceOkHours } });

  it("a new running row doesn't hide that no crawl has ended ok for too long (PR 11h)", () => {
    expect(judgeHealth(200, since("running", 1, 49), 36)).toEqual({ ok: false, reasons: ["no crawl has ended ok for 49 h (limit 36 h)"] });
    expect(judgeHealth(200, since("failed", 1, 49), 36).reasons).toEqual(["the last crawl ended failed", "no crawl has ended ok for 49 h (limit 36 h)"]);
    expect(judgeHealth(200, since("ok", 40, 40), 36).reasons).toEqual(["the last crawl is 40 h old (limit 36 h)"]);
    expect(judgeHealth(200, since("running", 1, 49), 0).reasons).toEqual(["forced check (MAX_AGE_HOURS=0)"]);
  });

  it("a normal day passes at any hour, even when the crawl waited 6 h for the lock and took 2 h", () => {
    // Yesterday's crawl ended at 03:20; today's started at 09:17 and is about to end: 32 h.
    expect(judgeHealth(200, since("running", 2, 32), 36)).toEqual({ ok: true, reasons: [] });
    expect(judgeHealth(200, since("running", 2, 36), 36).ok).toBe(true);
    expect(judgeHealth(200, since("ok", 3, 3), 36).ok).toBe(true);
  });

  it("takes the answer of a service from before PR 11h, and refuses a field it can't read", () => {
    expect(judgeHealth(200, crawl("running", 1), 36).ok).toBe(true);
    for (const bad of ["49", null, Number.NaN]) {
      expect(judgeHealth(200, since("running", 1, bad), 36).reasons).toEqual(["health gave crawl details the alarm doesn't recognise"]);
    }
  });

  it("a limit of 0 hours always fails with its own reason, whatever the rounded age (the forced run)", () => {
    for (const age of [0, -0, -0.1, 0.1, 0.2, 40]) {
      expect(judgeHealth(200, crawl("ok", age), 0), `ageHours ${age}`).toEqual({ ok: false, reasons: ["forced check (MAX_AGE_HOURS=0)"] });
    }
    expect(judgeHealth(200, crawl("failed", 0), 0).reasons).toEqual(["the last crawl ended failed", "forced check (MAX_AGE_HOURS=0)"]);
  });

  it("every other limit keeps > : exactly at the limit passes", () => {
    expect(judgeHealth(200, crawl("ok", 36), 36)).toEqual({ ok: true, reasons: [] });
    expect(judgeHealth(200, crawl("ok", 0), 0.5)).toEqual({ ok: true, reasons: [] });
  });

  it("fails when no crawl ever ran, or the answer isn't what the service sends", () => {
    expect(judgeHealth(200, { database: "ok", lastCrawl: null }, 36).reasons).toEqual(["no crawl has run yet"]);
    expect(judgeHealth(200, { database: "ok" }, 36).reasons[0]).toMatch(/no crawl details/);
    expect(judgeHealth(200, undefined, 36).ok).toBe(false);
    expect(judgeHealth(200, { database: "ok", lastCrawl: { status: "ok\n::error::x", ageHours: 1, ceilingReached: false } }, 36).reasons).toEqual([
      "health gave crawl details the alarm doesn't recognise",
    ]);
    expect(judgeHealth(200, { database: "ok", lastCrawl: { status: "ok", ageHours: "1", ceilingReached: false } }, 36).ok).toBe(false);
  });

  it("names 401, a database that doesn't answer, and any other status", () => {
    expect(judgeHealth(401, { error: "unauthorized" }, 36).reasons[0]).toMatch(/^health refused the secret \(401\)/);
    expect(judgeHealth(503, { database: "unreachable" }, 36).reasons).toEqual(["the search service answers, but its database does not (503)"]);
    expect(judgeHealth(502, undefined, 36).reasons).toEqual(["health answered HTTP 502"]);
  });
});

describe("parseMaxAge", () => {
  it("defaults to 36, takes 0 and decimals, refuses the rest", () => {
    expect(parseMaxAge(undefined)).toBe(36);
    expect(parseMaxAge(" ")).toBe(36);
    expect(parseMaxAge("0")).toBe(0);
    expect(parseMaxAge("12.5")).toBe(12.5);
    for (const v of ["-1", "abc", "1h"]) expect(() => parseMaxAge(v), v).toThrow(/MAX_AGE_HOURS/);
  });
});

const HOST = "alarm-marker-host.example";
const URL_ = `https://${HOST}/marker-prefix`;
const SECRET = `marker-secret-${testSecret()}`;
/** Every output of a run must be free of these. */
const NEVER = [HOST, "marker-prefix", SECRET, "alarm-marker"];

describe("describeFetchFailure never repeats the error's message or cause", () => {
  it("says the kind, and a system code when there is one", () => {
    // What a failed fetch looks like in Node: TypeError "fetch failed", the host in the cause.
    const dns = Object.assign(new TypeError(`fetch failed for ${URL_}`), {
      cause: Object.assign(new Error(`getaddrinfo ENOTFOUND ${HOST}`), { code: "ENOTFOUND", hostname: HOST }),
    });
    expect(describeFetchFailure(dns)).toBe("no answer: network error (ENOTFOUND)");
    const timeout = Object.assign(new Error(`timed out ${URL_}`), { name: "TimeoutError" });
    expect(describeFetchFailure(timeout)).toBe("no answer: the request timed out");
    expect(describeFetchFailure(Object.assign(new Error("x"), { cause: { code: `ENO ${HOST}` } }))).toBe("no answer: network error");
    expect(describeFetchFailure("weird")).toBe("no answer: network error");
  });
});

describe("healthUrl", () => {
  it("puts /v1/health under the base, path prefix kept", () => {
    expect(healthUrl("https://h.example").url?.toString()).toBe("https://h.example/v1/health");
    expect(healthUrl("https://h.example/route/").url?.toString()).toBe("https://h.example/route/v1/health");
    expect(healthUrl("http://127.0.0.1:9/x").url?.toString()).toBe("http://127.0.0.1:9/x/v1/health");
  });
  it("refuses a bad URL by name, naming no part of it", () => {
    for (const raw of [`not a url ${HOST}`, `http://${HOST}`, `https://u:p@${HOST}`, `https://${HOST}/?q=1`]) {
      const r = healthUrl(raw);
      expect(r.error, raw).toMatch(/^CRAWL_ALARM_URL /);
      for (const s of NEVER) expect(r.error).not.toContain(s);
    }
  });
});

/** runAlarm with a scripted fetch; collects everything it prints or writes. */
async function alarm(fetchImpl: AlarmDeps["fetch"], env: Record<string, string | undefined> = {}) {
  const out: string[] = [];
  const sleeps: number[] = [];
  const calls: { url: string; init: RequestInit | undefined }[] = [];
  const code = await runAlarm({
    env: { CRAWL_ALARM_URL: URL_, CRAWL_ALARM_SECRET: SECRET, ...env },
    fetch: (async (url: URL | string, init?: RequestInit) => {
      calls.push({ url: String(url), init });
      return fetchImpl(url, init);
    }) as typeof fetch,
    print: (l) => out.push(l),
    appendSummary: (m) => out.push(m),
    sleep: async (ms) => void sleeps.push(ms),
  });
  const all = out.join("\n");
  for (const s of NEVER) expect(all, `output contains ${s}`).not.toContain(s);
  return { code, out, sleeps, calls };
}

const json = (status: number, body: unknown) => (async () => new Response(JSON.stringify(body), { status })) as unknown as typeof fetch;

describe("runAlarm", () => {
  it("ok: one request to <base>/v1/health with the secret as a bearer, no redirects, a time limit", async () => {
    const r = await alarm(json(200, crawl("ok", 2)));
    expect(r.code).toBe(0);
    expect(r.out[0]).toBe("ok: the last crawl is recent and ended well");
    expect(r.calls).toHaveLength(1);
    expect(r.calls[0]!.url).toBe(`${URL_}/v1/health`);
    expect((r.calls[0]!.init?.headers as Record<string, string>).authorization).toBe(`Bearer ${SECRET}`);
    expect(r.calls[0]!.init?.redirect).toBe("error");
    expect(r.calls[0]!.init?.signal).toBeInstanceOf(AbortSignal);
  });

  it("a stale crawl fails with the reason, in the log and the step summary", async () => {
    const r = await alarm(json(200, crawl("ok", 40)));
    expect(r.code).toBe(1);
    expect(r.out[0]).toBe("ALARM: the last crawl is 40 h old (limit 36 h)");
    expect(r.out[1]).toBe("## Crawl alarm\n\n- the last crawl is 40 h old (limit 36 h)\n");
  });

  it("no answer is tried once more after 30 s, then fails, saying only the kind", async () => {
    const r = await alarm((async () => {
      throw Object.assign(new TypeError(`fetch failed ${URL_}`), { cause: Object.assign(new Error(`connect ECONNREFUSED ${HOST}`), { code: "ECONNREFUSED" }) });
    }) as unknown as typeof fetch);
    expect(r.code).toBe(1);
    expect(r.calls).toHaveLength(2);
    expect(r.sleeps).toEqual([RETRY_AFTER_MS]);
    expect(r.out[0]).toBe("ALARM: no answer: network error (ECONNREFUSED)");
  });

  it("a 5xx then a good answer passes; a 401 is not retried", async () => {
    let n = 0;
    const flaky = (async () => new Response(JSON.stringify(n++ === 0 ? {} : crawl("ok", 1)), { status: n === 1 ? 502 : 200 })) as unknown as typeof fetch;
    expect((await alarm(flaky)).code).toBe(0);
    const refused = await alarm(json(401, { error: "unauthorized" }));
    expect(refused.code).toBe(1);
    expect(refused.calls).toHaveLength(1);
  });

  it("MAX_AGE_HOURS=0 forces a failure on a healthy service, even a crawl a minute old (the forced run)", async () => {
    for (const age of [0, -0, -0.1, 0.2]) {
      const r = await alarm(json(200, crawl("ok", age)), { MAX_AGE_HOURS: "0" });
      expect(r.code, `ageHours ${age}`).toBe(1);
      expect(r.out[0]).toBe("ALARM: forced check (MAX_AGE_HOURS=0)");
      expect(r.out.filter((l) => l.startsWith("ALARM:"))).toHaveLength(1);
    }
  });

  it("missing or bad settings fail by name, with no request", async () => {
    for (const [env, reason] of [
      [{ CRAWL_ALARM_URL: "" }, "CRAWL_ALARM_URL is not set (a repository secret)"],
      [{ CRAWL_ALARM_SECRET: undefined }, "CRAWL_ALARM_SECRET is not set (a repository secret)"],
      [{ CRAWL_ALARM_URL: `ftp://${HOST}` }, "CRAWL_ALARM_URL must use https"],
      [{ MAX_AGE_HOURS: "soon" }, "MAX_AGE_HOURS must be a number of hours, 0 or more"],
    ] as const) {
      const r = await alarm(json(200, crawl("ok", 1)), env);
      expect(r.code).toBe(1);
      expect(r.out[0]).toBe(`ALARM: ${reason}`);
      expect(r.calls).toHaveLength(0);
    }
  });

  it("a fetch that throws something odd still fails without printing it", async () => {
    const r = await alarm((() => {
      throw new Error(`sync ${URL_} ${SECRET}`);
    }) as unknown as typeof fetch);
    expect(r.code).toBe(1);
  });
});

describe("the alarm's code downloads nothing and imports nothing but itself and node: built-ins", () => {
  it("every import in scripts/alarm/*.mjs is relative or node:", async () => {
    const dir = path.join(process.cwd(), "scripts", "alarm");
    const files = (await readdir(dir)).filter((f) => f.endsWith(".mjs"));
    expect(files.sort()).toEqual(["alarm.mjs", "crawl-alarm.mjs", "judge.mjs", "search-alarm.mjs"]);
    for (const f of files) {
      const text = await readFile(path.join(dir, f), "utf8");
      const specifiers = [...text.matchAll(/^\s*import\s[^"']*["']([^"']+)["']/gm)].map((m) => m[1]!);
      for (const s of specifiers) expect(s.startsWith("./") || s.startsWith("node:"), `${f}: ${s}`).toBe(true);
      expect(text).not.toMatch(/\bimport\(/);
    }
  });
});

// ---------------------------------------------------------------------------------------------
// The entry, run by bare Node (no tsx, no node_modules), against the real service
// ---------------------------------------------------------------------------------------------

let db: TestDatabase;
const searchSecret = testSecret();
const healthSecret = testSecret();
let port = 0;
let service: ReturnType<typeof createSearchService>;
let tmp: string;

beforeAll(async () => {
  db = await createTestDatabase("be11b_alarm");
  service = createSearchService({ sql: db.sql, embedder: null, secret: searchSecret, healthSecret, log: () => {}, limits: { healthRefreshMs: 0 } });
  await new Promise<void>((r) => service.server.listen(0, "127.0.0.1", r));
  port = (service.server.address() as { port: number }).port;
  tmp = await mkdtemp(path.join(os.tmpdir(), "be11b-alarm-"));
}, 60_000);

afterAll(async () => {
  await service?.close(1_000);
  await db?.drop();
  if (tmp) await rm(tmp, { recursive: true, force: true });
});

beforeEach(async () => {
  await db.reset();
});

async function crawlRow(status: string, hoursAgo: number): Promise<void> {
  const at = new Date(Date.now() - hoursAgo * 3_600_000).toISOString();
  await db.sql`insert into crawl_runs (kind, status, started_at, finished_at, tenants) values ('crawl', ${status}, ${at}, ${at}, 3)`;
}

/** `node scripts/alarm/crawl-alarm.mjs` with exactly these variables (plus PATH), as the workflow runs it. */
function entry(env: Record<string, string>): Promise<{ code: number | null; out: string; summary: string }> {
  const summaryFile = path.join(tmp, `summary-${Math.random().toString(16).slice(2)}.md`);
  return new Promise((resolve) => {
    const childEnv = { PATH: process.env.PATH ?? "", GITHUB_STEP_SUMMARY: summaryFile, ...env } as unknown as NodeJS.ProcessEnv;
    const child = spawn(process.execPath, ["scripts/alarm/crawl-alarm.mjs"], { cwd: process.cwd(), env: childEnv, stdio: "pipe" });
    let out = "";
    child.stdout.on("data", (c: Buffer) => (out += c.toString()));
    child.stderr.on("data", (c: Buffer) => (out += c.toString()));
    child.on("exit", async (code) => {
      const summary = await readFile(summaryFile, "utf8").catch(() => "");
      resolve({ code, out, summary });
    });
  });
}

const base = () => `http://127.0.0.1:${port}`;
function expectClean(r: { out: string; summary: string }, ...secrets: string[]) {
  for (const text of [r.out, r.summary]) {
    for (const s of [`127.0.0.1`, String(port), ...secrets]) expect(text, `printed ${s}`).not.toContain(s);
  }
}

describe("crawl-alarm.mjs, spawned with bare Node against the service", () => {
  it("a recent ok crawl: exit 0", async () => {
    await crawlRow("ok", 2);
    const r = await entry({ CRAWL_ALARM_URL: base(), CRAWL_ALARM_SECRET: healthSecret });
    expect(r.code, r.out).toBe(0);
    expect(r.out.trim()).toBe("ok: the last crawl is recent and ended well");
    expectClean(r, healthSecret);
  }, 30_000);

  it("a crawl 40 h old: exit 1, the reason in the log and the step summary", async () => {
    await crawlRow("ok", 40);
    const r = await entry({ CRAWL_ALARM_URL: base(), CRAWL_ALARM_SECRET: healthSecret });
    expect(r.code).toBe(1);
    expect(r.out.trim()).toBe("ALARM: the last crawl is 40 h old (limit 36 h)");
    expect(r.summary).toContain("- the last crawl is 40 h old (limit 36 h)");
    expectClean(r, healthSecret);
  }, 30_000);

  it("a crawl killed an hour ago: exit 1 (PR 11h)", async () => {
    await db.sql`insert into crawl_runs (kind, started_at) values ('crawl', now() - interval '1 hour')`;
    const r = await entry({ CRAWL_ALARM_URL: base(), CRAWL_ALARM_SECRET: healthSecret });
    expect(r.code, r.out).toBe(1);
    expect(r.out.trim()).toBe("ALARM: the last crawl ended failed");
  }, 30_000);

  it("a full crawl died, then one of a few boards by hand ended ok: still exit 1, with both reasons (PR 11h)", async () => {
    await db.sql`insert into companies (slug, name, status, source) select 'board-' || i, 'Board', 'live', 'seed' from generate_series(1, 10) i`;
    await db.sql`insert into crawl_runs (kind, status, started_at, finished_at, tenants) values
      ('crawl', 'ok', now() - interval '50 hours', now() - interval '49 hours', 10),
      ('crawl', 'failed', now() - interval '6 hours', now() - interval '1 hour', 0),
      ('crawl', 'ok', now() - interval '1 hour', now() - interval '1 hour', 3)`;
    const r = await entry({ CRAWL_ALARM_URL: base(), CRAWL_ALARM_SECRET: healthSecret });
    expect(r.code, r.out).toBe(1);
    expect(r.out).toContain("the last crawl ended failed");
    expect(r.out).toContain("no crawl has ended ok for 49 h (limit 36 h)");
  }, 30_000);

  it("a crawl that just finished, MAX_AGE_HOURS=0: exit 1, forced (health reports its age as 0)", async () => {
    await crawlRow("ok", 0);
    const r = await entry({ CRAWL_ALARM_URL: base(), CRAWL_ALARM_SECRET: healthSecret, MAX_AGE_HOURS: "0" });
    expect(r.code, r.out).toBe(1);
    expect(r.out.trim()).toBe("ALARM: forced check (MAX_AGE_HOURS=0)");
    expectClean(r, healthSecret);
  }, 30_000);

  it("the search secret instead of the health secret: exit 1 (401)", async () => {
    await crawlRow("ok", 2);
    const r = await entry({ CRAWL_ALARM_URL: base(), CRAWL_ALARM_SECRET: searchSecret });
    expect(r.code).toBe(1);
    expect(r.out).toMatch(/^ALARM: health refused the secret \(401\)/);
    expectClean(r, searchSecret, healthSecret);
  }, 30_000);
});

describe("a real failed fetch (Node's own error, host and port in its cause)", () => {
  it("nothing listening: exit 1 after one retry, the reason is the kind and code only", async () => {
    const http = await import("node:http");
    const closed = http.createServer();
    await new Promise<void>((r) => closed.listen(0, "127.0.0.1", r));
    const deadPort = (closed.address() as { port: number }).port;
    await new Promise<void>((r) => closed.close(() => r()));

    const out: string[] = [];
    const sleeps: number[] = [];
    const code = await runAlarm({
      env: { CRAWL_ALARM_URL: `http://127.0.0.1:${deadPort}`, CRAWL_ALARM_SECRET: healthSecret },
      fetch: globalThis.fetch,
      print: (l) => out.push(l),
      appendSummary: (m) => out.push(m),
      sleep: async (ms) => void sleeps.push(ms),
    });
    expect(code).toBe(1);
    expect(sleeps).toEqual([RETRY_AFTER_MS]);
    expect(out[0]).toBe("ALARM: no answer: network error (ECONNREFUSED)");
    for (const s of ["127.0.0.1", String(deadPort), healthSecret]) expect(out.join("\n")).not.toContain(s);
  });
});

describe(".github/workflows/crawl-alarm.yml keeps its rules", () => {
  it("pins every action by commit, reads contents only, runs bare Node, downloads and prints nothing", async () => {
    const text = await readFile(path.join(process.cwd(), ".github", "workflows", "crawl-alarm.yml"), "utf8");
    const code = text.replace(/^\s*#.*$/gm, "");
    const uses = [...code.matchAll(/uses:\s*(\S+)/g)].map((m) => m[1]!);
    expect(uses.length).toBeGreaterThan(0);
    for (const u of uses) expect(u, u).toMatch(/^[\w.-]+\/[\w.-]+@[0-9a-f]{40}$/);
    expect(code).toMatch(/^permissions:\n {2}contents: read\n\n/m);
    expect(code).toMatch(/timeout-minutes: [1-3]\n/);
    expect(code).toMatch(/cron: "41 7,19 \* \* \*"/);
    // Only our repo runs it (#199): a fork's job is skipped, so it neither fails nor reads a secret.
    // Exactly one `if:`, at job level, and it names the repository, never a secret.
    const ifs = [...code.matchAll(/^(\s*)if:\s*(.+)$/gm)].map((m) => [m[1]!.length, m[2]!.trim()]);
    expect(ifs).toEqual([[4, "github.repository == 'RubenSousaDinis/jobs-rag'"]]);
    const runs = [...code.matchAll(/run:\s*(.+)/g)].map((m) => m[1]!.trim());
    expect(runs).toEqual(["node scripts/alarm/crawl-alarm.mjs"]);
    for (const banned of ["setup-node", "npx", "pnpm", "npm ", "curl", "wget", "echo", "set -x"]) expect(code).not.toContain(banned);
    // Secrets only into the env of the one step, never into a command line.
    const secretLines = code.split("\n").filter((l) => l.includes("secrets."));
    expect(secretLines.map((l) => l.trim())).toEqual([
      "CRAWL_ALARM_URL: ${{ secrets.CRAWL_ALARM_URL }}",
      "CRAWL_ALARM_SECRET: ${{ secrets.CRAWL_ALARM_SECRET }}",
    ]);
  });
});
