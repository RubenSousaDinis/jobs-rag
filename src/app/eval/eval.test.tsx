// @vitest-environment jsdom
// /eval: the committed file, then invented files for every state of the slot table (design 12 handoff
// 6.2, 7, 8). PR 12c.
//
// The expected sentences are typed here from the handoff, not imported from the component, so a change
// of words fails a test until the handoff changes too. Every invented row is synthetic: commits,
// dates, questions and numbers below are made up and are not results.

import { readFileSync } from "node:fs";
import path from "node:path";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { EvalPage } from "@/components/eval-page";
import { countOf, dec3, dec4, movesBy, mrrChange, n, pct, pointsChange, rankLine, ranksWords, scoreQuestion, stripCells, takeaway, type GoldSet } from "@/lib/ui/eval-page";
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

const render = (props: { rows: readonly SavedRow[]; tried?: readonly TriedEntry[]; golds?: readonly GoldSet[]; repoUrl?: string | null }) =>
  parse(renderToStaticMarkup(<EvalPage rows={props.rows} tried={props.tried ?? []} golds={props.golds ?? []} repoUrl={props.repoUrl ?? null} />));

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

  it("section 1: the latest row's three numbers, 55 of 57 and 29 of 30", () => {
    expect(page.text("#standing .stat-n")).toEqual(["96.5%", "96.7%", "0.904"]);
    expect(page.text("#standing .stat-s").slice(0, 2)).toEqual([
      "55 of the 57 right answers came back in the top 10 results.",
      "29 of the 30 questions got at least one right answer in the top 10.",
    ]);
    expect(page.text("#standing .stat-m")[0]).toBe("55 ÷ 57 = 0.9649one answer more or less moves it 1.8 points");
    expect(page.one("#standing .series-what")).toBe("199 job ads this project wrote itself, at 19 invented companies · 30 questions · 57 right answers");
    expect(page.one("#standing .shown")).toBe(
      "These three numbers are for word search only, the one way of searching with a run. The site itself runs both searches fused, and that has no run yet.",
    );
    expect(page.one("#standing .notice strong")).toBe("These numbers are higher than real ads will give.");
  });

  it("section 2: M05 is the worked example, right answers at 2 and 4, the third at 11", () => {
    expect(page.one("#numbers .asked")).toBe("M05“crop insurance that pays farmers quickly after a drought”");
    const right = [...page.d.querySelectorAll("#numbers ol.worked li.right .pos")].map((e) => e.textContent);
    expect(right).toEqual(["2", "4"]);
    expect(page.body).toContain("ranks 2, 4, 11 · 11 is below the top 10 · first at 2 → 1 ÷ 2 = 0.500");
    expect(page.body).toContain("The first right answer is second, so this question scores 1 ÷ 2 = 0.500. The mean of the 30 such scores is 0.904.");
    expect(page.one("#numbers .takeaway")).toBe(
      "Hit counts this question as found. Recall does not let it off: 1 of its 3 right answers is missing from the top 10.",
    );
  });

  it("section 2 and 5: M10 is the one question with none found", () => {
    expect(page.text("#numbers h3")).toEqual(["One question, worked through", "And one the search missed"]);
    expect(page.body).toContain("Its one right answer is not among the 20 jobs returned. recall@10: 0 of 1. hit@10: no. MRR: 0.");
    expect(page.text("#questions p.missed")[0]).toBe("29 of the 30 questions found at least one right answer in the top 10. One found none: M10.");
    expect(page.d.querySelector('#questions p.missed a[href="#s1-q-M10"]')).not.toBeNull();
    expect(page.d.querySelectorAll("#questions .tag-none")).toHaveLength(1);
  });

  it("section 5: the questions that moved against the run before (PR 5g: variant A, then the kept change)", () => {
    expect(page.text("#questions p.missed")[1]).toBe(
      "Against the run before it (2026-12-15, commit b20e26d), 3 questions moved: M02 from ranks 1, 12 to ranks 1, 8; M03 from ranks 1, 8 to ranks 1, 2; C01 from ranks 1, 5 to ranks 1, 4.",
    );
  });

  it("section 3: one row per saved run, newest first, with the change in points", () => {
    expect(page.one("#runs h3")).toBe(`Synthetic ads: ${rows.length} runs`);
    expect(page.d.querySelectorAll("#runs table.runs tbody tr")).toHaveLength(rows.length);
    expect(page.d.querySelector("#runs details.rows-more")).toBeNull();
  });

  it("section 4: the kept entry reads its before and after rows by commit; the also-tried paragraph has no figure", () => {
    const entry = page.d.querySelectorAll("#tried li.entry")[3]!;
    expect(squash(entry.querySelector("h3")?.textContent)).toBe("Common words inside a filtered search");
    const cells = [...entry.querySelectorAll("table.delta tbody tr")].map((tr) => [...tr.querySelectorAll("td")].map((td) => squash(td.textContent)));
    expect(cells[0]).toEqual(["94.7%54 of 57", "98.2%56 of 57", "+3.53.5 points up on the run before"]);
    expect(cells[2]![2]).toBe("+0.0330.033 up on the run before");
    const also = [...entry.querySelectorAll("p")].find((p) => p.textContent?.startsWith("Also tried."));
    expect(also?.textContent).toContain("docs/lessons/07-measuring-retrieval.md");
    expect(also?.textContent?.replace("07-measuring", "")).not.toMatch(/\d/);
  });

  it("section 4: a change kept although the number went down shows the fall, read from its rows (PR 5f)", () => {
    const entry = page.d.querySelectorAll("#tried li.entry")[2]!;
    expect(squash(entry.querySelector("h3")?.textContent)).toBe("A fixed order for passages with the same score");
    const cells = [...entry.querySelectorAll("table.delta tbody tr")].map((tr) => [...tr.querySelectorAll("td")].map((td) => squash(td.textContent)));
    expect(cells[0]).toEqual(["98.2%56 of 57", "96.5%55 of 57", "−1.81.8 points down on the run before"]);
    expect(entry.textContent).toContain("Kept, although the score went down");
  });

  it("section 6: the gold table counts 30 questions and 57 right answers from the gold file", () => {
    expect(page.text("#gold h3")[0]).toBe("Synthetic ads: 30 questions, 57 right answers");
    expect(page.text("#gold table.gold tr.total td")).toEqual(["30", "57"]);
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
      "On synthetic ads",
      "One question, worked through",
      "And one the search missed",
      "Synthetic ads: 7 runs",
      "Rare words count for more in word search",
      "Rare words only, with no credit for repeating a word",
      "A fixed order for passages with the same score",
      "Common words inside a filtered search",
      "Rerank",
      "Contextual retrieval",
      "Synthetic ads: word search only, run of 2026-12-15",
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
  it("the committed file: every headline number says it rests on the row's 30 questions", () => {
    const page = parse(renderToStaticMarkup(<Eval />));
    expect(page.text("#standing .stat-q")).toEqual(["on 30 questions", "on 30 questions", "on 30 questions"]);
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
  it("a commit is a link only once the repository's address is known", () => {
    const linked = render({ rows: [row({ commit: "ffff002+dirty" })], golds: [GOLD_SET], repoUrl: "https://code.example/jobs-rag" });
    expect(linked.d.querySelector(".run-c a")?.getAttribute("href")).toBe("https://code.example/jobs-rag/commit/ffff002");
    expect(linked.d.querySelector(".files a")?.getAttribute("href")).toBe("https://code.example/jobs-rag/blob/HEAD/eval/results.json");
    const plain = render({ rows: [row()], golds: [GOLD_SET] });
    expect(plain.d.querySelector("#runs a, #again a")).toBeNull();
  });
});

describe("the real gold file is the current one", () => {
  it("the committed rows' gold version is the gold file's, so the questions can be listed", () => {
    const [g] = currentGolds();
    expect(readResultRows().at(-1)!.gold.version).toBe(g!.version);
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
