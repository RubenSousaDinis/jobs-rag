// The free retry's row under concurrency, against a real Postgres. PR 7j. What the page does with it
// is in src/app/search/page.retry.test.ts.

import { afterAll, beforeAll, expect, it } from "vitest";
import { createTestDatabase, type TestDatabase } from "../db/test-support/db";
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

it("a retry not used within a minute is gone", async () => {
  const key = searchRetryKey(env, "203.0.113.9", { q: "y" }, NOW)!;
  await grantRetry(tdb.sql, key, NOW);
  expect(await takeRetry(tdb.sql, key, NOW + 60_000)).toBe(false);
});

it("no secret, no key: no retry can be granted", () => {
  expect(searchRetryKey({}, "203.0.113.9", { q: "x" }, NOW)).toBeNull();
});
