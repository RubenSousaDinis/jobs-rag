import { describe, expect, it } from "vitest";
import type { FetchBoardResult } from "../ashby/client";
import { ashbyJobSchema } from "../ashby/schema";
import { normaliseJob } from "../normalise/job";
import {
  DEAD_AFTER_404S,
  decideOutcome,
  decidePages,
  deletionGuard,
  diffJobs,
  MAX_PAGE_404_SHARE,
  nextCompanyState,
  planBoardChunks,
  planJobChunks,
  type BoardPage,
  type CompanyState,
} from "./decide";
import { job, uuid } from "./test-support/boards";

const company = (over: Partial<CompanyState> = {}): CompanyState => ({
  slug: "acme",
  status: "live",
  name: "Acme",
  etag: '"old"',
  consecutiveFailures: 0,
  page404Streak: 0,
  ...over,
});

const page = (over: Partial<BoardPage> = {}): BoardPage => ({ slug: "acme", streak: 0, page: "present", storedJobs: 5, ...over });

const result = (status: FetchBoardResult["status"], over: Partial<FetchBoardResult> = {}): FetchBoardResult => ({
  status,
  jobs: [],
  etag: '"new"',
  dropped: [],
  httpStatus: null,
  attempts: 1,
  ms: 1,
  bytes: 0,
  error: status === "error" ? "HTTP 503 after 4 attempts" : null,
  ...over,
});

const normalised = (input: Parameters<typeof job>[0]) => normaliseJob(ashbyJobSchema.parse(job(input)), "acme");

describe("decideOutcome", () => {
  it.each<[number, boolean]>([
    [0, false],
    [1, false],
    [DEAD_AFTER_404S - 1, true],
    [7, true],
  ])("a 404 after %i earlier 404s: dead and delete = %s", (before, dead) => {
    const outcome = decideOutcome(company({ consecutiveFailures: before }), result("not_found"));
    expect(outcome).toEqual({ kind: "not_found", consecutiveFailures: before + 1, markDead: dead, deleteAllJobs: dead });
  });

  it("passes 200, 304 and errors through with what they carry", () => {
    expect(decideOutcome(company(), result("ok"))).toEqual({ kind: "ok", etag: '"new"' });
    expect(decideOutcome(company(), result("not_modified"))).toEqual({ kind: "not_modified", etag: '"new"' });
    expect(decideOutcome(company(), result("error"))).toEqual({ kind: "error", error: "HTTP 503 after 4 attempts" });
  });
});

describe("nextCompanyState", () => {
  it.each<[string, CompanyState, ReturnType<typeof decideOutcome>, Parameters<typeof nextCompanyState>[2], ReturnType<typeof nextCompanyState>]>([
    [
      "200: new name and ETag, streak reset, dead revived",
      company({ status: "dead", consecutiveFailures: 4 }),
      { kind: "ok", etag: '"new"' },
      { name: "Acme Two" },
      { name: "Acme Two", etag: '"new"', status: "live", consecutiveFailures: 0, ok: true },
    ],
    [
      "200 with deletions: the old ETag is kept until they are applied",
      company(),
      { kind: "ok", etag: '"new"' },
      { name: "Acme", deferEtag: true },
      { name: "Acme", etag: '"old"', status: "live", consecutiveFailures: 0, ok: true },
    ],
    [
      "304: the board exists, so the streak resets",
      company({ consecutiveFailures: 2 }),
      { kind: "not_modified", etag: '"old"' },
      {},
      { name: "Acme", etag: '"old"', status: "live", consecutiveFailures: 0, ok: true },
    ],
    [
      "404 under the limit: counted, status kept",
      company({ consecutiveFailures: 1 }),
      { kind: "not_found", consecutiveFailures: 2, markDead: false, deleteAllJobs: false },
      {},
      { name: "Acme", etag: '"old"', status: "live", consecutiveFailures: 2, ok: false },
    ],
    [
      "404 at the limit: dead",
      company({ consecutiveFailures: 2 }),
      { kind: "not_found", consecutiveFailures: 3, markDead: true, deleteAllJobs: true },
      {},
      { name: "Acme", etag: '"old"', status: "dead", consecutiveFailures: 3, ok: false },
    ],
    [
      "error: nothing changes (a 5xx says nothing about whether the board exists)",
      company({ consecutiveFailures: 1 }),
      { kind: "error", error: "HTTP 503" },
      {},
      { name: "Acme", etag: '"old"', status: "live", consecutiveFailures: 1, ok: false },
    ],
  ])("%s", (_, c, outcome, opts, expected) => {
    expect(nextCompanyState(c, outcome, opts)).toEqual(expected);
  });
});

describe("diffJobs", () => {
  const a = normalised({ id: uuid(1) });
  const b = normalised({ id: uuid(2), title: "Data Engineer" });
  const c = normalised({ id: uuid(3), title: "Designer" });
  const hidden = normalised({ id: uuid(4), isListed: false });

  it("sorts listed jobs into insert, changed and unchanged, and stored leftovers into delete", () => {
    const stored = [
      { id: uuid(1), contentHash: a.row.contentHash },
      { id: uuid(2), contentHash: "stale" },
      { id: uuid(9), contentHash: "x" },
    ];
    const d = diffJobs([a, b, c], stored);
    expect(d.inserts.map((j) => j.row.id)).toEqual([uuid(3)]);
    expect(d.changed.map((j) => j.row.id)).toEqual([uuid(2)]);
    expect(d.unchanged).toEqual([uuid(1)]);
    expect(d.deletes).toEqual([uuid(9)]);
  });

  it("never inserts an unlisted job, and deletes a stored one that became unlisted", () => {
    const d = diffJobs([a, hidden], [{ id: uuid(4), contentHash: hidden.row.contentHash }]);
    expect(d.inserts.map((j) => j.row.id)).toEqual([uuid(1)]);
    expect(d.deletes).toEqual([uuid(4)]);
  });

  it("zero jobs deletes everything stored", () => {
    expect(diffJobs([], [{ id: uuid(1), contentHash: "h" }]).deletes).toEqual([uuid(1)]);
  });

  it("keeps the first of two jobs with the same id", () => {
    const d = diffJobs([a, normalised({ id: uuid(1), title: "Other" })], []);
    expect(d.inserts).toHaveLength(1);
    expect(d.inserts[0]?.row.title).toBe("Backend Engineer");
  });

  it("replanAll routes unchanged jobs through changed", () => {
    const d = diffJobs([a], [{ id: uuid(1), contentHash: a.row.contentHash }], true);
    expect(d.changed).toHaveLength(1);
    expect(d.unchanged).toEqual([]);
  });
});

describe("planBoardChunks", () => {
  it("embeds a hash shared by two new jobs once, and skips hashes already embedded", () => {
    const one = normalised({ id: uuid(1) });
    const copy = normalised({ id: uuid(2), location: "Madrid, Spain", country: "Spain" });
    const planned = [one, copy].map((j) => ({ job: j, chunks: planJobChunks(j, "Acme") }));
    const shared = planned[0]!.chunks.slice(1).map((c) => c.hash);

    const fresh = planBoardChunks(planned, new Map(), "m", new Set());
    expect(fresh.chunksToInsert).toBe(8);
    expect(fresh.toEmbed).toHaveLength(5);

    const reused = planBoardChunks(planned, new Map(), "m", new Set(shared));
    expect(reused.toEmbed).toHaveLength(2);
    expect(reused.reused).toBe(6);
  });

  it("the company name is in every heading, so it is in every hash", () => {
    const j = normalised({ id: uuid(1) });
    const a = planJobChunks(j, "Acme").map((c) => c.hash);
    const b = planJobChunks(j, "Acme Inc").map((c) => c.hash);
    expect(a.filter((h) => b.includes(h))).toEqual([]);
  });
});

describe("deletionGuard", () => {
  it.each<[number, number, boolean]>([
    [0, 0, true],
    [0, 100, true],
    [20, 100, true],
    [21, 100, false],
    [1, 5, true],
    [2, 5, false],
    [1, 0, false],
  ])("%i of %i jobs: ok = %s", (toDelete, total, ok) => {
    expect(deletionGuard(toDelete, total).ok).toBe(ok);
  });
});

describe("decidePages (PR 11f)", () => {
  const decide = (over: Partial<BoardPage>, totalJobs = 1_000) => decidePages([page(over)], totalJobs).boards[0];

  it.each<[string, Partial<BoardPage>, string, number]>([
    ["a present page", { page: "present" }, "fetch", 0],
    ["a present page after one 404", { page: "present", streak: 1 }, "fetch", 0],
    ["a page that came back after its jobs were removed", { page: "present", streak: 7, storedJobs: 0 }, "fetch", 0],
    ["the first 404", { page: "missing" }, "keep", 1],
    ["the second 404", { page: "missing", streak: 1 }, "remove", 2],
    ["a 404 on a board already removed", { page: "missing", streak: 2, storedJobs: 0 }, "out", 3],
    ["a second 404 on a board that never had a job stored", { page: "missing", streak: 1, storedJobs: 0 }, "out", 2],
    ["an unknown answer on a board that was 404 before its first fetch", { page: "unknown", streak: 1, storedJobs: 0 }, "out", 1],
    ["an unknown answer on a new board", { page: "unknown", storedJobs: 0 }, "fetch", 0],
    // An older crawler, run after a rollback, doesn't check pages and stores the jobs again.
    ["a 404 on a removed board whose jobs were stored again", { page: "missing", streak: 5 }, "remove", 6],
    ["an unknown answer", { page: "unknown" }, "fetch", 0],
    ["an unknown answer after one 404", { page: "unknown", streak: 1 }, "fetch", 1],
    ["an unknown answer on a board already removed", { page: "unknown", streak: 2, storedJobs: 0 }, "out", 2],
  ])("%s", (_, over, action, streak) => {
    expect(decide(over)).toEqual({ slug: "acme", action, streak });
  });

  it("believes 404s up to the job share, and none of them past it", () => {
    const total = 1_000;
    const limit = total * MAX_PAGE_404_SHARE;
    const at = decidePages([page({ page: "missing", streak: 1, storedJobs: limit })], total);
    expect(at).toMatchObject({ believed: true, jobsAtRisk: limit, boards: [{ action: "remove", streak: 2 }] });

    const over = decidePages([page({ page: "missing", streak: 1, storedJobs: limit + 1 })], total);
    expect(over).toMatchObject({ believed: false, boards: [{ action: "fetch", streak: 1 }] });
  });

  it("counts the jobs of first 404s too: a day of all-404 pages is caught on day one", () => {
    const boards = [page({ slug: "a", page: "missing", storedJobs: 500 }), page({ slug: "b", page: "missing", storedJobs: 500 })];
    expect(decidePages(boards, 1_000)).toMatchObject({
      believed: false,
      boards: [{ slug: "a", action: "fetch", streak: 0 }, { slug: "b", action: "fetch", streak: 0 }],
    });
  });

  it("an empty corpus has no job share: too many 404 boards are not believed either", () => {
    const many = (n: number, missing: number) =>
      Array.from({ length: n }, (_, i) => page({ slug: `b${i}`, storedJobs: 0, page: i < missing ? "missing" : "present" }));
    expect(decidePages(many(1_000, 1_000), 0).believed).toBe(false);
    expect(decidePages(many(1_000, 20), 0).believed).toBe(true);
    // A handful of boards says nothing about Ashby's routing: `--boards acme` is 1 of 1.
    expect(decidePages(many(3, 3), 0).believed).toBe(true);
  });

  it.each<[string, number]>([["with jobs stored", 10], ["on an empty corpus", 0]])(
    "checks that stop early are judged on the boards that answered, %s: 150 of 150 are 404 is not 150 of 3,651",
    (_, storedJobs) => {
      const boards = Array.from({ length: 3_651 }, (_, i) =>
        page({ slug: `b${i}`, streak: storedJobs > 0 ? 1 : 0, storedJobs, page: i < 150 ? "missing" : "unknown" }),
      );
      const decision = decidePages(boards, 3_651 * storedJobs);
      expect(decision.believed).toBe(false);
      expect(decision.boards.every((b) => b.action === "fetch")).toBe(true);
    },
  );

  it("a few answers before the checks stop are judged on their own jobs, not on the whole corpus", () => {
    const boards = Array.from({ length: 1_000 }, (_, i) => page({ slug: `b${i}`, streak: 1, page: i < 5 ? "missing" : "unknown" }));
    expect(decidePages(boards, 5_000)).toMatchObject({ believed: false, jobsAtRisk: 25, jobsCompared: 25, boardsCompared: 5 });
  });

  it("a run of a few named boards is compared with the whole corpus", () => {
    expect(decidePages([page({ page: "missing", streak: 1 })], 1_000).boards[0]).toMatchObject({ action: "remove" });
    expect(decidePages([page({ page: "missing", streak: 1 })], 50).believed).toBe(false);
  });

  it("a day it doesn't believe leaves removed boards out: their 404s were believed before", () => {
    const boards = [page({ slug: "gone", page: "missing", streak: 4, storedJobs: 0 }), page({ slug: "big", page: "missing", storedJobs: 1_000 })];
    expect(decidePages(boards, 1_000)).toMatchObject({
      believed: false,
      boards: [{ slug: "gone", action: "out", streak: 4 }, { slug: "big", action: "fetch", streak: 0 }],
    });
  });
});
