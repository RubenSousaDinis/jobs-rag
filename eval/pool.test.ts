// @vitest-environment jsdom
// The pool and the labelling page. PR 6b. Synthetic cards: no real ad text in tests (spec §20).

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { JobCard } from "../src/lib/rag/search";
import { labelPageHtml, pageData, scriptJson } from "./label-page";
import { GOLD_REAL } from "./gold-real";
import { parseLabels } from "./labels";
import { addCards, BASE_DEPTH, PASSAGES_MAX, POOL_RUNS, VARIANT_DEPTH, poolPlan, poolSize, roundProgress, shownBy, shuffled, ungradedOnly, ungradedRound, type Candidate, type Pool } from "./pool";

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

describe("the ungraded round (PR 6e)", () => {
  it("pools hybrid's top 5 at 256 and at 512 dims, for the 15 slim questions", () => {
    const plan = poolPlan("ungraded");
    expect(plan.runs.map((r) => [r.mode, r.variant, r.depth])).toEqual([
      ["hybrid", { vectors: "cut-256" }, 5],
      ["hybrid", { vectors: "native-512" }, 5],
    ]);
    expect(plan.gold.map((q) => q.id)).toEqual(poolPlan("slim").gold.map((q) => q.id));
    expect(plan.needsVectors).toBe(true);
  });

  const cs: Candidate[] = [];
  addCards(cs, "a", [card(1), card(2, [3]), card(4)]);
  addCards(cs, "b", [card(4), card(5)]);
  const pool = {
    queries: [
      { id: "M01", candidates: cs },
      { id: "M02", candidates: cs.slice(0, 1) },
    ],
  } as unknown as Pool;

  it("keeps only cards with no grade on any copy for that query, and drops queries with none left", () => {
    const left = ungradedOnly(pool, [
      { q: "M01", job: J(3), grade: 0 },
      { q: "M02", job: J(1), grade: 2 },
      { q: "M02", job: J(4), grade: 2 },
    ]);
    expect(left.queries.map((q) => [q.id, q.candidates.map((c) => c.job)])).toEqual([["M01", [J(1), J(4), J(5)]]]);
    expect(pool.queries).toHaveLength(2);
  });

  it("counts how much of the round an export has graded, through any copy", () => {
    expect(roundProgress(pool, [])).toEqual({ cards: 5, graded: 0, missing: 5 });
    // Two of the round's cards (one by its copy), and a grade for a card that isn't in the round.
    const some = [{ q: "M01", job: J(3), grade: 0 as const }, { q: "M02", job: J(1), grade: 2 as const }, { q: "M02", job: J(4), grade: 2 as const }];
    expect(roundProgress(pool, some)).toEqual({ cards: 5, graded: 2, missing: 3 });
  });

  it("counts the cards each run showed, a card both showed in both", () => {
    const named = { ...pool, runs: [{ name: "a", depth: 5 }, { name: "b", depth: 5 }] };
    expect(shownBy(named)).toEqual({ a: 4, b: 2 });
  });

  it("names the round and its size, and not the two sizes being compared", () => {
    const text = ungradedRound(ungradedOnly(pool, []));
    expect(text).toBe("Ungraded round: 5 cards nobody has graded yet, 2 questions");
    expect(text).not.toMatch(/256|512|dim/);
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

  // Each opened page listens on the one jsdom document: without this, a key also reaches the pages
  // earlier tests opened, and they write their own grades.
  const listeners: [string, EventListenerOrEventListenerObject][] = [];
  beforeEach(() => {
    localStorage.clear();
    const add = document.addEventListener.bind(document);
    vi.spyOn(document, "addEventListener").mockImplementation((type: string, fn: EventListenerOrEventListenerObject) => {
      listeners.push([type, fn]);
      add(type, fn);
    });
  });
  afterEach(() => {
    vi.restoreAllMocks();
    for (const [type, fn] of listeners.splice(0)) document.removeEventListener(type, fn);
  });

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

  describe("a round with its own store (PR 6e)", () => {
    const page = { round: "Ungraded round", store: "ungraded" };
    const press = (key: string) => document.dispatchEvent(new KeyboardEvent("keydown", { key }));
    async function exported(): Promise<string> {
      let blob: Blob | undefined;
      URL.createObjectURL = (b: Blob) => ((blob = b), "blob:x");
      URL.revokeObjectURL = () => {};
      press("e");
      return new Promise((ok) => { const r = new FileReader(); r.onload = () => ok(r.result as string); r.readAsText(blob!); });
    }

    it("ignores, and leaves alone, what earlier rounds left in the browser", () => {
      const before = JSON.stringify({ [`M01 ${J(1)}`]: 0, [`M02 ${J(8)}`]: 1 });
      localStorage.setItem("jobs-rag-labels:v1", before);
      open([], { ...page, carryOver: ["old"] });
      expect(document.getElementById("judged")!.textContent).toBe("0 / 3");
      press("2");
      expect(localStorage.getItem("jobs-rag-labels:v1")).toBe(before);
      expect(JSON.parse(localStorage.getItem("jobs-rag-labels:v1:ungraded")!)).toEqual({ [`M01 ${J(1)}`]: 2 });
    });

    it("exports the committed grades unchanged plus the new ones, as a file the validation takes", async () => {
      const committed = [{ q: "M02", job: J(8), grade: 2 as const }, { q: "E01", job: J(7), grade: 0 as const }];
      // This round's own store from an earlier version of the page: a card since graded and committed.
      localStorage.setItem("jobs-rag-labels:v1:ungraded", JSON.stringify({ [`M02 ${J(8)}`]: 0 }));
      open(committed, page);
      press("2");
      press("1");
      press("0");
      expect(document.getElementById("judged")!.textContent).toBe("3 / 3");
      const file = parseLabels(await exported(), GOLD_REAL);
      expect(file.labels).toEqual([
        { q: "E01", job: J(7), grade: 0 },
        { q: "E01", job: J(9), grade: 0 },
        { q: "M01", job: J(1), grade: 2 },
        { q: "M01", job: J(2), grade: 1 },
        { q: "M02", job: J(8), grade: 2 },
      ]);
    });

    it("embeds nothing that tells the runs apart: not their names, not which found a card, not their sizes", () => {
      const two: Candidate[] = [];
      addCards(two, "hybrid 256", [card(1), card(2)]);
      addCards(two, "hybrid 512", [card(2), card(3)]);
      const from = (candidates: Candidate[]): Pool => ({ ...pool, runs: [{ name: "hybrid 256", depth: 5 }, { name: "hybrid 512", depth: 5 }], queries: [{ ...pool.queries[0]!, candidates: shuffled("M01", candidates) }] });
      const none = { version: 1 as const, goldVersion: "v1", labels: [] };
      const html = labelPageHtml(from(two), none, page);
      expect(JSON.stringify(pageData(from(two), none, page))).not.toMatch(/foundBy|hybrid|256|512/);
      // The same cards found by the other run give the same page, byte for byte.
      const swapped: Candidate[] = [];
      addCards(swapped, "hybrid 256", [card(3), card(2)]);
      addCards(swapped, "hybrid 512", [card(2), card(1)]);
      expect(labelPageHtml(from(swapped), none, page)).toBe(html);
    });
  });
});
