// `pnpm crawl --refetch`: how a normaliser fix reaches stored rows. PR 2c; spec §5.3.
// Same setup as crawl.test.ts: a real Postgres (own database) and a fake Ashby.
//
// "Stored by the old rule" is made real, not faked in SQL: the first crawl runs with the
// normalisers wrapped to answer as the rule before the fix did (Jersey City also tagged JE; a
// workplace the old rule missed), so the stored row, its content_hash and its chunks are exactly
// what that rule wrote. Then the wrapper is switched off, as deploying the fix does.

import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { runCrawl, type CrawlOptions, type Embedder } from "./crawl";
import { board, fakeEmbedder, FakeAshby, instantClock, job, jobsFor, uuid } from "./test-support/boards";
import { createTestDatabase, snapshot, type TestDatabase } from "../db/test-support/db";

const oldRule = vi.hoisted(() => ({ jersey: false, workplace: false }));

vi.mock("../normalise/location", async (importActual) => {
  const actual = await importActual<typeof import("../normalise/location")>();
  return {
    ...actual,
    normaliseLocation: (input: Parameters<typeof actual.normaliseLocation>[0]) => {
      const tags = actual.normaliseLocation(input);
      // Before PR 2c, "Jersey City, NJ" was also tagged with Jersey, the Channel Island.
      if (!oldRule.jersey || !/jersey/i.test(input.location)) return tags;
      return { ...tags, countries: [...new Set([...tags.countries, "JE"])].sort() };
    },
  };
});

vi.mock("../normalise/workplace", async (importActual) => {
  const actual = await importActual<typeof import("../normalise/workplace")>();
  return {
    ...actual,
    // A rule that didn't recognise the workplace: the facts chunk then says nothing about it.
    normaliseWorkplace: (input: Parameters<typeof actual.normaliseWorkplace>[0]) =>
      oldRule.workplace ? null : actual.normaliseWorkplace(input),
  };
});

let db: TestDatabase;
let ashby: FakeAshby;
/** The If-None-Match header of every board (API) request, in order (null when absent). */
let conditional: (string | null)[];

beforeAll(async () => {
  db = await createTestDatabase("refetch");
}, 60_000);

afterAll(async () => {
  await db?.drop();
});

beforeEach(async () => {
  await db.reset();
  ashby = new FakeAshby();
  conditional = [];
  oldRule.jersey = false;
  oldRule.workplace = false;
});

function crawl(opts: CrawlOptions & { embed?: Embedder } = {}) {
  const { embed, ...options } = opts;
  const fetch: typeof globalThis.fetch = (input, init) => {
    if (init?.method !== "HEAD") conditional.push(new Headers(init?.headers).get("if-none-match"));
    return ashby.fetch(input, init);
  };
  return runCrawl({ sql: db.sql, fetch, clock: instantClock(), embed }, { minGapMs: 0, ...options });
}

interface ChunkState {
  id: number;
  hash: string;
  heading: string;
  text: string;
  embedding: string | null;
  model: string;
  xmin: string;
  countries: string[];
  regions: string[];
  workplace: string | null;
}

const chunksOf = (jobId: string) =>
  db.sql<ChunkState[]>`
    select id::int as id, hash, heading, text, embedding::text as embedding, model, xmin::text as xmin,
           countries, regions, workplace
    from chunks where job_id = ${jobId} order by position`;

const jobOf = async (id: string) => {
  const [row] = await db.sql<{ countries: string[]; regions: string[]; workplace: string | null; content_hash: string; xmin: string }[]>`
    select countries, regions, workplace, content_hash, xmin::text as xmin from jobs where id = ${id}`;
  if (!row) throw new Error(`no job ${id}`);
  return row;
};

/** What must never change under a re-normalise: identity, text, hash and vector of every chunk. */
const immutable = (rows: readonly ChunkState[]) => rows.map(({ id, hash, heading, text, embedding, model }) => ({ id, hash, heading, text, embedding, model }));

const JERSEY = uuid(1);
const LISBON = uuid(2);

/** Jersey City stored with JE; with `workplace`, both jobs also stored with no workplace. */
async function storedByOldRule(embed: Embedder, opts: { workplace?: boolean } = {}): Promise<void> {
  await db.sql`insert into companies (slug, source) values ('acme', 'openroles')`;
  ashby.boards.set(
    "acme",
    board([
      job({ id: JERSEY, title: "Backend Engineer", location: "Jersey City, NJ", country: "United States" }),
      job({ id: LISBON, title: "Data Engineer", location: "Lisbon, Portugal", country: "Portugal" }),
    ]),
  );
  oldRule.jersey = true;
  oldRule.workplace = opts.workplace ?? false;
  const first = await crawl({ embed });
  expect(first.status).toBe("ok");
  oldRule.jersey = false;
  oldRule.workplace = false;
}

describe("crawl --refetch (PR 2c)", () => {
  it("sends no If-None-Match; a normal crawl sends the stored ETag and gets 304", async () => {
    await storedByOldRule(fakeEmbedder());
    conditional = [];

    const normal = await crawl();
    expect(conditional).toHaveLength(1);
    expect(conditional[0]).toMatch(/.+/);
    expect(normal.counters).toMatchObject({ notModified: 1, jobsUpdated: 0 });

    conditional = [];
    const refetch = await crawl({ refetch: true });
    expect(conditional).toEqual([null]);
    expect(refetch.counters).toMatchObject({ ok: 1, notModified: 0 });
  });

  it("a tags-only fix rewrites jobs and every chunk's filter columns; hashes and vectors stay byte-identical; nothing is embedded", async () => {
    oldRule.workplace = false;
    const embed = fakeEmbedder();
    await db.sql`insert into companies (slug, source) values ('acme', 'openroles')`;
    ashby.boards.set(
      "acme",
      board([
        job({ id: JERSEY, location: "Jersey City, NJ", country: "United States" }),
        job({ id: LISBON, title: "Data Engineer", location: "Lisbon, Portugal", country: "Portugal" }),
      ]),
    );
    oldRule.jersey = true;
    await crawl({ embed });
    oldRule.jersey = false;

    const jobBefore = await jobOf(JERSEY);
    const chunksBefore = await chunksOf(JERSEY);
    expect(jobBefore.countries).toEqual(["JE", "US"]);
    expect(chunksBefore).toHaveLength(4);
    for (const c of chunksBefore) expect(c.countries).toEqual(["JE", "US"]);
    expect(chunksBefore.every((c) => c.embedding !== null)).toBe(true);

    // Without --refetch the fix never arrives: the board answers 304.
    await crawl({ embed });
    expect((await jobOf(JERSEY)).countries).toEqual(["JE", "US"]);

    embed.calls.length = 0;
    const summary = await crawl({ embed, refetch: true });

    expect(summary.status).toBe("ok");
    expect(summary.boards[0]).toMatchObject({ updates: 1, unchanged: 1, chunksEmbed: 0, chunksInsert: 0, chunksDelete: 0 });
    expect(embed.calls).toHaveLength(0);
    expect(summary.counters).toMatchObject({ jobsUpdated: 1, chunksEmbedded: 0, embedTokens: 0 });

    const jobAfter = await jobOf(JERSEY);
    expect(jobAfter.countries).toEqual(["US"]);
    expect(jobAfter.content_hash).not.toBe(jobBefore.content_hash);
    const chunksAfter = await chunksOf(JERSEY);
    for (const c of chunksAfter) {
      expect(c.countries).toEqual(jobAfter.countries);
      expect(c.regions).toEqual(jobAfter.regions);
    }
    expect(immutable(chunksAfter)).toEqual(immutable(chunksBefore));
  });

  it("an unchanged job is not rewritten: its chunks keep their row versions, its row only gets last_seen_at", async () => {
    await storedByOldRule(fakeEmbedder());
    const jobBefore = await jobOf(LISBON);
    const chunksBefore = await chunksOf(LISBON);
    const [rowBefore] = await db.sql<Record<string, unknown>[]>`select * from jobs where id = ${LISBON}`;

    await crawl({ refetch: true });

    const chunksAfter = await chunksOf(LISBON);
    expect(chunksAfter.map((c) => c.xmin)).toEqual(chunksBefore.map((c) => c.xmin));
    const [rowAfter] = await db.sql<Record<string, unknown>[]>`select * from jobs where id = ${LISBON}`;
    // Every crawl touches last_seen_at of a job it still sees (spec §5.3); nothing else moves.
    const withoutSeen = (row: Record<string, unknown>) => Object.fromEntries(Object.entries(row).filter(([k]) => k !== "last_seen_at"));
    expect(withoutSeen(rowAfter!)).toEqual(withoutSeen(rowBefore!));
    expect(rowAfter!.last_seen_at).not.toEqual(rowBefore!.last_seen_at);
    expect((await jobOf(LISBON)).content_hash).toBe(jobBefore.content_hash);
  });

  it("a fix that changes the facts chunk's text (workplace) re-embeds only that chunk", async () => {
    const embed = fakeEmbedder();
    await storedByOldRule(embed, { workplace: true });
    const before = await chunksOf(LISBON);
    expect(before.every((c) => c.workplace === null)).toBe(true);

    embed.calls.length = 0;
    const summary = await crawl({ embed, refetch: true });

    expect(summary.status).toBe("ok");
    // Both jobs' facts chunks now say "on-site": one input each, nothing else.
    expect(embed.calls.flat()).toHaveLength(2);
    for (const input of embed.calls.flat()) expect(input).toMatch(/› Facts\n\n.*The job is on-site\./);
    expect(summary.counters.chunksEmbedded).toBe(2);

    const after = await chunksOf(LISBON);
    expect(after).toHaveLength(4);
    const changed = after.filter((c, i) => c.hash !== before[i]?.hash);
    expect(changed).toHaveLength(1);
    expect(changed[0]?.heading).toMatch(/› Facts$/);
    expect(changed[0]?.embedding).not.toBeNull();
    // The three description chunks: same rows, same text, same vectors.
    const isFacts = (c: ChunkState) => c.heading.endsWith("› Facts");
    expect(immutable(after.filter((c) => !isFacts(c)))).toEqual(immutable(before.filter((c) => !isFacts(c))));
    for (const c of after) expect(c.workplace).toBe("onsite");
  });

  it("a second --refetch writes nothing: no job updated, no chunk row version moves", async () => {
    await storedByOldRule(fakeEmbedder());
    await crawl({ refetch: true });
    const xminsBefore = [...(await chunksOf(JERSEY)), ...(await chunksOf(LISBON))].map((c) => c.xmin);
    const embed = fakeEmbedder();

    const second = await crawl({ embed, refetch: true });

    expect(second.counters).toMatchObject({ ok: 1, jobsUpdated: 0, jobsAdded: 0, jobsDeleted: 0, chunksEmbedded: 0 });
    expect(embed.calls).toHaveLength(0);
    expect([...(await chunksOf(JERSEY)), ...(await chunksOf(LISBON))].map((c) => c.xmin)).toEqual(xminsBefore);
  });

  it("--refetch --dry-run writes nothing", async () => {
    await storedByOldRule(fakeEmbedder());
    const before = await snapshot(db.sql);

    const summary = await crawl({ refetch: true, dryRun: true });

    expect(summary.counters).toMatchObject({ ok: 1, jobsUpdated: 1 });
    expect(await snapshot(db.sql)).toEqual(before);
  });

  it("keeps the 20% delete guard: a refetched board that lost most of its jobs deletes nothing", async () => {
    await db.sql`insert into companies (slug, source) values ('acme', 'openroles')`;
    ashby.boards.set("acme", board(jobsFor("acme", 100, 10)));
    await crawl();

    ashby.boards.set("acme", board(jobsFor("acme", 100, 7)));
    const summary = await crawl({ refetch: true });

    expect(summary.status).toBe("aborted");
    expect(summary.error).toMatch(/over the 20% guard; nothing deleted/);
    const [row] = await db.sql<{ n: number }[]>`select count(*)::int as n from jobs`;
    expect(row?.n).toBe(10);
  });

  it("a board that fails under --refetch keeps its stored ETag", async () => {
    await storedByOldRule(fakeEmbedder());
    const [before] = await db.sql<{ etag: string | null }[]>`select etag from companies where slug = 'acme'`;
    expect(before?.etag).toMatch(/.+/);

    ashby.boards.set("acme", 503);
    const summary = await crawl({ refetch: true });

    expect(summary.boards[0]).toMatchObject({ action: "error" });
    const [after] = await db.sql<{ etag: string | null }[]>`select etag from companies where slug = 'acme'`;
    expect(after?.etag).toBe(before?.etag);
  });

  it("refuses to run beside another crawl: the same lock", async () => {
    const { tryLock } = await import("./store");
    const unlock = await tryLock(db.sql);
    try {
      const summary = await crawl({ refetch: true });
      expect(summary).toMatchObject({ status: "failed", error: "another crawl holds the lock" });
    } finally {
      await unlock?.();
    }
  });
});
