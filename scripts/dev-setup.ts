// `pnpm dev:setup`: a working local corpus with no keys (spec §20.3, level 0). PR 4b; lesson 03.
//
//   docker compose up -d db && pnpm dev:setup [--query <text>] [--embeddings <dir>]
//
// 1. migrate; 2. crawl fixtures/corpus/ from files (no network, no embedder); 3. load the committed
// vectors from fixtures/embeddings/ by (hash, model); 4. rebuild term_stats; 5. answer one text
// query to prove search works. With no vector file, it still ends with working text search and
// says what is missing.
//
// No Voyage call, even with VOYAGE_API_KEY set: a setup command should never spend a learner's
// tokens. Embedding is its own, budgeted command (`pnpm embed`).
//
// It refuses a database holding crawled (non-fixture) boards: mixing the fixture corpus into a
// real crawl would pollute it, and that database is not "fresh".

import path from "node:path";
import { systemClock } from "../src/lib/ashby/client";
import { runCrawl } from "../src/lib/crawl/crawl";
import { createFileFetch, fixtureSlugs } from "../src/lib/crawl/file-fetch";
import { connect } from "../src/lib/db/client";
import { resolveDatabaseUrl } from "../src/lib/db/config";
import { runMigrations } from "../src/lib/db/migrate";
import { EMBEDDING_MODEL_LABEL } from "../src/lib/embedding-config";
import { fixtureVectorPaths, loadFixtureVectors } from "../src/lib/rag/fixture-vectors";
import { rebuildTermStats } from "../src/lib/rag/term-stats";

const CORPUS_DIR = path.resolve("fixtures/corpus");

// `--embeddings <dir>` loads vectors from elsewhere (the round-trip check of a fake file);
// `--query <text>` changes the smoke query.
function arg(flag: string): string | undefined {
  const i = process.argv.indexOf(flag);
  return i >= 0 ? process.argv[i + 1] : undefined;
}
const EMBEDDINGS_DIR = path.resolve(arg("--embeddings") ?? "fixtures/embeddings");
// One question the synthetic corpus answers; text search only (retrieval proper is PR 5).
const SMOKE_QUERY = arg("--query") ?? "postgres data pipelines";

async function main(): Promise<void> {
  const url = resolveDatabaseUrl(process.env);
  const handle = connect(url, { max: 4 });
  const { sql } = handle;
  try {
    try {
      await sql`select 1`;
    } catch (err) {
      throw new Error(
        `can't reach the database (${err instanceof Error ? err.message : String(err)}).\n` +
          "Start the local one with: docker compose up -d db",
      );
    }

    // Checked before migrating: a crawled database is left exactly as it was.
    const [table] = await sql<{ exists: boolean }[]>`select to_regclass('public.companies') is not null as exists`;
    if (table?.exists) {
      const [crawled] = await sql<{ n: number }[]>`select count(*)::int as n from companies where source <> 'seed'`;
      if ((crawled?.n ?? 0) > 0) {
        throw new Error(
          `this database holds ${crawled?.n} crawled boards: dev:setup loads the fixture corpus into a fresh database only.\n` +
            "Point DATABASE_URL at an empty database.",
        );
      }
    }

    await runMigrations(url);
    console.log("1. migrations applied");

    const slugs = await fixtureSlugs(CORPUS_DIR);
    const crawl = await runCrawl(
      { sql, fetch: createFileFetch(CORPUS_DIR), clock: systemClock },
      { slugs, minGapMs: 0, termStats: false },
    );
    if (crawl.status !== "ok") throw new Error(`fixture crawl ${crawl.status}: ${crawl.error}`);
    const c = crawl.counters;
    console.log(
      `2. fixture corpus crawled from files: ${slugs.length} boards, jobs +${c.jobsAdded} ~${c.jobsUpdated} -${c.jobsDeleted}, ` +
        `${crawl.chunksPending} chunks written without a vector`,
    );

    const loaded = await loadFixtureVectors(sql, EMBEDDINGS_DIR);
    if (loaded.found) {
      console.log(
        `3. committed vectors loaded: ${loaded.hashes} in the file, ${loaded.rows} chunks filled` +
          `${loaded.unmatched ? `, ${loaded.unmatched} hashes matched no empty chunk` : ""}`,
      );
    } else {
      const p = fixtureVectorPaths(EMBEDDINGS_DIR, EMBEDDING_MODEL_LABEL);
      console.log(`3. no committed vectors for ${EMBEDDING_MODEL_LABEL} (${path.relative(process.cwd(), p.manifest)} is missing): skipped`);
    }

    const stats = await rebuildTermStats(sql);
    console.log(`4. term_stats rebuilt: ${stats.terms} terms over ${stats.chunkCount} chunks (${stats.ms} ms)`);

    const hits = await sql<{ company: string; title: string; heading: string; rank: number }[]>`
      -- An OR of the query's terms, as spec §7's text side: plainto_tsquery ANDs them.
      with q as (select replace(plainto_tsquery('english', ${SMOKE_QUERY})::text, '&', '|')::tsquery as q),
      best as (
        select distinct on (c.job_id) c.job_id, c.heading, ts_rank(c.tsv, q.q) as rank
        from chunks c, q where c.tsv @@ q.q
        order by c.job_id, rank desc
      )
      select co.name as company, j.title, b.heading, b.rank::float8 as rank
      from best b join jobs j on j.id = b.job_id join companies co on co.slug = j.company_slug
      order by b.rank desc, j.title limit 3`;
    console.log(`5. text search "${SMOKE_QUERY}": ${hits.length ? "" : "no match"}`);
    for (const h of hits) console.log(`   ${h.rank.toFixed(3)}  ${h.company} — ${h.title}  [${h.heading.split(" › ").slice(1).join(" › ")}]`);

    const [left] = await sql<{ chunks: number; pending: number }[]>`
      select count(*)::int as chunks, count(*) filter (where embedding is null)::int as pending from chunks`;
    console.log("---");
    if ((left?.pending ?? 0) === 0) {
      console.log(`ready: ${left?.chunks} chunks, every one with a vector. Text and vector search both work.`);
    } else {
      console.log(
        `ready for text search: ${left?.chunks} chunks, ${left?.pending} without a vector, so vector search is unavailable.\n` +
          "Missing: the committed fixture vectors (fixtures/embeddings/). With a free Voyage key:\n" +
          "  pnpm embed --dry-run              # what it would cost\n" +
          "  pnpm embed --max-tokens <N>       # embed, within that budget",
      );
    }
    if (hits.length === 0) process.exitCode = 1;
  } finally {
    await handle.close();
  }
}

main().catch((err: unknown) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
