// @vitest-environment jsdom
// The pool and the labelling page. PR 6b. Synthetic cards: no real ad text in tests (spec §20).

import { beforeEach, describe, expect, it } from "vitest";
import type { JobCard } from "../src/lib/rag/search";
import { labelPageHtml, pageData, scriptJson } from "./label-page";
import { GOLD_REAL } from "./gold-real";
import { addCards, BASE_DEPTH, PASSAGES_MAX, POOL_RUNS, VARIANT_DEPTH, poolPlan, poolSize, shuffled, type Candidate, type Pool } from "./pool";

const J = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
function card(n: number, copies: number[] = [], passages: string[] = [`passage ${n}`], title = `Role ${n}`): JobCard {
  return {
    jobId: J(n),
    title,
    company: { slug: "acme", name: "Acme" },
    location: "Lisbon",
    workplace: "remote",
    jobUrl: `https://jobs.ashbyhq.com/acme/${J(n)}`,
    copies: [n, ...copies].map((c) => ({ jobId: J(c) })),
    matchedChunks: passages.map((text, i) => ({ id: n * 100 + i, section: "About the role", heading: "h", text })),
  } as unknown as JobCard;
}

describe("addCards", () => {
  it("merges a job found by several runs, and copies of one ad, into one candidate", () => {
    const cs: Candidate[] = [];
    addCards(cs, "text", [card(1), card(2, [3])]);
    addCards(cs, "hybrid", [card(3, [2]), card(1, [], ["passage 1", "another"]), card(4)]);
    expect(cs.map((c) => c.job)).toEqual([J(1), J(2), J(4)]);
    expect(cs[0]!.foundBy).toEqual(["text", "hybrid"]);
    expect(cs[0]!.passages.map((p) => p.text)).toEqual(["passage 1", "another"]);
    expect(cs[1]!.copies.sort()).toEqual([J(2), J(3)]);
    expect(cs[1]!.foundBy).toEqual(["text", "hybrid"]);
  });

  it("keeps at most PASSAGES_MAX passages, each clipped", () => {
    const cs: Candidate[] = [];
    addCards(cs, "text", [card(1, [], ["a", "b", "c", "d", "x".repeat(2000)])]);
    expect(cs[0]!.passages).toHaveLength(PASSAGES_MAX);
    addCards(cs, "vector", [card(5, [], ["y".repeat(2000)])]);
    expect(cs[1]!.passages[0]!.text.length).toBeLessThanOrEqual(700);
  });
});

describe("POOL_RUNS", () => {
  it("pools the three base modes at K and every variant at 5", () => {
    const isBase = (r: (typeof POOL_RUNS)[number]) => Object.keys(r.variant).length === 0;
    expect(POOL_RUNS.filter(isBase).map((r) => [r.name, r.depth])).toEqual([["text", 10], ["vector", 10], ["hybrid", 10]]);
    expect(BASE_DEPTH).toBe(10);
    expect(POOL_RUNS.filter((r) => !isBase(r)).every((r) => r.depth === VARIANT_DEPTH && VARIANT_DEPTH === 5)).toBe(true);
    expect(POOL_RUNS).toHaveLength(8);
  });
});

describe("poolPlan", () => {
  it("--slim pools only hybrid's top 5, for the 15 slim questions", () => {
    const plan = poolPlan("slim");
    expect(plan.runs.map((r) => [r.name, r.mode, r.variant, r.depth])).toEqual([["hybrid", "hybrid", {}, 5]]);
    expect(plan.gold.map((q) => q.id)).toEqual(["M01", "M02", "M03", "M04", "E01", "E08", "E09", "E10", "E11", "F01", "F02", "F03", "C01", "C02", "C03"]);
    expect(plan.round).toBe("Slim round: 15 questions, hybrid's top 5");
    expect(plan.needsVectors).toBe(true);
  });

  it("leaves the default and --text-only as they were: every query, every run or the text runs", () => {
    expect(poolPlan("all")).toEqual({ gold: GOLD_REAL, runs: POOL_RUNS, round: null, needsVectors: true });
    const text = poolPlan("text-only");
    expect(text.gold).toBe(GOLD_REAL);
    expect(text.runs.map((r) => r.name)).toEqual(["text", "text job-df", "text all-then-any"]);
    expect(text.needsVectors).toBe(false);
    expect(text.round).toBeNull();
  });
});

describe("order and size", () => {
  it("shuffles by query and job, not by rank, and the same way every time", () => {
    const cs: Candidate[] = [];
    addCards(cs, "text", [1, 2, 3, 4, 5, 6].map((n) => card(n)));
    const a = shuffled("M01", cs).map((c) => c.job);
    expect(shuffled("M01", [...cs].reverse()).map((c) => c.job)).toEqual(a);
    expect(a).not.toEqual(cs.map((c) => c.job));
  });

  it("counts judgements, what labels cover through any copy, and what each run alone added", () => {
    const cs: Candidate[] = [];
    addCards(cs, "text", [card(1), card(2, [3])]);
    addCards(cs, "vector", [card(1), card(4)]);
    const pool = { queries: [{ id: "M01", candidates: cs }] } as unknown as Pool;
    expect(poolSize(pool, new Set([`M01 ${J(3)}`]))).toEqual({ judgements: 3, done: 1, perRun: { text: 1, vector: 1 } });
  });
});

describe("the labelling page", () => {
  const hostile = '</script><img src=x onerror="window.pwned=1"> <b>bold</b>';
  const cs: Candidate[] = [];
  addCards(cs, "text", [card(1, [], [hostile], hostile), card(2)]);
  const pool: Pool = {
    goldVersion: "v1",
    capturedOn: "2026-12-15",
    k: 10,
    runs: [{ name: "text", depth: 10 }],
    queries: [
      { id: "M01", group: "meaning", query: "remote role", intent: "an intent", candidates: cs },
      { id: "E01", group: "exact-term", query: "rust", intent: "another", candidates: [{ ...cs[1]!, job: J(9), copies: [J(9)] }] },
    ],
  };

  beforeEach(() => localStorage.clear());

  function open(existing: { q: string; job: string; grade: 0 | 1 | 2 }[] = [], page: Parameters<typeof labelPageHtml>[2] = {}) {
    const html = labelPageHtml(pool, { version: 1, goldVersion: "v1", labels: existing }, page);
    const doc = new DOMParser().parseFromString(html, "text/html");
    document.body.innerHTML = doc.body.innerHTML.replace(/<script>[\s\S]*<\/script>/, "");
    const data = doc.getElementById("data")!;
    const script = [...doc.querySelectorAll("script")].find((s) => !s.id)!;
    // Run the page's own script against this document, as the browser would.
    new Function(script.textContent!)();
    return { html, data };
  }

  it("embeds the ads so that no ad can close the script element, and shows them as text", () => {
    const { html, data } = open();
    expect(html.match(/<\/script>/g)).toHaveLength(2);
    expect(JSON.parse(data.textContent!).queries[0].candidates[0].title).toBe(hostile);
    expect(document.querySelector("img")).toBeNull();
    expect(document.querySelector(".title")!.textContent).toBe(hostile);
    expect((window as unknown as { pwned?: number }).pwned).toBeUndefined();
    expect(scriptJson("</script>")).not.toContain("<");
  });

  it("does not show where a job came from", () => {
    expect(JSON.stringify(pageData(pool, { version: 1, goldVersion: "v1", labels: [] }))).not.toContain("foundBy");
  });

  it("grades with a key, moves on, and keeps the grade in localStorage", () => {
    open();
    expect(document.getElementById("judged")!.textContent).toBe("0 / 3");
    document.dispatchEvent(new KeyboardEvent("keydown", { key: "2" }));
    expect(document.getElementById("judged")!.textContent).toBe("1 / 3");
    expect(JSON.parse(localStorage.getItem("jobs-rag-labels:v1")!)).toEqual({ [`M01 ${J(1)}`]: 2 });
    document.dispatchEvent(new KeyboardEvent("keydown", { key: "0" }));
    expect(document.getElementById("qpos")!.textContent).toMatch(/^2 \/ 2/);
  });

  it("starts from the committed labels, matched through any copy", () => {
    open([{ q: "M01", job: J(1), grade: 1 }]);
    expect(document.getElementById("judged")!.textContent).toBe("1 / 3");
    expect(document.querySelector(".title")!.textContent).toBe("Role 2");
  });

  it("carries over grades given under an earlier gold version, through any copy, and keeps them on export", async () => {
    // The 650-card page saved under the version before SLIM_IDS was added: one grade on a copy of
    // candidate 1 (J(7) is not its own id), one on a job this pool doesn't hold.
    localStorage.setItem("jobs-rag-labels:old", JSON.stringify({ [`M01 ${J(7)}`]: 2, [`M02 ${J(8)}`]: 1 }));
    const withCopy = pool.queries[0]!.candidates.map((c, i) => (i === 0 ? { ...c, copies: [...c.copies, J(7)] } : c));
    const p2: Pool = { ...pool, queries: [{ ...pool.queries[0]!, candidates: withCopy }, pool.queries[1]!] };
    const html = labelPageHtml(p2, { version: 1, goldVersion: "v1", labels: [] }, { carryOver: ["old"], round: "Slim round: 15 questions, hybrid's top 5" });
    const doc = new DOMParser().parseFromString(html, "text/html");
    document.body.innerHTML = doc.body.innerHTML.replace(/<script>[\s\S]*<\/script>/, "");
    new Function([...doc.querySelectorAll("script")].find((s) => !s.id)!.textContent!)();

    expect(document.getElementById("judged")!.textContent).toBe("1 / 3");
    expect(document.querySelector("nav li .g")!.textContent).toBe("2");
    expect(document.getElementById("round")!.textContent).toBe("Slim round: 15 questions, hybrid's top 5");
    expect(JSON.parse(localStorage.getItem("jobs-rag-labels:v1")!)).toMatchObject({ [`M01 ${J(1)}`]: 2 });

    let exported: Blob | undefined;
    URL.createObjectURL = (b: Blob) => ((exported = b), "blob:x");
    URL.revokeObjectURL = () => {};
    document.dispatchEvent(new KeyboardEvent("keydown", { key: "e" }));
    // jsdom's Blob has no .text(); the download itself (link.click) is a navigation jsdom only logs.
    const text = await new Promise<string>((ok) => { const r = new FileReader(); r.onload = () => ok(r.result as string); r.readAsText(exported!); });
    const file = JSON.parse(text);
    expect(file.goldVersion).toBe("v1");
    expect(file.labels).toEqual([
      { q: "M01", job: J(1), grade: 2 },
      { q: "M02", job: J(8), grade: 1 },
    ]);
  });
});
