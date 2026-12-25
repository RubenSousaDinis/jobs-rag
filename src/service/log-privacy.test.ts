// The search service's whole output holds no request body or query text. PR 1b (plan, "Carried
// from PR 10a": the three phrases drafted from a CV pass through the service with the cache off).
//
// server.test.ts checks the log function the service is handed. This runs the real entry
// (the container's start command, read from the Dockerfile) against a throwaway database holding the synthetic
// fixture corpus, captures everything the process writes to stdout and stderr, sends requests
// carrying a marker in every place a visitor controls (the query with `noCache: true` as the match
// sends it, the filters, a malformed body, the bearer header, the path, the query string), then
// stops it and looks for the marker.

import { spawn, type ChildProcess } from "node:child_process";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createTestDatabase, type TestDatabase } from "../lib/db/test-support/db";
import { loadFixtureCorpus } from "../lib/rag/test-support/corpus";
import { postResidence, postSearch, request, sleep, testSecret } from "./test-support/http";
import { shippedCommand } from "./test-support/shipped-command";

const MARKER = "MARKER-svc-log-7e2a";
const JOB_ID = "5a6c0de0-1111-4222-8333-944455556666";

let tdb: TestDatabase;
let child: ChildProcess;
let output = "";
let port = 0;
const secret = testSecret();

beforeAll(async () => {
  tdb = await createTestDatabase("svclog");
  await loadFixtureCorpus(tdb.sql);
  const [bin, ...args] = shippedCommand("service");
  // Only PATH is inherited, this Node first: no key from the developer's environment reaches the child.
  const env = { PATH: `${path.dirname(process.execPath)}${path.delimiter}${process.env.PATH ?? ""}`, DATABASE_URL: tdb.url, SEARCH_SERVICE_SECRET: secret, SEARCH_SERVICE_PORT: "0" };
  child = spawn(bin!, args, { env: env as unknown as NodeJS.ProcessEnv, cwd: process.cwd(), stdio: "pipe" });
  child.stdout?.on("data", (c: Buffer) => (output += c.toString()));
  child.stderr?.on("data", (c: Buffer) => (output += c.toString()));
  for (let i = 0; i < 150 && port === 0; i++) {
    const m = /listening on port (\d+)/.exec(output);
    if (m) port = Number(m[1]);
    else await sleep(100);
  }
  if (port === 0) throw new Error(`service did not start: ${output}`);
}, 30_000);

afterAll(async () => {
  if (child && child.exitCode === null) {
    const exited = new Promise((r) => child.once("exit", r));
    child.kill("SIGTERM");
    await exited;
  }
  await tdb?.drop();
});

describe("the service process' output", () => {
  it("carries no query, filter, body, secret or path a request sent", async () => {
    const statuses = [
      (await postSearch(port, { query: `${MARKER} data engineer`, noCache: true, limit: 20 }, secret)).status,
      (await postSearch(port, { query: `postgres ${MARKER}`, mode: "text", filters: { countries: [MARKER] } }, secret)).status,
      (await postSearch(port, { query: MARKER, mode: MARKER }, secret)).status,
      (await postSearch(port, `{"query": "${MARKER}"`, secret)).status,
      (await postSearch(port, { query: MARKER }, `${MARKER}${"x".repeat(40)}`)).status,
      (await request(port, { path: `/v1/corpus?q=${MARKER}`, headers: { authorization: `Bearer ${secret}` } })).status,
      (await request(port, { path: `/${MARKER}` })).status,
      (await postResidence(port, { jobIds: [JOB_ID] }, secret)).status,
      (await postResidence(port, { jobIds: [JOB_ID, MARKER] }, secret)).status,
    ];
    // The requests reached the routes they meant to, so the lines below are about real handling.
    expect(statuses[0]).toBe(200);
    expect(statuses.slice(2, 5)).toEqual([400, 400, 401]);
    expect(statuses[6]).toBe(404);
    expect(statuses.slice(7)).toEqual([200, 400]);

    const exited = new Promise((r) => child.once("exit", r));
    child.kill("SIGTERM");
    await exited;

    const lines = output.trim().split("\n");
    // Every line opens with an ISO-8601 UTC timestamp (PR 5s): a failure read from the container's
    // log hours later has to say when it happened.
    const STAMP = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z /;
    expect(lines.filter((l) => !STAMP.test(l))).toEqual([]);
    // One line per request, plus start and stop: the test saw the real output, not an empty one.
    expect(lines.map((l) => l.replace(STAMP, "")).filter((l) => /^(GET|POST) /.test(l))).toHaveLength(9);
    expect(output).not.toContain(MARKER);
    expect(output).not.toContain(secret);
    expect(output).not.toContain("data engineer");
    expect(output).not.toContain(JOB_ID);
  }, 30_000);
});
