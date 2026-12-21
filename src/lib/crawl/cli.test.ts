// `pnpm crawl`'s arguments and its `--boards` list (PR 13c, #199): a fork crawls only the boards it
// chose, and a slug the database doesn't know stops the run before any request.

import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { parseCrawlArgs, resolveBoards, UnknownBoardsError } from "./cli";
import { createTestDatabase, type TestDatabase } from "../db/test-support/db";

describe("parseCrawlArgs", () => {
  it("leaves the board list unset by default, so the full crawl is unchanged", () => {
    expect(parseCrawlArgs(["--limit", "20"])).toMatchObject({ limit: 20, boards: null, fixtures: null });
  });

  it("reads --boards as a comma-separated list of slugs, trimmed and deduplicated", () => {
    expect(parseCrawlArgs(["--boards", "acme, globex,acme", "--no-embed"]).boards).toEqual(["acme", "globex"]);
  });

  it("refuses an empty or implausible --boards list", () => {
    expect(() => parseCrawlArgs(["--boards"])).toThrow(/--boards needs/);
    expect(() => parseCrawlArgs(["--boards", " , "])).toThrow(/--boards needs/);
    expect(() => parseCrawlArgs(["--boards", "acme,a/b"])).toThrow(/not a board slug: "a\/b"/);
  });

  it("refuses --boards with --fixtures: a fixture run's boards are its files", () => {
    expect(() => parseCrawlArgs(["--boards", "acme", "--fixtures", "fixtures/synthetic"])).toThrow(/--boards and --fixtures/);
  });
});

describe("resolveBoards", () => {
  let db: TestDatabase;

  beforeAll(async () => {
    db = await createTestDatabase("crawl_cli");
  }, 60_000);

  afterAll(async () => {
    await db?.drop();
  });

  beforeEach(async () => {
    await db.reset();
    await db.sql`insert into companies (slug, source) values ('acme', 'openroles'), ('globex', 'seed')`;
    await db.sql`insert into companies (slug, source, status) values ('initech', 'openroles', 'blocked')`;
  });

  it("returns the chosen boards when the database knows every one", async () => {
    expect(await resolveBoards(db.sql, ["globex", "acme"])).toEqual(["globex", "acme"]);
  });

  it("names every unknown slug and says how to add it", async () => {
    const err = await resolveBoards(db.sql, ["acme", "umbrella", "hooli"]).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(UnknownBoardsError);
    expect((err as Error).message).toMatch(/unknown board slugs?: umbrella, hooli/);
    expect((err as Error).message).toMatch(/pnpm tenants:sync/);
  });

  it("refuses a blocked board: a takedown is not undone by naming it", async () => {
    await expect(resolveBoards(db.sql, ["acme", "initech"])).rejects.toThrow(/blocked: initech/);
  });
});
