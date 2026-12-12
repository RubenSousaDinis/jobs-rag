import { describe, expect, it } from "vitest";
import type { FetchBoardResult } from "../ashby/client";
import { ashbyJobSchema } from "../ashby/schema";
import { normaliseJob } from "../normalise/job";
import {
  DEAD_AFTER_404S,
  decideOutcome,
  deletionGuard,
  diffJobs,
  nextCompanyState,
  planBoardChunks,
  planJobChunks,
  type CompanyState,
} from "./decide";
import { job, uuid } from "./test-support/boards";

const company = (over: Partial<CompanyState> = {}): CompanyState => ({
  slug: "acme",
  status: "live",
  name: "Acme",
  etag: '"old"',
  consecutiveFailures: 0,
  ...over,
});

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
