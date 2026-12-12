import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { ashbyBoardSchema, parseBoard } from "./schema";

const SYNTHETIC_DIR = path.join(process.cwd(), "fixtures/synthetic");
const read = (file: string): unknown => JSON.parse(readFileSync(path.join(SYNTHETIC_DIR, file), "utf8"));

describe("ashbyBoardSchema", () => {
  it.each(readdirSync(SYNTHETIC_DIR).filter((f) => f.endsWith(".json")))(
    "every synthetic board parses: %s",
    (file) => {
      expect(ashbyBoardSchema.safeParse(read(file)).success).toBe(true);
    },
  );
});

describe("parseBoard", () => {
  it("returns every job of a valid board", () => {
    const result = parseBoard(read("quillfeather.json"));
    expect(result.ok && result.jobs.length).toBe(5);
    expect(result.ok && result.dropped).toEqual([]);
  });

  it("accepts a board with zero jobs (6 of 50 in spec §13)", () => {
    expect(parseBoard(read("hollow-pine.json"))).toEqual({ ok: true, apiVersion: "1", jobs: [], dropped: [] });
  });

  it.each<[string, unknown]>([
    ["null", null],
    ["an array", []],
    ["no jobs", { apiVersion: "1" }],
    ["jobs not an array", { apiVersion: "1", jobs: {} }],
    ["no apiVersion", { jobs: [] }],
  ])("returns ok: false, never throws, for a top level that is %s", (_name, body) => {
    const result = parseBoard(body);
    expect(result.ok).toBe(false);
  });

  it("drops and counts invalid jobs, keeping the valid ones", () => {
    const body = read("quillfeather.json") as { apiVersion: string; jobs: Record<string, unknown>[] };
    const jobs = [
      ...body.jobs,
      "not an object",
      { ...body.jobs[0], id: "123" },
      { ...body.jobs[0], isListed: "yes" },
      { ...body.jobs[0], compensation: { summaryComponents: [{ compensationType: "Salary", minValue: "lots" }] } },
    ];
    const result = parseBoard({ ...body, jobs });
    if (!result.ok) throw new Error("expected ok");
    expect(result.jobs.length).toBe(5);
    expect(result.dropped.map((d) => d.index)).toEqual([5, 6, 7, 8]);
    expect(result.dropped[0]).toMatchObject({ id: null });
    expect(result.dropped[1]).toMatchObject({ id: "123" });
    expect(result.dropped[2]!.issues[0]).toMatch(/^isListed:/);
    expect(result.dropped[3]!.issues[0]).toMatch(/^compensation\.summaryComponents\.0\.minValue:/);
  });

  it("tolerates missing optional fields and ignores unknown ones", () => {
    const minimal = {
      id: "0169574f-f151-4447-b3ad-43a90d9be90d",
      title: "Engineer",
      location: "Remote",
      isListed: true,
      jobUrl: "https://jobs.ashbyhq.com/Example/0169574f-f151-4447-b3ad-43a90d9be90d",
      applyUrl: "https://jobs.ashbyhq.com/Example/0169574f-f151-4447-b3ad-43a90d9be90d/application",
      someNewField: { nested: true },
    };
    const result = parseBoard({ apiVersion: "1", jobs: [minimal] });
    if (!result.ok) throw new Error("expected ok");
    expect(result.dropped).toEqual([]);
    expect(result.jobs[0]).not.toHaveProperty("someNewField");
  });
});
