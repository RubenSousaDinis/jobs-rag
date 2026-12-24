// @vitest-environment jsdom
// The results page rendered from hand-built outcomes: each state's words on the page, untrusted
// text staying text, links only to https, the keys, the focus order, and chip → address. PR 7.

import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Refusal } from "@/lib/limits/refusal";
import { FACTS_SECTION, factsText } from "@/lib/rag/facts";
import { MAX_QUERY_CHARS } from "@/lib/rag/filters";
import type { JobCard as JobCardT, SearchResult } from "@/lib/rag/search-schema";
import { parseAddress, searchHref, type Address } from "@/lib/ui/address";
import { INVALID_WORDS } from "@/lib/ui/copy";
import type { SearchRun } from "@/lib/ui/server/run-search";
import { asDegraded, asLegacy } from "@/lib/ui/server/test-states";
import { makeCard, makeResult, NOW, withFilters } from "@/test/search-fixtures";
import { BOX_MAX_CHARS } from "./search-box";
import { SearchScreen } from "./search-screen";

const router = { push: vi.fn(), replace: vi.fn(), refresh: vi.fn(), back: vi.fn(), forward: vi.fn(), prefetch: vi.fn() };
vi.mock("next/navigation", () => ({ useRouter: () => router }));

beforeEach(() => {
  router.push.mockReset();
  router.replace.mockReset();
});
afterEach(cleanup);

function show(run: SearchRun, address: Address = parseAddress({ q: "backend engineer, Python" })) {
  return render(<SearchScreen address={address} run={run} href={searchHref(address.q, address.filters)} now={NOW} />);
}
const result = (r: SearchResult, refusal: Refusal | null = null): SearchRun => ({ kind: "result", result: r, refusal });
const text = () => document.body.textContent ?? "";

describe("states on the page", () => {
  it("2 · results: count line, cards, facts, quote, note and links", () => {
    show(result(makeResult()));
    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("Search results for backend engineer, Python");
    expect(document.querySelector(".count")!.textContent).toBe("1 best match of 199 jobs. No filters on.");
    const card = screen.getByRole("listitem", { name: "1st: Senior Backend Engineer, Ledger, Quarrylane" });
    expect(within(card).getByRole("heading", { level: 2 }).textContent).toBe("Senior Backend Engineer, Ledger");
    expect(card.textContent).toContain("Remote - European Union");
    expect(card.textContent).toContain("€105K – €130K");
    expect(card.querySelector("time")!.textContent).toBe("Posted 2 Dec");
    expect(card.querySelector("cite")!.textContent).toBe("From the ad, under “You’ll need”");
    expect([...card.querySelectorAll(".quote mark")].map((m) => m.textContent)).toEqual(["backend", "Python"]);
    expect(within(card).getByRole("link", { name: "View ad: Senior Backend Engineer, Ledger (opens in a new tab)" }).getAttribute("href")).toMatch(/^https:\/\/jobs\.example\.com\//);
    expect(within(card).getByRole("link", { name: "Apply: Senior Backend Engineer, Ledger (opens in a new tab)" }).getAttribute("href")).toMatch(/\/application$/);
    expect(card.querySelector(".sum")!.textContent).toBe(`1/(60+3) + 1/(60+1) = ${makeCard().score.toFixed(4)} → 1st`);
    expect(document.querySelector(".searchnote")!.textContent).toContain("hybrid · 200 passages by meaning, 87 by words");
    expect(document.querySelector(".searchnote")!.textContent).toContain("too common for the word search: “engineer”");
  });

  it("2 · nothing close (PR 5m): a notice above the list, the list labelled as the closest, the results kept", () => {
    const closeness = { nothingClose: true, bestSimilarity: 0.21, textMatched: false };
    show(result(makeResult({ closeness })), parseAddress({ q: "zxqv flurb glorp wibblequat" }));
    const note = screen.getByText("Nothing in the open jobs is close to these words.").closest(".notice")!;
    expect(note.getAttribute("role")).toBe("status");
    expect(note.textContent).toBe("Nothing in the open jobs is close to these words.These are the nearest anyway; try other words.");
    const list = screen.getByRole("list", { name: "The closest jobs, though none is close" });
    // Above the list: the notice comes first in document order.
    expect(note.compareDocumentPosition(list) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(within(list).getAllByRole("listitem")).toHaveLength(1);
    expect(document.querySelector(".count")!.textContent).toBe("1 closest job of 199 jobs. No filters on.");
  });

  it("2 · no notice when something is close, or when the service sends no closeness (older service)", () => {
    show(result(makeResult({ closeness: { nothingClose: false, bestSimilarity: 0.71, textMatched: true } })));
    expect(text()).not.toContain("is close to these words");
    expect(screen.getByRole("list", { name: "Results, best first" })).toBeTruthy();
    cleanup();
    show(result(makeResult()));
    expect(text()).not.toContain("is close to these words");
    expect(document.querySelector(".count")!.textContent).toBe("1 best match of 199 jobs. No filters on.");
  });

  it("2 · a card without the optional fields, workplace or pay", () => {
    const card = makeCard({ workplace: null, salary: { published: null, minEur: null, maxEur: null }, publishedAt: null });
    show(result(asLegacy(makeResult({ jobs: [card] }))));
    const li = screen.getByRole("listitem");
    expect(li.textContent).toContain("Workplace not stated");
    expect(li.textContent).toContain("Pay not published");
    expect(li.querySelector("time")).toBeNull();
    expect(li.querySelector(".note")!.textContent).toContain("1/(60+3) + 1/(60+1)");
  });

  it("3 · the panel opens and closes from its button", async () => {
    const user = userEvent.setup();
    show(result(makeResult()));
    expect(document.getElementById("hood")).toBeNull();
    const [tools] = screen.getAllByRole("button", { name: "How this search ran" });
    await user.click(tools!);
    const hood = document.getElementById("hood")!;
    expect(hood.textContent).toContain("The word search");
    expect(hood.textContent).toContain("Where the time went");
    expect(tools!.getAttribute("aria-expanded")).toBe("true");
    await user.click(tools!);
    expect(document.getElementById("hood")).toBeNull();
  });

  it("3 · a note opens without moving the focus", async () => {
    const user = userEvent.setup();
    show(result(makeResult()));
    const button = document.querySelector<HTMLButtonElement>(".note-sum")!;
    expect(button.getAttribute("aria-expanded")).toBe("false");
    await user.click(button);
    expect(button.getAttribute("aria-expanded")).toBe("true");
    expect(document.activeElement).toBe(button);
    const more = document.getElementById(button.getAttribute("aria-controls")!)!;
    expect(more.hidden).toBe(false);
    expect(more.textContent).toContain("Every passage that matched");
  });

  it("4 · no job passes the filters", () => {
    const f = withFilters({ salaryMinEur: 200_000, regions: ["EU"] });
    show(result(makeResult({ jobs: [], filters: f, counts: { jobsPassingFilters: 0, jobsRetrieved: 0, cards: 0, jobsNoSalary: null } })), parseAddress({ q: "x", f: "reg:EU;pay:200000" }));
    expect(screen.getByRole("heading", { level: 2 }).textContent).toBe("No jobs pass these filters.");
    expect(screen.getAllByRole("button").map((b) => b.textContent)).toEqual(
      expect.arrayContaining(["Include jobs with no published salary", "Switch off “EU”", "Switch off “€200k+”", "Switch off every filter"]),
    );
  });

  it("5 · nothing inside the filters, words only", () => {
    const r = asDegraded(makeResult({ jobs: [], filters: withFilters({ regions: ["EU"] }), counts: { jobsPassingFilters: 12, jobsRetrieved: 0, cards: 0, jobsNoSalary: null } }), "not_configured");
    show(result(r));
    expect(screen.getByRole("heading", { level: 2 }).textContent).toBe("None of the 12 jobs your filters pass has these words.");
    expect(text()).toContain("Search by meaning would look past the exact words, but it is unavailable right now. Try other words, or switch a filter off.");
  });

  it("6 · nothing, no filters", () => {
    show(result(makeResult({ jobs: [], counts: { jobsPassingFilters: 199, jobsRetrieved: 0, cards: 0, jobsNoSalary: null } })));
    expect(screen.getByRole("heading", { level: 2 }).textContent).toBe("No ad has these words.");
    expect(text()).toContain("Check the spelling, or say it another way.");
  });

  it.each([
    ["not_configured", "No embedding provider is set up on this deployment.", false],
    ["timeout", "The embedding provider took longer than 2 seconds to answer.", true],
    ["rate_limited", "The embedding provider’s rate limit was reached.", true],
    ["provider_error", "The embedding provider answered with an error.", true],
    ["bad_embedding", "The embedding provider sent an answer that could not be used.", true],
    ["internal", "Something failed on our side before the search by meaning could run.", true],
  ] as const)("7 · degraded, %s", (detail, why, retry) => {
    show(result(asDegraded(makeResult(), detail)));
    const n = document.querySelector(".notice")!;
    expect(n.getAttribute("role")).toBe("status");
    expect(n.querySelector("strong")!.textContent).toBe("Search by meaning is unavailable.");
    expect(n.textContent).toContain("These results come from word matching only, so jobs that say it in other words are missing.");
    expect(n.querySelector(".why")!.textContent).toBe(why);
    expect(within(n as HTMLElement).queryByRole("link", { name: "Try again" }) !== null).toBe(retry);
    expect(document.querySelector(".note")!.textContent).toContain("unavailable for this search");
  });

  it.each<[string, Refusal, string, boolean]>([
    ["ip", { ok: false, reason: "rate_limited", action: "search", scope: "ip", retryAt: new Date("2026-12-13T13:00:00Z") }, "This address has run more than 120 searches this hour. Search by meaning is back at 13:00 UTC.", false],
    ["global", { ok: false, reason: "rate_limited", action: "search", scope: "global", retryAt: new Date("2026-12-14T00:00:00Z") }, "The site has reached today’s limit of 20,000 searches by meaning. It is back at 00:00 UTC.", false],
    ["unavailable", { ok: false, reason: "unavailable", cause: "database" }, "The counter behind the search limit could not be reached, so search by meaning is off for now.", true],
  ])("8 · paused, %s", (_name, refusal, why, retry) => {
    show(result(makeResult({ mode: { requested: "text", used: "text", degraded: null } }), refusal));
    const n = document.querySelector(".notice")!;
    expect(n.querySelector("strong")!.textContent).toBe("Search by meaning is paused.");
    expect(n.querySelector(".why")!.textContent).toBe(why);
    expect(within(n as HTMLElement).queryByRole("link", { name: "Try again" }) !== null).toBe(retry);
    expect(document.querySelector(".searchnote")!.textContent).toContain("words only · search by meaning paused");
  });

  it("10 to 13 · machine lines under the notice, in order", () => {
    const r = asDegraded(
      makeResult({
        terms: { ...makeResult().terms, retried: { firstPassHits: 0, firstPassJobs: 0, jobsPassingFilters: 2 } },
        counts: { jobsPassingFilters: 2, jobsRetrieved: 3, cards: 1, jobsNoSalary: null },
        filtersDropped: ['workplace: "moon"'],
      }),
      "not_configured",
    );
    show(result(r));
    const lines = [...document.querySelectorAll(".teach")].map((p) => p.textContent);
    expect(lines).toEqual([
      "“engineer” is too common to search by default: it is in over 10% of all passages. Your filters pass only 2 jobs and the other words found none of them, so this word was searched too.",
      "3 ads matched, shown as 1 results: the same ad posted in several places is one result.",
      "Ignored: workplace “moon”. It is not a filter this site knows.",
    ]);
    // The notice comes before them.
    expect(document.querySelector(".notice")!.compareDocumentPosition(document.querySelector(".teach")!) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it("a job that passed a location filter through a secondary location says so on its facts line (PR 5n, #68)", () => {
    // Shaped like a real ad: primary location one country, the filter's country only a secondary location.
    const card = makeCard({ location: "Poland", countries: ["DE", "IE", "PL", "PT"], regions: [] });
    show(result(makeResult({ jobs: [card], filters: withFilters({ countries: ["DE"] }) })), parseAddress({ q: "x", f: "c:DE" }));
    const li = screen.getByRole("listitem", { name: /^1st:/ });
    expect(li.querySelector(".facts")!.textContent).toContain("Poland · also Germany");
  });

  it("12 · copies: n locations, one View ad and Apply per copy", async () => {
    const user = userEvent.setup();
    const id = "00000000-0000-4000-8000-0000000000aa";
    const copies = ["Lisbon", "Berlin", "Remote - Spain"].map((location, i) => ({
      jobId: `${id.slice(0, -1)}${i}`,
      location,
      jobUrl: `https://jobs.example.com/c/${i}`,
      applyUrl: `https://jobs.example.com/c/${i}/application`,
      publishedAt: "2026-12-12T09:00:00.000Z",
    }));
    show(result(makeResult({ jobs: [makeCard({ copies })], counts: { jobsPassingFilters: 199, jobsRetrieved: 3, cards: 1, jobsNoSalary: null } })));
    const li = screen.getByRole("listitem", { name: /^1st:/ });
    expect(li.querySelector(".facts")!.textContent).toContain("3 locations");
    const toggle = within(li).getByRole("button", { name: "The same ad in 3 locations" });
    await user.click(toggle);
    expect(within(li).getAllByRole("link", { name: /^View ad:/ })).toHaveLength(3);
    expect(within(li).getAllByRole("link", { name: /^Apply:/ })).toHaveLength(3);
  });

  it("job links open in a new tab, without an opener or referrer, and say so (CEO, PR 7b)", async () => {
    const user = userEvent.setup();
    const id = "00000000-0000-4000-8000-0000000000aa";
    const copies = ["Lisbon", "Berlin"].map((location, i) => ({
      jobId: `${id.slice(0, -1)}${i}`,
      location,
      jobUrl: `https://jobs.example.com/c/${i}`,
      applyUrl: `https://jobs.example.com/c/${i}/application`,
      publishedAt: "2026-12-12T09:00:00.000Z",
    }));
    show(result(makeResult({ jobs: [makeCard(), makeCard({ copies })], counts: { jobsPassingFilters: 199, jobsRetrieved: 4, cards: 2, jobsNoSalary: null } })));
    for (const t of screen.getAllByRole("button", { name: /^The same ad in/ })) await user.click(t);
    const links = screen.getAllByRole("link", { name: /^(View ad|Apply):/ });
    // One card's pair and two copies' pairs: the copies are covered too.
    expect(links).toHaveLength(6);
    for (const a of links) {
      expect(a.getAttribute("target")).toBe("_blank");
      expect(a.getAttribute("rel")?.split(" ")).toEqual(expect.arrayContaining(["noopener", "noreferrer"]));
      expect(a.getAttribute("aria-label")).toMatch(/ \(opens in a new tab\)$/);
    }
  });

  it.each([
    ["empty", "Type a few words to search for. Filters narrow the jobs down; your words rank them."],
    ["too_long", "That search is longer than 2,000 characters. Shorten it and search again."],
    ["rejected", "This search could not be run as written. Change it and search again."],
  ] as const)("14 · invalid (%s): the box's alert, no list", (reason, words) => {
    show({ kind: "invalid", reason }, parseAddress({ q: reason === "empty" ? "" : "x", f: "wp:remote" }));
    expect(screen.getByRole("alert").textContent).toBe(words);
    const box = screen.getByRole("textbox", { name: "Describe the job you want" });
    expect(box.getAttribute("aria-invalid")).toBe("true");
    expect(document.activeElement).toBe(box);
    expect(document.querySelector("ol.results")).toBeNull();
  });

  it("15 · unavailable: the words and Try again to the same address", () => {
    const address = parseAddress({ q: "backend", f: "wp:remote" });
    show({ kind: "unavailable" }, address);
    const alert = screen.getByRole("alert");
    expect(alert.querySelector("h2")!.textContent).toBe("Search is unavailable right now.");
    expect(alert.textContent).toContain("The search service did not answer. Nothing is wrong with your search: it is kept in the address bar, so you can try again in a minute.");
    expect(within(alert).getByRole("link", { name: "Try again" }).getAttribute("href")).toBe("/search?q=backend&f=wp:remote");
  });
});

describe("untrusted text renders as text", () => {
  const SCRIPT = "<script>alert(1)</script>";
  const IMG = "<img src=x onerror=alert(1)>";

  it("in a filter value, chunk text, section, title, company, location, pay and the query", async () => {
    const user = userEvent.setup();
    const card = makeCard({
      title: `${SCRIPT} Engineer`,
      company: { slug: "x", name: IMG },
      location: SCRIPT,
      salary: { published: IMG, minEur: null, maxEur: null },
      bestChunk: { ...makeCard().bestChunk, section: IMG, text: `Python ${SCRIPT} ${IMG}` },
      matchedChunks: [{ ...makeCard().bestChunk, section: SCRIPT, text: `${IMG} python`, score: 0.03 }],
    });
    const address = parseAddress({ q: `${SCRIPT} ${IMG}`, f: `wp:${SCRIPT};co:${IMG}` });
    const r = makeResult({
      query: address.q,
      jobs: [card],
      filters: withFilters({ companies: [IMG] }),
      filtersDropped: [`workplace: ${JSON.stringify(SCRIPT)}`],
    });
    show(result(r), address);
    await user.click(screen.getAllByRole("button", { name: "How this search ran" })[0]!);
    await user.click(document.querySelector<HTMLButtonElement>(".note-sum")!);
    expect(document.querySelectorAll("script, img, [onerror]")).toHaveLength(0);
    const t = text();
    expect(t).toContain(`${SCRIPT} Engineer`);
    expect(t).toContain(IMG);
    expect(t).toContain(`Ignored: workplace “${SCRIPT}”.`);
    expect(t).toContain(`From the ad, under “${IMG}”`);
    expect((screen.getByRole("textbox") as HTMLTextAreaElement).value).toBe(`${SCRIPT} ${IMG}`);
    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe(`Search results for ${SCRIPT} ${IMG}`);
    // The filters as the panel shows them: JSON in a <pre>, as text.
    expect(document.querySelector("#hood pre")!.textContent).toContain(IMG);
    // The chips the address asked for, with the unknown value as a label.
    expect(screen.getByRole("button", { name: `Company: ${IMG}` })).toBeTruthy();
  });

  it.each(["javascript:alert(1)", "http://jobs.example.com/x", "data:text/html,hi"])("%s in jobUrl, applyUrl and copy links renders no link", async (bad) => {
    const user = userEvent.setup();
    const copies = [0, 1].map((i) => ({ jobId: `00000000-0000-4000-8000-00000000010${i}`, location: `Place ${i}`, jobUrl: bad, applyUrl: bad, publishedAt: null }));
    show(
      result(
        makeResult({
          jobs: [makeCard({ jobUrl: bad, applyUrl: bad }), makeCard({ copies })],
          counts: { jobsPassingFilters: 199, jobsRetrieved: 3, cards: 2, jobsNoSalary: null },
        }),
      ),
    );
    for (const b of screen.getAllByRole("button", { name: /The same ad in/ })) await user.click(b);
    expect(screen.queryAllByRole("link", { name: /^(View ad|Apply)/ })).toHaveLength(0);
    expect([...document.querySelectorAll("a")].map((a) => a.getAttribute("href")).filter((h) => h === bad)).toEqual([]);
  });
});

describe("keys", () => {
  const three = () => makeResult({ jobs: [makeCard({ title: "One" }), makeCard({ title: "Two" }), makeCard({ title: "Three" })], counts: { jobsPassingFilters: 199, jobsRetrieved: 3, cards: 3, jobsNoSalary: null } });

  it("/ focuses the search box from anywhere but a field", async () => {
    const user = userEvent.setup();
    show(result(three()));
    const box = screen.getByRole("textbox");
    (document.activeElement as HTMLElement | null)?.blur();
    await user.keyboard("/");
    expect(document.activeElement).toBe(box);
    // Typed inside the box, "/" is just a character.
    await user.keyboard("/");
    expect((box as HTMLTextAreaElement).value.endsWith("/")).toBe(true);
  });

  it("j and k move between results, e opens the note, only on a focused result", async () => {
    const user = userEvent.setup();
    show(result(three()));
    const cards = screen.getAllByRole("listitem");
    // Nothing happens with no result focused.
    (document.activeElement as HTMLElement | null)?.blur();
    await user.keyboard("je");
    expect(document.activeElement).toBe(document.body);
    expect(cards.every((c) => !c.hasAttribute("data-open"))).toBe(true);

    cards[0]!.focus();
    await user.keyboard("j");
    expect(document.activeElement).toBe(cards[1]);
    expect(cards[1]!.hasAttribute("data-selected")).toBe(true);
    await user.keyboard("j");
    await user.keyboard("j");
    expect(document.activeElement).toBe(cards[2]);
    await user.keyboard("k");
    expect(document.activeElement).toBe(cards[1]);
    await user.keyboard("e");
    expect(cards[1]!.hasAttribute("data-open")).toBe(true);
    expect(cards[1]!.querySelector(".note-sum")!.getAttribute("aria-expanded")).toBe("true");
    await user.keyboard("e");
    expect(cards[1]!.hasAttribute("data-open")).toBe(false);
  });

  it("j typed in the search box types j", async () => {
    const user = userEvent.setup();
    show(result(three()));
    const box = screen.getByRole("textbox") as HTMLTextAreaElement;
    await user.click(box);
    await user.keyboard("j");
    expect(box.value.endsWith("j")).toBe(true);
    expect(document.activeElement).toBe(box);
  });

  it("Tab follows handoff section 7's order", async () => {
    const user = userEvent.setup();
    const address = parseAddress({ q: "backend", f: "reg:EU;pay:100000" });
    const r = asDegraded(makeResult({ filters: withFilters({ regions: ["EU"], salaryMinEur: 100_000 }) }), "timeout");
    show(result(r), address);
    const names: string[] = [];
    for (let i = 0; i < 16; i++) {
      await user.tab();
      const el = document.activeElement as HTMLElement;
      names.push(el.tagName === "TEXTAREA" ? "the search box" : (el.getAttribute("aria-label") ?? el.textContent?.trim() ?? el.tagName));
    }
    expect(names).toEqual([
      "the search box",
      "Search",
      "Region: EU",
      "Salary: €100k+",
      "Filter",
      "Clear",
      "Include no-salary jobs",
      "How this search ran",
      "Try again",
      // From 1180 px this margin button is the one shown and the one above is hidden by CSS.
      "How this search ran",
      // PR 7f: the sort, right above the list it orders.
      "Most relevant",
      "Newest",
      "1st: Senior Backend Engineer, Ledger, Quarrylane",
      "View ad: Senior Backend Engineer, Ledger (opens in a new tab)",
      "Apply: Senior Backend Engineer, Ledger (opens in a new tab)",
      expect.stringMatching(/^words #1Why 1stAll 2 matched passages$/),
    ]);
  });
});

describe("chip → address (plan: one component test)", () => {
  it("switching a chip off replaces the address with the filter gone, and keeps the chip, struck", async () => {
    const user = userEvent.setup();
    const address = parseAddress({ q: "backend engineer", f: "wp:remote;reg:EU;pay:100000;fn:engineering" });
    show(result(makeResult({ filters: { ...withFilters({}), ...address.filters } as SearchResult["filters"] })), address);
    const chip = screen.getByRole("button", { name: "Region: EU" });
    expect(chip.getAttribute("aria-pressed")).toBe("true");
    await user.click(chip);
    expect(router.replace).toHaveBeenCalledWith("/search?q=backend+engineer&f=wp:remote;pay:100000;fn:engineering", { scroll: false });
    expect(router.push).not.toHaveBeenCalled();
  });

  it("a new query pushes a history entry with the filters that are on", async () => {
    const user = userEvent.setup();
    const address = parseAddress({ q: "backend", f: "reg:EU" });
    show(result(makeResult({ filters: withFilters({ regions: ["EU"] }) })), address);
    const box = screen.getByRole("textbox");
    await user.clear(box);
    await user.type(box, "data   engineer{Enter}");
    expect(router.push).toHaveBeenCalledWith("/search?q=data+engineer&f=reg:EU");
  });

  it("an empty query is refused in the browser and never sent", async () => {
    const user = userEvent.setup();
    show(result(makeResult()));
    const box = screen.getByRole("textbox");
    await user.clear(box);
    await user.type(box, "   {Enter}");
    expect(router.push).not.toHaveBeenCalled();
    expect(screen.getByRole("alert").textContent).toBe("Type a few words to search for. Filters narrow the jobs down; your words rank them.");
    expect(document.activeElement).toBe(box);
  });

  it("without JavaScript the box is still a GET form carrying the filters", () => {
    show(result(makeResult({ filters: withFilters({ regions: ["EU"] }) })), parseAddress({ q: "x", f: "reg:EU" }));
    const form = screen.getByRole("search") as HTMLFormElement;
    expect(form.getAttribute("action")).toBe("/search");
    expect(form.getAttribute("method")).toBe("get");
    expect((form.querySelector('input[name="f"]') as HTMLInputElement).value).toBe("reg:EU");
  });
});

describe("the facts passage is never quoted as the ad (handoff 0, item 8)", () => {
  const base = makeCard();
  const facts = { id: 99, section: FACTS_SECTION, heading: FACTS_SECTION, text: `${factsText({ title: base.title, company: base.company.name, location: base.location })} Python.`, vectorRank: 1, textRank: 2 };
  const ad = base.matchedChunks![1]!;
  const card = (others: NonNullable<JobCardT["matchedChunks"]>) =>
    makeCard({ bestChunk: facts, matchedChunks: [{ ...facts, score: 0.0325 }, ...others], vectorRank: 1, textRank: 1, score: 0.0325 });

  it("best is the facts: the quote is the next ad passage, signed with its section; the note labels the facts in sans", async () => {
    const user = userEvent.setup();
    show(result(makeResult({ jobs: [card([ad])] })));
    const li = screen.getByRole("listitem");
    expect(li.querySelector(".quote p")!.textContent).toBe(ad.text);
    expect(li.querySelector("cite")!.textContent).toBe("From the ad, under “The job”");
    expect(li.querySelector(".facts-only")).toBeNull();
    expect(li.querySelector(".note")!.textContent).toContain("job facts, written by this site · 2 of 9 matched");
    await user.click(li.querySelector<HTMLButtonElement>(".note-sum")!);
    const first = li.querySelector(".passage")!;
    expect(first.querySelector("header")!.textContent).toContain("job facts, written by this site");
    expect(first.querySelector("p")!.className).toBe("facts-text");
    expect([...first.querySelectorAll("p mark")].map((m) => m.textContent)).toContain("Python");
    expect(li.querySelectorAll(".passage")[1]!.querySelector("p")!.className).toBe("");
  });

  it("the facts are the only match: no blockquote, the muted sans line instead", () => {
    show(result(makeResult({ jobs: [card([])] })));
    const li = screen.getByRole("listitem");
    expect(li.querySelector("blockquote")).toBeNull();
    expect(li.querySelector(".facts-only")!.textContent).toBe("Matched on this job’s facts (title, company, location, pay), not on a passage of the ad.");
  });

  it("an older service with no matchedChunks: the same line", () => {
    show(result(asLegacy(makeResult({ jobs: [card([ad])] }))));
    expect(screen.getByRole("listitem").querySelector(".facts-only")).not.toBeNull();
    expect(screen.getByRole("listitem").querySelector("blockquote")).toBeNull();
  });

  it("an ad's own Facts heading is quoted as the ad", () => {
    const own = { ...ad, section: FACTS_SECTION, text: "Founded by two engineers who wanted fewer meetings." };
    show(result(makeResult({ jobs: [makeCard({ bestChunk: own, matchedChunks: [{ ...own, score: base.score }] })] })));
    expect(screen.getByRole("listitem").querySelector("cite")!.textContent).toBe("From the ad, under “Facts”");
  });
});

describe("the search box", () => {
  it("Enter that confirms an input method's composition does not search", () => {
    show(result(makeResult()));
    const box = screen.getByRole("textbox");
    fireEvent.change(box, { target: { value: "ni" } });
    fireEvent.keyDown(box, { key: "Enter", isComposing: true });
    fireEvent.keyDown(box, { key: "Enter", keyCode: 229 });
    expect(router.push).not.toHaveBeenCalled();
    fireEvent.keyDown(box, { key: "Enter" });
    expect(router.push).toHaveBeenCalledWith("/search?q=ni");
  });

  it("holds the same limit as the search, and the message says it", () => {
    show(result(makeResult()));
    expect(screen.getByRole("textbox").getAttribute("maxlength")).toBe(String(MAX_QUERY_CHARS));
    expect(BOX_MAX_CHARS).toBe(MAX_QUERY_CHARS);
    expect(INVALID_WORDS.too_long).toContain(`${MAX_QUERY_CHARS.toLocaleString("en")} characters`);
  });
});

describe("sort: Most relevant | Newest (PRD 008; PR 7f)", () => {
  // Relevance order a, b, c; posted c (newest), a, then b with no date.
  const a = makeCard({ jobId: "00000000-0000-4000-8000-00000000000a", title: "Backend A", publishedAt: "2026-04-15T09:00:00.000Z" });
  const b = makeCard({ jobId: "00000000-0000-4000-8000-00000000000b", title: "Backend B", publishedAt: null });
  const c = makeCard({ jobId: "00000000-0000-4000-8000-00000000000c", title: "Backend C", publishedAt: "2026-12-10T09:00:00.000Z" });
  const three = () => result(makeResult({ jobs: [a, b, c], counts: { jobsPassingFilters: 199, jobsRetrieved: 3, cards: 3, jobsNoSalary: null } }));
  const titles = () => screen.getAllByRole("heading", { level: 2 }).map((h) => h.textContent);
  const sortGroup = () => screen.getByRole("group", { name: "Sort results" });

  it("shows the control with Most relevant current, and switching replaces the address with sort=newest", async () => {
    const user = userEvent.setup();
    show(three(), parseAddress({ q: "backend" }));
    const relevant = within(sortGroup()).getByRole("link", { name: "Most relevant" });
    const newest = within(sortGroup()).getByRole("link", { name: "Newest" });
    expect(relevant.getAttribute("aria-current")).toBe("true");
    expect(newest.getAttribute("aria-current")).toBeNull();
    // A plain link too, so it works without JavaScript.
    expect(newest.getAttribute("href")).toBe("/search?q=backend&sort=newest");
    await user.click(newest);
    expect(router.replace).toHaveBeenCalledWith("/search?q=backend&sort=newest", { scroll: false });
    expect(router.push).not.toHaveBeenCalled();
  });

  it("under Newest shows the same cards, newest first and undated last, positions following, notes keeping the relevance rank", () => {
    show(three(), parseAddress({ q: "backend", sort: "newest" }));
    expect(within(sortGroup()).getByRole("link", { name: "Newest" }).getAttribute("aria-current")).toBe("true");
    expect(titles()).toEqual(["Backend C", "Backend A", "Backend B"]);
    const list = screen.getByRole("list", { name: "Results, newest first" });
    const first = within(list).getAllByRole("listitem")[0]!;
    expect(first.getAttribute("aria-label")).toBe("1st: Backend C, Quarrylane");
    expect(first.querySelector(".pos")!.textContent).toBe("1");
    // The note explains the relevance score, so it keeps the rank that score earned.
    expect(first.querySelector(".sum")!.textContent).toMatch(/→ 3rd$/);
    expect(first.querySelector(".note")!.getAttribute("aria-label")).toBe("Why this ranked 3rd by relevance");
  });

  it("the panel explains the rank-down of old ads under Most relevant only: Newest is in date order (PR 5q)", async () => {
    const user = userEvent.setup();
    const hood = async (sort?: string) => {
      const view = show(three(), parseAddress({ q: "backend", ...(sort ? { sort } : {}) }));
      await user.click(screen.getAllByRole("button", { name: "How this search ran" })[0]!);
      const text = document.getElementById("hood")!.textContent;
      view.unmount();
      return text;
    };
    expect(await hood()).toContain("was posted more than 180 days ago");
    expect(await hood("newest")).not.toContain("180 days ago");
  });

  it("keeps sort=newest through a chip change and a new query", async () => {
    const user = userEvent.setup();
    const address = parseAddress({ q: "backend", f: "reg:EU", sort: "newest" });
    show(result(makeResult({ filters: withFilters({ regions: ["EU"] }) })), address);
    await user.click(screen.getByRole("button", { name: "Region: EU" }));
    expect(router.replace).toHaveBeenCalledWith("/search?q=backend&sort=newest", { scroll: false });
    const box = screen.getByRole("textbox");
    await user.clear(box);
    await user.type(box, "data engineer{Enter}");
    expect(router.push).toHaveBeenCalledWith("/search?q=data+engineer&f=reg:EU&sort=newest");
    expect((screen.getByRole("search").querySelector('input[name="sort"]') as HTMLInputElement).value).toBe("newest");
  });

  it("the error state's Try again keeps the sort", () => {
    const address = parseAddress({ q: "backend", sort: "newest" });
    render(<SearchScreen address={address} run={{ kind: "unavailable" }} href={searchHref(address.q, address.filters, { sort: address.sort })} now={NOW} />);
    expect(screen.getByRole("link", { name: "Try again" }).getAttribute("href")).toBe("/search?q=backend&sort=newest");
  });

  it("is hidden on the empty state", () => {
    show(result(makeResult({ jobs: [], counts: { jobsPassingFilters: 199, jobsRetrieved: 0, cards: 0, jobsNoSalary: null } })));
    expect(screen.queryByRole("group", { name: "Sort results" })).toBeNull();
  });

  it("cards say when they were posted: a date up to 90 days, the age muted after, nothing without a date", () => {
    show(three());
    const [cardA, cardB, cardC] = screen.getAllByRole("listitem");
    expect(cardC!.querySelector("time")!.textContent).toBe("Posted 10 Dec");
    expect(cardC!.querySelector("time")!.classList.contains("old")).toBe(false);
    expect(cardA!.querySelector("time")!.textContent).toBe("Posted 8 months ago");
    expect(cardA!.querySelector("time")!.classList.contains("old")).toBe(true);
    expect(cardB!.querySelector("time")).toBeNull();
  });
});

describe("the crawl date in the header (PRD 008, flow 5; PR 7f)", () => {
  const at = (checkedAt: string | null) =>
    render(<SearchScreen address={parseAddress({ q: "backend" })} run={result(makeResult())} href="/search?q=backend" now={NOW} checkedAt={checkedAt} />);

  it("says today only on the crawl's UTC day", () => {
    at("2026-12-13T06:10:00.000Z");
    expect(document.querySelector(".checked")!.textContent).toBe("Open jobs, checked today, 06:10 UTC");
  });

  it("a stale crawl shows its own date", () => {
    at("2026-12-09T22:45:00.000Z");
    expect(document.querySelector(".checked")!.textContent).toBe("Open jobs, checked 9 Dec, 22:45 UTC");
  });

  it("shows no date when the crawl time is unknown", () => {
    at(null);
    expect(document.querySelector(".checked")).toBeNull();
  });
});
