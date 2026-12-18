// Which example /match/example shows, read from the app database (PR 10l), against a real
// Postgres: its own throwaway database on the local Docker server, through the same `connect` the
// app uses. Fails (never skips) when Postgres is unreachable.
//
// Proves PRD 006's "20 loads add nothing to the ledger": loading reads one row and writes nothing,
// and makes no model call (load.ts imports no model client; page.test.tsx walks the imports).

import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { connect } from "../../db/client";
import { createTestDatabase, type TestDatabase } from "../../db/test-support/db";
import { packStrings, parseExample, type ExampleFile } from "./example";
import fallback from "./fallback.json";
import { loadExample, MATCH_LINK_READ_MS } from "./load";
import { readFileSync } from "node:fs";
import path from "node:path";
import { readNewestExample, saveExample, storedExampleFor } from "./store";

const committed = parseExample(fallback)!;
const todayFile = (madeAt: string, over: Partial<ExampleFile> = {}): ExampleFile => ({ ...committed, kind: "today", jobsAreReal: true, madeAt, ...over });
const NOW = new Date("2026-12-15T09:30:00.000Z");

let tdb: TestDatabase;
const readToday = () => readNewestExample(tdb.sql);

async function counts() {
  const [r] = await tdb.sql<{ usage: number; limits: number; examples: number }[]>`
    select (select count(*)::int from llm_usage) as usage, (select count(*)::int from rate_limits) as limits,
           (select count(*)::int from match_examples) as examples`;
  return r!;
}

beforeAll(async () => {
  tdb = await createTestDatabase("match_example");
}, 60_000);
afterAll(async () => {
  await tdb?.drop();
});
beforeEach(async () => {
  await tdb.sql`truncate match_examples restart identity`;
});

describe("the store", () => {
  it("saves one row per UTC day: a second save the same day keeps the first", async () => {
    expect(await saveExample(tdb.sql, todayFile("2026-12-15T06:00:00.000Z"))).toBe(true);
    expect(await saveExample(tdb.sql, todayFile("2026-12-15T07:00:00.000Z"))).toBe(false);
    expect(await storedExampleFor(tdb.sql, "2026-12-15")).toBe(true);
    expect(await storedExampleFor(tdb.sql, "2026-12-16")).toBe(false);
    expect((await counts()).examples).toBe(1);
    expect(parseExample(await readToday())!.madeAt).toBe("2026-12-15T06:00:00.000Z");
  });

  it("stores the packed form, and reads back the same example", async () => {
    const file = todayFile("2026-12-15T06:00:00.000Z");
    await saveExample(tdb.sql, file);
    const raw = await readToday();
    expect(raw).toHaveProperty("strings");
    expect(parseExample(raw)).toEqual(file);
    expect(JSON.stringify(raw).length).toBeLessThan(JSON.stringify(packStrings(file)).length + 1_000);
  });

  it("reads the newest day, whatever order the rows were written in", async () => {
    await saveExample(tdb.sql, todayFile("2026-12-15T06:00:00.000Z"));
    await saveExample(tdb.sql, todayFile("2026-12-14T06:00:00.000Z"));
    expect(parseExample(await readToday())!.madeAt).toBe("2026-12-15T06:00:00.000Z");
  });

  it("an empty table reads as null", async () => {
    expect(await readToday()).toBeNull();
  });
});

describe("loadExample, from the app database", () => {
  it("today's row when it is fresh", async () => {
    await saveExample(tdb.sql, todayFile("2026-12-15T06:10:00.000Z"));
    const e = await loadExample(NOW, readToday);
    expect(e.kind).toBe("today");
    expect(e.jobsAreReal).toBe(true);
    expect(e.madeAt).toBe("2026-12-15T06:10:00.000Z");
  });

  it("yesterday's row is still fresh; two days old falls back", async () => {
    await saveExample(tdb.sql, todayFile("2026-12-14T06:10:00.000Z"));
    expect((await loadExample(NOW, readToday)).kind).toBe("today");
    await tdb.sql`truncate match_examples`;
    await saveExample(tdb.sql, todayFile("2026-12-13T06:10:00.000Z"));
    expect((await loadExample(NOW, readToday)).kind).toBe("fallback");
  });

  it("an empty table: the fallback", async () => {
    expect(await loadExample(NOW, readToday)).toEqual(committed);
  });

  it("a row that fails the schema: the fallback, never a half-valid example", async () => {
    await tdb.sql`insert into match_examples (made_at, day, body) values (${NOW.toISOString()}::timestamptz, '2026-12-15', ${JSON.stringify({ kind: "today" })}::jsonb)`;
    expect((await loadExample(NOW, readToday)).kind).toBe("fallback");
  });

  it("a database that can't be reached: the fallback, not a throw", async () => {
    const down = connect("postgres://nobody:nothing@127.0.0.1:1/none", { max: 1, connectTimeoutSeconds: 1 });
    try {
      expect(await loadExample(NOW, () => readNewestExample(down.sql))).toEqual(committed);
    } finally {
      await down.close();
    }
  });

  it("a reader that throws synchronously: the fallback", async () => {
    expect(
      await loadExample(NOW, () => {
        throw new Error("APP_DATABASE_URL is not set");
      }),
    ).toEqual(committed);
  });

  it("20 loads write nothing: no ledger row, no limit row, no example row (PRD 006)", async () => {
    await saveExample(tdb.sql, todayFile("2026-12-15T06:10:00.000Z"));
    const before = await counts();
    for (let i = 0; i < 20; i++) expect((await loadExample(NOW, readToday)).kind).toBe("today");
    expect(await counts()).toEqual(before);
    expect(before).toEqual({ usage: 0, limits: 0, examples: 1 });
  });
});

describe("a capped read (/match's link text, CTO review round 1)", () => {
  it("a read that hangs: the fallback once the cap has passed, not when the read gives up", async () => {
    const t0 = performance.now();
    const e = await loadExample(NOW, () => new Promise(() => {}), { timeoutMs: MATCH_LINK_READ_MS });
    const ms = performance.now() - t0;
    expect(e).toEqual(committed);
    expect(ms).toBeGreaterThanOrEqual(MATCH_LINK_READ_MS - 5);
    expect(ms).toBeLessThan(MATCH_LINK_READ_MS + 150);
  });

  it("a read inside the cap is used", async () => {
    await saveExample(tdb.sql, todayFile("2026-12-15T06:10:00.000Z"));
    expect((await loadExample(NOW, readToday, { timeoutMs: MATCH_LINK_READ_MS })).kind).toBe("today");
  });

  it("the cap is at most 300 ms, and /match passes it", () => {
    expect(MATCH_LINK_READ_MS).toBeLessThanOrEqual(300);
    const page = readFileSync(path.join(process.cwd(), "src", "app", "match", "page.tsx"), "utf8");
    expect(page).toMatch(/loadExample\(now, undefined, \{ timeoutMs: MATCH_LINK_READ_MS \}\)/);
  });
});
