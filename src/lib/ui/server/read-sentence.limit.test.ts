// The parse limit as the page wires it, against a real Postgres: readSentence with no `limit`
// override, so the default `checkLimit(…, "parse", ip)` and the shared pool are what run. The other
// read-sentence tests pass their own limit and could not see this line go wrong (CTO review of PR 9c:
// "search" in place of "parse", or null in place of the address, survived every test).
// A fake client stands in for the model; no request leaves the machine.

import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { createTestDatabase, type TestDatabase } from "../../db/test-support/db";
import { visitorHash } from "../../limits/rate-limit";
import type { ParseClient } from "../../llm/parse/client-from-env";
import { PARSE_MODEL, type ParseResponse } from "../../llm/parse/request";
import type { ParseOutput } from "../../llm/parse/schema";
import { parseAddress } from "../address";
import { readSentence } from "./read-sentence";
import { checkLimit } from "./search-limit";

const SECRET = "test-only-secret-0123456789abcdef0123456789";
const IP_A = "203.0.113.9";
const IP_B = "198.51.100.4";

const output: ParseOutput = {
  semantic_query: "backend engineer",
  keywords: [],
  filters: {
    workplace: ["remote"],
    countries: [],
    regions: [],
    salary_min: null,
    seniority: [],
    function: ["engineering"],
    employment_type: [],
    posted_within_days: null,
    companies: [],
  },
  not_filterable: [],
};

const answer: ParseResponse = {
  model: PARSE_MODEL,
  usage: { input_tokens: 1_500, output_tokens: 200 },
  stop_reason: "end_turn",
  content: [{ type: "text", text: JSON.stringify(output) }],
};

let tdb: TestDatabase;
let env: Record<string, string>;
let calls = 0;

const client: ParseClient = {
  messages: {
    create: async () => {
      calls++;
      return answer;
    },
  },
};

async function read(q: string, ip: string | null) {
  return readSentence(parseAddress({ q }), false, { env, ip, now: new Date(), testState: null, client: () => client });
}

async function rows() {
  return tdb.sql<{ key: string; count: number }[]>`select key, count from rate_limits order by key`;
}

const hash = (ip: string) => visitorHash(env, ip, Date.now())!;

beforeAll(async () => {
  tdb = await createTestDatabase("readlimit");
  env = { DATABASE_URL: tdb.url, IP_HASH_SECRET: SECRET };
});
afterAll(async () => {
  await tdb?.drop();
});
beforeEach(async () => {
  await tdb.sql`truncate rate_limits, llm_usage, query_cache restart identity`;
  calls = 0;
});

describe("readSentence's default limit (the page's wiring)", () => {
  it("takes one parse slot under this address's hash, and none of the search's", async () => {
    const run = await read("remote backend engineer", IP_A);
    expect(run?.result.ok).toBe(true);
    expect(calls).toBe(1);
    expect(await rows()).toEqual([
      { key: "parse:3600s:ip:" + hash(IP_A), count: 1 },
      { key: "parse:86400s:global", count: 1 },
    ].sort((a, b) => a.key.localeCompare(b.key)));
    // The ledger row carries the limiter's hash for this address.
    const [usage] = await tdb.sql<{ ip_hash: string | null }[]>`select ip_hash from llm_usage`;
    expect(usage?.ip_hash).toBe(hash(IP_A));
  });

  it("a second address gets its own count; the same address adds to its own", async () => {
    await read("remote backend engineer", IP_A);
    await read("senior data engineer in Berlin", IP_B);
    await read("frontend engineer, remote", IP_A);
    const byKey = Object.fromEntries((await rows()).map((r) => [r.key, r.count]));
    expect(byKey).toEqual({
      ["parse:3600s:ip:" + hash(IP_A)]: 2,
      ["parse:3600s:ip:" + hash(IP_B)]: 1,
      "parse:86400s:global": 3,
    });
    expect(hash(IP_A)).not.toBe(hash(IP_B));
  });

  it("a cached sentence takes no slot", async () => {
    await read("remote backend engineer", IP_A);
    const again = await read("remote backend engineer", IP_A);
    expect(again?.result.ok && again.result.source).toBe("cache");
    expect(calls).toBe(1);
    expect(Object.fromEntries((await rows()).map((r) => [r.key, r.count]))["parse:86400s:global"]).toBe(1);
  });
});

describe("checkLimit", () => {
  it("counts the action it is given, not the search's", async () => {
    const result = await checkLimit({ env, sql: () => tdb.sql }, "cv_match", IP_A);
    expect(result.ok).toBe(true);
    const keys = (await rows()).map((r) => r.key);
    expect(keys.length).toBeGreaterThan(0);
    expect(keys.every((k) => k.startsWith("cv_match:"))).toBe(true);
    expect(keys.some((k) => k.endsWith(":ip:" + hash(IP_A)))).toBe(true);
  });
});
