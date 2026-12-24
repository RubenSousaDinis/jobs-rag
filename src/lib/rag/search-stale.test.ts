// Most relevant order ranks stale ads lower (PR 5q, issue #52, PRD 008 Flow 1).
//
// Own database: the tests rewrite publication dates. Every job is first made fresh (10 days old), so
// the order searched is the order before any demotion; each test then ages the cards it names and
// puts them back. Text mode only, so ranks are deterministic (no vectors; search-order.test.ts).

import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import { CORPUS_DATE } from "../../../scripts/corpus/generate";
import { createTestDatabase, type TestDatabase } from "../db/test-support/db";
import { STALE_AFTER_DAYS } from "./group";
import { search, type SearchResult } from "./search";
import { searchResultSchema } from "./search-schema";
import { loadFixtureCorpus } from "./test-support/corpus";

let db: TestDatabase;
const now = () => new Date(CORPUS_DATE);
const QUERY = "engineer";
const run = () => search({ sql: db.sql, embedder: null, now }, { query: QUERY, mode: "text", limit: 20, noCache: true });
const ids = (r: SearchResult) => r.jobs.map((j) => j.jobId);

/**
 * Sets the publication date of every copy of `jobId`'s ad: `days` before the clock, or null. Jobs only:
 * the rule reads `jobs.published_at`, and rewriting `chunks` would leave dead index entries that
 * change the text side's tier sizes (tierSize, PR 5h) and so its hits, which no test here is about.
 */
async function age(jobId: string, days: number | null) {
  const at = days === null ? null : new Date(now().getTime() - days * 86_400_000).toISOString();
  await db.sql`update jobs set published_at = ${at}::timestamptz where dedupe_key = (select dedupe_key from jobs where id = ${jobId})`;
}

async function allFresh() {
  const at = new Date(now().getTime() - 10 * 86_400_000).toISOString();
  await db.sql`update jobs set published_at = ${at}::timestamptz`;
}

let base: SearchResult;

beforeAll(async () => {
  db = await createTestDatabase("search_stale");
  await loadFixtureCorpus(db.sql);
  await allFresh();
  base = await run();
  expect(base.jobs).toHaveLength(20);
}, 120_000);
afterEach(allFresh);
afterAll(async () => {
  await db?.drop();
});

describe("stale ads in Most relevant order (PR 5q)", () => {
  it("of two equally relevant jobs, the one posted over 180 days ago ranks below the newer one", async () => {
    // Two neighbours whose fused scores are within 2%: as near to "equally relevant" as RRF says.
    const i = base.jobs.findIndex((j, k) => k + 1 < base.jobs.length && base.jobs[k + 1]!.score / j.score > 0.98);
    expect(i).toBeGreaterThanOrEqual(0);
    const [upper, lower] = [base.jobs[i]!.jobId, base.jobs[i + 1]!.jobId];

    await age(upper, STALE_AFTER_DAYS + 1);
    const r = await run();
    expect(ids(r)).toContain(lower);
    expect(ids(r).indexOf(upper)).toBeGreaterThan(ids(r).indexOf(lower));
    // Moved down, not filtered out: this far from the cut it stays on the page.
    expect(ids(r)).toContain(upper);
  });

  it("a stale job much more relevant still ranks above a weak new one (a score factor, not a partition)", async () => {
    const [top, weak] = [base.jobs[0]!, base.jobs.at(-1)!];
    expect(top.score / weak.score).toBeGreaterThan(1.2);

    await age(top.jobId, 400);
    const r = await run();
    expect(ids(r)).toEqual(expect.arrayContaining([top.jobId, weak.jobId]));
    expect(ids(r).indexOf(top.jobId)).toBeLessThan(ids(r).indexOf(weak.jobId));
    // The card keeps its fused score: the note's sum line (src/lib/ui/note.ts) must still add up.
    expect(r.jobs.find((j) => j.jobId === top.jobId)!.score).toBe(top.score);
  });

  it("the rule runs before the top-20 cut: a stale 20th card falls out and a newer one comes in", async () => {
    const last = base.jobs.at(-1)!.jobId;
    await age(last, STALE_AFTER_DAYS + 1);
    const r = await run();
    expect(r.jobs).toHaveLength(20);
    expect(ids(r)).not.toContain(last);
    expect(ids(r).slice(0, 19)).toEqual(ids(base).slice(0, 19));
  });

  it("exactly 180 days old is not stale: only older than 180 days is", async () => {
    const i = base.jobs.findIndex((j, k) => k + 1 < base.jobs.length && base.jobs[k + 1]!.score / j.score > 0.98);
    await age(base.jobs[i]!.jobId, STALE_AFTER_DAYS);
    expect(ids(await run())).toEqual(ids(base));
  });

  it("a job with no published_at is not penalised", async () => {
    for (const j of base.jobs) await age(j.jobId, null);
    expect(ids(await run())).toEqual(ids(base));
  });

  it("the result says which rule ranked it, so the page never claims one the service did not run", async () => {
    expect((await run()).staleRule).toEqual({ afterDays: 180, factor: 0.9 });
    const off = await search({ sql: db.sql, embedder: null, now, variant: { staleFactor: 1 } }, { query: QUERY, mode: "text" });
    expect(off).not.toHaveProperty("staleRule");
  });

  it("over the wire: the rule survives the app's parse, and a result from a service without it still parses", async () => {
    const wire = JSON.parse(JSON.stringify(await run())) as Record<string, unknown>;
    expect(searchResultSchema.parse(wire).staleRule).toEqual({ afterDays: 180, factor: 0.9 });
    const { staleRule: _rule, ...older } = wire;
    void _rule;
    const parsed = searchResultSchema.parse(older);
    expect(parsed.staleRule).toBeUndefined();
    expect(parsed.jobs).toHaveLength(20);
  });

  it("a card is stale only when every copy is: one recent copy keeps the ad's rank", async () => {
    // Hub Shift Lead: 8 copies of one ad posted on different days (search.test.ts).
    const q = { query: "hub shift lead", mode: "text" as const, limit: 20, noCache: true };
    const before = await search({ sql: db.sql, embedder: null, now }, q);
    const card = before.jobs.find((j) => j.title === "Hub Shift Lead")!;
    expect(card.copies.length).toBeGreaterThan(1);
    // Control, so the last check can't pass vacuously: with every copy old, the card moves down.
    await age(card.jobId, 400);
    const allOld = await search({ sql: db.sql, embedder: null, now }, q);
    expect(ids(allOld)).not.toEqual(ids(before));
    // Every copy old but one, which is not the card's own job.
    await db.sql`update jobs set published_at = ${new Date(now().getTime() - 5 * 86_400_000).toISOString()}::timestamptz where id = ${card.copies[1]!.jobId}`;
    const oneRecent = await search({ sql: db.sql, embedder: null, now }, q);
    expect(ids(oneRecent)).toEqual(ids(before));
  });
});
