// The crawl against a real Postgres (its own database, dropped afterwards) and a fake Ashby.
// PR 3. Every rule of spec §5.3 and §5.5 that writes or deletes has a test here.

import path from "node:path";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { DEAD_AFTER_404S, MAX_CONSECUTIVE_SKIPS } from "./decide";
import { crawlReportLines } from "./report";
import { runCrawl, type CrawlOptions, type Embedder } from "./crawl";
import { createFileFetch, fixtureSlugs } from "./file-fetch";
import { MIN_GAP_MS } from "./pacer";
import { tryLock } from "./store";
import {
  board,
  DEFAULT_SECTIONS,
  fakeEmbedder,
  FakeAshby,
  instantClock,
  job,
  jobsFor,
  uuid,
} from "./test-support/boards";
import { createTestDatabase, snapshot, type TestDatabase } from "../db/test-support/db";
import { VirtualClock } from "./test-support/virtual-clock";

let db: TestDatabase;
let ashby: FakeAshby;

beforeAll(async () => {
  db = await createTestDatabase("crawl");
}, 60_000);

afterAll(async () => {
  await db?.drop();
});

beforeEach(async () => {
  await db.reset();
  ashby = new FakeAshby();
});

async function addCompanies(...slugs: string[]): Promise<void> {
  for (const slug of slugs) await db.sql`insert into companies (slug, source) values (${slug}, 'openroles')`;
}

function crawl(opts: CrawlOptions & { embed?: Embedder; log?: (line: string) => void } = {}) {
  const { embed, log, ...options } = opts;
  return runCrawl({ sql: db.sql, fetch: ashby.fetch, clock: instantClock(), embed, log }, { minGapMs: 0, ...options });
}

const count = async (table: "jobs" | "chunks", where = db.sql``) => {
  const [row] = await db.sql<{ n: number }[]>`select count(*)::int as n from ${db.sql(table)} ${where}`;
  return row?.n ?? 0;
};

const chunkIds = async (jobId: string) =>
  (await db.sql<{ id: number }[]>`select id::int as id from chunks where job_id = ${jobId} order by id`).map((r) => r.id);

const company = async (slug: string) => {
  const [row] = await db.sql<
    { name: string | null; etag: string | null; status: string; consecutive_failures: number; page_404_streak: number; job_count: number; last_ok_at: string | null; last_crawled_at: string | null }[]
  >`select name, etag, status, consecutive_failures, page_404_streak, job_count, last_ok_at, last_crawled_at from companies where slug = ${slug}`;
  if (!row) throw new Error(`no company ${slug}`);
  return row;
};

const lastRun = async () => {
  const [row] = await db.sql<Record<string, unknown>[]>`select * from crawl_runs order by id desc limit 1`;
  if (!row) throw new Error("no crawl_runs row");
  return row;
};

/** Every input the fake embedder saw, flattened. */
const embedded = (e: ReturnType<typeof fakeEmbedder>) => e.calls.flat();

describe("a 200 board", () => {
  it("inserts listed jobs with their chunks and filter columns, never unlisted jobs, and records the run", async () => {
    await addCompanies("acme");
    ashby.boards.set("acme", board([job({ id: uuid(1) }), job({ id: uuid(2), title: "Data Engineer" }), job({ id: uuid(3), isListed: false })]));

    const summary = await crawl();

    expect(summary.status).toBe("ok");
    expect(await count("jobs")).toBe(2);
    expect(await count("jobs", db.sql`where id = ${uuid(3)}`)).toBe(0);
    // Facts chunk + three sections per job, none embedded (no embedder): all pending.
    expect(await count("chunks")).toBe(8);
    expect(await count("chunks", db.sql`where embedding is null`)).toBe(8);
    expect(summary.chunksPending).toBe(8);

    const [mismatch] = await db.sql<{ n: number }[]>`
      select count(*)::int as n from chunks c join jobs j on j.id = c.job_id
      where (c.function, c.seniority, c.workplace, c.countries, c.regions, c.salary_max_eur, c.published_at, c.employment_type)
            is distinct from (j.function, j.seniority, j.workplace, j.countries, j.regions, j.salary_max_eur, j.published_at, j.employment_type)`;
    expect(mismatch?.n).toBe(0);
    const headings = await db.sql<{ heading: string }[]>`select heading from chunks where job_id = ${uuid(1)} order by position`;
    expect(headings.map((h) => h.heading)).toEqual([
      "Acme — Backend Engineer › Facts",
      "Acme — Backend Engineer › About us",
      "Acme — Backend Engineer › What you will do",
      "Acme — Backend Engineer › What you bring",
    ]);

    const c = await company("acme");
    expect(c).toMatchObject({ name: "Acme", status: "live", consecutive_failures: 0, job_count: 2 });
    expect(c.etag).not.toBeNull();
    expect(c.last_ok_at).not.toBeNull();

    expect(await lastRun()).toMatchObject({
      status: "ok",
      tenants: 1,
      ok: 1,
      not_modified: 0,
      failed: 0,
      jobs_added: 2,
      jobs_updated: 0,
      jobs_deleted: 0,
      chunks_embedded: 0,
      embed_tokens: 0,
      error: null,
    });
    expect((await lastRun()).finished_at).not.toBeNull();
  });

  it("an unchanged board answers 304: only last_crawled_at moves, no job or chunk is written", async () => {
    await addCompanies("acme");
    ashby.boards.set("acme", board([job({ id: uuid(1) })]));
    await crawl();
    const before = await snapshot(db.sql);
    const crawledBefore = (await company("acme")).last_crawled_at;

    const summary = await crawl();

    expect(summary.counters).toMatchObject({ notModified: 1, ok: 0, jobsAdded: 0, jobsUpdated: 0, jobsDeleted: 0 });
    const after = await snapshot(db.sql);
    expect(after.jobs).toBe(before.jobs);
    expect(after.chunks).toBe(before.chunks);
    // Timestamps come back as strings through `connect()` (drizzle's parsers).
    expect(Date.parse((await company("acme")).last_crawled_at!)).toBeGreaterThan(Date.parse(crawledBefore!));
    expect(await lastRun()).toMatchObject({ status: "ok", not_modified: 1, jobs_added: 0 });
  });

  it("same content hash under a new ETag only touches last_seen_at", async () => {
    await addCompanies("acme");
    ashby.boards.set("acme", board([job({ id: uuid(1) }), job({ id: uuid(2), isListed: false })]));
    await crawl();
    const ids = await chunkIds(uuid(1));
    const [seen] = await db.sql<{ t: string }[]>`select last_seen_at as t from jobs where id = ${uuid(1)}`;

    // Only the unlisted job changed: the body (and ETag) differ, the listed job doesn't.
    ashby.boards.set("acme", board([job({ id: uuid(1) }), job({ id: uuid(2), isListed: false, title: "Renamed" })]));
    const summary = await crawl();

    expect(summary.counters).toMatchObject({ ok: 1, jobsAdded: 0, jobsUpdated: 0 });
    expect(await chunkIds(uuid(1))).toEqual(ids);
    const [seenAfter] = await db.sql<{ t: string }[]>`select last_seen_at as t from jobs where id = ${uuid(1)}`;
    expect(Date.parse(seenAfter!.t)).toBeGreaterThan(Date.parse(seen!.t));
  });

  it("a department change updates the row and plans 0 embeddings", async () => {
    await addCompanies("acme");
    const embed = fakeEmbedder();
    ashby.boards.set("acme", board([job({ id: uuid(1) })]));
    await crawl({ embed });
    expect(embedded(embed)).toHaveLength(4);
    const ids = await chunkIds(uuid(1));

    ashby.boards.set("acme", board([job({ id: uuid(1), department: "Platform" })]));
    embed.calls.length = 0;
    const summary = await crawl({ embed });

    expect(summary.counters).toMatchObject({ jobsUpdated: 1, chunksEmbedded: 0 });
    expect(summary.boards[0]).toMatchObject({ chunksEmbed: 0, chunksInsert: 0 });
    expect(embed.calls).toHaveLength(0);
    const [row] = await db.sql<{ department: string }[]>`select department from jobs where id = ${uuid(1)}`;
    expect(row?.department).toBe("Platform");
    expect(await chunkIds(uuid(1))).toEqual(ids);
  });

  it("a metadata-only change outside the text (published date) reaches the chunks' filter columns", async () => {
    await addCompanies("acme");
    ashby.boards.set("acme", board([job({ id: uuid(1) })]));
    await crawl();
    ashby.boards.set("acme", board([job({ id: uuid(1), publishedAt: "2026-12-10T09:00:00.000Z" })]));

    const summary = await crawl();

    expect(summary.boards[0]).toMatchObject({ updates: 1, chunksEmbed: 0, chunksInsert: 0 });
    const rows = await db.sql<{ published_at: string }[]>`select published_at from chunks where job_id = ${uuid(1)}`;
    expect(rows).toHaveLength(4);
    for (const r of rows) expect(new Date(r.published_at).toISOString()).toBe("2026-12-10T09:00:00.000Z");
  });

  it("an employment-type change reaches every chunk's employment_type, not only the facts chunk's (PR 5t)", async () => {
    await addCompanies("acme");
    ashby.boards.set("acme", board([job({ id: uuid(1) })]));
    await crawl();
    ashby.boards.set("acme", board([job({ id: uuid(1), employmentType: "PartTime" })]));

    await crawl();

    const rows = await db.sql<{ employment_type: string | null }[]>`select employment_type from chunks where job_id = ${uuid(1)}`;
    expect(rows).toHaveLength(4);
    expect(rows.map((r) => r.employment_type)).toEqual(["PartTime", "PartTime", "PartTime", "PartTime"]);
  });

  it("a location change plans exactly 1 embedding: the facts chunk", async () => {
    await addCompanies("acme");
    const embed = fakeEmbedder();
    ashby.boards.set("acme", board([job({ id: uuid(1) })]));
    await crawl({ embed });
    embed.calls.length = 0;

    ashby.boards.set("acme", board([job({ id: uuid(1), location: "Porto, Portugal" })]));
    const summary = await crawl({ embed });

    expect(embedded(embed)).toHaveLength(1);
    expect(embedded(embed)[0]).toMatch(/^Acme — Backend Engineer › Facts\n\n.*Porto, Portugal/);
    expect(summary.counters).toMatchObject({ jobsUpdated: 1, chunksEmbedded: 1 });
    expect(await count("chunks", db.sql`where job_id = ${uuid(1)}`)).toBe(4);
    expect(await count("chunks", db.sql`where embedding is null`)).toBe(0);
  });

  it("an edited paragraph plans 1–2 embeddings", async () => {
    await addCompanies("acme");
    const embed = fakeEmbedder();
    ashby.boards.set("acme", board([job({ id: uuid(1) })]));
    await crawl({ embed });
    embed.calls.length = 0;

    const sections = { ...DEFAULT_SECTIONS, work: "You will design storage for seed catalogues and own the weekly export." };
    ashby.boards.set("acme", board([job({ id: uuid(1), sections })]));
    const summary = await crawl({ embed });

    const n = embedded(embed).length;
    expect(n).toBeGreaterThanOrEqual(1);
    expect(n).toBeLessThanOrEqual(2);
    expect(summary.boards[0]?.chunksEmbed).toBe(n);
    expect(await count("chunks", db.sql`where job_id = ${uuid(1)}`)).toBe(4);
  });

  it("a multi-location copy of an existing job embeds only its facts chunk and reuses the rest", async () => {
    await addCompanies("acme");
    const embed = fakeEmbedder();
    ashby.boards.set("acme", board([job({ id: uuid(1) })]));
    await crawl({ embed });
    embed.calls.length = 0;

    ashby.boards.set("acme", board([job({ id: uuid(1) }), job({ id: uuid(2), location: "Madrid, Spain", country: "Spain" })]));
    const summary = await crawl({ embed });

    expect(embedded(embed)).toHaveLength(1);
    expect(embedded(embed)[0]).toContain("Madrid, Spain");
    expect(summary.boards[0]).toMatchObject({ inserts: 1, chunksInsert: 4, chunksEmbed: 1, chunksReuse: 3 });
    // The copy's description chunks carry the same vectors as the original's.
    const [same] = await db.sql<{ n: number }[]>`
      select count(*)::int as n from chunks a join chunks b on a.hash = b.hash
      where a.job_id = ${uuid(1)} and b.job_id = ${uuid(2)} and a.embedding = b.embedding`;
    expect(same?.n).toBe(3);
    expect(await count("chunks", db.sql`where embedding is null`)).toBe(0);
  });

  it("two new copies on one board send their shared chunks to the embedder once", async () => {
    await addCompanies("acme");
    const embed = fakeEmbedder();
    ashby.boards.set("acme", board([job({ id: uuid(1) }), job({ id: uuid(2), location: "Madrid, Spain", country: "Spain" })]));

    await crawl({ embed });

    // Two facts chunks + three shared description chunks.
    expect(embedded(embed)).toHaveLength(5);
    expect(await count("chunks")).toBe(8);
    expect(await count("chunks", db.sql`where embedding is null`)).toBe(0);
  });

  it("a vector is reused even when the job that held it edits that text away in the same run", async () => {
    await addCompanies("acme");
    const embed = fakeEmbedder();
    const s1 = DEFAULT_SECTIONS;
    const s2 = { about: "A second invented about.", work: "A second invented work list.", needs: "A second invented needs list." };
    const s3 = { about: "A third invented about.", work: "A third invented work list.", needs: "A third invented needs list." };
    ashby.boards.set("acme", board([job({ id: uuid(1), sections: s1 }), job({ id: uuid(2), location: "Porto, Portugal", sections: s3 })]));
    await crawl({ embed });
    embed.calls.length = 0;

    // Job 1 moves from s1 to s2; job 2 moves from s3 to s1, whose vectors only job 1 holds.
    ashby.boards.set("acme", board([job({ id: uuid(1), sections: s2 }), job({ id: uuid(2), location: "Porto, Portugal", sections: s1 })]));
    const summary = await crawl({ embed });

    expect(embedded(embed)).toHaveLength(3); // s2's three sections; s1's are reused
    expect(summary.boards[0]).toMatchObject({ updates: 2, chunksReuse: 3 });
    expect(await count("chunks", db.sql`where embedding is null`)).toBe(0);
    expect(await count("chunks")).toBe(8);
  });

  it("a job missing from a 200 is deleted, and its chunks with it", async () => {
    await addCompanies("acme", "ballast");
    ashby.boards.set("ballast", board(jobsFor("ballast", 100, 10)));
    ashby.boards.set("acme", board([job({ id: uuid(1) }), job({ id: uuid(2), title: "Data Engineer" })]));
    await crawl();

    ashby.boards.set("acme", board([job({ id: uuid(1) })]));
    const summary = await crawl();

    expect(summary.counters.jobsDeleted).toBe(1);
    expect(await count("jobs", db.sql`where id = ${uuid(2)}`)).toBe(0);
    expect(await count("chunks", db.sql`where job_id = ${uuid(2)}`)).toBe(0);
    expect((await company("acme")).job_count).toBe(1);
    expect(await lastRun()).toMatchObject({ status: "ok", jobs_deleted: 1 });
  });

  it("a stored job that becomes unlisted is deleted like a missing one", async () => {
    await addCompanies("acme", "ballast");
    ashby.boards.set("ballast", board(jobsFor("ballast", 100, 10)));
    ashby.boards.set("acme", board([job({ id: uuid(1) }), job({ id: uuid(2), title: "Data Engineer" })]));
    await crawl();

    ashby.boards.set("acme", board([job({ id: uuid(1) }), job({ id: uuid(2), title: "Data Engineer", isListed: false })]));
    const summary = await crawl();

    expect(summary.counters.jobsDeleted).toBe(1);
    expect(await count("jobs", db.sql`where id = ${uuid(2)}`)).toBe(0);
  });

  it("a 200 with zero jobs deletes that board's jobs", async () => {
    await addCompanies("acme", "ballast");
    ashby.boards.set("ballast", board(jobsFor("ballast", 100, 10)));
    ashby.boards.set("acme", board([job({ id: uuid(1) }), job({ id: uuid(2), title: "Data Engineer" })]));
    await crawl();

    ashby.boards.set("acme", board([]));
    const summary = await crawl();

    expect(summary.counters.jobsDeleted).toBe(2);
    expect(await count("jobs", db.sql`where company_slug = 'acme'`)).toBe(0);
    // The name survives an empty board: it isn't re-derived from the slug.
    expect(await company("acme")).toMatchObject({ name: "Acme", job_count: 0 });
  });

  it("each board is one transaction: a failing write leaves the whole board as it was", async () => {
    await addCompanies("acme", "other");
    ashby.boards.set("other", board([job({ id: uuid(9), company: "other" })]));
    await crawl();

    // acme lists a new job and, wrongly, a job id that belongs to `other`: the insert of the
    // second hits the primary key and the whole board rolls back.
    ashby.boards.set("acme", board([job({ id: uuid(1) }), job({ id: uuid(9) })]));
    const before = await snapshot(db.sql);
    const summary = await crawl();

    expect(summary.boards.find((b) => b.slug === "acme")).toMatchObject({ action: "write_failed" });
    expect(summary.counters).toMatchObject({ failed: 1, jobsAdded: 0 });
    expect(await count("jobs", db.sql`where id = ${uuid(1)}`)).toBe(0);
    const after = await snapshot(db.sql);
    expect(after.jobs).toBe(before.jobs);
    expect(after.chunks).toBe(before.chunks);
    expect((await company("acme")).etag).toBeNull();
  });

  it("an embedder that throws leaves the board's rows exactly as they were; 304s and deletions still proceed", async () => {
    await addCompanies("acme", "steady", "shrinking");
    const embed = fakeEmbedder();
    ashby.boards.set("acme", board([job({ id: uuid(1) })]));
    ashby.boards.set("steady", board(jobsFor("steady", 100, 5)));
    ashby.boards.set("shrinking", board(jobsFor("shrinking", 200, 6)));
    await crawl({ embed });

    const acmeRows = async () => ({
      company: await db.sql`select * from companies where slug = 'acme'`,
      jobs: await db.sql`select * from jobs where company_slug = 'acme' order by id`,
      chunks: await db.sql`select * from chunks c join jobs j on j.id = c.job_id where j.company_slug = 'acme' order by c.id`,
    });
    const before = await acmeRows();

    ashby.boards.set("acme", board([job({ id: uuid(1), location: "Porto, Portugal" })]));
    ashby.boards.set("shrinking", board(jobsFor("shrinking", 200, 5)));
    const failing: Embedder = async () => {
      throw new Error("voyage is down");
    };
    const summary = await crawl({ embed: failing });

    expect(await acmeRows()).toEqual(before);
    expect(summary.boards.find((b) => b.slug === "acme")).toMatchObject({ action: "embed_failed", error: "voyage is down" });
    expect(summary.counters).toMatchObject({ failed: 1, notModified: 1, jobsDeleted: 1 });
    expect(summary.status).toBe("ok");
  });
});

describe("404s, dead and blocked boards", () => {
  const goneBoard = () =>
    board([job({ id: uuid(1), company: "gone" }), job({ id: uuid(2), company: "gone", title: "Data Engineer" })]);

  async function setUp() {
    await addCompanies("gone", "ballast");
    ashby.boards.set("ballast", board(jobsFor("ballast", 100, 10)));
    ashby.boards.set("gone", goneBoard());
    await crawl();
    ashby.boards.delete("gone");
  }

  // FakeAshby answers 304 whenever If-None-Match equals the body's ETag, as Ashby does. A board
  // that returns with the *same* content would get a 304 if its old ETag were still stored.
  it("a dead board that returns with the same content is fetched in full: its ETag was cleared with its jobs", async () => {
    await setUp();
    await crawl();
    await crawl();
    await crawl();
    expect(await company("gone")).toMatchObject({ status: "dead", etag: null, job_count: 0 });

    ashby.boards.set("gone", goneBoard());
    const summary = await crawl();

    expect(summary.boards.find((b) => b.slug === "gone")).toMatchObject({ action: "ok", httpStatus: 200, inserts: 2 });
    expect(await count("jobs", db.sql`where company_slug = 'gone'`)).toBe(2);
    expect(await company("gone")).toMatchObject({ status: "live", job_count: 2 });
  });

  it("a blocked board that is unblocked and returns with the same content is fetched in full", async () => {
    await setUp();
    ashby.boards.set("gone", goneBoard());
    await db.sql`update companies set status = 'blocked' where slug = 'gone'`;
    await crawl();
    expect(await company("gone")).toMatchObject({ status: "blocked", etag: null, job_count: 0 });

    await db.sql`update companies set status = 'live' where slug = 'gone'`;
    const summary = await crawl();

    expect(summary.boards.find((b) => b.slug === "gone")).toMatchObject({ action: "ok", httpStatus: 200, inserts: 2 });
    expect(await count("jobs", db.sql`where company_slug = 'gone'`)).toBe(2);
  });

  it(`one 404 deletes nothing; the ${DEAD_AFTER_404S}rd consecutive marks the board dead and deletes its jobs`, async () => {
    await setUp();

    await crawl();
    expect(await company("gone")).toMatchObject({ status: "live", consecutive_failures: 1 });
    expect(await count("jobs", db.sql`where company_slug = 'gone'`)).toBe(2);

    await crawl();
    expect(await company("gone")).toMatchObject({ status: "live", consecutive_failures: 2 });
    expect(await count("jobs", db.sql`where company_slug = 'gone'`)).toBe(2);

    const summary = await crawl();
    expect(await company("gone")).toMatchObject({ status: "dead", consecutive_failures: 3, job_count: 0 });
    expect(await count("jobs", db.sql`where company_slug = 'gone'`)).toBe(0);
    expect(summary.counters).toMatchObject({ failed: 1, jobsDeleted: 2 });
  });

  it("a 200 resets the streak, and revives a dead board", async () => {
    await setUp();
    await crawl();
    await crawl();
    ashby.boards.set("gone", board([job({ id: uuid(1), company: "gone" })]));
    await crawl();
    expect(await company("gone")).toMatchObject({ status: "live", consecutive_failures: 0 });

    ashby.boards.delete("gone");
    await crawl();
    expect(await company("gone")).toMatchObject({ status: "live", consecutive_failures: 1 });
    expect(await count("jobs", db.sql`where company_slug = 'gone'`)).toBe(1);

    await db.sql`update companies set status = 'dead', consecutive_failures = 5 where slug = 'gone'`;
    ashby.boards.set("gone", board([job({ id: uuid(1), company: "gone" })]));
    await crawl();
    expect(await company("gone")).toMatchObject({ status: "live", consecutive_failures: 0 });
  });

  it("a blocked board is never fetched, and its jobs are deleted by the next crawl", async () => {
    await setUp();
    ashby.boards.set("gone", board([job({ id: uuid(1), company: "gone" }), job({ id: uuid(2), company: "gone", title: "Data Engineer" })]));
    await db.sql`update companies set status = 'blocked' where slug = 'gone'`;
    ashby.calls.length = 0;

    const summary = await crawl();

    expect(ashby.calls).not.toContain("gone");
    expect(await count("jobs", db.sql`where company_slug = 'gone'`)).toBe(0);
    expect(summary.counters.jobsDeleted).toBe(2);
    expect(await company("gone")).toMatchObject({ status: "blocked", job_count: 0 });
  });
});

describe("boards with no hosted page (PR 11f, spec §5.5)", () => {
  const nopageBoard = () =>
    board([job({ id: uuid(1), company: "nopage" }), job({ id: uuid(2), company: "nopage", title: "Data Engineer" })]);
  const jobsOf = (slug: string) => count("jobs", db.sql`where company_slug = ${slug}`);

  /** `nopage` has 2 of 102 jobs, all stored, and its page has just gone. */
  async function setUp() {
    await addCompanies("nopage", "ballast");
    ashby.boards.set("ballast", board(jobsFor("ballast", 100, 100)));
    ashby.boards.set("nopage", nopageBoard());
    await crawl();
    ashby.pages.set("nopage", 404);
    ashby.calls.length = 0;
    ashby.pageCalls.length = 0;
  }

  it("asks for each page once, with HEAD, before any board; the first 404 skips the board's API request and keeps its jobs", async () => {
    await setUp();
    const before = await company("nopage");
    ashby.boards.set("nopage", board([job({ id: uuid(3), company: "nopage" })]));

    const summary = await crawl();

    expect([...ashby.pageCalls].sort()).toEqual(["HEAD ballast", "HEAD nopage"]);
    expect(ashby.calls).toEqual(["ballast"]);
    expect(await jobsOf("nopage")).toBe(2);
    expect(await company("nopage")).toMatchObject({ etag: before.etag, page_404_streak: 1, job_count: 2, status: "live" });
    expect(summary.status).toBe("ok");
    expect(summary.pages).toMatchObject({ checked: 2, missing: 1, believed: true, keptBoards: 1, keptJobs: 2, removedBoards: 0 });
  });

  it("the second 404 deletes the jobs and clears the ETag; after that nothing is fetched or embedded", async () => {
    await setUp();
    await crawl();
    const summary = await crawl();

    expect(await jobsOf("nopage")).toBe(0);
    expect(await jobsOf("ballast")).toBe(100);
    expect(await company("nopage")).toMatchObject({ etag: null, page_404_streak: 2, job_count: 0 });
    expect(summary.pages).toMatchObject({ removedBoards: 1, removedJobs: 2 });
    expect(summary.counters.jobsDeleted).toBe(2);
    expect(await lastRun()).toMatchObject({ status: "ok", jobs_deleted: 2 });

    const embed = fakeEmbedder();
    const third = await crawl({ embed });
    expect(ashby.calls).not.toContain("nopage");
    expect(embed.calls).toHaveLength(0);
    expect(third.pages).toMatchObject({ missing: 1, outBoards: 1, removedBoards: 0 });
    expect(await jobsOf("nopage")).toBe(0);
  });

  it("the page back at 200: that same crawl fetches the unchanged board in full and its jobs return", async () => {
    await setUp();
    await crawl();
    await crawl();
    ashby.pages.delete("nopage");

    const summary = await crawl();

    expect(summary.boards.find((b) => b.slug === "nopage")).toMatchObject({ action: "ok", httpStatus: 200, inserts: 2 });
    expect(await jobsOf("nopage")).toBe(2);
    expect(await company("nopage")).toMatchObject({ page_404_streak: 0, job_count: 2 });
  });

  it("a 200 between two 404s resets the streak: nothing is removed", async () => {
    await setUp();
    await crawl();
    ashby.pages.delete("nopage");
    await crawl();
    ashby.pages.set("nopage", 404);
    await crawl();
    expect(await jobsOf("nopage")).toBe(2);
    expect(await company("nopage")).toMatchObject({ page_404_streak: 1 });
  });

  it.each<[number | "timeout"]>([[500], [503], [429], [403], [301], ["timeout"]])(
    "%s, however often, never removes a board: it is crawled as usual after one attempt",
    async (answer) => {
      await setUp();
      ashby.pages.set("nopage", answer);
      for (let i = 0; i < 4; i++) await crawl();
      expect(ashby.pageCalls.filter((c) => c === "HEAD nopage")).toHaveLength(4);
      expect(ashby.calls.filter((c) => c === "nopage")).toHaveLength(4);
      expect(await jobsOf("nopage")).toBe(2);
      expect(await company("nopage")).toMatchObject({ page_404_streak: 0 });
    },
  );

  it("an unknown answer neither moves a streak of one nor brings back a removed board", async () => {
    await setUp();
    await crawl();
    ashby.pages.set("nopage", 500);
    await crawl();
    expect(await company("nopage")).toMatchObject({ page_404_streak: 1, job_count: 2 });

    ashby.pages.set("nopage", 404);
    await crawl();
    expect(await jobsOf("nopage")).toBe(0);

    ashby.pages.set("nopage", "timeout");
    ashby.calls.length = 0;
    await crawl();
    expect(ashby.calls).toEqual(["ballast"]);
    expect(await company("nopage")).toMatchObject({ page_404_streak: 2, job_count: 0 });
  });

  it("every page 404: not believed, so the corpus, the streaks and the run's status are intact, and every board is still crawled", async () => {
    await setUp();
    ashby.pages.set("ballast", 404);
    const lines: string[] = [];

    for (let day = 0; day < 3; day++) {
      ashby.calls.length = 0;
      const summary = await crawl({ log: (l) => lines.push(l) });
      expect(summary.status).toBe("ok");
      expect(summary.pages).toMatchObject({ believed: false, missing: 2, keptBoards: 0, removedBoards: 0 });
      expect([...ashby.calls].sort()).toEqual(["ballast", "nopage"]);
    }
    expect(lines.filter((l) => l.startsWith("WARNING: hosted pages"))).toHaveLength(3);
    expect(await count("jobs")).toBe(102);
    expect(await company("nopage")).toMatchObject({ page_404_streak: 0 });

    // New jobs still arrive on such a day.
    ashby.boards.set("ballast", board(jobsFor("ballast", 100, 101)));
    await crawl();
    expect(await jobsOf("ballast")).toBe(101);
  });

  it("removal doesn't count against the crawl's own 20% guard, and holds when that guard aborts the run", async () => {
    await setUp();
    await crawl();
    ashby.boards.set("ballast", board([]));
    const summary = await crawl();
    expect(summary).toMatchObject({ status: "aborted", deletionsPlanned: 100 });
    expect(await jobsOf("nopage")).toBe(0);
    expect(await jobsOf("ballast")).toBe(100);
  });

  it(`stops asking after ${MAX_CONSECUTIVE_SKIPS} unknown answers in a row, and crawls every board`, async () => {
    const slugs = Array.from({ length: 30 }, (_, i) => `slow-${i}`);
    await addCompanies(...slugs);
    for (const [i, slug] of slugs.entries()) {
      ashby.boards.set(slug, board(jobsFor(slug, 100 * (i + 1), 1)));
      ashby.pages.set(slug, "timeout");
    }
    const summary = await crawl();
    // The second worker may have one more in flight when the tenth lands.
    expect(ashby.pageCalls.length).toBeLessThanOrEqual(MAX_CONSECUTIVE_SKIPS + 1);
    expect(summary).toMatchObject({ status: "ok", counters: { ok: 30, jobsAdded: 30 } });
  });

  it("a new board whose page is 404 before its first fetch stays out until a 200, whatever comes between", async () => {
    await setUp();
    await addCompanies("newcomer");
    ashby.boards.set("newcomer", board([job({ id: uuid(9), company: "newcomer" })]));
    for (const answer of [404, 500, "timeout", 404] as const) {
      ashby.pages.set("newcomer", answer);
      await crawl();
    }
    expect(ashby.calls).not.toContain("newcomer");
    expect(await jobsOf("newcomer")).toBe(0);

    ashby.pages.delete("newcomer");
    await crawl();
    expect(await jobsOf("newcomer")).toBe(1);
  });

  it("--dry-run checks the pages, says what would go, and writes nothing", async () => {
    await setUp();
    await crawl();
    const before = await snapshot(db.sql);
    const lines: string[] = [];
    const summary = await crawl({ dryRun: true, log: (l) => lines.push(l) });
    expect(await snapshot(db.sql)).toEqual(before);
    expect(await company("nopage")).toMatchObject({ page_404_streak: 1 });
    expect(summary.counters.jobsDeleted).toBe(2);
    expect(lines.some((l) => /DRY RUN: would remove 2 jobs of 1 boards/.test(l))).toBe(true);
  });

  it("--refetch skips a held board too; --boards checks only the boards it names", async () => {
    await setUp();
    await crawl({ refetch: true });
    expect(ashby.calls).toEqual(["ballast"]);
    ashby.pageCalls.length = 0;
    await crawl({ boards: ["nopage"] });
    expect(ashby.pageCalls).toEqual(["HEAD nopage"]);
    expect(await jobsOf("nopage")).toBe(0);
    expect(await jobsOf("ballast")).toBe(100);
  });

  it("the summary says how many boards have no page and what became of their jobs", async () => {
    await setUp();
    await crawl();
    const lines = crawlReportLines(await crawl(), null, 1_000, false);
    expect(lines.find((l) => l.startsWith("hosted pages"))).toMatch(
      /checked 2, no page 1, .*first 404: 0 boards, 0 jobs kept.*removed: 1 boards, 2 jobs.*already out: 0 boards/,
    );
  });
});

describe("takedowns (spec §5.6)", () => {
  /** A blocked board with 2 jobs, next to `others`' jobs. */
  async function blockedBoard() {
    await addCompanies("takendown");
    ashby.boards.set("takendown", board([job({ id: uuid(1), company: "takendown" }), job({ id: uuid(2), company: "takendown", title: "Data Engineer" })]));
    await crawl();
    await db.sql`update companies set status = 'blocked' where slug = 'takendown'`;
  }

  it("are applied even when 10 skipped boards abort the run", async () => {
    await addCompanies("ballast");
    ashby.boards.set("ballast", board(jobsFor("ballast", 100, 10)));
    await blockedBoard();
    const broken = Array.from({ length: 21 }, (_, i) => `broken-${i}`);
    await addCompanies(...broken);
    for (const slug of broken) ashby.boards.set(slug, 500);

    const summary = await crawl();

    expect(summary.status).toBe("aborted");
    expect(summary.error).toMatch(/10 boards skipped in a row.*the 2 takedown deletions were applied/);
    expect(await count("jobs", db.sql`where company_slug = 'takendown'`)).toBe(0);
    expect(await count("jobs")).toBe(10);
    expect(await lastRun()).toMatchObject({ status: "aborted", jobs_deleted: 2 });
  });

  it("are applied even when the crawl's own deletions trip the guard", async () => {
    await addCompanies("a", "b", "c");
    for (const [slug, start] of [["a", 100], ["b", 200], ["c", 300]] as const) {
      ashby.boards.set(slug, board(jobsFor(slug, start, 10)));
    }
    await blockedBoard(); // 32 jobs; the takedown is 2 (6%)
    ashby.boards.set("a", board(jobsFor("a", 100, 6)));
    ashby.boards.set("b", board(jobsFor("b", 200, 6))); // 8 of the remaining 30 (27%)

    const summary = await crawl();

    expect(summary.status).toBe("aborted");
    expect(summary.error).toMatch(/would delete 8 of 30 jobs .*20% guard; nothing deleted/);
    expect(await count("jobs", db.sql`where company_slug = 'takendown'`)).toBe(0);
    expect(await count("jobs")).toBe(30);
    expect(await lastRun()).toMatchObject({ status: "aborted", jobs_deleted: 2 });
  });

  it("over 20% of all jobs on their own are refused: nothing deleted, nothing fetched", async () => {
    await addCompanies("ballast");
    ashby.boards.set("ballast", board(jobsFor("ballast", 100, 5)));
    await blockedBoard(); // 2 of 7 jobs (29%)
    ashby.calls.length = 0;

    const summary = await crawl();

    expect(summary.status).toBe("aborted");
    expect(summary.error).toMatch(/takedowns would delete 2 of 7 jobs .*nothing deleted, nothing fetched/);
    expect(ashby.calls).toEqual([]);
    expect(await count("jobs")).toBe(7);
    expect(await lastRun()).toMatchObject({ status: "aborted", jobs_deleted: 0 });
  });
});

describe("the 20% guard", () => {
  async function setUp() {
    // 3 boards × 10 jobs = 30 jobs.
    await addCompanies("a", "b", "c");
    for (const [slug, start] of [["a", 100], ["b", 200], ["c", 300]] as const) {
      ashby.boards.set(slug, board(jobsFor(slug, start, 10)));
    }
    await crawl();
    expect(await count("jobs")).toBe(30);
  }

  it("is evaluated on the whole run: two boards each under 20%, together over it, delete nothing", async () => {
    await setUp();
    const etags = { a: (await company("a")).etag, b: (await company("b")).etag };
    // a and b each lose 4 of 30 jobs (13%); together 8 of 30 (27%). c gains a job.
    ashby.boards.set("a", board(jobsFor("a", 100, 6)));
    ashby.boards.set("b", board(jobsFor("b", 200, 6)));
    ashby.boards.set("c", board(jobsFor("c", 300, 11)));

    const summary = await crawl();

    expect(summary.status).toBe("aborted");
    expect(summary.deletionsPlanned).toBe(8);
    expect(await count("jobs")).toBe(31);
    expect(await lastRun()).toMatchObject({ status: "aborted", jobs_deleted: 0, jobs_added: 1, ok: 3 });
    expect(String((await lastRun()).error)).toMatch(/would delete 8 of 30 jobs .*20% guard; nothing deleted/);
    // The boards with held-back deletions keep their old ETag ...
    expect((await company("a")).etag).toBe(etags.a);
    expect((await company("b")).etag).toBe(etags.b);

    // ... so the next run sees them in full again (200, not 304) and finds the same deletions.
    const again = await crawl();
    expect(again.status).toBe("aborted");
    expect(again.boards.filter((r) => r.slug !== "c").map((r) => r.action)).toEqual(["ok", "ok"]);
    expect(again.deletionsPlanned).toBe(8);
  });

  it("deletions under the guard are applied, and only then is the board's new ETag stored", async () => {
    await setUp();
    ashby.boards.set("a", board(jobsFor("a", 100, 6)));

    const summary = await crawl();
    expect(summary.status).toBe("ok");
    expect(summary.counters.jobsDeleted).toBe(4);
    expect(await count("jobs")).toBe(26);

    const next = await crawl();
    expect(next.counters.notModified).toBe(3);
  });
});

describe("failures", () => {
  it("a board whose fetch errors is skipped and counted; its ETag and streak are kept", async () => {
    await addCompanies("flaky");
    ashby.boards.set("flaky", board([job({ id: uuid(1), company: "flaky" })]));
    await crawl();
    const before = await company("flaky");

    ashby.boards.set("flaky", 503);
    const summary = await crawl();

    expect(summary.counters).toMatchObject({ failed: 1, ok: 0 });
    expect(summary.boards[0]).toMatchObject({ action: "error", httpStatus: 503 });
    expect(summary.requests).toBe(4); // first try + three backoffs
    const after = await company("flaky");
    expect(after).toMatchObject({ etag: before.etag, status: "live", consecutive_failures: 0 });
    expect(await count("jobs")).toBe(1);
  });

  it(`${MAX_CONSECUTIVE_SKIPS} skipped boards in a row abort the run, and no deletion is applied`, async () => {
    await addCompanies("keeper", "ballast");
    ashby.boards.set("ballast", board(jobsFor("ballast", 100, 10)));
    ashby.boards.set("keeper", board([job({ id: uuid(1), company: "keeper" }), job({ id: uuid(2), company: "keeper", title: "Data Engineer" })]));
    await crawl();

    // keeper loses a job (allowed under the guard), and 21 boards fail: whatever the order, at
    // least 10 of them are in a row.
    ashby.boards.set("keeper", board([job({ id: uuid(1), company: "keeper" })]));
    const broken = Array.from({ length: 21 }, (_, i) => `broken-${i}`);
    await addCompanies(...broken);
    for (const slug of broken) ashby.boards.set(slug, 500);

    const summary = await crawl();

    expect(summary.status).toBe("aborted");
    expect(summary.error).toMatch(/10 boards skipped in a row/);
    expect(await count("jobs", db.sql`where id = ${uuid(2)}`)).toBe(1);
    expect(await lastRun()).toMatchObject({ status: "aborted", jobs_deleted: 0 });
  });

  it("a crashed run is recorded as failed, and the next run is a full, idempotent pass", async () => {
    await addCompanies("acme");
    ashby.boards.set("acme", board([job({ id: uuid(1) })]));
    const crashing = (line: string) => {
      if (line.startsWith("crawling")) throw new Error("simulated crash");
    };

    const crashed = await crawl({ log: crashing });
    expect(crashed.status).toBe("failed");
    expect(await lastRun()).toMatchObject({ status: "failed", error: "simulated crash" });
    expect((await lastRun()).finished_at).not.toBeNull();
    expect(await count("jobs")).toBe(0);

    expect((await crawl()).counters).toMatchObject({ ok: 1, jobsAdded: 1 });
    expect((await crawl()).counters).toMatchObject({ notModified: 1, jobsAdded: 0 });
  });

  it("marks a run left `running` by a killed process as failed at the start of the next run", async () => {
    const [killed] = await db.sql<{ id: number }[]>`insert into crawl_runs default values returning id::int as id`;
    await addCompanies("acme");
    ashby.boards.set("acme", board([job({ id: uuid(1) })]));

    await crawl();

    const [row] = await db.sql<{ status: string; error: string; finished_at: string | null }[]>`
      select status, error, finished_at from crawl_runs where id = ${killed!.id}`;
    expect(row).toMatchObject({ status: "failed", error: "interrupted: the process ended before the run finished" });
    expect(row?.finished_at).not.toBeNull();
    expect(await lastRun()).toMatchObject({ status: "ok" });
  });

  it("refuses to start while another crawl holds the lock", async () => {
    const unlock = await tryLock(db.sql);
    try {
      const summary = await crawl();
      expect(summary).toMatchObject({ status: "failed", error: "another crawl holds the lock", runId: null });
    } finally {
      await unlock?.();
    }
  });
});

describe("--dry-run", () => {
  it("prints the plan and writes nothing", async () => {
    await addCompanies("acme", "ballast");
    ashby.boards.set("ballast", board(jobsFor("ballast", 100, 10)));
    ashby.boards.set("acme", board([job({ id: uuid(1) }), job({ id: uuid(2), title: "Data Engineer" })]));
    await crawl();
    // One location change, one removal, one new job.
    ashby.boards.set("acme", board([job({ id: uuid(1), location: "Porto, Portugal" }), job({ id: uuid(3), title: "Designer" })]));
    const before = await snapshot(db.sql);
    const lines: string[] = [];
    const embed = fakeEmbedder();

    const summary = await crawl({ dryRun: true, log: (l) => lines.push(l), embed });

    expect(await snapshot(db.sql)).toEqual(before);
    expect(embed.calls).toHaveLength(0);
    expect(summary.runId).toBeNull();
    expect(summary.boards.find((b) => b.slug === "acme")).toMatchObject({
      inserts: 1,
      updates: 1,
      deletes: 1,
      chunksInsert: 5,
      chunksEmbed: 5,
      chunksDelete: 1,
    });
    expect(lines.some((l) => /acme ok \(200\) listed=2 jobs \+1 ~1 =0 -1 chunks \+5 embed=5/.test(l))).toBe(true);
    expect(lines.at(-1)).toMatch(/DRY RUN: would delete 1 of 12 jobs/);
  });
});

describe("politeness (spec §5.6)", () => {
  it(`keeps at most 2 requests in flight and starts them at least ${MIN_GAP_MS} ms apart`, async () => {
    const slugs = ["p1", "p2", "p3", "p4", "p5", "p6", "p7"];
    await addCompanies(...slugs);
    const clock = new VirtualClock();
    const fake = new FakeAshby(clock);
    // Longer than several gaps: only the worker count, not the spacing, can keep a third request
    // from starting while two are in flight.
    fake.latencyMs = 1_000;
    for (const [i, slug] of slugs.entries()) fake.boards.set(slug, board(jobsFor(slug, 100 * (i + 1), 1)));

    // Default spacing: no minGapMs override.
    const summary = await clock.run(runCrawl({ sql: db.sql, fetch: fake.fetch, clock }));

    expect(summary.counters.ok).toBe(7);
    expect(fake.maxInFlight).toBe(2);
    const gaps = fake.starts.slice(1).map((t, i) => t - (fake.starts[i] as number));
    expect(Math.min(...gaps)).toBeGreaterThanOrEqual(MIN_GAP_MS);
  });
});

describe("--fixtures", () => {
  it("crawls the synthetic boards from files through the same code path; a second run is all 304", async () => {
    const dir = path.join(process.cwd(), "fixtures", "synthetic");
    const slugs = await fixtureSlugs(dir);
    const files = createFileFetch(dir);
    const hosts = new Set<string>();
    const recording: typeof fetch = (input, init) => {
      hosts.add(new URL(String(input)).host);
      return files(input, init);
    };
    const run = () => runCrawl({ sql: db.sql, fetch: recording, clock: instantClock() }, { slugs, minGapMs: 0 });

    const first = await run();
    expect(first.status).toBe("ok");
    expect(first.counters).toMatchObject({ tenants: 3, ok: 3, jobsAdded: 7 });
    const rows = await db.sql<{ slug: string; name: string; source: string; job_count: number }[]>`
      select slug, name, source, job_count from companies order by slug`;
    expect(rows).toEqual([
      { slug: "hollow-pine", name: "Hollow Pine", source: "seed", job_count: 0 },
      { slug: "quillfeather", name: "Quillfeather", source: "seed", job_count: 4 },
      { slug: "vale-de-lumen", name: "Vale de Lumen", source: "seed", job_count: 3 },
    ]);

    const before = await snapshot(db.sql);
    const second = await run();
    expect(second.counters).toMatchObject({ notModified: 3, ok: 0, jobsAdded: 0 });
    const after = await snapshot(db.sql);
    expect(after.jobs).toBe(before.jobs);
    expect(after.chunks).toBe(before.chunks);
    // No page checks: a file has no hosted page (PR 11f).
    expect([...hosts]).toEqual(["api.ashbyhq.com"]);
    expect(second.pages).toBeNull();
  });
});

describe("boards (PR 13c, --boards)", () => {
  it("fetches only the chosen boards and leaves every other board as it was", async () => {
    await addCompanies("acme", "globex", "initech");
    for (const [slug, start] of [["acme", 100], ["globex", 200], ["initech", 300]] as const) {
      ashby.boards.set(slug, board(jobsFor(slug, start, 2)));
    }

    const summary = await crawl({ boards: ["globex", "initech"] });

    expect(summary.status).toBe("ok");
    expect([...ashby.calls].sort()).toEqual(["globex", "initech"]);
    expect(await count("jobs", db.sql`where company_slug = 'acme'`)).toBe(0);
    expect(await count("jobs")).toBe(4);
    expect(await company("acme")).toMatchObject({ last_crawled_at: null, etag: null });
  });
});
