import { readFileSync } from "node:fs";
import path from "node:path";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { createTestDatabase, snapshot, type TestDatabase } from "../db/test-support/db";
import { isPlausibleSlug, parseSeeds, parseTenants, syncTenants } from "./tenants";

describe("parseTenants", () => {
  it("keeps live slugs only, trimmed, deduplicated and sorted; counts the rest", () => {
    const parsed = parseTenants([
      { slug: "beta", status: "live", first_seen_at: "2026-01-01" },
      { slug: " alpha ", status: "live" },
      { slug: "alpha", status: "live" },
      { slug: "gone", status: "dead" },
      { slug: "bad/slug", status: "live" },
      { nope: true },
    ]);
    expect(parsed).toEqual({ live: ["alpha", "beta"], notLive: 1, invalid: 2 });
  });

  it("refuses a body that isn't an array", () => {
    expect(() => parseTenants({ tenants: [] })).toThrow(/array/);
  });
});

describe("parseSeeds", () => {
  it("reads one slug per line and ignores comments and blank lines", () => {
    expect(parseSeeds("# header\n\nbeta\nalpha  # why it's here\r\nalpha\n")).toEqual(["alpha", "beta"]);
  });

  it("refuses a line that isn't a slug", () => {
    expect(() => parseSeeds("two words\n")).toThrow(/not a board slug/);
  });

  it("the committed seeds file parses (and starts empty)", () => {
    const text = readFileSync(path.join(process.cwd(), "seeds", "ashby-extra.txt"), "utf8");
    expect(parseSeeds(text)).toEqual([]);
  });

  it.each<[string, boolean]>([
    ["fira-health", true],
    ["", false],
    ["a b", false],
    ["a/b", false],
    ["a?b", false],
  ])("isPlausibleSlug(%j) = %s", (slug, ok) => {
    expect(isPlausibleSlug(slug)).toBe(ok);
  });
});

describe("syncTenants", () => {
  let db: TestDatabase;

  beforeAll(async () => {
    db = await createTestDatabase("tenants");
  }, 60_000);

  afterAll(async () => {
    await db?.drop();
  });

  beforeEach(async () => {
    await db.reset();
  });

  it("inserts openroles and seed slugs; a slug in both is openroles", async () => {
    const result = await syncTenants(db.sql, ["alpha", "beta"], ["beta", "gamma"]);
    expect(result).toEqual({ openrolesInserted: 2, seedInserted: 1, alreadyKnown: 0 });
    const rows = await db.sql<{ slug: string; source: string; status: string }[]>`
      select slug, source, status from companies order by slug`;
    expect(rows).toEqual([
      { slug: "alpha", source: "openroles", status: "live" },
      { slug: "beta", source: "openroles", status: "live" },
      { slug: "gamma", source: "seed", status: "live" },
    ]);
  });

  it("running it twice changes nothing", async () => {
    await syncTenants(db.sql, ["alpha", "beta"], ["gamma"]);
    const before = await snapshot(db.sql);
    const again = await syncTenants(db.sql, ["alpha", "beta"], ["gamma"]);
    expect(again).toEqual({ openrolesInserted: 0, seedInserted: 0, alreadyKnown: 3 });
    expect(await snapshot(db.sql)).toEqual(before);
  });

  it("never touches an existing row: a dead or blocked board stays so, and a slug that leaves the list stays", async () => {
    await syncTenants(db.sql, ["alpha", "beta", "delta"], []);
    await db.sql`update companies set status = 'dead', consecutive_failures = 3 where slug = 'alpha'`;
    await db.sql`update companies set status = 'blocked' where slug = 'beta'`;
    const before = await snapshot(db.sql);

    // delta is gone from openroles (or marked dead there, which parseTenants drops).
    await syncTenants(db.sql, ["alpha", "beta"], []);

    expect(await snapshot(db.sql)).toEqual(before);
  });
});
