// The guards on "What didn't work, and what did" (eval/tried.ts): its numbers come from saved rows
// only. PR 12a; design 12, handoff 5.4. No database.

import { existsSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { MAX_DF } from "../src/lib/rag/search";
import { readResultRows, type SavedRow } from "./results";
import { TRIED, type TriedEntry } from "./tried";

const rows = readResultRows();

/** The one saved row an entry's commit names: by commit, and by mode when the entry gives one. */
function rowsNamed(entry: TriedEntry, commit: string): SavedRow[] {
  return rows.filter((r) => r.commit === commit && (entry.mode === undefined || r.mode === entry.mode));
}

describe("eval/tried.ts", () => {
  it("every before and after names exactly one saved row (by mode when the commit has several)", () => {
    for (const e of TRIED) {
      for (const commit of [e.before, e.after]) {
        if (commit === undefined) continue;
        expect(rowsNamed(e, commit).map((r) => `${r.commit} ${r.mode}`), `${e.title}: commit ${commit}`).toHaveLength(1);
      }
    }
  });

  it("an entry's two rows are in one series, so their numbers may be compared", () => {
    const key = (r: SavedRow) => `${r.corpus} ${r.gold.version} k${r.k} depth${r.depth} ${r.mode}`;
    for (const e of TRIED.filter((x) => x.before !== undefined || x.after !== undefined)) {
      expect(e.before && e.after, `${e.title}: names one commit of two`).toBeTruthy();
      const [before] = rowsNamed(e, e.before!);
      const [after] = rowsNamed(e, e.after!);
      expect(before && key(before), e.title).toBe(after && key(after));
    }
  });

  it("\"Also tried.\" holds no digit: it is for something with no saved run, so it has no figure", () => {
    for (const e of TRIED) if (e.also !== undefined) expect(e.also, e.title).not.toMatch(/\d/);
  });

  it("every entry with \"Also tried.\" names a file in the repository where its account is", () => {
    for (const e of TRIED.filter((x) => x.also !== undefined)) {
      expect(e.alsoRef, e.title).toBeDefined();
      expect(existsSync(e.alsoRef!), `${e.title}: ${e.alsoRef}`).toBe(true);
    }
  });

  it("an unmeasured entry points at no run and ends at \"No run in this project yet.\"", () => {
    const unmeasured = TRIED.filter((e) => e.decision === "unmeasured");
    expect(unmeasured.map((e) => e.title)).toEqual(["Rerank", "Contextual retrieval"]);
    for (const e of unmeasured) {
      expect([e.before, e.after, e.where, e.also], e.title).toEqual([undefined, undefined, undefined, undefined]);
      expect(e.decided, e.title).toBe("No run in this project yet.");
    }
  });

  it("the PR 5d entry's threshold, said in the present tense, is the search's MAX_DF", () => {
    const entry = TRIED.find((e) => e.where === "PR 5d")!;
    const percent = /more than (\d+(?:\.\d+)?)% of passages/.exec(entry.tried)?.[1];
    expect(percent, entry.tried).toBeDefined();
    expect(Number(percent)).toBeCloseTo(MAX_DF * 100, 9);
  });

  it("a measured entry says where it happened and names both rows", () => {
    for (const e of TRIED.filter((x) => x.decision !== "unmeasured")) {
      expect([e.where, e.before, e.after].every((v) => typeof v === "string" && v.length > 0), e.title).toBe(true);
    }
  });
});
