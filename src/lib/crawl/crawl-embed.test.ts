// The crawl's embedding budget, its vector checks, and the term_stats rebuild. PR 4b.
// Same setup as crawl.test.ts: a real Postgres (own database) and a fake Ashby.

import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { EmbedError } from "../rag/embedder";
import { runCrawl, type CrawlOptions, type Embedder } from "./crawl";
import { board, fakeEmbedder, FakeAshby, instantClock, job, uuid } from "./test-support/boards";
import { createTestDatabase, type TestDatabase } from "../db/test-support/db";

let db: TestDatabase;
let ashby: FakeAshby;

beforeAll(async () => {
  db = await createTestDatabase("crawlembed");
}, 60_000);

afterAll(async () => {
  await db?.drop();
});

beforeEach(async () => {
  await db.reset();
  await db.sql`delete from term_stats`;
  ashby = new FakeAshby();
});

function crawl(opts: CrawlOptions & { embed?: Embedder } = {}) {
  const { embed, ...options } = opts;
  return runCrawl({ sql: db.sql, fetch: ashby.fetch, clock: instantClock(), embed }, { minGapMs: 0, ...options });
}

const count = async (table: "jobs" | "chunks", where = db.sql``) => {
  const [row] = await db.sql<{ n: number }[]>`select count(*)::int as n from ${db.sql(table)} ${where}`;
  return row?.n ?? 0;
};

async function addCompanies(...slugs: string[]): Promise<void> {
  for (const slug of slugs) await db.sql`insert into companies (slug, source) values (${slug}, 'openroles')`;
}

/** Three boards of two jobs each, every chunk distinct: 24 chunks. */
async function threeBoards(): Promise<void> {
  await addCompanies("b1", "b2", "b3");
  for (const [n, slug] of ["b1", "b2", "b3"].entries()) {
    ashby.boards.set(
      slug,
      board([job({ id: uuid(10 * n + 1), company: slug, title: `Role ${n}a` }), job({ id: uuid(10 * n + 2), company: slug, title: `Role ${n}b` })]),
    );
  }
}

describe("crawl with an embedder (PR 4b)", () => {
  it("with maxEmbedTokens, boards past the budget are written pending and the run stays ok", async () => {
    await threeBoards();
    const embed = fakeEmbedder();
    // A board costs 256 tokens and is first estimated at ~341 (3 chars/token). The two workers
    // reserve their estimates before calling, so with 450 only the first board fits.
    const summary = await crawl({ embed, maxEmbedTokens: 450 });
    expect(summary.status).toBe("ok");
    expect(summary.embedBudgetReached).toBe(true);
    expect(summary.counters.embedTokens).toBe(256);
    expect(embed.calls).toHaveLength(1);
    expect(await count("jobs")).toBe(6);
    expect(summary.chunksPending).toBe(24 - embed.calls.flat().length);
    expect(await count("chunks", db.sql`where embedding is null`)).toBe(summary.chunksPending);
  });

  it("without a budget (tests only) every board is embedded", async () => {
    await threeBoards();
    const summary = await crawl({ embed: fakeEmbedder() });
    expect(summary.embedBudgetReached).toBe(false);
    expect(summary.counters.embedTokens).toBe(768); // 256 a board at the fake's 4 chars/token
    expect(await count("chunks", db.sql`where embedding is null`)).toBe(0);
  });

  it("a vector of another length is rejected before the board is written; its tokens are still counted", async () => {
    await addCompanies("acme");
    ashby.boards.set("acme", board([job({ id: uuid(1) })]));
    const embed: Embedder = async (inputs) => ({ embeddings: inputs.map(() => new Array(255).fill(0.1)), tokens: 42 });
    const summary = await crawl({ embed });
    expect(summary.boards[0]?.action).toBe("embed_failed");
    expect(summary.boards[0]?.error).toMatch(/255 dimensions, expected 256; board not written/);
    expect(summary.counters.embedTokens).toBe(42);
    expect(await count("jobs")).toBe(0);
    const [run] = await db.sql<{ embed_tokens: number }[]>`select embed_tokens from crawl_runs where id = ${summary.runId}`;
    expect(run?.embed_tokens).toBe(42);
  });

  it("an EmbedError's tokens (batches charged before the failure) are counted", async () => {
    await addCompanies("acme");
    ashby.boards.set("acme", board([job({ id: uuid(1) })]));
    const summary = await crawl({
      embed: async () => {
        throw new EmbedError("Voyage 500 on request 2", 300);
      },
    });
    expect(summary.boards[0]?.action).toBe("embed_failed");
    expect(summary.counters.embedTokens).toBe(300);
    expect(await count("jobs")).toBe(0);
  });

  it("rebuilds term_stats after a run that wrote, and not after a dry run", async () => {
    await addCompanies("acme");
    ashby.boards.set("acme", board([job({ id: uuid(1) })]));
    await crawl({ dryRun: true });
    expect(await db.sql`select 1 from term_stats`).toHaveLength(0);

    const summary = await crawl();
    expect(summary.termStats?.chunkCount).toBe(4);
    const [row] = await db.sql<{ ndoc: number }[]>`select ndoc from term_stats where word = 'acm'`;
    expect(row?.ndoc).toBe(4); // "Acme", stemmed, is in every chunk's heading
    const [cs] = await db.sql<{ chunk_count: number }[]>`select chunk_count from corpus_stats`;
    expect(cs?.chunk_count).toBe(4);
  });
});
