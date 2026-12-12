// The embed backfill against a real Postgres (its own database) and a fake Voyage. PR 4b.
// Chunks are written by the real crawl with no embedder, exactly as on the pilot.

import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { runCrawl, type Embedder } from "../crawl/crawl";
import { board, DEFAULT_SECTIONS, fakeEmbedder, FakeAshby, instantClock, job, uuid } from "../crawl/test-support/boards";
import { createTestDatabase, type TestDatabase } from "../crawl/test-support/db";
import { tryLock } from "../crawl/store";
import { EMBEDDING_DIMENSIONS, EMBEDDING_MODEL_LABEL } from "../embedding-config";
import { estimateBackfill, runBackfill, type BackfillOptions } from "./backfill";
import { EmbedError } from "./embedder";

let db: TestDatabase;
let ashby: FakeAshby;

beforeAll(async () => {
  db = await createTestDatabase("backfill");
}, 60_000);

afterAll(async () => {
  await db?.drop();
});

beforeEach(async () => {
  await db.reset();
  ashby = new FakeAshby();
});

const crawl = (embed?: Embedder) =>
  runCrawl({ sql: db.sql, fetch: ashby.fetch, clock: instantClock(), embed }, { minGapMs: 0, termStats: false });

const backfill = (embed: Embedder, options: Partial<BackfillOptions> = {}) =>
  runBackfill({ sql: db.sql, embed }, { maxTokens: 1_000_000, termStats: false, ...options });

async function counts() {
  const [row] = await db.sql<{ chunks: number; pending: number; hashes: number }[]>`
    select count(*)::int as chunks, count(*) filter (where embedding is null)::int as pending,
           count(distinct hash)::int as hashes from chunks`;
  return row!;
}

/** Inputs a fake embedder received, over every call. */
const sent = (e: { calls: string[][] }) => e.calls.flat();

/** Two boards, three jobs, four chunks each: 12 chunks, 12 distinct hashes. */
async function seedPending(): Promise<void> {
  ashby.boards.set("acme", board([job({ id: uuid(1) }), job({ id: uuid(2), title: "Data Engineer" })]));
  ashby.boards.set("brio", board([job({ id: uuid(3), company: "brio", title: "Designer" })]));
  for (const slug of ["acme", "brio"]) await db.sql`insert into companies (slug, source) values (${slug}, 'openroles')`;
  const summary = await crawl();
  expect(summary.status).toBe("ok");
  expect(summary.chunksPending).toBe(12);
}

describe("pnpm embed (backfill)", () => {
  it("embeds every pending chunk once, stores tokens in crawl_runs, and a re-run calls Voyage 0 times", async () => {
    await seedPending();
    const e = fakeEmbedder();
    const first = await backfill(e, { batchSize: 5 });

    expect(first.status).toBe("ok");
    expect(first.hashesEmbedded).toBe(12);
    expect(first.rowsEmbedded).toBe(12);
    expect(e.calls.map((c) => c.length)).toEqual([5, 5, 2]);
    expect(new Set(sent(e)).size).toBe(12);
    expect((await counts()).pending).toBe(0);

    const expectedTokens = sent(e).reduce((n, t) => n + Math.ceil(t.length / 4), 0);
    expect(first.tokens).toBe(expectedTokens);
    const [run] = await db.sql<{ status: string; tenants: number; chunks_embedded: number; embed_tokens: number }[]>`
      select status, tenants, chunks_embedded, embed_tokens from crawl_runs where id = ${first.runId}`;
    expect(run).toEqual({ status: "ok", tenants: 0, chunks_embedded: 12, embed_tokens: expectedTokens });

    const again = fakeEmbedder();
    const second = await backfill(again);
    expect(second.status).toBe("ok");
    expect(again.calls).toHaveLength(0);
    expect(second.tokens).toBe(0);
  });

  it("sends the exact embedded input (heading + blank line + text), the same string plan.ts hashes", async () => {
    await seedPending();
    const e = fakeEmbedder();
    await backfill(e);
    const rows = await db.sql<{ heading: string; text: string }[]>`select heading, text from chunks`;
    const expected = rows.map((r) => `${r.heading}\n\n${r.text}`).sort();
    expect([...sent(e)].sort()).toEqual(expected);
    // And the stored vector is the fake's vector for that input: a halfvec of k/256 values is exact.
    const [one] = await db.sql<{ heading: string; text: string; v: string }[]>`
      select heading, text, embedding::text as v from chunks order by id limit 1`;
    const [want] = (await fakeEmbedder()([`${one!.heading}\n\n${one!.text}`])).embeddings;
    expect(one!.v).toBe(`[${want!.join(",")}]`);
  });

  it("editing one paragraph embeds 1–2 chunks", async () => {
    await seedPending();
    await backfill(fakeEmbedder());

    ashby.boards.set(
      "acme",
      board([
        job({ id: uuid(1), sections: { ...DEFAULT_SECTIONS, work: "You will design storage for bulb catalogues and keep the import fast." } }),
        job({ id: uuid(2), title: "Data Engineer" }),
      ]),
    );
    expect((await crawl()).status).toBe("ok");
    const e = fakeEmbedder();
    const r = await backfill(e);
    expect(r.status).toBe("ok");
    expect(sent(e).length).toBeGreaterThanOrEqual(1);
    expect(sent(e).length).toBeLessThanOrEqual(2);
    expect((await counts()).pending).toBe(0);
  });

  it("embeds identical text in two jobs once and fills both rows", async () => {
    // Multi-location copies: same company, title and description, different id and location.
    // The facts chunks differ (location); the three description chunks are identical.
    ashby.boards.set("acme", board([job({ id: uuid(1) }), job({ id: uuid(2), location: "Porto, Portugal" })]));
    await db.sql`insert into companies (slug, source) values ('acme', 'openroles')`;
    await crawl();
    expect(await counts()).toMatchObject({ chunks: 8, hashes: 5 });

    const e = fakeEmbedder();
    const r = await backfill(e);
    expect(sent(e)).toHaveLength(5);
    expect(new Set(sent(e)).size).toBe(5);
    expect(r.rowsEmbedded).toBe(8);
    expect((await counts()).pending).toBe(0);
  });

  it("copies a vector already stored for the same (hash, model) instead of embedding it", async () => {
    // Two copies of one ad, both pending: 3 shared description hashes, 2 facts hashes.
    ashby.boards.set("acme", board([job({ id: uuid(1) }), job({ id: uuid(2), location: "Porto, Portugal" })]));
    await db.sql`insert into companies (slug, source) values ('acme', 'openroles')`;
    await crawl();
    // Store a vector on job 1's description rows only (as a crawl with an embedder would have).
    const vec = `[${Array.from({ length: EMBEDDING_DIMENSIONS }, () => 0.5).join(",")}]`;
    await db.sql`update chunks set embedding = ${vec}::halfvec where job_id = ${uuid(1)} and position > 0`;
    const stored = (await db.sql<{ hash: string }[]>`select hash from chunks where embedding is not null`).map((r) => r.hash);
    expect(stored).toHaveLength(3);

    const before = await estimateBackfill(db.sql);
    expect(before).toMatchObject({ chunksPending: 5, chunksCopyable: 3, hashesToEmbed: 2 });
    const e = fakeEmbedder();
    const r = await backfill(e);
    expect(r.copied).toBe(3);
    expect(sent(e)).toHaveLength(2);
    expect(sent(e).every((input) => input.includes("Facts"))).toBe(true);
    const copied = await db.sql<{ v: string }[]>`select embedding::text as v from chunks where job_id = ${uuid(2)} and position > 0`;
    expect(copied.map((c) => c.v)).toEqual([vec, vec, vec]);
    expect((await counts()).pending).toBe(0);
  });

  it("a failed batch writes nothing; the next run resumes and never re-embeds what is stored", async () => {
    await seedPending();
    const good = fakeEmbedder();
    let calls = 0;
    const failing: Embedder = async (inputs) => {
      calls++;
      if (calls === 2) throw new EmbedError("Voyage 500: boom", 0);
      return good(inputs);
    };
    const first = await backfill(failing, { batchSize: 5 });
    expect(first.status).toBe("failed");
    expect(first.error).toContain("boom");
    expect(first.hashesEmbedded).toBe(5);
    expect(first.hashesLeft).toBe(7);
    expect((await counts()).pending).toBe(7);
    const [run] = await db.sql<{ status: string; embed_tokens: number }[]>`select status, embed_tokens from crawl_runs where id = ${first.runId}`;
    expect(run).toEqual({ status: "failed", embed_tokens: first.tokens });

    const second = fakeEmbedder();
    const r = await backfill(second, { batchSize: 5 });
    expect(r.status).toBe("ok");
    expect(sent(second)).toHaveLength(7);
    // Nothing the first run stored was sent again.
    for (const input of sent(good)) expect(sent(second)).not.toContain(input);
    expect((await counts()).pending).toBe(0);
  });

  it("records the tokens of a partly failed call (EmbedError.tokens)", async () => {
    await seedPending();
    const r = await backfill(async () => {
      throw new EmbedError("Voyage 500 on the second request", 777);
    });
    expect(r.status).toBe("failed");
    expect(r.tokens).toBe(777);
    const [run] = await db.sql<{ embed_tokens: number }[]>`select embed_tokens from crawl_runs where id = ${r.runId}`;
    expect(run?.embed_tokens).toBe(777);
  });

  it("--max-tokens: stops before the batch that would pass it, and spends no more", async () => {
    await seedPending();
    const e = fakeEmbedder();
    // The first estimate is pessimistic (3 chars/token); after one batch it uses the measured
    // ratio. A budget of about 1.5 batches lets exactly one through.
    const est = await estimateBackfill(db.sql);
    const perBatch = Math.ceil(est.chars / 4 / 3); // 3 batches of 4 at the fake's 4 chars/token
    const r = await backfill(e, { batchSize: 4, maxTokens: Math.floor(perBatch * 1.5) });
    expect(r.status).toBe("budget");
    expect(r.error).toMatch(/stopped before the next batch/);
    expect(e.calls).toHaveLength(1);
    expect(r.tokens).toBeLessThanOrEqual(Math.floor(perBatch * 1.5));
    expect(r.hashesLeft).toBe(8);
    const [run] = await db.sql<{ status: string; embed_tokens: number }[]>`select status, embed_tokens from crawl_runs where id = ${r.runId}`;
    expect(run).toEqual({ status: "aborted", embed_tokens: r.tokens });
  });

  it("a budget smaller than one batch sends nothing", async () => {
    await seedPending();
    const e = fakeEmbedder();
    const r = await backfill(e, { maxTokens: 10 });
    expect(r.status).toBe("budget");
    expect(e.calls).toHaveLength(0);
    expect(r.tokens).toBe(0);
  });

  it("rejects a vector of another length before anything is written", async () => {
    await seedPending();
    const short: Embedder = async (inputs) => ({ embeddings: inputs.map(() => new Array(EMBEDDING_DIMENSIONS - 1).fill(0.1)), tokens: 50 });
    const r = await backfill(short);
    expect(r.status).toBe("failed");
    expect(r.error).toMatch(/has 511 dimensions, expected 512; nothing written/);
    expect((await counts()).pending).toBe(12);
    expect(r.tokens).toBe(50);

    const nan: Embedder = async (inputs) => ({ embeddings: inputs.map(() => new Array(EMBEDDING_DIMENSIONS).fill(Number.NaN)), tokens: 1 });
    expect((await backfill(nan)).error).toMatch(/non-finite/);
    expect((await counts()).pending).toBe(12);
  });

  it("refuses to run while a crawl holds the lock", async () => {
    await seedPending();
    const unlock = await tryLock(db.sql);
    try {
      const r = await backfill(fakeEmbedder());
      expect(r.status).toBe("failed");
      expect(r.error).toMatch(/holds the lock/);
    } finally {
      await unlock?.();
    }
  });

  it("rebuilds term_stats at the end, equal to ts_stat over chunks", async () => {
    await seedPending();
    const r = await runBackfill({ sql: db.sql, embed: fakeEmbedder() }, { maxTokens: 1_000_000 });
    expect(r.termStats?.chunkCount).toBe(12);
    const [diff] = await db.sql<{ n: number }[]>`
      select count(*)::int as n from (
        (select word, ndoc from term_stats except select word, ndoc from ts_stat('select tsv from chunks'))
        union all
        (select word, ndoc from ts_stat('select tsv from chunks') except select word, ndoc from term_stats)) d`;
    expect(diff?.n).toBe(0);
    const [cs] = await db.sql<{ chunk_count: number }[]>`select chunk_count from corpus_stats`;
    expect(cs?.chunk_count).toBe(12);
  });

  it("the dry-run estimate counts distinct hashes and their characters", async () => {
    await seedPending();
    const est = await estimateBackfill(db.sql);
    const [row] = await db.sql<{ chars: number }[]>`
      select sum(length(heading) + 2 + length(text))::int as chars from chunks`;
    expect(est).toMatchObject({ model: EMBEDDING_MODEL_LABEL, chunksPending: 12, chunksCopyable: 0, hashesToEmbed: 12, chars: row!.chars });
    expect(est.tokens.at4).toBe(Math.ceil(row!.chars / 4));
  });
});
