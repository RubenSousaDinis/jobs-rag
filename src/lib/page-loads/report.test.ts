// What `pnpm visits` reads and prints. PR 13e, #10.

import { afterAll, beforeAll, expect, it } from "vitest";
import { createTestDatabase, type TestDatabase } from "../db/test-support/db";
import { formatReport, parseDays } from "./report";
import { readPageLoads } from "./store";

let db: TestDatabase;
beforeAll(async () => {
  db = await createTestDatabase("visits");
  await db.sql`insert into page_loads values
    ('2027-01-13', '/', '(none)', 9),
    ('2027-01-14', '/', 'www.linkedin.com', 2), ('2027-01-14', '/about', 'www.linkedin.com', 3), ('2027-01-14', '/about', '(none)', 1),
    ('2027-01-15', '/', '(own)', 12)`;
});
afterAll(() => db.drop());

it("adds up the last 2 days by path and by referrer, newest day first, most loads first", async () => {
  const report = formatReport(await readPageLoads(db.sql, "2027-01-15", 2), 2);
  expect(report.split("\n\n").slice(0, 3)).toEqual([
    "Page loads in the last 2 UTC days, today included. The counts are approximate (see the end).",
    ["By day and path", "2027-01-15     12  /", "2027-01-14      4  /about", "2027-01-14      2  /"].join("\n"),
    ["By day and referring site or app", "2027-01-15     12  (own)", "2027-01-14      5  www.linkedin.com", "2027-01-14      1  (none)"].join("\n"),
  ]);
  expect(report).toContain("Why approximate:");
});

it("says so when there is nothing", async () => {
  expect(formatReport(await readPageLoads(db.sql, "2026-01-01", 7), 7)).toContain("No page load was counted in these days.");
});

it("--days is a whole number from 1 to 3650, 14 when not given", () => {
  expect(parseDays([])).toBe(14);
  expect(parseDays(["--days", "30"])).toBe(30);
  expect(parseDays(["--days=1"])).toBe(1);
  for (const bad of ["0", "-1", "1.5", "x", "", "3651"]) expect(() => parseDays([`--days=${bad}`]), bad).toThrow("--days");
  expect(() => parseDays(["--day", "3"])).toThrow();
});
