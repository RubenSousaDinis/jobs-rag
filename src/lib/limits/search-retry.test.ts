// The free retry's row under concurrency, against a real Postgres. PR 7j. What the page does with it
// is in src/app/search/page.retry.test.ts.

import { afterAll, beforeAll, expect, it } from "vitest";
import { createTestDatabase, type TestDatabase } from "../db/test-support/db";
import { pruneRateLimits } from "./rate-limit";
import { grantRetry, searchRetryKey, takeRetry } from "./search-retry";

const env = { IP_HASH_SECRET: "test-only-secret-0123456789abcdef0123456789" };
const NOW = Date.parse("2026-12-25T12:00:00Z");
let tdb: TestDatabase;

beforeAll(async () => {
  tdb = await createTestDatabase("searchretry", { max: 10 });
});
afterAll(async () => {
  await tdb?.drop();
});

it("ten requests at once for one retry: one gets it", async () => {
  const key = searchRetryKey(env, "203.0.113.9", { q: "x" }, NOW)!;
  expect(await grantRetry(tdb.sql, key, NOW)).toBe(true);
  const taken = await Promise.all(Array.from({ length: 10 }, () => takeRetry(tdb.sql, key, NOW + 1_000)));
  expect(taken.filter(Boolean)).toHaveLength(1);
});

it("a retry lasts at least a minute and never more than two", async () => {
  const key = searchRetryKey(env, "203.0.113.9", { q: "y" }, NOW)!;
  await grantRetry(tdb.sql, key, NOW + 59_000);
  expect(await takeRetry(tdb.sql, key, NOW + 120_000)).toBe(false);
  // Granted at the end of a minute, it still lasts one.
  expect(await takeRetry(tdb.sql, key, NOW + 119_000)).toBe(true);
});

it("no secret, no key: no retry can be granted", () => {
  expect(searchRetryKey({}, "203.0.113.9", { q: "x" }, NOW)).toBeNull();
});

it("a grant deletes run-out retries, at most 100 at a time, and no other counter", async () => {
  await tdb.sql`truncate rate_limits`;
  await tdb.sql`insert into rate_limits select 'search_retry:old' || i, ${new Date(NOW - 120_000).toISOString()}::timestamptz, i % 2 from generate_series(1, 130) i`;
  await tdb.sql`insert into rate_limits values ('search:3600s:ip:x', ${new Date(NOW - 3_600_000).toISOString()}::timestamptz, 5), ('search_retry:live', ${new Date(NOW - 60_000).toISOString()}::timestamptz, 1)`;
  await grantRetry(tdb.sql, "search_retry:new", NOW);
  const left = await tdb.sql<{ key: string }[]>`select key from rate_limits where key not like 'search_retry:old%' order by key`;
  expect(left.map((r) => r.key).sort()).toEqual(["search:3600s:ip:x", "search_retry:live", "search_retry:new"]);
  expect((await tdb.sql`select 1 from rate_limits where key like 'search_retry:old%'`).length).toBe(30);
});

it("the day's first cleanup deletes every retry of an earlier day, and keeps the other counters", async () => {
  await tdb.sql`truncate rate_limits`;
  const midnight = Date.parse("2026-12-26T00:00:00Z");
  await tdb.sql`insert into rate_limits values
    ('search_retry:a', '2026-12-25T23:59:00Z', 1), ('search_retry:b', '2026-12-26T00:00:00Z', 1), ('search:86400s:global', '2026-12-25T00:00:00Z', 7)`;
  await pruneRateLimits(tdb.sql, midnight + 5_000);
  const left = await tdb.sql<{ key: string }[]>`select key from rate_limits`;
  expect(left.map((r) => r.key).sort()).toEqual(["search:86400s:global", "search_retry:b"]);
});
