// What a run spends, and what stops it. PR 11a.
//   - `crawl_runs.kind`, and rows written before it existed read the same way;
//   - a crawl's tokens are in its row as each call returns, so a SIGKILLed crawl keeps them;
//   - one run at a time: a crawl and `pnpm embed` are refused while a crawl holds the lock, and a
//     killed holder frees the next run;
//   - the token ceiling in the crawl and in `pnpm embed`.
// A real Postgres (own database), a fake Ashby, a fake embedder; no network.

import { spawn, type ChildProcess } from "node:child_process";
import path from "node:path";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { createTestDatabase, type TestDatabase } from "../db/test-support/db";
import { runBackfill } from "../rag/backfill";
import { runCrawl, type CrawlOptions, type Embedder } from "./crawl";
import { finishRun, RUN_KIND_SQL, startRun, sumRunTokens, tryLock } from "./store";
import { board, fakeEmbedder, FakeAshby, instantClock, job, uuid } from "./test-support/boards";

let db: TestDatabase;
let ashby: FakeAshby;

beforeAll(async () => {
  db = await createTestDatabase("be11a_runs");
}, 60_000);

afterAll(async () => {
  await db?.drop();
});

beforeEach(async () => {
  await db.reset();
  ashby = new FakeAshby();
});

function crawl(opts: CrawlOptions & { embed?: Embedder } = {}) {
  const { embed, ...options } = opts;
  return runCrawl({ sql: db.sql, fetch: ashby.fetch, clock: instantClock(), embed }, { minGapMs: 0, termStats: false, ...options });
}

const backfill = (embed: Embedder, maxTokens: number, tokenCeiling: number | null = null, batchSize?: number) =>
  runBackfill({ sql: db.sql, embed }, { maxTokens, termStats: false, tokenCeiling, batchSize });

/** Three boards of two jobs each, every chunk distinct (as crawl-embed.test.ts): 256 tokens a board. */
async function threeBoards(): Promise<void> {
  for (const [n, slug] of ["b1", "b2", "b3"].entries()) {
    await db.sql`insert into companies (slug, source) values (${slug}, 'openroles')`;
    ashby.boards.set(
      slug,
      board([job({ id: uuid(10 * n + 1), company: slug, title: `Role ${n}a` }), job({ id: uuid(10 * n + 2), company: slug, title: `Role ${n}b` })]),
    );
  }
}

/** A finished run that recorded `tokens`, standing for everything spent before this test. */
async function spent(tokens: number): Promise<void> {
  await db.sql`insert into crawl_runs (kind, status, finished_at, tenants, embed_tokens) values ('crawl', 'ok', now(), 1, ${tokens})`;
}

type RunRow = { id: number; kind: string | null; read_kind: string; status: string; embed_tokens: number; ceiling_reached: boolean; error: string | null };
const runs = () =>
  db.sql<RunRow[]>`
    select id::int as id, kind, ${db.sql.unsafe(RUN_KIND_SQL)} as read_kind, status, embed_tokens, ceiling_reached, error
    from crawl_runs order by id`;

describe("crawl_runs.kind (migration 0001)", () => {
  it("adds kind (nullable) and ceiling_reached (false by default) to crawl_runs, nothing else", async () => {
    const cols = await db.sql<{ column_name: string; is_nullable: string; column_default: string | null }[]>`
      select column_name, is_nullable, column_default from information_schema.columns
      where table_name = 'crawl_runs' and column_name in ('kind', 'ceiling_reached') order by column_name`;
    expect(cols).toEqual([
      { column_name: "ceiling_reached", is_nullable: "NO", column_default: "false" },
      { column_name: "kind", is_nullable: "YES", column_default: null },
    ]);
    await expect(db.sql`insert into crawl_runs (kind) values ('other')`).rejects.toThrow(/crawl_runs_kind_check/);
  });

  it("a crawl writes kind 'crawl' and pnpm embed writes kind 'embed'", async () => {
    await threeBoards();
    await crawl();
    await backfill(fakeEmbedder(), 1_000_000);
    expect((await runs()).map((r) => [r.kind, r.read_kind])).toEqual([
      ["crawl", "crawl"],
      ["embed", "embed"],
    ]);
  });

  it("rows written by the code before this PR (no kind) read as before: tenants = 0 is an embed run", async () => {
    // Exactly what the old startRun did (`insert ... default values`), then the old finishRun's columns.
    await db.sql`insert into crawl_runs default values`;
    await db.sql`update crawl_runs set status = 'ok', finished_at = now(), tenants = 3, embed_tokens = 100 where id = 1`;
    await db.sql`insert into crawl_runs default values`;
    await db.sql`update crawl_runs set status = 'aborted', finished_at = now(), tenants = 0, embed_tokens = 50 where id = 2`;

    expect((await runs()).map((r) => [r.kind, r.read_kind, r.ceiling_reached])).toEqual([
      [null, "crawl", false],
      [null, "embed", false],
    ]);
    expect(await sumRunTokens(db.sql)).toBe(150);
  });
});

describe("tokens recorded as they are spent", () => {
  it("a finished crawl's row holds exactly the tokens its summary reports", async () => {
    await threeBoards();
    const summary = await crawl({ embed: fakeEmbedder(), maxEmbedTokens: 1_000_000 });
    expect(summary.counters.embedTokens).toBe(768);
    expect((await runs())[0]).toMatchObject({ status: "ok", embed_tokens: 768 });
  });

  it("a board whose write fails still counts the tokens its embed call cost", async () => {
    await threeBoards();
    // Every chunk insert fails, after the boards were embedded: three write_failed boards.
    await db.sql`alter table chunks add constraint be11a_no_inserts check (false) not valid`;
    try {
      const e = fakeEmbedder();
      const summary = await crawl({ embed: e, maxEmbedTokens: 1_000_000 });
      expect(summary.boards.map((b) => b.action)).toEqual(["write_failed", "write_failed", "write_failed"]);
      expect(summary.counters.embedTokens).toBe(768);
      expect((await runs())[0]?.embed_tokens).toBe(768);
    } finally {
      await db.sql`alter table chunks drop constraint if exists be11a_no_inserts`;
    }
  });

  it("finishRun never lowers the tokens already recorded call by call", async () => {
    const id = await startRun(db.sql, "crawl");
    await db.sql`update crawl_runs set embed_tokens = 500 where id = ${id}`;
    const zero = { tenants: 1, ok: 1, notModified: 0, failed: 0, jobsAdded: 0, jobsUpdated: 0, jobsDeleted: 0, chunksEmbedded: 0, embedTokens: 0 };
    await finishRun(db.sql, id, "failed", zero, "boom");
    expect((await runs())[0]).toMatchObject({ status: "failed", embed_tokens: 500 });
  });
});

/** Starts hung-crawl.ts as its own process (no tsx CLI in between, so SIGKILL hits the real one). */
function startHungCrawl(): { child: ChildProcess; exited: Promise<void>; output: () => string } {
  // Only PATH and the throwaway database's URL: no key from the developer's environment.
  const env = { PATH: process.env.PATH ?? "", DATABASE_URL: db.url } as unknown as NodeJS.ProcessEnv;
  const child: ChildProcess = spawn(process.execPath, ["--import", "tsx", path.join("src", "lib", "crawl", "test-support", "hung-crawl.ts")], {
    cwd: process.cwd(),
    env,
    stdio: "pipe",
  });
  let out = "";
  child.stdout?.on("data", (c: Buffer) => (out += c.toString()));
  child.stderr?.on("data", (c: Buffer) => (out += c.toString()));
  const exited = new Promise<void>((resolve) => child.on("exit", () => resolve()));
  return { child, exited, output: () => out };
}

async function waitFor<T>(what: string, probe: () => Promise<T | null>, timeoutMs = 20_000): Promise<T> {
  const until = Date.now() + timeoutMs;
  for (;;) {
    const value = await probe();
    if (value !== null) return value;
    if (Date.now() > until) throw new Error(`timed out waiting for ${what}`);
    await new Promise((r) => setTimeout(r, 100));
  }
}

describe("a crawl killed mid-run (SIGKILL, as an OOM kill or a reboot)", () => {
  it(
    "holds the lock while alive (a crawl and pnpm embed are refused), keeps its tokens, and frees the next run",
    async () => {
      const hung = startHungCrawl();
      try {
        // The child has embedded one board and is stuck on the next call, holding the lock.
        const recorded = await waitFor("the first board's tokens in the running row", async () => {
          const [row] = await db.sql<{ embed_tokens: number }[]>`select embed_tokens from crawl_runs where status = 'running' and embed_tokens > 0`;
          return row?.embed_tokens ?? null;
        }).catch((err: Error) => {
          throw new Error(`${err.message}; the child printed:\n${hung.output()}`);
        });
        expect(recorded).toBeGreaterThan(0);

        const second = await crawl();
        expect(second).toMatchObject({ status: "failed", error: "another crawl holds the lock", runId: null });
        const embed = fakeEmbedder();
        const refused = await backfill(embed, 1_000_000);
        expect(refused).toMatchObject({ status: "failed", runId: null });
        expect(refused.error).toMatch(/holds the lock/);
        expect(embed.calls).toHaveLength(0);
        expect(await db.sql`select 1 from crawl_runs`).toHaveLength(1);

        hung.child.kill("SIGKILL");
        await hung.exited;

        // Postgres ends the dead client's idle session and releases its lock.
        const unlock = await waitFor("the lock to be released", () => tryLock(db.sql), 10_000);
        await unlock();

        const next = await crawl({ slugs: [] });
        expect(next.status).toBe("ok");
        const [killed, after] = await runs();
        expect(killed).toMatchObject({ kind: "crawl", status: "failed", embed_tokens: recorded });
        expect(killed?.error).toMatch(/^interrupted/);
        expect(after).toMatchObject({ kind: "crawl", status: "ok" });
        expect(await sumRunTokens(db.sql)).toBe(recorded);
      } finally {
        if (hung.child.exitCode === null && hung.child.signalCode === null) hung.child.kill("SIGKILL");
        await hung.exited;
      }
    },
    60_000,
  );
});

describe("the token ceiling", () => {
  it("lowers the crawl's cap to what is left; when that stops embedding, the run is flagged", async () => {
    await threeBoards();
    await spent(10_000 - 450);
    const embed = fakeEmbedder();
    // 450 left, as crawl-embed.test.ts's budget of 450: only the first board fits.
    const summary = await crawl({ embed, maxEmbedTokens: 1_000_000, tokenCeiling: 10_000 });
    expect(summary).toMatchObject({ status: "ok", embedBudgetReached: true, ceilingReached: true });
    expect(summary.counters.embedTokens).toBe(256);
    expect(await sumRunTokens(db.sql)).toBeLessThanOrEqual(10_000);
    expect((await runs())[1]).toMatchObject({ kind: "crawl", ceiling_reached: true, embed_tokens: 256 });
  });

  it("at zero left, the crawl still writes every board, embeds nothing, and is flagged", async () => {
    await threeBoards();
    await spent(10_000);
    const embed = fakeEmbedder();
    const summary = await crawl({ embed, maxEmbedTokens: 1_000_000, tokenCeiling: 10_000 });
    expect(summary).toMatchObject({ status: "ok", ceilingReached: true });
    expect(summary.counters).toMatchObject({ ok: 3, jobsAdded: 6, embedTokens: 0 });
    expect(embed.calls).toHaveLength(0);
    expect(summary.chunksPending).toBe(24);
    expect((await runs())[1]).toMatchObject({ ceiling_reached: true, embed_tokens: 0 });
  });

  it("is not flagged when the run's own cap, not the ceiling, stops it", async () => {
    await threeBoards();
    const summary = await crawl({ embed: fakeEmbedder(), maxEmbedTokens: 450, tokenCeiling: 1_000_000 });
    expect(summary).toMatchObject({ embedBudgetReached: true, ceilingReached: false });
    expect((await runs())[0]?.ceiling_reached).toBe(false);
  });

  it("pnpm embed with nothing left refuses: no call, no row", async () => {
    await threeBoards();
    await crawl();
    await spent(10_000);
    const embed = fakeEmbedder();
    const r = await backfill(embed, 1_000_000, 10_000);
    expect(r).toMatchObject({ status: "failed", ceilingReached: true, runId: null });
    expect(r.error).toMatch(/token ceiling reached/);
    expect(r.error).toMatch(/lower bound/);
    expect(embed.calls).toHaveLength(0);
    expect(await runs()).toHaveLength(2);
    // The lock was given back.
    const unlock = await tryLock(db.sql);
    expect(unlock).not.toBeNull();
    await unlock?.();
  });

  it("pnpm embed's --max-tokens is lowered to what is left, and a stop there is flagged", async () => {
    await threeBoards();
    await crawl();
    await spent(10_000 - 300);
    const embed = fakeEmbedder();
    const r = await backfill(embed, 1_000_000, 10_000, 1);
    expect(r).toMatchObject({ status: "budget", ceilingReached: true });
    expect(r.tokens).toBeGreaterThan(0);
    expect(r.tokens).toBeLessThanOrEqual(300);
    expect(await sumRunTokens(db.sql)).toBeLessThanOrEqual(10_000);
    const last = (await runs()).at(-1);
    expect(last).toMatchObject({ kind: "embed", status: "aborted", ceiling_reached: true, embed_tokens: r.tokens });
  });
});
