// The search alarm (PR 11e, #159): its verdict on one probe answer, the two-asks rule, the forced
// run, what it never prints, and the entry run by bare Node against a real local service holding a
// tiny synthetic corpus. No network beyond 127.0.0.1, no keys.

import { spawn } from "node:child_process";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createTestDatabase, type TestDatabase } from "../../src/lib/db/test-support/db";
import { createSearchService } from "../../src/service/server";
import { testSecret } from "../../src/service/test-support/http";
import { seedProbeCorpus } from "../../src/service/test-support/probe-corpus";
import { runSearchAlarm, SEARCH_RETRY_AFTER_MS } from "./alarm.mjs";
import { judgeSearchProbe, parseMaxMs } from "./judge.mjs";

const good = (ms = 120, extra: Record<string, unknown> = {}) => ({
  database: "ok",
  searchProbe: { status: "ok", ms, vectorMs: Math.round(ms / 2), textMs: ms, rows: 300, ageMs: 0, ...extra },
});

describe("judgeSearchProbe", () => {
  it("passes a probe under the limit, and exactly at it", () => {
    expect(judgeSearchProbe(200, good(120), 1000)).toEqual({ ok: true, reasons: [], final: false });
    expect(judgeSearchProbe(200, good(1000), 1000).ok).toBe(true);
  });

  it("fails a slow probe, naming both sides' times", () => {
    expect(judgeSearchProbe(200, good(4200), 1000).reasons).toEqual(["search took 4200 ms (limit 1000 ms; vector 2100 ms, text 4200 ms)"]);
  });

  it("fails a probe that timed out, failed, found nothing, or had no vector to search with", () => {
    expect(judgeSearchProbe(503, { database: "ok", searchProbe: { status: "timeout", ageMs: 3 } }, 1000).reasons).toEqual([
      "the search probe timed out (the service's limit is 5 s)",
    ]);
    expect(judgeSearchProbe(503, { database: "unreachable", searchProbe: { status: "failed", ageMs: 3 } }, 1000).reasons).toEqual([
      "the search probe failed; the database does not answer",
    ]);
    expect(judgeSearchProbe(200, good(100, { rows: 0 }), 1000).reasons).toEqual(["the search probe found no rows: is the corpus empty?"]);
    expect(judgeSearchProbe(200, good(100, { vectorMs: null }), 1000).reasons).toEqual([
      "no chunk has a vector: the vector side did not run",
    ]);
  });

  it("a limit of 0 always fails with its own reason (the forced run), even a fast probe", () => {
    for (const ms of [0, 1, 50]) expect(judgeSearchProbe(200, good(ms), 0).reasons).toEqual(["forced check (MAX_MS=0)"]);
  });

  it("a 401 is final (asking again can't help); everything else may be asked again", () => {
    const refused = judgeSearchProbe(401, { error: "unauthorized" }, 1000);
    expect(refused.final).toBe(true);
    expect(refused.reasons[0]).toMatch(/^health refused the secret \(401\)/);
    expect(judgeSearchProbe(503, { database: "ok", searchProbe: { status: "timeout" } }, 1000).final).toBe(false);
  });

  it("an answer it doesn't recognise fails, and values from it are never printed", () => {
    expect(judgeSearchProbe(200, { database: "ok" }, 1000).reasons[0]).toMatch(/no search probe in the answer/);
    expect(judgeSearchProbe(200, undefined, 1000).ok).toBe(false);
    expect(judgeSearchProbe(200, good(100, { ms: "9\n::error::x" }), 1000).reasons).toEqual(["the search probe's answer isn't one the alarm recognises"]);
    expect(judgeSearchProbe(503, { searchProbe: { status: "odd\nline" } }, 1000).reasons).toEqual(["health answered HTTP 503"]);
    expect(judgeSearchProbe(502, undefined, 1000).reasons).toEqual(["health answered HTTP 502"]);
  });
});

describe("parseMaxMs", () => {
  it("defaults to 1000, takes 0, refuses the rest", () => {
    expect(parseMaxMs(undefined)).toBe(1000);
    expect(parseMaxMs("")).toBe(1000);
    expect(parseMaxMs("0")).toBe(0);
    expect(parseMaxMs("2500")).toBe(2500);
    for (const v of ["-1", "abc", "1s"]) expect(() => parseMaxMs(v), v).toThrow(/MAX_MS/);
  });
});

const HOST = "alarm-marker-host.example";
const URL_ = `https://${HOST}/marker-prefix`;
const SECRET = `marker-secret-${testSecret()}`;
const NEVER = [HOST, "marker-prefix", SECRET, "alarm-marker"];

/** runSearchAlarm with scripted answers, one per ask; collects everything it prints or writes. */
async function alarm(answers: (() => Response | Promise<Response>)[], env: Record<string, string | undefined> = {}) {
  const out: string[] = [];
  const sleeps: number[] = [];
  const calls: { url: string; init: RequestInit | undefined }[] = [];
  const code = await runSearchAlarm({
    env: { CRAWL_ALARM_URL: URL_, CRAWL_ALARM_SECRET: SECRET, ...env },
    fetch: (async (url: URL | string, init?: RequestInit) => {
      calls.push({ url: String(url), init });
      const next = answers[calls.length - 1];
      if (!next) throw new Error("no more answers");
      return next();
    }) as typeof fetch,
    print: (l) => out.push(l),
    appendSummary: (m) => out.push(m),
    sleep: async (ms) => void sleeps.push(ms),
  });
  for (const s of NEVER) expect(out.join("\n"), `output contains ${s}`).not.toContain(s);
  return { code, out, sleeps, calls };
}

const json = (status: number, body: unknown) => () => new Response(JSON.stringify(body), { status });
const unreachable = () => {
  throw Object.assign(new TypeError(`fetch failed ${URL_}`), { cause: Object.assign(new Error(`connect ECONNREFUSED ${HOST}`), { code: "ECONNREFUSED" }) });
};

describe("runSearchAlarm", () => {
  it("a good first answer: one request to <base>/v1/health?probe=search with the secret, no redirects, a time limit", async () => {
    const r = await alarm([json(200, good(80))]);
    expect(r.code).toBe(0);
    expect(r.out[0]).toBe("ok: search took 80 ms (limit 1000 ms)");
    expect(r.calls).toHaveLength(1);
    expect(r.calls[0]!.url).toBe(`${URL_}/v1/health?probe=search`);
    expect((r.calls[0]!.init?.headers as Record<string, string>).authorization).toBe(`Bearer ${SECRET}`);
    expect(r.calls[0]!.init?.redirect).toBe("error");
    expect(r.calls[0]!.init?.signal).toBeInstanceOf(AbortSignal);
    expect(r.sleeps).toEqual([]);
  });

  it("one bad ask then a good one: passes, after waiting 35 s, and says what the first ask saw", async () => {
    const r = await alarm([json(200, good(3000)), json(200, good(90))]);
    expect(r.code).toBe(0);
    expect(r.sleeps).toEqual([SEARCH_RETRY_AFTER_MS]);
    expect(SEARCH_RETRY_AFTER_MS).toBe(35_000);
    expect(r.out[0]).toBe("ok: search took 90 ms (limit 1000 ms)");
    expect(r.out[1]).toBe("note: the first ask was bad: search took 3000 ms (limit 1000 ms; vector 1500 ms, text 3000 ms)");
  });

  it("both asks bad: the job fails, with each ask's reasons, in the log and the step summary", async () => {
    const r = await alarm([json(503, { database: "ok", searchProbe: { status: "timeout", ageMs: 1 } }), json(200, good(1800))]);
    expect(r.code).toBe(1);
    expect(r.calls).toHaveLength(2);
    expect(r.out.filter((l) => l.startsWith("ALARM:"))).toEqual([
      "ALARM: first ask: the search probe timed out (the service's limit is 5 s)",
      "ALARM: second ask: search took 1800 ms (limit 1000 ms; vector 900 ms, text 1800 ms)",
    ]);
    expect(r.out.at(-1)).toContain("## Search alarm");
  });

  it("unreachable twice: fails, saying only the kind", async () => {
    const r = await alarm([unreachable, unreachable]);
    expect(r.code).toBe(1);
    expect(r.out[0]).toBe("ALARM: first ask: no answer: network error (ECONNREFUSED)");
  });

  it("MAX_MS=0 forces a failure on a fast, healthy service, through both asks (the forced run)", async () => {
    const r = await alarm([json(200, good(5)), json(200, good(5))], { MAX_MS: "0" });
    expect(r.code).toBe(1);
    expect(r.calls).toHaveLength(2);
    expect(r.out.filter((l) => l.startsWith("ALARM:"))).toEqual(["ALARM: first ask: forced check (MAX_MS=0)", "ALARM: second ask: forced check (MAX_MS=0)"]);
  });

  it("a 401 fails at once, without a second ask", async () => {
    const r = await alarm([json(401, { error: "unauthorized" })]);
    expect(r.code).toBe(1);
    expect(r.calls).toHaveLength(1);
    expect(r.sleeps).toEqual([]);
  });

  it("missing or bad settings fail by name, with no request", async () => {
    for (const [env, reason] of [
      [{ CRAWL_ALARM_URL: "" }, "CRAWL_ALARM_URL is not set (a repository secret)"],
      [{ CRAWL_ALARM_SECRET: undefined }, "CRAWL_ALARM_SECRET is not set (a repository secret)"],
      [{ CRAWL_ALARM_URL: `ftp://${HOST}` }, "CRAWL_ALARM_URL must use https"],
      [{ MAX_MS: "fast" }, "MAX_MS must be a number of milliseconds, 0 or more"],
    ] as const) {
      const r = await alarm([json(200, good())], env);
      expect(r.code).toBe(1);
      expect(r.out[0]).toBe(`ALARM: ${reason}`);
      expect(r.calls).toHaveLength(0);
    }
  });

  it("a fetch that throws something odd still fails without printing it", async () => {
    const odd = () => {
      throw new Error(`sync ${URL_} ${SECRET}`);
    };
    expect((await alarm([odd, odd])).code).toBe(1);
  });
});

// ---------------------------------------------------------------------------------------------
// The entry, run by bare Node, against the real service on a throwaway database
// ---------------------------------------------------------------------------------------------

let db: TestDatabase;
const searchSecret = testSecret();
const healthSecret = testSecret();
let port = 0;
let service: ReturnType<typeof createSearchService>;

beforeAll(async () => {
  db = await createTestDatabase("be11e_search_alarm");
  await seedProbeCorpus(db.sql);
  service = createSearchService({ sql: db.sql, embedder: null, secret: searchSecret, healthSecret, log: () => {}, limits: { searchProbeRefreshMs: 0 } });
  await new Promise<void>((r) => service.server.listen(0, "127.0.0.1", r));
  port = (service.server.address() as { port: number }).port;
}, 60_000);

afterAll(async () => {
  await service?.close(1_000);
  await db?.drop();
});

/** `node scripts/alarm/search-alarm.mjs` with exactly these variables (plus PATH), as the workflow runs it. */
function entry(env: Record<string, string>): Promise<{ code: number | null; out: string }> {
  return new Promise((resolve) => {
    const childEnv = { PATH: process.env.PATH ?? "", ...env } as unknown as NodeJS.ProcessEnv;
    const child = spawn(process.execPath, ["scripts/alarm/search-alarm.mjs"], { cwd: process.cwd(), env: childEnv, stdio: "pipe" });
    let out = "";
    child.stdout.on("data", (c: Buffer) => (out += c.toString()));
    child.stderr.on("data", (c: Buffer) => (out += c.toString()));
    child.on("exit", (code) => resolve({ code, out }));
  });
}

describe("search-alarm.mjs, spawned with bare Node against the service", () => {
  it("a real probe on the synthetic corpus: exit 0, one line, nothing secret printed", async () => {
    const r = await entry({ CRAWL_ALARM_URL: `http://127.0.0.1:${port}`, CRAWL_ALARM_SECRET: healthSecret });
    expect(r.code, r.out).toBe(0);
    expect(r.out.trim()).toMatch(/^ok: search took \d+ ms \(limit 1000 ms\)$/);
    for (const s of ["127.0.0.1", String(port), healthSecret]) expect(r.out).not.toContain(s);
  }, 30_000);

  it("the search secret instead of the health secret: exit 1 (401), no second ask", async () => {
    const r = await entry({ CRAWL_ALARM_URL: `http://127.0.0.1:${port}`, CRAWL_ALARM_SECRET: searchSecret });
    expect(r.code).toBe(1);
    expect(r.out).toMatch(/^ALARM: health refused the secret \(401\)/);
    for (const s of ["127.0.0.1", String(port), searchSecret, healthSecret]) expect(r.out).not.toContain(s);
  }, 30_000);
});

describe(".github/workflows/search-alarm.yml keeps crawl-alarm's rules", () => {
  it("pins every action by commit, reads contents only, runs bare Node, reuses the two secrets, prints nothing", async () => {
    const text = await readFile(path.join(process.cwd(), ".github", "workflows", "search-alarm.yml"), "utf8");
    const code = text.replace(/^\s*#.*$/gm, "");
    const uses = [...code.matchAll(/uses:\s*(\S+)/g)].map((m) => m[1]!);
    expect(uses.length).toBeGreaterThan(0);
    for (const u of uses) expect(u, u).toMatch(/^[\w.-]+\/[\w.-]+@[0-9a-f]{40}$/);
    expect(code).toMatch(/^permissions:\n {2}contents: read\n\n/m);
    expect(code).toMatch(/timeout-minutes: [1-3]\n/);
    expect(code).toMatch(/cron: "\d+ \*\/2 \* \* \*"/);
    // Only our repo runs it (#199): a fork's job is skipped, so it neither fails nor reads a secret.
    // Exactly one `if:`, at job level, and it names the repository, never a secret.
    const ifs = [...code.matchAll(/^(\s*)if:\s*(.+)$/gm)].map((m) => [m[1]!.length, m[2]!.trim()]);
    expect(ifs).toEqual([[4, "github.repository == 'RubenSousaDinis/jobs-rag'"]]);
    const runs = [...code.matchAll(/run:\s*(.+)/g)].map((m) => m[1]!.trim());
    expect(runs).toEqual(["node scripts/alarm/search-alarm.mjs"]);
    for (const banned of ["setup-node", "npx", "pnpm", "npm ", "curl", "wget", "echo", "set -x"]) expect(code).not.toContain(banned);
    const secretLines = code.split("\n").filter((l) => l.includes("secrets."));
    expect(secretLines.map((l) => l.trim())).toEqual([
      "CRAWL_ALARM_URL: ${{ secrets.CRAWL_ALARM_URL }}",
      "CRAWL_ALARM_SECRET: ${{ secrets.CRAWL_ALARM_SECRET }}",
    ]);
    // The header states the minutes it spends.
    expect(text).toMatch(/minutes a month/);
  });
});
