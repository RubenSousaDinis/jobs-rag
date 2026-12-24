// The crawl: fetch every board, diff by hash, write, then delete behind a guard. PR 3; lesson 01;
// spec §5.3, §5.5, §5.6.
//
// Takedowns come first: every job of a `blocked` board is deleted before any fetch, in its own
// transaction, on its own 20% guard (spec §5.6: a takedown acts within one crawl, whatever
// happens to the rest of the run). Then two phases, because the 20% guard (spec §5.5) must see
// the whole run's deletions before any of them is applied:
//   1. Per board, in its own transaction: inserts, updates, `last_seen_at`, the company row.
//      Deletions are only collected. A board with deletions keeps its old ETag for now.
//   2. Once, after every board: if the run would delete more than 20% of all jobs, delete nothing
//      and mark the run `aborted`. Else delete, and store the held-back ETags, in one transaction.
// A run that stops anywhere before phase 2 (crash, guard, 10 skips) has deleted nothing, and every
// board with pending deletions still has its old ETag, so the next run sees those boards in full
// and finds the same deletions again. No resume state.
//
// Embedding is passed in (`embed`). With it, vectors are fetched before the board's transaction
// opens, and an embedder failure leaves that board untouched. Without it (no key), chunks are
// written with `embedding = null` and counted as pending; PR 4b's backfill fills them.
//
// PR 4b: with an embedder, `maxEmbedTokens` caps what the run may spend. A board whose estimated
// tokens no longer fit is written with null vectors (pending for `pnpm embed`) instead of being
// embedded, and so is every board after it: the run never passes the cap by more than one
// estimate's error. At the end of every run that wrote, term_stats is rebuilt (spec §7).
//
// PR 11a: tokens go into the run's `crawl_runs` row as each embed call returns, not only at the
// end, and `tokenCeiling` lowers the cap to what is left under the sum of every run (token-ceiling.ts).
//
// PR 11f: before any board is fetched, one HEAD per board asks whether its Ashby-hosted page still
// exists. All the answers come first and are judged once (decide.ts, `decidePages`), because
// "every page is 404" can only be told from "this page is 404" with all of them in hand. Boards
// with no page are not fetched, and on the second such run their jobs go, in their own transaction
// and on their own guard, like takedowns. That guard never aborts the run: it falls back to the
// crawl as it was before the checks. Fixture runs have no pages to check.
//
// PR 2c: `refetch` is how a normaliser fix reaches stored rows (spec §5.3). It only stops sending
// the stored ETag, so every board answers 200 and every job goes through today's normalisers.
// `content_hash` covers every derived column (normalise/job.ts), so a job whose tags change is a
// changed job: its row and its chunks' filter columns are rewritten in the board's transaction,
// and only chunks whose text changed (the facts chunk, for workplace or salary) are embedded.
// Everything else is the normal crawl: the lock, the 20% guard, the token budget.

import type { Sql } from "postgres";
import { fetchBoard, type Clock, type FetchBoardResult } from "../ashby/client";
import { checkPage, hostedPageUrl, type PageCheck } from "../ashby/hosted-page";
import { EMBEDDING_DIMENSIONS, EMBEDDING_MODEL_LABEL } from "../embedding-config";
import { boardCompanyName, prettifyCompanyName } from "../normalise/company-name";
import { normaliseJob } from "../normalise/job";
import { checkVectors } from "../rag/backfill";
import { charsOf, TokenBudget, TokenEstimator } from "../rag/embed-budget";
import { EmbedError } from "../rag/embedder";
import { capUnderCeiling, describeCeiling, LOWER_BOUND_NOTE } from "../rag/token-ceiling";
import { rebuildTermStats, type TermStatsResult } from "../rag/term-stats";
import {
  decideOutcome,
  decidePages,
  deletionGuard,
  diffJobs,
  MAX_CONSECUTIVE_SKIPS,
  MAX_DELETE_SHARE,
  MAX_PAGE_404_BOARD_SHARE,
  MAX_PAGE_404_JOB_SHARE,
  nextCompanyState,
  planBoardChunks,
  planJobChunks,
  type CompanyState,
  type PageDecision,
} from "./decide";
import { createPacer, MAX_IN_FLIGHT, MIN_GAP_MS, pacedFetch } from "./pacer";
import {
  applyDeletions,
  addRunTokens,
  applyPageChecks,
  applyTakedowns,
  countJobs,
  finishRun,
  loadBlockedWithJobs,
  loadCompanies,
  loadCompaniesToFetch,
  loadEmbeddedHashes,
  loadExistingChunks,
  loadJobCounts,
  loadJobIds,
  loadStoredJobs,
  markInterruptedRuns,
  startRun,
  sumRunTokens,
  tryLock,
  writeBoard,
  writeCompanyOnly,
  type DeferredEtag,
  type RunCounters,
} from "./store";

/** Embeds document inputs, in order. PR 4b passes the Voyage client; tests pass a fake. */
export type Embedder = (inputs: string[]) => Promise<{ embeddings: number[][]; tokens: number }>;

export interface CrawlDeps {
  sql: Sql;
  fetch: typeof globalThis.fetch;
  clock: Clock;
  embed?: Embedder;
  log?: (line: string) => void;
}

export interface CrawlOptions {
  /** At most this many boards, in md5(slug) order. */
  limit?: number | null;
  /** Plan and print; write nothing, call no embedder. */
  dryRun?: boolean;
  /**
   * Crawl exactly these boards (fixture runs: one per file). Boards missing from `companies` are
   * created with `source = 'seed'`. Without it, every non-blocked company is crawled.
   */
  slugs?: readonly string[] | null;
  /**
   * Live runs only (`pnpm crawl --boards`, PR 13c): fetch just these known companies, checked by
   * the caller (cli.ts, resolveBoards). Unlike `slugs`, no row is created. Takedowns still cover
   * every blocked board: naming boards never delays one.
   */
  boards?: readonly string[] | null;
  /** Spacing between request starts. Fixture runs pass 0: there is no server to be polite to. */
  minGapMs?: number;
  model?: string;
  /**
   * With an embedder: the most Voyage tokens this run may spend. Boards that don't fit are written
   * pending. Null means no cap (tests); scripts/crawl.ts always passes one.
   */
  maxEmbedTokens?: number | null;
  /**
   * With an embedder: VOYAGE_TOKEN_CEILING (PR 11a). The run's cap is lowered to what is left
   * under it after every run recorded in `crawl_runs`; at zero the run still crawls, writes new
   * chunks pending and is flagged `ceiling_reached`. Null means none (tests); scripts/crawl.ts
   * requires one whenever it would embed.
   */
  tokenCeiling?: number | null;
  /** Rebuild term_stats after a run that wrote (default true). */
  termStats?: boolean;
  /**
   * Send no `If-None-Match`: every board answers 200 and is re-normalised (PR 2c). Costs one full
   * response per board instead of a 304; the stored ETags are still replaced by the new ones.
   */
  refetch?: boolean;
}

export type BoardAction = "not_modified" | "ok" | "not_found" | "error" | "embed_failed" | "write_failed" | "blocked" | "no_page";

export interface BoardReport {
  slug: string;
  action: BoardAction;
  httpStatus: number | null;
  listed: number;
  inserts: number;
  updates: number;
  unchanged: number;
  deletes: number;
  chunksInsert: number;
  chunksEmbed: number;
  chunksReuse: number;
  chunksDelete: number;
  ms: number;
  error: string | null;
}

/** What the hosted-page checks found and did (PR 11f). In a dry run, what they would do. */
export interface PageSummary {
  /** HEAD requests made: one per board, fewer if the checks stopped early. */
  checked: number;
  missing: number;
  unknown: number;
  /** False when the guard tripped: this run's 404s were ignored. */
  believed: boolean;
  /** First 404: not fetched, jobs still stored. */
  keptBoards: number;
  keptJobs: number;
  /** 404 again: jobs deleted. */
  removedBoards: number;
  removedJobs: number;
  /** Removed by an earlier run. Not fetched, so how many jobs they list now is unknown. */
  outBoards: number;
  ms: number;
}

export interface CrawlSummary {
  runId: number | null;
  status: "ok" | "failed" | "aborted";
  error: string | null;
  counters: RunCounters;
  /** Chunks written with no vector this run (no embedder, budget reached, nothing to reuse). */
  chunksPending: number;
  /** True when the embed budget stopped embedding partway through the run. */
  embedBudgetReached: boolean;
  /** True when the token ceiling, not the run's own cap, stopped embedding (or allowed none). */
  ceilingReached: boolean;
  /** True when the run didn't start because another crawl or `pnpm embed` holds the lock (PR 11b). */
  lockHeld?: boolean;
  termStats: TermStatsResult | null;
  /** Null when no page was checked: a fixture run, or one stopped before that point. */
  pages: PageSummary | null;
  /** API requests made, retries included. Page checks are counted in `pages`. */
  requests: number;
  totalJobsAtStart: number;
  deletionsPlanned: number;
  deleteShare: number;
  boards: BoardReport[];
}

const emptyCounters = (): RunCounters => ({
  tenants: 0,
  ok: 0,
  notModified: 0,
  failed: 0,
  jobsAdded: 0,
  jobsUpdated: 0,
  jobsDeleted: 0,
  chunksEmbedded: 0,
  embedTokens: 0,
});

function emptyReport(slug: string, result: FetchBoardResult | null): BoardReport {
  return {
    slug,
    action: "ok",
    httpStatus: result?.httpStatus ?? null,
    listed: 0,
    inserts: 0,
    updates: 0,
    unchanged: 0,
    deletes: 0,
    chunksInsert: 0,
    chunksEmbed: 0,
    chunksReuse: 0,
    chunksDelete: 0,
    ms: result?.ms ?? 0,
    error: result?.error ?? null,
  };
}

export function formatReport(r: BoardReport): string {
  const head = `${r.slug} ${r.action}${r.httpStatus !== null ? ` (${r.httpStatus})` : ""}`;
  if (r.action === "ok" || r.action === "embed_failed" || r.action === "write_failed") {
    return (
      `${head} listed=${r.listed} jobs +${r.inserts} ~${r.updates} =${r.unchanged} -${r.deletes}` +
      ` chunks +${r.chunksInsert} embed=${r.chunksEmbed} reuse=${r.chunksReuse} -${r.chunksDelete}` +
      ` ${r.ms}ms${r.error ? ` error: ${r.error}` : ""}`
    );
  }
  return `${head}${r.deletes ? ` -${r.deletes} jobs` : ""} ${r.ms}ms${r.error ? ` error: ${r.error}` : ""}`;
}

const message = (err: unknown) => (err instanceof Error ? err.message : String(err));

export async function runCrawl(deps: CrawlDeps, options: CrawlOptions = {}): Promise<CrawlSummary> {
  const { sql, clock } = deps;
  const log = deps.log ?? (() => {});
  const dryRun = options.dryRun ?? false;
  const model = options.model ?? EMBEDDING_MODEL_LABEL;
  const fixtureSlugs = options.slugs ?? null;
  const source = fixtureSlugs ? "seed" : "openroles";

  const counters = emptyCounters();
  const summary: CrawlSummary = {
    runId: null,
    status: "ok",
    error: null,
    counters,
    chunksPending: 0,
    embedBudgetReached: false,
    ceilingReached: false,
    termStats: null,
    pages: null,
    requests: 0,
    totalJobsAtStart: 0,
    deletionsPlanned: 0,
    deleteShare: 0,
    boards: [],
  };

  // A dry run writes nothing, so it can't collide with a real run and takes no lock.
  const unlock = dryRun ? null : await tryLock(sql);
  if (!dryRun && !unlock) {
    return { ...summary, status: "failed", error: "another crawl holds the lock", lockHeld: true };
  }

  try {
    if (!dryRun) {
      // Holding the lock, so any row still `running` belongs to a run that was killed.
      const interrupted = await markInterruptedRuns(sql);
      if (interrupted > 0) log(`marked ${interrupted} interrupted run(s) as failed`);
      summary.runId = await startRun(sql, "crawl");
    }
    await crawlBody();
    if (summary.runId !== null && options.termStats !== false) {
      summary.termStats = await rebuildTermStats(sql);
      log(`term_stats rebuilt: ${summary.termStats.terms} terms over ${summary.termStats.chunkCount} chunks (${summary.termStats.ms} ms)`);
    }
  } catch (err) {
    summary.status = "failed";
    summary.error = message(err);
  } finally {
    try {
      if (summary.runId !== null) {
        await finishRun(sql, summary.runId, summary.status, counters, summary.error, summary.ceilingReached);
      }
    } finally {
      await unlock?.();
    }
  }
  return summary;

  async function crawlBody(): Promise<void> {
    summary.totalJobsAtStart = await countJobs(sql);

    // Boards to fetch. Fixture runs may name slugs with no company row yet: they start empty.
    let companies: CompanyState[];
    if (fixtureSlugs) {
      const known = new Map((await loadCompanies(sql, fixtureSlugs)).map((c) => [c.slug, c]));
      companies = fixtureSlugs
        .map((slug) => known.get(slug) ?? { slug, status: "live" as const, name: null, etag: null, consecutiveFailures: 0, page404Streak: 0 })
        .filter((c) => c.status !== "blocked")
        .slice(0, options.limit ?? undefined);
    } else {
      companies = await loadCompaniesToFetch(sql, { slugs: options.boards ?? null, limit: options.limit ?? null });
    }
    counters.tenants = companies.length;
    log(
      `${dryRun ? "DRY RUN: " : ""}${options.refetch ? "REFETCH (no If-None-Match): " : ""}` +
        `crawling ${companies.length} boards; ${summary.totalJobsAtStart} jobs stored; ` +
        `embedder: ${deps.embed ? "yes" : "none (chunks stay pending)"}`,
    );

    // Takedowns first (spec §5.6): a blocked board's jobs go within one crawl, so they must not
    // wait behind the crawl's guard or a skip abort. They have their own guard, so a mistaken mass
    // block can't wipe the corpus either.
    const blocked = await loadBlockedWithJobs(sql, fixtureSlugs);
    let takedownJobs = 0;
    for (const slug of blocked) {
      const n = (await loadJobIds(sql, slug)).length;
      takedownJobs += n;
      const report = { ...emptyReport(slug, null), action: "blocked" as const, deletes: n };
      summary.boards.push(report);
      log(formatReport(report));
    }
    const takedownGuard = deletionGuard(takedownJobs, summary.totalJobsAtStart);
    const takedownShare = `${takedownJobs} of ${summary.totalJobsAtStart} jobs (${(takedownGuard.share * 100).toFixed(1)}%)`;
    if (!takedownGuard.ok) {
      summary.status = "aborted";
      summary.error = `takedowns would delete ${takedownShare}, over the ${MAX_DELETE_SHARE * 100}% guard; nothing deleted, nothing fetched`;
      log(`ABORTED: ${summary.error}`);
      return;
    }
    if (blocked.length > 0) {
      if (dryRun) {
        counters.jobsDeleted += takedownJobs;
        log(`DRY RUN: takedowns would delete ${takedownShare}`);
      } else {
        counters.jobsDeleted += await applyTakedowns(sql, blocked);
        log(`takedowns: deleted ${takedownShare} from ${blocked.length} blocked boards`);
      }
    }
    const jobsAfterTakedowns = summary.totalJobsAtStart - takedownJobs;

    const pacer = createPacer(clock, options.minGapMs ?? MIN_GAP_MS);
    const fetchFn = pacedFetch(deps.fetch, pacer);

    const { toFetch, removedJobs } = fixtureSlugs
      ? { toFetch: companies, removedJobs: 0 }
      : await checkPages(companies, jobsAfterTakedowns, fetchFn);
    // The crawl's own guard is measured against what is left.
    const jobsForGuard = jobsAfterTakedowns - removedJobs;

    const deleteIds = new Set<string>();
    const deferredEtags: DeferredEtag[] = [];
    const affectedSlugs = new Set<string>();
    const deadSlugs = new Set<string>();
    const collect = (slug: string, ids: readonly string[]) => {
      for (const id of ids) deleteIds.add(id);
      if (ids.length > 0) affectedSlugs.add(slug);
    };

    let budget = deps.embed && options.maxEmbedTokens != null ? new TokenBudget(options.maxEmbedTokens) : null;
    // Read under the lock, so no other run spends between this sum and this run's spending.
    let limitedByCeiling = false;
    if (deps.embed && !dryRun && options.tokenCeiling != null) {
      const recorded = await sumRunTokens(sql);
      const ceiling = capUnderCeiling(options.maxEmbedTokens ?? Number.MAX_SAFE_INTEGER, recorded, options.tokenCeiling);
      log(describeCeiling(recorded, options.tokenCeiling));
      limitedByCeiling = ceiling.limitedByCeiling;
      if (limitedByCeiling) {
        budget = new TokenBudget(ceiling.cap);
        log(`token ceiling: this run may embed ${ceiling.cap} tokens, not its cap of ${options.maxEmbedTokens ?? "(none)"}`);
      }
      if (ceiling.cap === 0) {
        summary.embedBudgetReached = true;
        summary.ceilingReached = true;
        log(`token ceiling reached: this run embeds nothing and writes new chunks pending. ${LOWER_BOUND_NOTE}`);
      }
    }
    const estimator = new TokenEstimator();

    // Shared by both workers. An object, so TypeScript doesn't narrow it across the awaits.
    const state = { consecutiveSkips: 0, abortReason: null as string | null, done: 0 };
    const skipped = (what: string) => {
      state.consecutiveSkips++;
      if (state.consecutiveSkips >= MAX_CONSECUTIVE_SKIPS && !state.abortReason) {
        state.abortReason = `${MAX_CONSECUTIVE_SKIPS} boards skipped in a row (last: ${what})`;
      }
    };

    const processBoard = async (company: CompanyState): Promise<void> => {
      // Under refetch the stored ETag is withheld from the request only: an error keeps it
      // (nextCompanyState), and a 200 replaces it as usual.
      const result = await fetchBoard(company.slug, options.refetch ? null : company.etag, { fetch: fetchFn, clock });
      summary.requests += result.attempts;
      const outcome = decideOutcome(company, result);
      const report = emptyReport(company.slug, result);
      report.action = outcome.kind;

      // Counters move only after the board's writes succeed; a throw lands in the catch below,
      // which counts the board once as failed.
      try {
        if (outcome.kind === "error") {
          if (!dryRun) await writeCompanyOnly(sql, company.slug, source, nextCompanyState(company, outcome));
          counters.failed++;
          skipped(`${company.slug}: ${outcome.error}`);
          return;
        }

        if (outcome.kind === "not_modified") {
          if (!dryRun) await writeCompanyOnly(sql, company.slug, source, nextCompanyState(company, outcome));
          counters.notModified++;
          state.consecutiveSkips = 0;
          return;
        }

        if (outcome.kind === "not_found") {
          const ids = outcome.deleteAllJobs ? await loadJobIds(sql, company.slug) : [];
          if (!dryRun) await writeCompanyOnly(sql, company.slug, source, nextCompanyState(company, outcome));
          counters.failed++;
          state.consecutiveSkips = 0;
          report.deletes = ids.length;
          collect(company.slug, ids);
          // Its ETag is cleared together with the deletion (applyDeletions).
          if (outcome.deleteAllJobs) deadSlugs.add(company.slug);
          return;
        }

        // 200: diff the listed jobs against the stored ones.
        const normalised = result.jobs.map((job) => normaliseJob(job, company.slug));
        const name =
          normalised.length > 0
            ? boardCompanyName(normalised.map((n) => n.row.jobUrl), company.slug)
            : (company.name ?? prettifyCompanyName(company.slug));
        // The name is in every chunk heading: if it changed, every chunk of the board did.
        const replanAll = company.name !== null && company.name !== name;
        const stored = await loadStoredJobs(sql, company.slug);
        const jobs = diffJobs(normalised, stored, replanAll);

        const toPlan = [...jobs.inserts, ...jobs.changed].map((job) => ({ job, chunks: planJobChunks(job, name) }));
        const existing = await loadExistingChunks(sql, jobs.changed.map((j) => j.row.id));
        const embedded = await loadEmbeddedHashes(sql, [...new Set(toPlan.flatMap((p) => p.chunks.map((c) => c.hash)))], model);
        const chunkPlan = planBoardChunks(toPlan, existing, model, embedded);

        Object.assign(report, {
          listed: jobs.inserts.length + jobs.changed.length + jobs.unchanged.length,
          inserts: jobs.inserts.length,
          updates: jobs.changed.length,
          unchanged: jobs.unchanged.length,
          deletes: jobs.deletes.length,
          chunksInsert: chunkPlan.chunksToInsert,
          chunksEmbed: chunkPlan.toEmbed.length,
          chunksReuse: chunkPlan.reused,
          chunksDelete: chunkPlan.chunksToDelete,
        });

        if (dryRun) {
          state.consecutiveSkips = 0;
          counters.ok++;
          counters.jobsAdded += jobs.inserts.length;
          counters.jobsUpdated += jobs.changed.length;
          collect(company.slug, jobs.deletes);
          return;
        }

        // Vectors before the transaction: if the embedder fails, the board is left exactly as it
        // was (ETag included) and the next run tries again (spec §5.3, §5.5).
        const vectors = new Map<string, number[]>();
        const inputs = chunkPlan.toEmbed.map((c) => c.input);
        const estimate = estimator.estimate(charsOf(inputs));
        if (budget && inputs.length > 0 && !summary.embedBudgetReached && !budget.fits(estimate)) {
          // Once one board doesn't fit, none after it is embedded either (a smaller board might
          // still fit, but a run that stops spending at one clear point is easier to reason
          // about). The budgeted backfill, `pnpm embed`, picks up the rest.
          summary.embedBudgetReached = true;
          if (limitedByCeiling) summary.ceilingReached = true;
          log(`embed budget reached (${budget.spent} of ${budget.max} tokens): this and later boards are written pending`);
        }
        if (deps.embed && inputs.length > 0 && !summary.embedBudgetReached) {
          // Two boards embed at once (two workers): reserve the estimate before awaiting, so both
          // can't pass the check on the same remaining budget. Settled to the real count after.
          let charged = 0;
          let embedError: string | null = null;
          if (budget) budget.spent += estimate;
          try {
            const out = await deps.embed(inputs);
            charged = out.tokens;
            const invalid = checkVectors(out.embeddings, inputs.length, EMBEDDING_DIMENSIONS);
            if (invalid) throw new Error(`${invalid}; board not written`);
            chunkPlan.toEmbed.forEach((c, i) => vectors.set(c.hash, out.embeddings[i] as number[]));
            estimator.observe(charsOf(inputs), out.tokens);
          } catch (err) {
            // Tokens already charged (earlier batches of a failed call, or a call whose vectors
            // were rejected) are spent all the same.
            if (err instanceof EmbedError) charged = err.tokens;
            embedError = message(err);
          } finally {
            if (budget) budget.spent += charged - estimate;
          }
          // Counted and recorded the moment Voyage has charged them, whatever happens to the board
          // next: a run killed before finishRun still leaves its tokens in crawl_runs (PR 11a).
          counters.embedTokens += charged;
          await addRunTokens(sql, summary.runId, 0, charged);
          if (embedError !== null) {
            // Not a skip for the 10-in-a-row limit: with Voyage down, 304 boards and deletions
            // must still go through (spec §5.5).
            counters.failed++;
            report.action = "embed_failed";
            report.error = embedError;
            return;
          }
        }

        const hasDeletes = jobs.deletes.length > 0;
        const write = await writeBoard(sql, {
          slug: company.slug,
          source,
          company: nextCompanyState(company, outcome, { name, deferEtag: hasDeletes }),
          inserts: jobs.inserts,
          changed: jobs.changed,
          unchangedIds: jobs.unchanged,
          chunkPlans: chunkPlan.jobs,
          vectors,
          model,
        });

        // Counted only after the commit: a rolled-back board added nothing.
        state.consecutiveSkips = 0;
        counters.ok++;
        counters.jobsAdded += jobs.inserts.length;
        counters.jobsUpdated += jobs.changed.length;
        counters.chunksEmbedded += vectors.size;
        summary.chunksPending += write.chunksPending;
        collect(company.slug, jobs.deletes);
        if (hasDeletes) deferredEtags.push({ slug: company.slug, etag: outcome.etag });
      } catch (err) {
        // A database error on one board (a constraint, a dropped connection) costs that board,
        // which keeps its old state. A broken database fails every board, and the skip limit stops it.
        counters.failed++;
        skipped(`${company.slug}: ${message(err)}`);
        report.action = "write_failed";
        report.error = message(err);
      } finally {
        state.done++;
        summary.boards.push(report);
        log(`[${state.done}/${toFetch.length}] ${formatReport(report)}`);
      }
    };

    await twoAtATime(toFetch, () => state.abortReason !== null, processBoard);

    summary.deletionsPlanned = deleteIds.size;
    const guard = deletionGuard(deleteIds.size, jobsForGuard);
    summary.deleteShare = guard.share;
    const applied = [
      ...(takedownJobs > 0 ? [`${takedownJobs} takedown`] : []),
      ...(removedJobs > 0 ? [`${removedJobs} no-page`] : []),
    ].join(" and ");
    const takedownNote = applied && !dryRun ? ` (the ${applied} deletions were applied)` : "";

    if (state.abortReason) {
      summary.status = "aborted";
      summary.error = `${state.abortReason}; ${deleteIds.size} deletions not applied${takedownNote}`;
      log(`ABORTED: ${summary.error}`);
      return;
    }

    const share = `${deleteIds.size} of ${jobsForGuard} jobs (${(guard.share * 100).toFixed(1)}%)`;
    if (!guard.ok) {
      summary.status = "aborted";
      summary.error = `would delete ${share}, over the ${MAX_DELETE_SHARE * 100}% guard; nothing deleted${takedownNote}`;
      log(`ABORTED: ${summary.error}`);
      return;
    }

    if (dryRun) {
      counters.jobsDeleted += deleteIds.size;
      log(`DRY RUN: would delete ${share}; nothing written`);
      return;
    }

    const deleted = await applyDeletions(sql, [...deleteIds], deferredEtags, [...deadSlugs], [...affectedSlugs]);
    counters.jobsDeleted += deleted;
    log(`deleted ${deleted} jobs (${share} planned)`);
  }
  /** Every board's hosted page, one HEAD each, then one decision on all of them (PR 11f). */
  async function checkPages(
    companies: readonly CompanyState[],
    totalJobs: number,
    fetchFn: typeof globalThis.fetch,
  ): Promise<{ toFetch: CompanyState[]; removedJobs: number }> {
    const startedAt = clock.now();
    const checks = new Map<string, PageCheck>();
    // The same limit as for skipped boards. Without it, a host that hangs would cost its timeout
    // once per board: hours, before the first job is fetched.
    let unknownInARow = 0;
    const stop = () => unknownInARow >= MAX_CONSECUTIVE_SKIPS;
    await twoAtATime(companies, stop, async (c) => {
      const check = await checkPage(hostedPageUrl(c.slug), { fetch: fetchFn, clock });
      unknownInARow = check.status === "unknown" ? unknownInARow + 1 : 0;
      checks.set(c.slug, check);
    });
    if (stop()) {
      log(`WARNING: hosted pages: ${MAX_CONSECUTIVE_SKIPS} checks in a row had no clear answer; stopped after ${checks.size} of ${companies.length}`);
    }

    const stored = await loadJobCounts(sql, companies.map((c) => c.slug));
    const jobsOf = (slug: string) => stored.get(slug) ?? 0;
    const decision = decidePages(
      companies.map((c) => ({
        slug: c.slug,
        streak: c.page404Streak,
        page: checks.get(c.slug)?.status ?? "unknown",
        storedJobs: jobsOf(c.slug),
      })),
      totalJobs,
    );
    const withAction = (action: PageDecision["boards"][number]["action"]) =>
      decision.boards.filter((b) => b.action === action).map((b) => b.slug);
    const kept = withAction("keep");
    const removed = withAction("remove");
    const jobsIn = (slugs: readonly string[]) => slugs.reduce((sum, slug) => sum + jobsOf(slug), 0);
    const results = [...checks.values()];
    const pages: PageSummary = {
      checked: checks.size,
      missing: results.filter((c) => c.status === "missing").length,
      unknown: results.filter((c) => c.status === "unknown").length,
      believed: decision.believed,
      keptBoards: kept.length,
      keptJobs: jobsIn(kept),
      removedBoards: removed.length,
      removedJobs: jobsIn(removed),
      outBoards: withAction("out").length,
      ms: clock.now() - startedAt,
    };

    if (!decision.believed) {
      log(
        `WARNING: hosted pages: ${pages.missing} of ${pages.checked} are 404, which would hold back ${decision.jobsAtRisk} of ${totalJobs} jobs ` +
          `on ${decision.boardsAtRisk} boards, over the guard (${MAX_PAGE_404_JOB_SHARE * 100}% of jobs, ${MAX_PAGE_404_BOARD_SHARE * 100}% of boards). ` +
          "Not believed: no job removed, no streak moved, these boards are crawled as usual. Has Ashby changed its page addresses?",
      );
    }

    if (dryRun) {
      if (removed.length > 0) log(`DRY RUN: would remove ${pages.removedJobs} jobs of ${removed.length} boards with no hosted page`);
    } else {
      const before = new Map(companies.map((c) => [c.slug, c.page404Streak]));
      const moved = decision.boards.filter((b) => b.streak !== before.get(b.slug));
      pages.removedJobs = await applyPageChecks(sql, moved, removed);
    }
    counters.jobsDeleted += pages.removedJobs;
    summary.pages = pages;

    const actions = new Map(decision.boards.map((b) => [b.slug, b]));
    const toFetch: CompanyState[] = [];
    for (const company of companies) {
      const { action, streak } = actions.get(company.slug)!;
      if (action === "fetch") {
        toFetch.push(company);
        continue;
      }
      const report = {
        ...emptyReport(company.slug, null),
        action: "no_page" as const,
        deletes: action === "remove" ? jobsOf(company.slug) : 0,
        ms: checks.get(company.slug)?.ms ?? 0,
      };
      summary.boards.push(report);
      log(`${formatReport(report)} (404 streak ${streak}, ${action === "keep" ? `${jobsOf(company.slug)} jobs kept until the next run` : "not fetched"})`);
    }
    log(describePages(pages));
    return { toFetch, removedJobs: pages.removedJobs };
  }
}

/** One line, in the crawl's log and again in its closing summary (report.ts). */
export function describePages(p: PageSummary): string {
  return (
    `hosted pages: checked ${p.checked}, no page ${p.missing}${p.believed ? "" : " (NOT BELIEVED, over the guard)"}, unknown ${p.unknown}; ` +
    `first 404: ${p.keptBoards} boards, ${p.keptJobs} jobs kept; removed: ${p.removedBoards} boards, ${p.removedJobs} jobs; ` +
    `already out: ${p.outBoards} boards; ${(p.ms / 1000).toFixed(1)} s`
  );
}

/** MAX_IN_FLIGHT workers, one request each at a time: never more than 2 in flight (spec §5.6). */
async function twoAtATime<T>(items: readonly T[], stop: () => boolean, fn: (item: T) => Promise<void>): Promise<void> {
  const queue = [...items];
  const worker = async () => {
    for (;;) {
      if (stop()) return;
      const next = queue.shift();
      if (next === undefined) return;
      await fn(next);
    }
  };
  await Promise.all(Array.from({ length: Math.min(MAX_IN_FLIGHT, queue.length) }, worker));
}
