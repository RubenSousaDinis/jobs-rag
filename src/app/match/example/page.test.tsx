// @vitest-environment jsdom
// `/match/example` (PRD 006, issue #70). PR 10j.
//
// Viewing the example must not touch a visitor's matches, the model or the ledger. Two proofs: the
// page's import graph reaches no limiter, ledger, model client or request API (so the build can't
// wire one in by accident), and a render with the network fenced and those modules replaced by
// throwing fakes calls none of them. PR 10l: its one database module is the example store, read
// only (load.test.ts proves 20 loads write no row against a real Postgres); here it is a fake that
// serves "no row" or a "today" example.

import { readFileSync, existsSync } from "node:fs";
import path from "node:path";
import { renderToStaticMarkup } from "react-dom/server";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

const forbidden = vi.hoisted(() => ({ calls: [] as string[] }));
const trap = (name: string) => () => {
  forbidden.calls.push(name);
  throw new Error(`${name} was called by /match/example`);
};
vi.mock("@/lib/limits/rate-limit", () => ({ limitRequest: trap("limitRequest"), takeSlot: trap("takeSlot"), readWindows: trap("readWindows") }));
vi.mock("@/lib/llm/budget", () => ({ callClaude: trap("callClaude"), reserve: trap("reserve"), settle: trap("settle"), budgetAllows: trap("budgetAllows"), liveLlmClient: trap("liveLlmClient") }));
vi.mock("@/lib/llm/match/client-from-env", () => ({ matchClientFromEnv: trap("matchClientFromEnv") }));
vi.mock("@/lib/ui/server/match-availability", () => ({ matchAvailability: trap("matchAvailability") }));
vi.mock("next/headers", () => ({ headers: trap("headers"), cookies: trap("cookies") }));
vi.mock("next/server", () => ({ connection: trap("connection") }));
const stored = vi.hoisted(() => ({ today: null as unknown, reads: 0 }));
vi.mock("@/lib/match/example/store", () => ({
  exampleSql: () => ({}),
  readNewestExample: async () => {
    stored.reads += 1;
    return stored.today;
  },
  saveExample: trap("saveExample"),
  storedExampleFor: trap("storedExampleFor"),
}));

const page = await import("./page");
const { default: MatchExamplePage, metadata } = page;

const SRC = path.resolve(__dirname, "../../..");

/** Every module the page loads, following relative and "@/" imports, with the packages it reaches. */
function importGraph(entry: string): { files: string[]; packages: Set<string> } {
  const files: string[] = [];
  const packages = new Set<string>();
  const resolve = (from: string, spec: string): string => {
    const base = spec.startsWith("@/") ? path.join(SRC, spec.slice(2)) : path.resolve(path.dirname(from), spec);
    for (const c of [base, `${base}.ts`, `${base}.tsx`, path.join(base, "index.ts")]) if (existsSync(c) && !c.endsWith("/") && path.extname(c)) return c;
    throw new Error(`cannot resolve ${spec} from ${from}`);
  };
  const visit = (file: string) => {
    if (files.includes(file)) return;
    files.push(file);
    if (file.endsWith(".json")) return;
    const source = readFileSync(file, "utf8");
    // Type-only imports are erased from the bundle; everything else is loaded.
    for (const m of source.matchAll(/^import\s+(type\s+)?(?:[^;]*?from\s+)?"([^"]+)";/gms)) {
      if (m[1]) continue;
      const spec = m[2]!;
      if (spec.startsWith(".") || spec.startsWith("@/")) visit(resolve(file, spec));
      else packages.add(spec);
    }
  };
  visit(entry);
  return { files: files.map((f) => path.relative(SRC, f)), packages };
}

let fetched = 0;
beforeAll(() => {
  vi.stubGlobal(
    "fetch",
    vi.fn(() => {
      fetched += 1;
      throw new Error("/match/example called the network");
    }),
  );
});
afterAll(() => {
  vi.unstubAllGlobals();
});

describe("/match/example uses nothing of a visitor's matches, the model or the ledger", () => {
  const { files, packages } = importGraph(path.join(__dirname, "page.tsx"));

  it("imports no limiter, ledger, database, search, model client or request API", () => {
    // limits/rules.ts and llm/budget-rules.ts are allowed: constants with no import (the "3 a day"
    // and "$2 a day" of the words), which the match page's browser code loads too.
    // lib/db/client, config and schema come in through the example store (PR 10l): a connection,
    // never the limiter or the ledger, which stay banned below.
    const banned = [/^lib\/limits\/(?!rules\.ts$)/, /^lib\/db\/(?!(client|config|schema)\.ts$)/, /^lib\/match\/example\/daily/, /^lib\/search\//, /^lib\/llm\/(budget\.ts|anthropic|replay|mode)/, /^lib\/llm\/match\/(match|client-from-env|profile|answer-request|retrieve)\.ts$/, /^lib\/ui\/server\//];
    expect(files.filter((f) => banned.some((b) => b.test(f)))).toEqual([]);
    for (const p of ["@anthropic-ai/sdk", "next/headers", "next/server"]) expect(packages.has(p)).toBe(false);
    expect(files).toContain("lib/match/example/store.ts");
    // The walk did reach what it should: the result component and the committed example.
    expect(files).toContain("components/match/match-result.tsx");
    expect(files).toContain("lib/match/example/fallback.json");
  });

  it("is static and sets no robots of its own (it follows the layout, unlike /match)", () => {
    expect(page.dynamic).toBe("force-static");
    expect(metadata).not.toHaveProperty("robots");
  });

  it("renders with nothing called but one read of the newest example: no fetch, no limiter, no ledger, no model client, no write", async () => {
    const before = stored.reads;
    renderToStaticMarkup(await MatchExamplePage());
    expect(forbidden.calls).toEqual([]);
    expect(fetched).toBe(0);
    expect(stored.reads - before).toBe(1);
  });
});

describe("what the page shows with no daily example stored (the fallback)", async () => {
  const html = renderToStaticMarkup(await MatchExamplePage());
  const doc = new DOMParser().parseFromString(html, "text/html");

  it("says it is an example on invented jobs, with its date, and that the CV is invented", () => {
    // PR 10q re-recorded the fallback with only jobs open to its London CV; that answer fits 3 of the 8.
    expect(doc.querySelector("h1")!.textContent).toBe("3 of 8 jobs fit the invented CV");
    expect(doc.querySelector(".notice strong")!.textContent).toBe("An example on invented jobs.");
    expect(doc.querySelector(".notice")!.textContent).toContain("The CV is invented, and so are the jobs");
    expect(doc.querySelector(".notice")!.textContent).toContain("made 10 Dec 2026, 00:00 UTC · opening it uses none of your matches");
  });

  it("shows the CV itself, labelled", () => {
    expect(doc.querySelector(".example-cv summary")!.textContent).toMatch(/^Read the invented CV \([\d,]+ characters\)$/);
    expect(doc.querySelector(".example-cv pre")!.textContent).toContain("Backend engineer, 7 years.");
  });

  it("shows at least 3 job cards, each with a citation button", () => {
    const cards = [...doc.querySelectorAll("li.card.fit")];
    expect(cards.length).toBeGreaterThanOrEqual(3);
    for (const c of cards.slice(0, 3)) expect(c.querySelector(".src-btn")).not.toBeNull();
  });

  it("has no View ad or Apply link: the jobs are invented", () => {
    const links = [...doc.querySelectorAll("a")];
    expect(links.filter((a) => /View ad|Apply/.test(a.textContent ?? ""))).toEqual([]);
    expect(links.filter((a) => (a.getAttribute("href") ?? "").includes("example.com"))).toEqual([]);
  });

  it("ends with a way to match one's own CV, and no 'Change the CV' button", () => {
    expect([...doc.querySelectorAll("a")].find((a) => a.textContent === "Match your own CV")?.getAttribute("href")).toBe("/match");
    expect(html).not.toContain("Change the CV or the filters");
    expect(html).not.toContain("Your CV was not stored");
  });
});

describe("words that would be wrong on an example", async () => {
  const html = renderToStaticMarkup(await MatchExamplePage());

  it("says 'the invented CV', never 'your CV', in the heading, lead and margin", () => {
    const doc = new DOMParser().parseFromString(html, "text/html");
    const top = doc.querySelector(".split")!.textContent!;
    expect(top).toContain("3 search phrases drafted from the invented CV");
    expect(top).not.toContain("your CV");
  });

  it("does not describe this deployment's embedder as the example's (no words-only notice)", () => {
    expect(html).not.toContain("No embedding provider is set up on this deployment");
    expect(html).toContain("words only");
  });
});

describe("what the page shows with a fresh daily example stored (PR 10l)", async () => {
  const { parseExample } = await import("@/lib/match/example/example");
  const fallbackJson = (await import("@/lib/match/example/fallback.json")).default;
  const base = parseExample(fallbackJson)!;
  // Synthetic: the fallback's invented jobs, re-addressed as if they were live ads.
  const real = (u: string) => u.replace("https://jobs.example.com/", "https://jobs.ashbyhq.test/");
  const outcome = base.outcome.status === "matched" ? { ...base.outcome, jobs: base.outcome.jobs.map((j) => ({ ...j, job: { ...j.job, jobUrl: real(j.job.jobUrl), applyUrl: real(j.job.applyUrl) } })) } : base.outcome;
  const madeAt = new Date(Date.now() - 60_000).toISOString();
  stored.today = { ...base, kind: "today", jobsAreReal: true, madeAt, outcome };
  const html = renderToStaticMarkup(await MatchExamplePage());
  stored.today = null;
  const doc = new DOMParser().parseFromString(html, "text/html");

  it("says the jobs are today's real open ads, with today's date", () => {
    expect(doc.querySelector(".notice strong")!.textContent).toBe("An example match on today’s open jobs.");
    expect(doc.querySelector(".notice")!.textContent).toContain("The jobs are real open ads, and their links open them.");
    const d = new Date(madeAt);
    expect(doc.querySelector(".notice")!.textContent).toContain(`made ${d.getUTCDate()} `);
  });

  it("PR 10r: says which place was used, in the example's words, with no control to change it", () => {
    expect(doc.querySelector(".place-used")!.textContent).toContain("The United Kingdom was read from the invented CV.");
    expect(doc.querySelector(".place-used button")).toBeNull();
  });

  it("PR 10r: a row stored before a match had a place renders without the line, its cards as they were", async () => {
    if (outcome.status !== "matched") throw new Error("not matched");
    const { place, ...before } = outcome;
    expect(place).toBeDefined();
    stored.today = { ...base, kind: "today", jobsAreReal: true, madeAt, outcome: before };
    const old = new DOMParser().parseFromString(renderToStaticMarkup(await MatchExamplePage()), "text/html");
    stored.today = null;
    expect(old.querySelectorAll("li.card").length).toBeGreaterThan(0);
    expect(old.querySelector(".place-used, .places")).toBeNull();
  });

  it("has View ad and Apply links to the jobs' own addresses", () => {
    const links = [...doc.querySelectorAll("a")];
    expect(links.filter((a) => /View ad/.test(a.textContent ?? "")).length).toBeGreaterThan(0);
    expect(links.filter((a) => /Apply/.test(a.textContent ?? "")).length).toBeGreaterThan(0);
    expect(links.some((a) => (a.getAttribute("href") ?? "").startsWith("https://jobs.ashbyhq.test/"))).toBe(true);
  });
});
