// @vitest-environment jsdom
// /eval: the committed file, then invented files for every state of the slot table (design 12 handoff
// 6.2, 7, 8). PR 12c.
//
// The expected sentences are typed here from the handoff, not imported from the component, so a change
// of words fails a test until the handoff changes too. Every invented row is synthetic: commits,
// dates, questions and numbers below are made up and are not results.

import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { EvalPage } from "@/components/eval-page";
import { countOf, dec3, dec4, goldFiles, movesBy, mrrChange, n, pct, pointsChange, rankLine, ranksWords, scoreQuestion, stripCells, takeaway, type GoldSet } from "@/lib/ui/eval-page";
import { currentGolds } from "@/lib/ui/server/eval-golds";
import { readResultRows, type SavedRow } from "../../../eval/results";
import type { SavedQuery } from "../../../eval/score";
import { TRIED, type TriedEntry } from "../../../eval/tried";
import type { GoldQuery } from "../../../eval/gold-fixture";
import Eval, { dynamic } from "./page";

vi.mock("next/font/google", () => {
  const font = () => ({ variable: "font-var", className: "font-class" });
  return { IBM_Plex_Mono: font, Newsreader: font, Schibsted_Grotesk: font };
});
vi.mock("next/navigation", () => ({ usePathname: () => "/eval" }));

const squash = (s: string | null | undefined) => (s ?? "").replace(/\s+/g, " ").trim();

function parse(html: string) {
  const d = new DOMParser().parseFromString(`<!doctype html><body>${html}</body>`, "text/html");
  const all = (sel: string) => [...d.querySelectorAll(sel)];
  return {
    html,
    d,
    text: (sel: string) => all(sel).map((e) => squash(e.textContent)),
    one: (sel: string) => squash(d.querySelector(sel)?.textContent),
    body: squash(d.body.textContent),
    headings: () => all("h1, h2, h3, h4, h5, h6").map((h) => [Number(h.tagName[1]), squash(h.textContent)] as const),
  };
}

const render = (props: { rows: readonly SavedRow[]; tried?: readonly TriedEntry[]; golds?: readonly GoldSet[]; repoUrl?: string }) =>
  parse(renderToStaticMarkup(<EvalPage rows={props.rows} tried={props.tried ?? []} golds={props.golds ?? []} repoUrl={props.repoUrl ?? "https://code.example/jobs-rag"} />));

/** No heading level is skipped, and there is one h1 (handoff 8). */
function expectHeadingOrder(headings: readonly (readonly [number, string])[]) {
  expect(headings.filter(([l]) => l === 1)).toHaveLength(1);
  headings.forEach(([level], i) => {
    if (i > 0) expect(level).toBeLessThanOrEqual(headings[i - 1]![0] + 1);
  });
}

// ---- invented gold set and rows ----

const GOLD: GoldQuery[] = [
  { id: "T01", group: "meaning", query: "invented question one about moving boxes", answers: ["a1", "a2"] },
  { id: "T02", group: "meaning", query: "invented question two about watering plants", answers: ["b1"] },
  { id: "T03", group: "exact-term", query: "invented exact term", answers: ["c1", "c2", "c3"] },
  { id: "T04", group: "filter", query: "invented filtered question", answers: ["d1"], filters: { workplace: ["remote"], countries: ["GB"] } },
  { id: "T05", group: "cv", query: "An invented person who has spent years doing invented things, written as one long paragraph for the test.", answers: ["e1"] },
];
const GOLD_SET: GoldSet = { corpus: "fixture", version: "test-gold-1", queries: GOLD };
const ANSWERS = GOLD.reduce((s, q) => s + q.answers.length, 0); // 8

function row(over: Partial<SavedRow> = {}): SavedRow {
  return {
    date: "2031-01-01",
    commit: "aaaa001",
    corpus: "fixture",
    mode: "text",
    gold: { file: "eval/gold-fixture.ts", version: "test-gold-1", queries: GOLD.length, answers: ANSWERS },
    vectors: "none",
    k: 10,
    depth: 20,
    recallAtK: 0.75,
    hitAtK: 0.8,
    mrr: 0.5,
    perGroupRecall: { meaning: 1, "exact-term": 2 / 3, filter: 0, cv: 1 },
    ...over,
  };
}

const RANKS_A: SavedQuery[] = [
  { id: "T01", ranks: [2, 3], returned: 20 },
  { id: "T02", ranks: [1], returned: 20 },
  { id: "T03", ranks: [1, 14, null], returned: 20 },
  { id: "T04", ranks: [null], returned: 20 },
  { id: "T05", ranks: [5], returned: 20 },
];
const RANKS_B: SavedQuery[] = [
  { id: "T01", ranks: [1, 2], returned: 20 },
  { id: "T02", ranks: [1], returned: 20 },
  { id: "T03", ranks: [1, 14, null], returned: 20 },
  { id: "T04", ranks: [null], returned: 0 },
  { id: "T05", ranks: [4], returned: 20 },
];

// ---- the committed file ----

describe("the committed eval/results.json, as the route renders it", () => {
  const page = parse(renderToStaticMarkup(<Eval />));
  const rows = readResultRows();

  it("is static: the route forces static rendering", () => {
    expect(dynamic).toBe("force-static");
  });

  it("section 1: the real row first, on its pooled headline (PR 6d), and never recall", () => {
    expect(page.text("#standing h3")).toEqual(["On real ads", "On synthetic ads"]);
    expect(page.text("#standing .pooled .stat dt")).toEqual(["Right in the top 5", "MRR", "hit@5"]);
    expect(page.text("#standing .pooled .stat-n")).toEqual(["49.3%", "0.741", "80.0%"]);
    expect(page.text("#standing .pooled .stat-q")).toEqual(["on 15 questions", "on 15 questions", "on 15 questions"]);
    expect(page.text("#standing .pooled .stat-s")[0]).toBe("Of the 71 jobs shown in the top 5 of the 15 questions, 33 were graded right.");
    expect(page.one("#standing .pooled .run-line")).toContain("latest run 2026-12-20 · commit 12c875c · hybrid · corpus snapshot");
    // CTO review round 1 (PR 191): the floor, from the counts the row saved, and the denominators.
    expect(page.one("#standing .pooled .floor")).toContain(
      "The grades were made on the top 5 jobs of the site’s search at 512 dimensions. This row is the search the site runs, at 256. " +
        "22 of its 71 shown cards were never graded and count as not right, so 49.3% is a floor: between 49.3% and 78.7% if every ungraded card were right.",
    );
    expect(page.one("#standing .pooled .denominators")).toBe(
      "15 questions. 1 has no right answer and counts as 0 (hit@5: 12 of 15). 1 shows fewer than 5 jobs (F01: 1), hence 71 cards, not 75.",
    );
    expect(page.one("#standing .pooled")).not.toMatch(/recall@10|90\.0%/);
  });

  it("section 1: the synthetic series' three numbers, 56 of 57 and 29 of 30", () => {
    expect(page.text("#standing .stat-n").slice(3)).toEqual(["98.2%", "96.7%", "0.844"]);
    expect(page.text("#standing .stat-s").slice(3, 5)).toEqual([
      "56 of the 57 right answers came back in the top 10 results.",
      "29 of the 30 questions got at least one right answer in the top 10.",
    ]);
    expect(page.text("#standing .stat-m")[3]).toBe("56 ÷ 57 = 0.9825one answer more or less moves it 1.8 points");
    expect(page.text("#standing .series-what").at(-1)).toBe("199 job ads this project wrote itself, at 19 invented companies · 30 questions · 57 right answers");
    expect(page.text("#standing .shown").at(-1)).toBe(
      "These three numbers are for word search only, the one way of searching with a run. The site itself runs both searches fused, and that has no run yet.",
    );
    // A real-ads series exists now, so the synthetic caution says the real one is the result (handoff 6.2).
    expect(page.text("#standing .notice strong").at(-1)).toBe("Higher than the numbers on real ads, as expected.");
  });

  it("section 2: M05 is the worked example, right answers at 2, 3 and 10 (PR 5q)", () => {
    expect(page.one("#numbers .asked")).toBe("M05“crop insurance that pays farmers quickly after a drought”");
    const right = [...page.d.querySelector("#numbers ol.worked")!.querySelectorAll("li.right .pos")].map((e) => e.textContent);
    expect(right).toEqual(["2", "3", "10"]);
    expect(page.body).toContain("ranks 2, 3, 10 · first at 2 → 1 ÷ 2 = 0.500");
    expect(page.body).toContain("The first right answer is second, so this question scores 1 ÷ 2 = 0.500. The mean of the 30 such scores is 0.844.");
    expect(page.one("#numbers .takeaway")).toBe(
      "Recall calls this question perfect. MRR does not: 1 job that is not a right answer sits above the first right one, and a person would read past it.",
    );
  });

  it("section 2 and 5: M10 is the one question with none found", () => {
    expect(page.text("#numbers h3")).toEqual(["One question, worked through", "And one the search missed", "On real ads: right in the top 5, worked through"]);
    expect(page.body).toContain("Its one right answer is not among the 20 jobs returned. recall@10: 0 of 1. hit@10: no. MRR: 0.");
    expect(page.text("#questions p.missed")[0]).toBe("29 of the 30 questions found at least one right answer in the top 10. One found none: M10.");
    expect(page.d.querySelector('#questions p.missed a[href="#s2-q-M10"]')).not.toBeNull();
    expect(page.d.querySelectorAll("#questions .tag-none")).toHaveLength(1);
  });

  it("section 5: the questions that moved against the run before (PR 5q: old ads rank lower)", () => {
    expect(page.text("#questions p.missed")[1]).toBe(
      "Against the run before it (2026-12-15, commit 771bc2e), 8 questions moved: M02 from ranks 1, 8 to ranks 5, 8; M05 from ranks 2, 4, 11 to ranks 2, 3, 10; M06 from rank 9 to rank 8; M07 from rank 1 to rank 2; E03 from rank 1 to rank 2; E06 from ranks 1, 2, 3 to ranks 1, 2, 3; and 2 more.",
    );
  });

  it("section 3: one row per saved run, newest first, with the change in points", () => {
    const synthetic = rows.filter((r) => r.corpus === "fixture").length;
    // Two real runs: the first saved without ungraded counts, the second with them (PR 191 review). Same numbers.
    expect(page.text("#runs h3")).toEqual(["Real ads: 2 runs", `Synthetic ads: ${synthetic} runs`]);
    expect(page.d.querySelectorAll("#runs table.runs tbody tr")).toHaveLength(synthetic);
    expect(page.text("#runs table.pooled-runs tbody td")).toEqual(["15", "49.3%", "0.741", "80.0%", "15", "49.3%", "0.741", "80.0%"]);
    expect(page.d.querySelector("#runs details.rows-more")).toBeNull();
  });

  it("section 4: the kept entry reads its before and after rows by commit; the also-tried paragraph has no figure", () => {
    const entry = page.d.querySelectorAll("#tried li.entry")[4]!;
    expect(squash(entry.querySelector("h3")?.textContent)).toBe("Common words inside a filtered search");
    const cells = [...entry.querySelectorAll("table.delta tbody tr")].map((tr) => [...tr.querySelectorAll("td")].map((td) => squash(td.textContent)));
    expect(cells[0]).toEqual(["94.7%54 of 57", "98.2%56 of 57", "+3.53.5 points up on the run before"]);
    expect(cells[2]![2]).toBe("+0.0330.033 up on the run before");
    const also = [...entry.querySelectorAll("p")].find((p) => p.textContent?.startsWith("Also tried."));
    expect(also?.textContent).toContain("docs/lessons/07-measuring-retrieval.md");
    expect(also?.textContent?.replace("07-measuring", "")).not.toMatch(/\d/);
  });

  it("section 4: a change kept although the number went down shows the fall, read from its rows (PR 5f)", () => {
    const entry = page.d.querySelectorAll("#tried li.entry")[3]!;
    expect(squash(entry.querySelector("h3")?.textContent)).toBe("A fixed order for passages with the same score");
    const cells = [...entry.querySelectorAll("table.delta tbody tr")].map((tr) => [...tr.querySelectorAll("td")].map((td) => squash(td.textContent)));
    expect(cells[0]).toEqual(["98.2%56 of 57", "96.5%55 of 57", "−1.81.8 points down on the run before"]);
    expect(entry.textContent).toContain("Kept, although the score went down");
  });

  it("section 6: the gold table counts 30 questions and 57 right answers from the gold file", () => {
    expect(page.text("#gold h3").slice(0, 2)).toEqual(["Real ads: 15 questions, 50 right answers", "Synthetic ads: 30 questions, 57 right answers"]);
    expect(page.text("#gold table.gold tr.total td")).toEqual(["15", "50", "30", "57"]);
    expect(page.body).toContain("The synthetic corpus is small: 199 ads, about ten for each company.");
  });

  it("headings follow handoff 8", () => {
    const h = page.headings();
    expectHeadingOrder(h);
    expect(h.filter(([l]) => l <= 2)).toEqual([
      [1, "How the search is measured"],
      [2, "1Where it stands"],
      [2, "2What the three numbers mean"],
      [2, "3Every saved run"],
      [2, "4What didn’t work, and what did"],
      [2, "5Each question of the latest run"],
      [2, "6Who wrote the questions, and what the numbers do not say"],
      [2, "7Run it yourself"],
    ]);
    expect(h.filter(([l]) => l === 3).map(([, t]) => t)).toEqual([
      "On real ads",
      "On synthetic ads",
      "One question, worked through",
      "And one the search missed",
      "On real ads: right in the top 5, worked through",
      "Real ads: 2 runs",
      "Synthetic ads: 8 runs",
      "Old ads rank a little lower",
      "Rare words count for more in word search",
      "Rare words only, with no credit for repeating a word",
      "A fixed order for passages with the same score",
      "Common words inside a filtered search",
      "Rerank",
      "Contextual retrieval",
      "Synthetic ads: word search only, run of 2026-12-24",
      "Real ads: 15 questions, 50 right answers",
      "Synthetic ads: 30 questions, 57 right answers",
      "What these numbers do not say",
    ]);
    expect(h.filter(([l]) => l === 4).map(([, t]) => t.split(/\d/)[0])).toEqual([
      "The latest run of each way of searching",
      "recall@",
      "By meaning",
      "Exact term",
      "With filters",
      "CV-shaped",
    ]);
  });

  it("landmarks: main#main, two 'On this page' navs, every section a region named by its h2", () => {
    expect(page.d.querySelectorAll("main#main")).toHaveLength(1);
    expect(page.d.querySelectorAll('nav[aria-label="On this page"]')).toHaveLength(2);
    const secs = [...page.d.querySelectorAll("section.sec")];
    expect(secs).toHaveLength(7);
    for (const s of secs) {
      const h = page.d.getElementById(s.getAttribute("aria-labelledby") ?? "");
      expect(h?.tagName).toBe("H2");
      expect(h?.parentElement).toBe(s);
    }
    expect([...page.d.querySelectorAll(".sec-n")].every((e) => e.getAttribute("aria-hidden") === "true")).toBe(true);
    expect([...page.d.querySelectorAll("table th")].every((th) => th.hasAttribute("scope"))).toBe(true);
  });

  it("no client JavaScript: no form, no script, and no button; what opens is a native details", () => {
    expect(page.html).not.toMatch(/<script|<button|<form|onClick/i);
    expect(page.d.querySelectorAll("details").length).toBeGreaterThan(0);
  });
});

describe("no number a saved row holds is typed in the page's source", () => {
  // How: every figure the committed rows hold, in each form the page prints it (share, MRR, four
  // decimals, counts, commits, dates, the gold version), is searched as a whole token in the three
  // files that build the page. Small ranks (3, 4, 8) are left out: they are too common as tokens to
  // say anything, and the M05 test above proves they come from the row.
  const files = ["src/components/eval-page.tsx", "src/lib/ui/eval-page.ts", "src/app/eval/page.tsx"].map((f) => readFileSync(path.join(process.cwd(), f), "utf8"));
  const rows = readResultRows();
  const tokens = new Set<string>();
  for (const r of rows) {
    for (const v of [r.recallAtK, r.hitAtK, ...Object.values(r.perGroupRecall)]) tokens.add(pct(v).replace("%", ""));
    tokens.add(dec3(r.mrr));
    tokens.add(dec4(r.recallAtK));
    tokens.add(dec4(r.hitAtK));
    tokens.add(String(r.gold.queries));
    tokens.add(String(r.gold.answers));
    tokens.add(String(countOf(r.recallAtK, r.gold.answers)));
    tokens.add(String(countOf(r.hitAtK, r.gold.queries)));
    tokens.add(r.commit);
    tokens.add(r.date);
    tokens.add(r.gold.version);
    if (r.corpusStats) {
      tokens.add(String(r.corpusStats.jobs));
      tokens.add(String(r.corpusStats.boards));
    }
  }

  it.each([...tokens])("%s is not in the source", (t) => {
    const re = new RegExp(`(?<![\\w.])${t.replace(/[.+]/g, "\\$&")}(?![\\w.])`);
    for (const src of files) expect(src).not.toMatch(re);
  });
});

// ---- invented files: the slot table ----

describe("an empty file (handoff 6.2, “The file holds no row”)", () => {
  const page = render({ rows: [], tried: TRIED, golds: [GOLD_SET] });

  it("sections 1, 2, 4 and 7 only, numbered 1 to 4", () => {
    expect(page.text("h2")).toEqual(["1Where it stands", "2What the three numbers mean", "3What didn’t work, and what did", "4Run it yourself"]);
    expect(page.text(".side nav li")).toEqual(["1Where it stands", "2What the three numbers mean", "3What didn’t work, and what did", "4Run it yourself"]);
  });

  it("section 1 is the notice; section 4 says nothing has been measured", () => {
    expect(page.one("#standing .notice")).toBe(
      "No run has been saved yet.This page lists every saved run of the eval, and the file it reads holds none. The questions exist; the first saved run will appear here.",
    );
    expect(page.one("#tried p")).toBe("Nothing has been measured yet, so there is nothing to list.");
    expect(page.d.querySelector("li.entry")).toBeNull();
    expectHeadingOrder(page.headings());
  });
});

describe("rows without ranks only (every row of today but the latest)", () => {
  const page = render({ rows: [row({ commit: "aaaa001" }), row({ commit: "aaaa002", recallAtK: 0.875 })], golds: [GOLD_SET] });

  it("section 5 is the notice, and no worked example", () => {
    expect(page.one("#questions .notice")).toBe(
      "The ranks of this run were not saved.It was saved before this page kept the rank of each right answer, and a saved run is never edited. Its totals are in the table above. The next saved run of this series will list every question here.",
    );
    expect(page.text("#numbers h3")).toEqual(["One question, worked through"]);
    expect(page.one("#numbers p.muted")).toBe("No saved run carries a worked example yet. It appears with the next saved run of the synthetic series.");
    expect(page.d.querySelector("li.q")).toBeNull();
  });

  it("the corpus is described without counts, and the change reads in points", () => {
    expect(page.one("#standing .series-what")).toBe("Job ads this project wrote itself, at invented companies · 5 questions · 8 right answers");
    expect(page.text("#runs tbody tr .chg")[0]).toBe("+12.512.5 points up on the run before");
    expect(page.body).toContain("The synthetic corpus is small. Word search often finds");
  });
});

describe("a row of an unknown corpus and an unknown mode", () => {
  const page = render({
    rows: [row({ corpus: "jobs-2031", mode: "rerank-x", gold: { file: "eval/gold-other.ts", version: "other-1", queries: 4, answers: 9 } }), row()],
    golds: [GOLD_SET],
  });

  it("is shown as saved, after the known corpus", () => {
    expect(page.text("#standing h3")).toEqual(["On synthetic ads", "On the corpus “jobs-2031”"]);
    expect(page.text("#standing .series-what")[1]).toBe("No description: this page does not know this corpus · 4 questions · 9 right answers");
    expect(page.text("#standing .notice")[1]).toBe("This page does not know this corpus.Its rows are shown as saved, with no description.");
    expect(page.text("#standing .shown")[1]).toBe("These three numbers are for the mode saved as rerank-x, which this page does not know.");
    expect(page.text("#runs h3")).toEqual(["Synthetic ads: 1 run", "Corpus “jobs-2031”: 1 run"]);
  });

  it("the mode gets an extra row named as saved, in mono, with no mark", () => {
    const rowsOf = [...page.d.querySelectorAll("#s2-modes-h + table tbody tr")];
    expect(rowsOf).toHaveLength(4);
    expect(rowsOf[3]!.querySelector("th code")?.textContent).toBe("rerank-x");
    expect(rowsOf[3]!.querySelector(".mk")).toBeNull();
  });

  it("its gold file is not known, so its questions are not listed and its kinds have no counts", () => {
    expect(page.text("#gold p.muted")).toContain("The gold file of this series is not the current one, so its questions cannot be listed.");
    expect(page.d.querySelectorAll("#s2-kinds-h + table tbody tr:not(.total) .of, #s2-kinds-h + table tbody tr:not(.total) .sub-line")).toHaveLength(0);
  });
});

describe("a row whose example is absent, with ranks", () => {
  const page = render({ rows: [row({ perQuery: RANKS_A })], golds: [GOLD_SET] });

  it("no worked example, and every question listed with its rank line", () => {
    expect(page.one("#numbers p.muted")).toBe("No saved run carries a worked example yet. It appears with the next saved run of the synthetic series.");
    expect(page.d.querySelectorAll("li.q")).toHaveLength(5);
    const lines = page.text("li.q .q-note p");
    expect(lines).toEqual([
      "ranks 2, 3 · first at 2 → 1 ÷ 2 = 0.500",
      "rank 1 · first at 1 → 1.000",
      "ranks 1, 14 · 14 is below the top 10 · 1 not in the 20 returned · first at 1 → 1.000",
      "not in the 20 returned → counts as 0",
      "rank 5 · first at 5 → 1 ÷ 5 = 0.200",
    ]);
    expect(page.text("#questions p.missed")[1]).toBe("This is the first run of this way of searching in this series, so there is no run to compare it with.");
  });

  it("a filtered question names its filters; one found none carries the tag", () => {
    const t04 = page.d.getElementById("s1-q-T04")!;
    expect(squash(t04.querySelector(".q-filters")?.textContent)).toMatch(/^with the filters /);
    expect(squash(t04.querySelector(".q-found")?.textContent)).toBe("None found0 of 1 right answer in the top 10");
  });

  it("the strip: 20 cells and the divider after cell 10, on, late and empty cells", () => {
    const strip = page.d.querySelector("#s1-q-T03 .strip")!;
    expect(strip.getAttribute("aria-hidden")).toBe("true");
    const cells = [...strip.children];
    expect(cells).toHaveLength(21);
    expect(cells[0]!.className).toBe("on");
    expect(cells[14]!.className).toBe("late"); // rank 14, after the divider
  });
});

describe("two consecutive rows with ranks: the questions that moved", () => {
  const page = render({ rows: [row({ commit: "bbbb001", perQuery: RANKS_A }), row({ commit: "bbbb002", date: "2031-01-02", perQuery: RANKS_B })], golds: [GOLD_SET] });

  it("lists each moved question with both sides", () => {
    expect(page.text("#questions p.missed")[1]).toBe(
      "Against the run before it (2031-01-01, commit bbbb001), 2 questions moved: T01 from ranks 2, 3 to ranks 1, 2; T05 from rank 5 to rank 4.",
    );
    expect(page.d.querySelector('#questions p.missed a[href="#s1-q-T05"]')).not.toBeNull();
    expect(page.d.getElementById("s1-q-T04")!.querySelector(".q-note p")?.textContent).toBe("the search returned nothing → counts as 0");
  });

  it("the same ranks twice: no right answer changed rank", () => {
    const same = render({ rows: [row({ commit: "cccc001", perQuery: RANKS_A }), row({ commit: "cccc002", perQuery: RANKS_A })], golds: [GOLD_SET] });
    expect(same.text("#questions p.missed")[1]).toBe("Against the run before it (2031-01-01, commit cccc001): no right answer changed rank.");
  });
});

describe("50 rows: the earlier-runs fold", () => {
  const rows = Array.from({ length: 50 }, (_, i) => row({ commit: `dddd${String(i).padStart(3, "0")}`, recallAtK: (i % 8) / 8 }));
  const page = render({ rows, golds: [GOLD_SET] });

  it("10 rows, then the other 40 behind a native details", () => {
    const tables = page.d.querySelectorAll("#runs table.runs");
    expect(tables).toHaveLength(2);
    expect(tables[0]!.getAttribute("aria-label")).toBe("Synthetic ads: the latest 10 of 50 saved runs, newest first");
    expect(tables[0]!.querySelectorAll("tbody tr")).toHaveLength(10);
    expect(tables[1]!.getAttribute("aria-label")).toBe("Synthetic ads: the 40 earlier runs, newest first");
    expect(tables[1]!.querySelectorAll("tbody tr")).toHaveLength(40);
    expect(page.text("details.rows-more .when-closed")).toEqual(["Show the 40 earlier runs"]);
    expect(page.text("details.rows-more .when-open")).toEqual(["Hide the 40 earlier runs"]);
    expect(page.one("#runs h3")).toBe("Synthetic ads: 50 runs");
  });

  it("newest first: the first row is the last saved", () => {
    expect(page.text("#runs table.runs tbody tr .run-c")[0]).toBe("dddd049");
    expect(page.text("#runs table.runs tbody tr .run-c").at(-1)).toBe("dddd000");
  });
});

describe("a second mode present (hybrid next to text)", () => {
  const rows = [row({ perQuery: RANKS_A }), row({ mode: "hybrid", commit: "eeee002", vectors: "vectors-file sha256 0123", perQuery: RANKS_B, recallAtK: 0.875 })];
  const page = render({ rows, golds: [GOLD_SET] });

  it("the headline is both searches fused", () => {
    expect(page.one("#standing .shown")).toBe("These three numbers are for both searches fused, which is what the site runs.");
    expect(page.one("#standing .stat-n")).toBe("87.5%");
    expect(page.one("#standing .run-line")).toContain("· hybrid · corpus fixture · gold test-gold-1 · top 10 of 20 returned · vectors vectors-file sha256 0123");
  });

  it("the modes table: hybrid is what the site runs, vector has no run yet", () => {
    const rowsOf = [...page.d.querySelectorAll("#s1-modes-h + table tbody tr")].map((tr) => squash(tr.textContent));
    expect(rowsOf[0]).toBe("Both, fusedhybrid · what the site runs · 2031-01-0187.5%80.0%0.500");
    expect(rowsOf[1]).toBe("By meaningvector · no run yet—no run yet—no run yet—no run yet");
    expect(page.text("#s1-kinds-h + table thead th")).toEqual(["Kind of question", "Both, fused", "By words"]);
  });

  it("section 5 notes where the other mode found a different number", () => {
    expect(page.body).toContain("Under a question, a grey line names another way of searching only where it found a different number of right answers.");
    expect(page.d.getElementById("s1-q-T01")!.querySelector(".others")).toBeNull();
    expect(page.d.querySelectorAll(".others")).toHaveLength(0);
    // The two runs agree on every count, so no line; change one count and the line appears.
    const changed = render({ rows: [row({ perQuery: [{ id: "T01", ranks: [12, 13], returned: 20 }] }), rows[1]!], golds: [GOLD_SET] });
    expect(squash(changed.d.getElementById("s1-q-T01")!.querySelector(".others")?.textContent)).toBe("by words: 0 of 2");
    expect(page.body).not.toContain("Only word search has a run.");
  });
});

describe("the question count beside each headline number (CEO decision 2026-12-17, PR 12d)", () => {
  it("the committed file: every headline number says it rests on its row's questions, 15 real and 30 synthetic", () => {
    const page = parse(renderToStaticMarkup(<Eval />));
    expect(page.text("#standing .stat-q")).toEqual(["on 15 questions", "on 15 questions", "on 15 questions", "on 30 questions", "on 30 questions", "on 30 questions"]);
    // The count sits right after the number it qualifies, so a screen reader hears them together.
    const first = page.d.querySelector("#standing .stat-n")!;
    expect(first.nextElementSibling?.classList.contains("stat-q")).toBe(true);
  });

  it("counts the row's own saved ranks, not the gold file; a row without them, or a number not recorded, gets no count", () => {
    const three = render({ rows: [row({ perQuery: RANKS_A.slice(0, 3), recallAtK: Number.NaN })], golds: [GOLD_SET] });
    expect(three.text("#standing .stat-q")).toEqual(["on 3 questions", "on 3 questions"]);
    const old = render({ rows: [row({ perQuery: undefined })], golds: [GOLD_SET] });
    expect(old.text("#standing .stat-n")).toEqual(["75.0%", "80.0%", "0.500"]);
    expect(old.d.querySelectorAll(".stat-q")).toHaveLength(0);
    expect(old.body).not.toMatch(/on \d+ questions/);
  });
});

describe("missing and odd values", () => {
  const page = render({
    rows: [row({ recallAtK: undefined as unknown as number, hitAtK: 0.7, mrr: Number.NaN, vectors: "" })],
    golds: [GOLD_SET],
  });

  it("a missing value: the dash with its reason, “Not recorded for this run.”", () => {
    expect(page.text("#standing .stat-n")).toEqual(["—not recorded for this run", "70.0%", "—not recorded for this run"]);
    expect(page.text("#standing .stat-s")[0]).toBe("Not recorded for this run.");
    expect(page.text("#standing .stat-m")[0]).toBe("no value in the saved row");
    expect(page.d.querySelector(".stat-n .none")?.getAttribute("aria-hidden")).toBe("true");
  });

  it("a share whose count is not whole: the sentence without a count, the value alone", () => {
    expect(page.text("#standing .stat-s")[1]).toBe("Of the 5 questions, this share got at least one right answer in the top 10.");
    expect(page.text("#standing .stat-m")[1]).toBe("0.7000one question more or less moves it 20.0 points");
  });

  it("vectors absent: “vectors not recorded”", () => {
    expect(page.one("#standing .run-line")).toMatch(/vectors not recorded$/);
  });

  it("a real 0 is shown in full, with its count", () => {
    const zero = render({ rows: [row({ recallAtK: 0, mrr: 0 })], golds: [GOLD_SET] });
    expect(zero.text("#standing .stat-n")).toEqual(["0.0%", "80.0%", "0.000"]);
    expect(zero.text("#standing .stat-s")[0]).toBe("0 of the 8 right answers came back in the top 10 results.");
  });

  it("a question not in the gold file goes under its own heading, as text", () => {
    const odd = render({ rows: [row({ perQuery: [...RANKS_A, { id: "<script>X9", ranks: [1], returned: 20 }] })], golds: [GOLD_SET] });
    expect(odd.text("#questions h4").at(-1)).toMatch(/^Questions not in the current gold file/);
    expect(odd.body).toContain("The text of this question is not in the current gold file.");
    expect(odd.html).not.toContain("<script>X9");
  });
});

describe("the number formats of handoff 5.6", () => {
  it("a share: percent, one decimal, always", () => {
    expect([pct(0.9824561403508771), pct(1), pct(0)]).toEqual(["98.2%", "100.0%", "0.0%"]);
  });
  it("MRR: three decimals", () => {
    expect([dec3(0.8455555), dec3(1), dec3(0)]).toEqual(["0.846", "1.000", "0.000"]);
  });
  it("a change of a share: points, one decimal, a sign, U+2212, 0.0 for no change", () => {
    expect(pointsChange(0.982, 0.947)).toEqual({ text: "+3.5", says: "3.5 points up on the run before" });
    expect(pointsChange(0.5, 0.518)).toEqual({ text: "−1.8", says: "1.8 points down on the run before" });
    expect(pointsChange(0.5, 0.5)).toEqual({ text: "0.0", says: "no change from the run before" });
    expect(pointsChange(0.5, 0.5000001).text).toBe("0.0");
  });
  it("a change of MRR: three decimals with a sign", () => {
    expect(mrrChange(0.846, 0.813).text).toBe("+0.033");
    expect(mrrChange(0.5, 0.512).text).toBe("−0.012");
    expect(mrrChange(0.5, 0.5).text).toBe("0.000");
  });
  it("the margin's arithmetic: four decimals", () => {
    expect(dec4(0.9824561403508771)).toBe("0.9825");
  });
  it("one answer more or less moves it: 100 ÷ total, one decimal", () => {
    expect(movesBy(57)).toBe("1.8");
    expect(movesBy(30)).toBe("3.3");
  });
  it("a count behind a share, only when it is whole within 1e-6", () => {
    expect(countOf(0.9824561403508771, 57)).toBe(56);
    expect(countOf(0.7, 5)).toBe(null);
    expect(countOf(0, 23)).toBe(0);
  });
  it("counts: toLocaleString en", () => {
    expect(n(5012)).toBe("5,012");
  });
  it("a date and a commit as saved, +dirty kept", () => {
    const p = render({ rows: [row({ date: "2031-02-03", commit: "ffff001+dirty" })], golds: [GOLD_SET] });
    expect(p.one("#standing .run-line")).toMatch(/^latest run 2031-02-03 · commit ffff001\+dirty · text/);
    expect(p.text("#runs .run-c")).toEqual(["ffff001+dirty"]);
  });
  // PR 7i: a saved row can name a commit that is not in the public repository.
  it("a commit is never a link, on the committed file or an invented one; a file is, in a new tab that is announced", () => {
    const committed = parse(renderToStaticMarkup(<Eval />));
    const invented = render({ rows: [row({ commit: "ffff002+dirty" })], golds: [GOLD_SET], repoUrl: "https://code.example/jobs-rag" });
    for (const p of [committed, invented]) {
      expect(p.html).not.toContain("/commit/");
      expect(p.d.querySelector(".run-c")?.textContent).not.toBe("");
      expect(p.d.querySelector(".run-c a")).toBeNull();
    }
    const file = invented.d.querySelector(".files a");
    expect(file?.getAttribute("href")).toBe("https://code.example/jobs-rag/blob/HEAD/eval/results.json");
    expect(file?.getAttribute("target")).toBe("_blank");
    expect(file?.getAttribute("rel")).toBe("noopener noreferrer");
    expect(file?.getAttribute("aria-label")).toBe("eval/results.json (opens in a new tab)");
  });
  it("every file the committed page links to is in the repository", () => {
    const blob = "https://github.com/RubenSousaDinis/jobs-rag/blob/HEAD/";
    const outside = [...parse(renderToStaticMarkup(<Eval />)).d.querySelectorAll("a[href^='http']")].map((a) => a.getAttribute("href") ?? "");
    // The real series saves its two gold files as one string, "a+b": each is its own link.
    expect(outside).toContain(`${blob}eval/gold-real-labels.json`);
    for (const href of outside) {
      expect(href.startsWith(blob), href).toBe(true);
      expect(existsSync(href.slice(blob.length)), href).toBe(true);
    }
  });
});

describe("the files a saved row names (goldFiles)", () => {
  it.each([
    ["one file", "eval/gold-fixture.ts", ["eval/gold-fixture.ts"]],
    ["two, the questions and their labels", "eval/gold-real.ts+eval/gold-real-labels.json", ["eval/gold-real.ts", "eval/gold-real-labels.json"]],
    ["three", "a.ts+b.json+c.md", ["a.ts", "b.json", "c.md"]],
    ["a stray + adds no empty name", "a.ts+", ["a.ts"]],
    ["no name", "", []],
  ])("%s", (_name, saved, files) => {
    expect(goldFiles(saved)).toEqual(files);
  });
});

describe("the real gold file is the current one", () => {
  it("the committed rows' gold version is the gold file's, so the questions can be listed", () => {
    const golds = currentGolds();
    for (const corpus of ["fixture", "snapshot"]) {
      const latest = readResultRows().filter((r) => r.corpus === corpus).at(-1)!;
      expect(latest.gold.version).toBe(golds.find((g) => g.corpus === corpus)!.version);
    }
  });
});

// ---- CTO review round 1: nine lines no test held ----

describe("boundaries and rules pinned in review round 1", () => {
  it("(a) the run before is the earlier run of the same mode, with two modes interleaved", () => {
    const rows = [
      row({ commit: "gggg001", mode: "text", recallAtK: 0.5 }),
      row({ commit: "gggg002", mode: "hybrid", recallAtK: 0.75 }),
      row({ commit: "gggg003", mode: "text", recallAtK: 0.625 }),
      row({ commit: "gggg004", mode: "hybrid", recallAtK: 0.875 }),
    ];
    const page = render({ rows, golds: [GOLD_SET] });
    const byCommit = Object.fromEntries(
      [...page.d.querySelectorAll("#runs table.runs tbody tr")].map((tr) => [squash(tr.querySelector(".run-c")?.textContent), squash(tr.querySelector(".chg")?.textContent)]),
    );
    expect(byCommit).toEqual({
      gggg004: "+12.512.5 points up on the run before",
      gggg003: "+12.512.5 points up on the run before",
      gggg002: "",
      gggg001: "",
    });
  });

  it("(b) a series scored against another gold version is not joined to the current gold file", () => {
    const page = render({ rows: [row({ perQuery: RANKS_A, gold: { file: "eval/gold-fixture.ts", version: "test-gold-0", queries: 5, answers: 8 } })], golds: [GOLD_SET] });
    expect(page.text("#gold p.muted")).toContain("The gold file of this series is not the current one, so its questions cannot be listed.");
    expect(page.text("#questions h4")).toHaveLength(1);
    expect(page.text("#questions h4")[0]).toMatch(/^Questions not in the current gold file/);
    expect(page.body).not.toContain("invented question one about moving boxes");
  });

  it("(c) a right answer at rank exactly k is in the top k on the rank line", () => {
    expect(rankLine(scoreQuestion({ id: "X", ranks: [10], returned: 20 }, 10), 10)).toBe("rank 10 · first at 10 → 1 ÷ 10 = 0.100");
    expect(rankLine(scoreQuestion({ id: "X", ranks: [11], returned: 20 }, 10), 10)).toBe("rank 11 · below the top 10 · first at 11 → 1 ÷ 11 = 0.091");
  });

  it("(d) and on the strip: rank k is “on”, rank k + 1 is “late”", () => {
    const cells = stripCells({ ranks: [10, 11], returned: 20 }, 10, 20);
    expect([cells[9], cells[10]]).toEqual(["on", "late"]);
  });

  it("(e) the last returned cell is “off”, the first past it “void” (M06 returns 17)", () => {
    const cells = stripCells({ ranks: [5], returned: 17 }, 10, 20);
    expect([cells[15], cells[16], cells[17], cells[19]]).toEqual(["off", "off", "void", "void"]);
  });

  it("(f) the “some found” takeaway counts the answers missing, not the ones found", () => {
    expect(takeaway(scoreQuestion({ id: "X", ranks: [1, 14, null], returned: 20 }, 10), 10)).toBe(
      "Hit counts this question as found. Recall does not let it off: 2 of its 3 right answers are missing from the top 10.",
    );
  });

  it("(g) a side of a moved question says how many were not returned", () => {
    expect(ranksWords([2, null])).toBe("rank 2 (1 not returned)");
    expect(ranksWords([3, null, null, 1])).toBe("ranks 1, 3 (2 not returned)");
  });

  const example = (returned: number): Pick<SavedRow, "perQuery" | "example"> => ({
    perQuery: [{ id: "T01", ranks: [2, 3], returned }, ...RANKS_A.slice(1)],
    example: {
      id: "T01",
      cards: Array.from({ length: Math.min(returned, 10) }, (_, i) => ({ rank: i + 1, title: `Invented role ${i + 1}`, company: "Invented Co", right: i === 1 || i === 2 })),
      missing: [],
    },
  });

  it("(h) “Ranks 11 to N” only when the search returned more than k", () => {
    const short = render({ rows: [row(example(8))], golds: [GOLD_SET] });
    expect(short.text("#numbers h3")[0]).toBe("One question, worked through");
    expect(short.d.querySelector("#numbers li.w-rest")).toBeNull();
    expect(short.body).toContain("These are the first 8 of the 8 jobs the search returned.");
    const long = render({ rows: [row(example(20))], golds: [GOLD_SET] });
    expect(long.one("#numbers li.w-rest")).toBe("Ranks 11 to 20: no right answer among them.");
  });

  it("(i) the worked example comes from the synthetic series only", () => {
    const snap = render({ rows: [row({ corpus: "snapshot", ...example(20) })], golds: [{ ...GOLD_SET, corpus: "snapshot" }] });
    expect(snap.d.querySelector("#numbers ol.worked")).toBeNull();
    expect(snap.one("#numbers p.muted")).toBe("No saved run carries a worked example yet. It appears with the next saved run of the synthetic series.");
    const fix = render({ rows: [row(example(20))], golds: [GOLD_SET] });
    expect(fix.d.querySelector("#numbers ol.worked")).not.toBeNull();
  });
});

// ---- the real snapshot's pooled row (PR 6d, #72; PRD 003 criteria 1 and 2) ----
// Only the top 5 of one search was graded, so recall is 100% for it by construction: the row leads
// with "right in the top 5", MRR and hit@5, each with its question count. Invented numbers:
//   R01 right at 1 and 3 of 20 returned: 2 of 5 · R02 no right job: 0 of 5 · R03 one job returned, right: 1 of 1
//   right in the top 5 = (2/5 + 0 + 1) / 3 = 46.7% · hit@5 = 2/3 = 66.7% · MRR = (1 + 0 + 1) / 3 = 0.667

const REAL_GOLD: GoldQuery[] = [
  { id: "R01", group: "meaning", query: "invented real-series question one", answers: ["r1", "r2"] },
  { id: "R02", group: "exact-term", query: "invented real-series question two", answers: [] },
  { id: "R03", group: "filter", query: "invented real-series question three", answers: ["r3"] },
];
const REAL_SET: GoldSet = { corpus: "snapshot", version: "test-real-1", queries: REAL_GOLD };
const pooledRow = (over: Partial<SavedRow> = {}) =>
  row({
    date: "2031-02-02",
    commit: "bbbb002",
    corpus: "snapshot",
    mode: "hybrid",
    gold: { file: "eval/gold-real.ts+eval/gold-real-labels.json", version: "test-real-1", queries: 3, answers: 3 },
    vectors: "snapshot vectors, 256 dims",
    recallAtK: 1,
    hitAtK: 2 / 3,
    mrr: 2 / 3,
    perGroupRecall: { meaning: 1, "exact-term": 0, filter: 1, cv: 0 },
    // Ungraded in the top 5: R01 2, R02 1, R03 0. Ceiling = (4/5 + 1/5 + 1) / 3 = 66.7%.
    perQuery: [
      { id: "R01", ranks: [3, 1], returned: 20, unjudged: 2 },
      { id: "R02", ranks: [], returned: 20, unjudged: 1 },
      { id: "R03", ranks: [1], returned: 1, unjudged: 0 },
    ],
    corpusStats: { jobs: 4000, boards: 150, capturedOn: "2031-01-15" },
    pooled: { round: "slim", mode: "hybrid", top: 5, dimensions: 256, gradedDimensions: 512 },
    ...over,
  });

describe("the real snapshot's pooled row", () => {
  const page = render({ rows: [row({ perQuery: RANKS_A }), pooledRow()], golds: [GOLD_SET, REAL_SET] });

  it("leads with right in the top 5, MRR and hit@5, each on its question count, and never with recall", () => {
    expect(page.text("#standing .pooled .stat dt")).toEqual(["Right in the top 5", "MRR", "hit@5"]);
    expect(page.text("#standing .pooled .stat-n")).toEqual(["46.7%", "0.667", "66.7%"]);
    expect(page.text("#standing .pooled .stat-q")).toEqual(["on 3 questions", "on 3 questions", "on 3 questions"]);
    expect(page.text("#standing .pooled .stat-s")[0]).toBe("Of the 11 jobs shown in the top 5 of the 3 questions, 3 were graded right.");
    expect(page.text("#standing .pooled .stat-s")[2]).toBe("2 of the 3 questions had at least one job graded right in the top 5.");
    expect(page.one("#standing .pooled")).not.toMatch(/recall@10|100\.0%/);
  });

  it("is apart from the synthetic series, first, with its date, commit and how the labels were made", () => {
    expect(page.text("#standing h3")).toEqual(["On real ads", "On synthetic ads"]);
    expect(page.one("#standing .pooled .run-line")).toContain("latest run 2031-02-02 · commit bbbb002 · hybrid · corpus snapshot");
    expect(page.one("#standing .pooled .series-what")).toBe(
      "4,000 real job ads from 150 public boards, copied once on 2031-01-15 and not changed since · 3 questions · the top 5 jobs of the site’s search graded by hand",
    );
    expect(page.one("#standing .pooled .notice strong")).toBe("This number is a floor.");
  });

  // CTO review round 1 (PR 191): the grades were made on another search than the one shown.
  it("says beside the headline that the grades were made at 512, the row is the deployed 256, and gives the floor and the ceiling from the row", () => {
    expect(page.one("#standing .pooled .floor")).toBe(
      // The strong is a block heading, so its text joins the next sentence with no space (as every notice on the page).
      "This number is a floor.The grades were made on the top 5 jobs of the site’s search at 512 dimensions. This row is the search the site runs, at 256. " +
        "3 of its 11 shown cards were never graded and count as not right, so 46.7% is a floor: between 46.7% and 66.7% if every ungraded card were right. " +
        "Recall is not shown: only graded jobs can be right, so for the graded search it would read near 100% whatever the search did.",
    );
    const after = page.d.querySelector("#standing .pooled dl.stats")!.nextElementSibling!;
    expect(after.classList.contains("denominators")).toBe(true);
    expect(after.nextElementSibling!.classList.contains("floor")).toBe(true);
  });

  it("explains the denominators in one line: the question with no right answer, and the one that showed fewer than 5", () => {
    expect(page.one("#standing .pooled .denominators")).toBe(
      "3 questions. 1 has no right answer and counts as 0 (hit@5: 2 of 3). 1 shows fewer than 5 jobs (R03: 1), hence 11 cards, not 15.",
    );
  });

  it("gives no floor figure for a pooled row saved without ungraded counts, rather than an invented one", () => {
    const old = render({
      rows: [pooledRow({ perQuery: pooledRow().perQuery!.map((q) => ({ id: q.id, ranks: q.ranks, returned: q.returned })), pooled: { round: "slim", mode: "hybrid", top: 5, dimensions: 256 } })],
      golds: [REAL_SET],
    });
    expect(old.one("#standing .pooled .floor")).not.toMatch(/never graded|between/);
    expect(old.one("#standing .pooled .floor strong")).toBe("Why recall is not shown here.");
  });

  it("has one overall row: no table by kind of question or by way of searching", () => {
    expect(page.d.querySelectorAll("#standing .pooled table")).toHaveLength(0);
    expect(page.one("#standing .pooled .one-row")).toBe("Three questions or so of each kind are too few for a number per kind, so this series has one overall row.");
  });

  it("works one question through right in the top 5, from its ranks alone", () => {
    expect(page.one("#numbers #worked-real")).toBe("On real ads: right in the top 5, worked through");
    expect(page.one("#numbers .pooled-worked .asked")).toBe("R01“invented real-series question one”");
    const right = [...page.d.querySelectorAll("#numbers .pooled-worked ol.worked li.right .pos")].map((e) => e.textContent);
    expect(right).toEqual(["1", "3"]);
    expect(page.text("#numbers .pooled-worked ol.worked li")).toHaveLength(5);
    const calc = page.one("#numbers .pooled-worked dl.calc");
    expect(calc).toContain("2 of the 5 jobs shown were graded right: 2 ÷ 5 = 40.0%.");
    expect(calc).toContain("The mean of the 3 such shares is 46.7%.");
    expect(calc).toContain("When the search shows fewer than 5 jobs, the share is out of what it showed: R03 showed 1, graded right, so 1 ÷ 1.");
    expect(calc).toContain("Its first right job is first: 1 ÷ 1 = 1.000.");
  });

  it("lists its runs with the pooled numbers, and leaves its questions out of the recall strips", () => {
    expect(page.text("#runs h3")).toEqual(["Real ads: 1 run", "Synthetic ads: 1 run"]);
    expect(page.text("#runs table.pooled-runs tbody td")).toEqual(["3", "46.7%", "0.667", "66.7%"]);
    expect(page.one("#runs table.pooled-runs")).not.toContain("100.0%");
    expect(page.one("#questions .pooled-note")).toContain("Real ads:");
  });

  it("says who graded the real answers, and what that cannot measure", () => {
    expect(page.body).toContain("One person graded the top 5 jobs the site’s search returned for each question");
    expect(page.body).not.toContain("each returned their top 20");
  });
});
