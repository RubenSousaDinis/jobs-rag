// @vitest-environment jsdom
// The home page's first screen (design 14 handoff, direction A; tests 3 to 7 of section 11). PR 7c.
//
// Rendered whole, with the example's one database read replaced by a fake store that serves "no
// row" (the fallback) or a synthetic "today" file built from
// an example with the shape stored before PR 10q (fixtures/match/example-before-10q.json). No network.

import { readFileSync, existsSync } from "node:fs";
import path from "node:path";
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { parseExample, type ExampleFile } from "@/lib/match/example/example";
import storedBefore from "../../fixtures/match/example-before-10q.json";

vi.mock("next/navigation", () => ({
  usePathname: () => "/",
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn(), back: vi.fn(), forward: vi.fn(), prefetch: vi.fn() }),
  useSearchParams: () => new URLSearchParams(),
}));
vi.mock("next/server", () => ({ connection: () => Promise.resolve() }));
const corpus = vi.hoisted(() => ({ value: { jobs: 57_638, companies: 412, lastCrawlAt: "2026-12-15T06:10:00.000Z" } as unknown }));
vi.mock("@/lib/ui/server/corpus", () => ({ homeCorpus: () => Promise.resolve(corpus.value) }));
// matchLinksShown's one seam: a configured client shows the links. Never called for a match here.
const client = vi.hoisted(() => ({ value: null as unknown }));
vi.mock("@/lib/llm/match/client-from-env", () => ({ matchClientFromEnv: () => client.value }));
const stored = vi.hoisted(() => ({ today: null as unknown }));
vi.mock("@/lib/match/example/store", () => ({
  exampleSql: () => ({}),
  readNewestExample: async () => stored.today,
  saveExample: () => {
    throw new Error("the home page wrote an example");
  },
  storedExampleFor: () => {
    throw new Error("the home page asked for a day's example");
  },
}));

const { default: Home } = await import("./page");
const { resetHomeReasonCache } = await import("@/lib/match/example/home-reason");

const before = parseExample(storedBefore)!;
type Outcome = Extract<ExampleFile["outcome"], { status: "matched" }>;
const outcome = before.outcome as Outcome;
const todayFile = (): ExampleFile => ({ ...before, kind: "today", jobsAreReal: true, madeAt: new Date().toISOString() });

let fetched = 0;
beforeAll(() => {
  vi.stubGlobal(
    "fetch",
    vi.fn(() => {
      fetched += 1;
      throw new Error("the home page called the network");
    }),
  );
});
afterAll(() => vi.unstubAllGlobals());

const fakeClient = { profile: vi.fn(), answer: vi.fn() };
beforeEach(() => {
  resetHomeReasonCache();
  stored.today = null;
  client.value = fakeClient;
  corpus.value = { jobs: 57_638, companies: 412, lastCrawlAt: "2026-12-15T06:10:00.000Z" };
  vi.stubEnv("SEARCH_UI_TEST_STATES", "");
  vi.stubEnv("VERCEL_ENV", "");
});
afterEach(() => {
  cleanup();
  vi.unstubAllEnvs();
});

async function renderHome() {
  const ui = await Home();
  return render(ui);
}

describe("layout and semantics (handoff 4)", () => {
  it("search first: the h1, the sub-line and the box, then the proof card, then Try one", async () => {
    const { container } = await renderHome();
    const order = [...container.querySelectorAll("h1, .hero-sub, form.search, section.proof, .examples, details.why-ranked")].map((e) => e.tagName.toLowerCase() + (e.className ? `.${String(e.className).split(" ")[0]}` : ""));
    expect(order).toEqual(["h1", "p.hero-sub", "form.search", "section.proof", "div.examples", "details.why-ranked"]);
  });

  it("the card is a section named by its edge line, and its figure says it is an example", async () => {
    await renderHome();
    const proof = screen.getByRole("region", { name: /checked against the ad\.$/ });
    expect(within(proof).getByRole("figure", { name: "An example reason from the example match" })).toBeTruthy();
  });

  it("the Job line is the ad's cited sentence in curly quotes, and the CV side is the model's", async () => {
    const { container } = await renderHome();
    const dd = container.querySelectorAll(".ex .pair dd");
    expect(dd[0]!.textContent).toBe("7 years as a backend engineer, with Django services for loan applications and repayments.");
    expect(dd[1]!.textContent).toBe("“Three or more years building backend systems in Python, with Django in production”1");
    expect(container.querySelector(".ex-job")!.textContent).toBe("Strong fitBackend Engineer, Bank FeedsQuarrylane");
  });

  it("the passage starts closed; the source button opens it and keeps focus, with the sentence marked", async () => {
    const { container } = await renderHome();
    const button = screen.getByRole("button", { name: "1 Checked · show it in the ad" });
    const passage = container.querySelector(`#${button.getAttribute("aria-controls")}`) as HTMLElement;
    expect(button.getAttribute("aria-expanded")).toBe("false");
    expect(passage.hidden).toBe(true);
    button.focus();
    fireEvent.click(button);
    expect(button.getAttribute("aria-expanded")).toBe("true");
    expect(passage.hidden).toBe(false);
    expect(document.activeElement).toBe(button);
    expect(passage.querySelector("mark")!.textContent).toBe("Three or more years building backend systems in Python, with Django in production");
    expect(passage.querySelector("cite")!.textContent).toBe("From the ad, under “You'll need”");
    // Part of the passage, cut at a blank line, with the cut shown, and without the ad's "- " markers.
    expect(passage.querySelector("p")!.textContent).toMatch(/^Three or more years[^]* …$/);
    expect(passage.querySelector("p")!.textContent).not.toMatch(/(^|\n)- /);
  });

  it("opens the passage from 1180 px (handoff 5.4)", async () => {
    const mm = vi.fn((q: string) => ({ matches: q === "(min-width: 1180px)", media: q, addEventListener: vi.fn(), removeEventListener: vi.fn() }));
    vi.stubGlobal("matchMedia", mm);
    try {
      await act(async () => {
        await renderHome();
      });
      expect(screen.getByRole("button", { name: "1 Checked · show it in the ad" }).getAttribute("aria-expanded")).toBe("true");
    } finally {
      vi.stubGlobal("matchMedia", undefined);
    }
  });

  it("the why-ranked specimen is a closed details", async () => {
    const { container } = await renderHome();
    const d = container.querySelector("details.why-ranked") as HTMLDetailsElement;
    expect(d.open).toBe(false);
    expect(d.querySelector("summary")!.textContent).toContain("Why each result ranked where it did");
    expect(d.querySelector(".note-lines")).not.toBeNull();
  });
});

describe("the verdict label follows the picked job (CPO, #139: an honesty guard)", () => {
  type Job = Outcome["jobs"][number];
  const verdictAs = (j: Job, verdict: "strong" | "possible" | "stretch"): Job => (j.assessment?.parsed === true ? { ...j, assessment: { ...j.assessment, verdict } } : j);
  const label = (c: HTMLElement) => c.querySelector(".ex-job .verdict")!;

  it("a strong fit reads Strong fit", async () => {
    stored.today = todayFile();
    const { container } = await renderHome();
    expect(label(container).textContent).toBe("Strong fit");
    expect(label(container).className).toBe("verdict verdict-strong");
  });

  it("when only a possible fit qualifies, the card shows it and reads Possible fit, never Strong fit", async () => {
    const jobs = outcome.jobs.map((j) => verdictAs(j, j.job.title === "Senior Platform Engineer" ? "possible" : "stretch"));
    stored.today = { ...todayFile(), outcome: { ...outcome, jobs } };
    const { container } = await renderHome();
    expect(container.querySelector(".ex-job")!.textContent).toMatch(/^Possible fitSenior Platform Engineer/);
    expect(label(container).className).toBe("verdict verdict-possible");
    expect(container.textContent).not.toContain("Strong fit");
  });
});

describe("caption and View the ad by kind (test 3)", () => {
  it("today on real jobs: today's caption, and View the ad to the job's ad, in a new tab", async () => {
    stored.today = todayFile();
    const { container } = await renderHome();
    expect(container.querySelector(".ex-cap")!.textContent).toBe("Example: an invented CV, today’s open ad.");
    fireEvent.click(screen.getByRole("button", { name: "1 Checked · show it in the ad" }));
    // PR 7h: in the installed app the same tab would replace the app, which may have no Back button to return.
    const view = screen.getByRole("link", { name: "View the ad: Senior Backend Engineer, Ledger (opens in a new tab)" });
    const job = outcome.jobs.find((j) => j.job.title === "Senior Backend Engineer, Ledger")!;
    expect(view.getAttribute("href")).toBe(new URL(job.job.jobUrl).href);
    expect(view.getAttribute("target")).toBe("_blank");
    expect(view.getAttribute("rel")).toBe("noopener noreferrer");
  });

  it("today on jobs that are not real: the invented caption, and no View the ad (the honesty guard)", async () => {
    stored.today = { ...todayFile(), jobsAreReal: false };
    const { container } = await renderHome();
    expect(container.querySelector(".ex-cap")!.textContent).toBe("Example on invented jobs: CV and ad are made up.");
    fireEvent.click(screen.getByRole("button", { name: "1 Checked · show it in the ad" }));
    expect(screen.queryByRole("link", { name: /View the ad/ })).toBeNull();
    expect(container.querySelector('figure a[href^="https:"]')).toBeNull();
  });

  it("the fallback: the invented caption, and no View the ad", async () => {
    const { container } = await renderHome();
    expect(container.querySelector(".ex-cap")!.textContent).toBe("Example on invented jobs: CV and ad are made up.");
    fireEvent.click(screen.getByRole("button", { name: "1 Checked · show it in the ad" }));
    expect(screen.queryByRole("link", { name: /View the ad/ })).toBeNull();
  });
});

describe("matching on and paused (test 4)", () => {
  it("on: Match my CV in the card, and the claims line links /about#data", async () => {
    const { container } = await renderHome();
    const go = container.querySelector(".proof-go")!;
    expect(within(go as HTMLElement).getByRole("link", { name: "Match my CV" }).getAttribute("href")).toBe("/match");
    expect(within(go as HTMLElement).getByRole("link", { name: "your CV isn’t stored" }).getAttribute("href")).toBe("/about#data");
    expect(container.querySelector(".paused-line")).toBeNull();
  });

  it("paused: no /match link anywhere, the paused line and a link to the whole example; the example stays", async () => {
    client.value = null;
    const { container } = await renderHome();
    expect(container.querySelector('a[href="/match"]')).toBeNull();
    expect(container.querySelector(".paused-line")!.textContent).toBe("CV matching is paused. See the whole example match");
    expect(screen.getByRole("link", { name: "See the whole example match" }).getAttribute("href")).toBe("/match/example");
    expect(container.querySelector(".ex .pair")).not.toBeNull();
  });
});

describe("the sub-line (test 5)", () => {
  it("with the corpus: the count in bold, Ashby, and the updated time", async () => {
    const { container } = await renderHome();
    const sub = container.querySelector(".hero-sub")!;
    expect(sub.querySelector("b")!.textContent).toBe("57,638");
    expect(sub.textContent).toMatch(/^57,638 open jobs from companies hiring on Ashby\. Updated 15 Dec, 06:10 UTC\.$/);
    expect(container.querySelector("h1")!.textContent).not.toMatch(/\d/);
  });

  it("nocorpus: no digit in the sub-line, and nothing else moves", async () => {
    corpus.value = null;
    const { container } = await renderHome();
    expect(container.querySelector(".hero-sub")!.textContent).not.toMatch(/\d/);
    expect(container.querySelector("section.proof")).not.toBeNull();
  });
});

describe("untrusted text (test 6, Design 10's rule)", () => {
  it("every string of the example is text: a <b> inside one makes no element", async () => {
    const b = "<b>x</b>";
    const file = todayFile();
    const o = file.outcome as Outcome;
    const jobs = o.jobs.map((j) => {
      const a = j.assessment;
      if (a?.parsed !== true || j.job.title !== "Senior Backend Engineer, Ledger") return j;
      const reasons = a.reasons.map((l) => {
        if (!l.pair) return l;
        const job = {
          ...l.pair.job,
          spans: l.pair.job.spans.map((s) => ({
            ...s,
            citations: s.citations.map((c) => ({
              ...c,
              blocks: c.blocks.map((bl) => (bl.kind === "ad" && bl.cited.kind === "sentences" ? { ...bl, text: `${b}${bl.text}`, section: b, cited: { kind: "sentences" as const, marks: bl.cited.marks.map((m) => ({ start: m.start + b.length, end: m.end + b.length })) } } : bl)),
            })),
          })),
        };
        return { ...l, pair: { cv: { ...l.pair.cv, text: `${b}${l.pair.cv.text}` }, job } };
      });
      return { ...j, job: { ...j.job, title: `${b}${j.job.title}`, company: { ...j.job.company, name: `${b}${j.job.company.name}` } }, assessment: { ...a, reasons } };
    });
    stored.today = { ...file, outcome: { ...o, jobs } };
    const { container } = await renderHome();
    const figure = container.querySelector("figure.ex")!;
    expect(figure.querySelector("b")).toBeNull();
    expect(figure.textContent).toContain(`${b}Senior Backend Engineer, Ledger`);
    expect(figure.textContent).toContain(`${b}Quarrylane`);
    expect(figure.textContent).toContain(`${b}7 years`);
    expect(figure.querySelector("blockquote p")!.textContent).toContain(`${b}- Six or more`);
    expect(figure.querySelector("cite")!.textContent).toContain(`under “${b}”`);
  });
});

describe("no model, no network, no write (test 7)", () => {
  const SRC = path.resolve(__dirname, "..");
  function importGraph(entry: string): { files: string[]; packages: Set<string> } {
    const files: string[] = [];
    const packages = new Set<string>();
    const resolve = (from: string, spec: string): string => {
      const base = spec.startsWith("@/") ? path.join(SRC, spec.slice(2)) : path.resolve(path.dirname(from), spec);
      for (const c of [base, `${base}.ts`, `${base}.tsx`, path.join(base, "index.ts")]) if (existsSync(c) && path.extname(c)) return c;
      throw new Error(`cannot resolve ${spec} from ${from}`);
    };
    const visit = (file: string) => {
      if (files.includes(file)) return;
      files.push(file);
      if (file.endsWith(".json")) return;
      for (const m of readFileSync(file, "utf8").matchAll(/^import\s+(type\s+)?(?:[^;]*?from\s+)?"([^"]+)";/gms)) {
        if (m[1]) continue;
        const spec = m[2]!;
        if (spec.startsWith(".") || spec.startsWith("@/")) visit(resolve(file, spec));
        else packages.add(spec);
      }
    };
    visit(entry);
    return { files: files.map((f) => path.relative(SRC, f)), packages };
  }

  it("the example's code imports no model client, limiter or ledger", () => {
    const banned = [/^lib\/limits\//, /^lib\/db\/(?!(client|config|schema)\.ts$)/, /^lib\/match\/example\/daily/, /^lib\/llm\/(budget\.ts|anthropic|replay|mode)/, /^lib\/llm\/match\/(match|client-from-env|profile|answer-request|retrieve)\.ts$/];
    for (const entry of ["lib/match/example/home-reason.ts", "components/home-proof.tsx"]) {
      const { files, packages } = importGraph(path.join(SRC, entry));
      expect(files.filter((f) => banned.some((b) => b.test(f)))).toEqual([]);
      expect(packages.has("@anthropic-ai/sdk")).toBe(false);
    }
  });

  it("the page itself imports no model client: it reaches one only through matchLinksShown, as before", () => {
    const direct = [...readFileSync(path.join(SRC, "app/page.tsx"), "utf8").matchAll(/from\s+"([^"]+)"/g)].map((m) => m[1]!);
    expect(direct.filter((s) => s.includes("/llm/"))).toEqual([]);
  });

  it("renders without a fetch or a call on the model client", async () => {
    await renderHome();
    expect(fetched).toBe(0);
    expect(fakeClient.profile).not.toHaveBeenCalled();
    expect(fakeClient.answer).not.toHaveBeenCalled();
  });
});
