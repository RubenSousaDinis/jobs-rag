// @vitest-environment jsdom
// The results page with the sentence read into filters (PR 9c; design 10 handoff 3.3 to 3.6, 6.2
// and section 4): the square on the model's chips and their names, the lines under the chips, every
// notice of 6.2 on the page, the panel's model part, the address rule after a change by hand, and
// the model's strings staying text.

import { cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Refusal } from "@/lib/limits/refusal";
import type { SearchResult } from "@/lib/rag/search-schema";
import { parseAddress, searchHref, type Address } from "@/lib/ui/address";
import { searchFiltersFor, type ReadRun } from "@/lib/ui/server/read-sentence";
import type { SearchRun } from "@/lib/ui/server/run-search";
import { asDegraded, testParse, type ParseState } from "@/lib/ui/server/test-states";
import { makeResult, NOW, withFilters } from "@/test/search-fixtures";
import { SearchScreen } from "./search-screen";

const router = { push: vi.fn(), replace: vi.fn(), refresh: vi.fn(), back: vi.fn(), forward: vi.fn(), prefetch: vi.fn() };
vi.mock("next/navigation", () => ({ useRouter: () => router }));

beforeEach(() => {
  router.push.mockReset();
  router.replace.mockReset();
});
afterEach(cleanup);

const Q = "backend engineer, Python, remote in the EU, over €100k, with visa sponsorship";
const ADDRESS = parseAddress({ q: Q });
const HREF = "/search?q=backend+engineer%2C+Python%2C+remote+in+the+EU%2C+over+%E2%82%AC100k%2C+with+visa+sponsorship";

function screenFor(reading: ReadRun | null, address: Address = ADDRESS, opts: { refusal?: Refusal | null; result?: SearchResult; byHand?: boolean } = {}) {
  const filters = searchFiltersFor(address, reading);
  const r = opts.result ?? makeResult({ filters: { ...withFilters({}), ...filters } as SearchResult["filters"] });
  const run: SearchRun = { kind: "result", result: r, refusal: opts.refusal ?? null };
  return (
    <SearchScreen
      address={address}
      run={run}
      href={searchHref(address.q, address.filters, { byHand: opts.byHand })}
      now={NOW}
      reading={{ reads: true, run: reading, searchedAs: address.q }}
    />
  );
}
const read = (state: ParseState) => testParse(state, Q, new Date("2026-12-13T14:20:00Z"));
const show = (state: ParseState, opts?: Parameters<typeof screenFor>[2]) => render(screenFor(read(state), ADDRESS, opts));
const notice = () => document.querySelector(".notice");

describe("a sentence read by the model (#parsed)", () => {
  it("the model's chips carry the square and say so in their names; the legend and the “Not filtered” line follow", () => {
    show("model");
    for (const name of ["Workplace: Remote", "Region: EU", "Salary: €100k+", "Function: Engineering"]) {
      const chip = screen.getByRole("button", { name: `${name}, read from your sentence` });
      expect(chip.getAttribute("data-by")).toBe("model");
      expect(chip.getAttribute("aria-pressed")).toBe("true");
    }
    expect(document.querySelector(".legend")!.textContent).toBe("read from your sentence. Wrong? Switch it off, or change it under Filter.");
    expect(document.querySelector(".legend .mk-sq")!.getAttribute("aria-hidden")).toBe("true");
    expect(document.querySelector(".unfiltered")!.textContent).toBe("Not filtered: “visa sponsorship”. This site has no filter for it, so check each ad.");
    expect(notice()).toBeNull();
    expect(document.querySelector(".searchnote")!.textContent).toContain("sentence read by claude-haiku-5-5 in 412 ms");
    // The order of handoff 3.4: chips, legend, "Not filtered", then the count line.
    const order = [".chips", ".legend", ".unfiltered", ".count"].map((s) => document.querySelector(s)!);
    for (let i = 1; i < order.length; i++) expect(order[i - 1]!.compareDocumentPosition(order[i]!) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it("the panel opens with “How your sentence was read”, the model's JSON, and a parse row first (#parsed-explain)", async () => {
    const user = userEvent.setup();
    show("model");
    await user.click(screen.getAllByRole("button", { name: "How this search ran" })[0]!);
    const hood = document.getElementById("hood")!;
    const [col1, col2, col3] = [...hood.children] as HTMLElement[];
    expect(col1!.querySelector("h3")!.textContent).toBe("How your sentence was read");
    expect(col1!.querySelector("p.machine")!.textContent).toBe("claude-haiku-5-5 · $0.00015");
    expect([...col1!.querySelectorAll(".reading dt")].map((d) => d.textContent)).toEqual(["filters", "not filtered", "dropped"]);
    expect([...col1!.querySelectorAll(".reading dd")].map((d) => d.textContent)).toEqual(["Remote, EU, €100k+, Engineering", "“visa sponsorship”", "nothing"]);
    expect(col1!.textContent).toContain("A small model reads the sentence once and returns values from closed lists. Changing a chip afterwards searches again and calls no model.");
    expect(col1!.querySelectorAll("h3")[1]!.textContent).toBe("The word search");
    expect(col2!.querySelector("h3")!.textContent).toBe("What the model read, as JSON");
    expect(JSON.parse(col2!.querySelector("pre")!.textContent!)).toMatchObject({ semanticQuery: "backend engineer Python", keywords: ["Python"], notFilterable: ["visa sponsorship"] });
    expect(col2!.textContent).toContain(
      "The model’s answer after validation: a value outside the closed lists is dropped before the search runs. Shown as plain text, never as HTML.The search ran with exactly these filters.",
    );
    const times = col3!.querySelector(".times")!;
    expect(times.children[0]!.textContent).toBe("parse");
    expect(times.textContent).toContain("claude-haiku-5-5 · $0.00015");
    // The total is parse + the search's total (makeResult's 9.4 ms).
    expect([...times.querySelectorAll(".total")].pop()!.textContent).toBe(`${Math.round(412 + makeResult().timings.total!)} ms`);
    expect(col3!.textContent).toContain("The model reads the sentence first; the search runs with what it returned. Embed, terms and count run side by side");
  });

  it("from the cache (#parsed-cached)", async () => {
    const user = userEvent.setup();
    show("cache");
    await user.click(screen.getAllByRole("button", { name: "How this search ran" })[0]!);
    const hood = document.getElementById("hood")!;
    expect(hood.textContent).toContain("answer from the cache: no model call, no cost");
    expect(hood.textContent).toContain("Read from the cache: this sentence was read before, so no model was called. The model’s answer after validation");
    expect(hood.querySelector(".times")!.textContent).toContain("from the cache");
    expect(document.querySelector(".searchnote")!.textContent).toContain("sentence read from the cache, no model call");
  });

  it("the sentence named no filter: no chips, no legend, the margin says it was read", () => {
    show("empty");
    expect(document.querySelectorAll(".chips .chip:not(.chip-add)")).toHaveLength(0);
    expect(document.querySelector(".legend")).toBeNull();
    expect(document.querySelector(".unfiltered")).toBeNull();
    expect(document.querySelector(".searchnote")!.textContent).toContain("sentence read by claude-haiku-5-5 in 398 ms");
  });
});

describe("the address rule after a reading (design 10 handoff, section 4)", () => {
  it("switching a model chip off replaces the address with f; the chip keeps its square, struck (#parsed-edited)", async () => {
    const user = userEvent.setup();
    const { rerender } = show("model");
    await user.click(screen.getByRole("button", { name: "Region: EU, read from your sentence" }));
    expect(router.replace).toHaveBeenCalledWith(`${HREF}&f=wp:remote;pay:100000;fn:engineering`, { scroll: false });
    expect(router.push).not.toHaveBeenCalled();
    // The server's render of that address: f present, so nothing read.
    const edited = parseAddress({ q: Q, f: "wp:remote;pay:100000;fn:engineering" });
    rerender(screenFor(null, edited, { byHand: true }));
    const eu = screen.getByRole("button", { name: "Region: EU, read from your sentence" });
    expect(eu.getAttribute("aria-pressed")).toBe("false");
    expect(eu.getAttribute("data-by")).toBe("model");
    // Kept from the reading: the legend, the "Not filtered" line; the margin says what changed.
    expect(document.querySelector(".legend")!.textContent).toContain("read from your sentence");
    expect(document.querySelector(".unfiltered")).not.toBeNull();
    expect(document.querySelector(".searchnote")!.textContent).toContain("filters changed by hand, no model call");
    await user.click(screen.getAllByRole("button", { name: "How this search ran" })[0]!);
    const hood = document.getElementById("hood")!;
    expect(hood.textContent).toContain("How your sentence was read");
    expect(hood.textContent).toContain("What the model read, as JSON");
    expect([...hood.querySelectorAll("h3")].map((h) => h.textContent)).toContain("The filters this search ran with");
    expect(hood.textContent).toContain("Changed by hand after the reading.");
    expect(hood.textContent).not.toContain("The search ran with exactly these filters.");
    expect([...hood.querySelectorAll(".times > span:first-child")].map((s) => s.textContent)).not.toContain("parse");
    expect(hood.querySelector(".times")!.textContent).not.toContain("parse");
  });

  it("switching the last chip off writes f= (by hand, no filter on), not a bare address that would read again", async () => {
    const user = userEvent.setup();
    show("model");
    await user.click(screen.getByRole("button", { name: "Clear" }));
    expect(router.replace).toHaveBeenCalledWith(`${HREF}&f=`, { scroll: false });
  });

  it("a value changed in the editor becomes hand-set: ink dot, and the legend names both", async () => {
    const user = userEvent.setup();
    const { rerender } = show("model");
    await user.click(screen.getByRole("button", { name: "Filter" }));
    const floor = screen.getByLabelText("At least €");
    await user.clear(floor);
    await user.type(floor, "120");
    await user.click(screen.getByRole("button", { name: "Set" }));
    expect(router.replace).toHaveBeenCalledWith(`${HREF}&f=wp:remote;reg:EU;pay:120000;fn:engineering`, { scroll: false });
    rerender(screenFor(null, parseAddress({ q: Q, f: "wp:remote;reg:EU;pay:120000;fn:engineering" }), { byHand: true }));
    const pay = screen.getByRole("button", { name: "Salary: €120k+" });
    expect(pay.getAttribute("data-by")).toBe("hand");
    expect(document.querySelector(".legend")!.textContent).toBe("read from your sentence · set by hand");
  });

  it("submitting the box pushes the sentence without f, and the form carries no f without JavaScript", async () => {
    const user = userEvent.setup();
    show("model");
    expect(screen.getByRole("search").querySelector('input[name="f"]')).toBeNull();
    const box = screen.getByRole("textbox");
    await user.clear(box);
    await user.type(box, "data engineer{Enter}");
    expect(router.push).toHaveBeenCalledWith("/search?q=data+engineer");
  });

  it("a reload of an f address: every chip hand-set, no reading lines (the address says what was searched, not who chose it)", () => {
    render(screenFor(null, parseAddress({ q: Q, f: "wp:remote;reg:EU" }), { byHand: true }));
    expect(screen.getByRole("button", { name: "Workplace: Remote" }).getAttribute("data-by")).toBe("hand");
    expect(document.querySelector(".legend")).toBeNull();
    expect(document.querySelector(".unfiltered")).toBeNull();
    expect(document.querySelector(".searchnote")!.textContent).toContain("filters set by hand");
  });
});

describe("6.2's notices on the page", () => {
  const SENTENCE = "Your sentence was not read into filters, so these results use all your words, with no filter on. Set filters with the chips.";
  it.each<[ParseState, string, string, boolean]>([
    ["timeout", "Automatic filters are unavailable.", "The model took longer than 2.5 seconds to read the sentence.", true],
    ["refused", "Automatic filters are unavailable.", "The model declined to read this sentence.", false],
    ["invalid", "Automatic filters are unavailable.", "The model’s answer could not be used.", true],
    ["api_error", "Automatic filters are unavailable.", "The model’s API answered with an error.", true],
    ["paused-ip", "Automatic filters are paused.", "This address has had 30 sentences read this hour. Automatic filters are back at 15:00 UTC.", false],
    ["paused-global", "Automatic filters are paused.", "The site has read today’s 1,500 sentences. Automatic filters are back at 00:00 UTC.", false],
    ["budget-day", "Automatic filters are paused.", "Today’s budget for model calls ($2) is spent. Automatic filters are back at 00:00 UTC.", false],
    ["budget-month", "Automatic filters are paused.", "This month’s budget for model calls ($40) is spent. Automatic filters are back on 1 January.", false],
    ["unavailable", "Automatic filters are unavailable.", "The counter behind the limits could not be reached, so no model was called.", true],
    ["unknown", "Automatic filters are unavailable.", "The sentence could not be read.", true],
  ])("parse-%s", (state, heading, why, retry) => {
    show(state);
    const box = notice()!;
    expect(box.querySelector("strong")!.textContent).toBe(heading);
    expect(box.querySelector(".why")!.textContent).toBe(why);
    expect(box.textContent).toBe(`${heading}${SENTENCE}${why}${retry ? "Try again" : ""}`);
    // "Try again" reads the sentence again: the same address, no f.
    if (retry) expect(within(box as HTMLElement).getByRole("link", { name: "Try again" }).getAttribute("href")).toBe(HREF);
    // Only "+ Filter" in the chips row; no legend; the margin and the panel say it was not read.
    expect(document.querySelectorAll(".chips .chip:not(.chip-add)")).toHaveLength(0);
    expect(document.querySelector(".legend")).toBeNull();
    expect(document.querySelector(".searchnote")!.textContent).toContain("sentence not read: no filters");
  });

  it("not read, the panel: the reason, and the filters block with “No filter is on.”", async () => {
    const user = userEvent.setup();
    show("timeout");
    await user.click(screen.getAllByRole("button", { name: "How this search ran" })[0]!);
    const hood = document.getElementById("hood")!;
    expect(hood.textContent).toContain("not read: The model took longer than 2.5 seconds to read the sentence.");
    expect(hood.textContent).toContain("The search ran on all your words, with no filter on.");
    expect(hood.textContent).toContain("The filters this search ran with");
    expect(hood.textContent).toContain("No filter is on. Shown as plain text, never as HTML.");
    expect(hood.textContent).not.toContain("What the model read, as JSON");
    expect(hood.querySelector(".times")!.textContent).toContain("no answer in 2.5 seconds: stopped");
    expect(hood.textContent).not.toContain("The model reads the sentence first");
  });

  it("both at once (#parse-both): one box, two parts, automatic filters first", () => {
    const refusal: Refusal = { ok: false, reason: "rate_limited", action: "search", scope: "ip", retryAt: new Date("2026-12-13T15:00:00Z") };
    show("paused-ip", { refusal });
    expect(document.querySelectorAll(".notice")).toHaveLength(1);
    const box = notice()!;
    expect(box.querySelector("strong")!.textContent).toBe("Two parts of this search are paused.");
    expect(box.textContent).toContain(
      "Your sentence was not read into filters, and the jobs were found by word matching only. Set filters with the chips; jobs that say it in other words are missing.",
    );
    expect([...box.querySelectorAll(".parts li")].map((li) => li.textContent)).toEqual([
      "Automatic filters: paused.This address has had 30 sentences read this hour. Automatic filters are back at 15:00 UTC.",
      "Search by meaning: paused.This address has run more than 120 searches this hour. Search by meaning is back at 15:00 UTC.",
    ]);
    expect(within(box as HTMLElement).queryByRole("link", { name: "Try again" })).toBeNull();
  });

  it("a reading that worked and search by meaning unavailable: PR 7's notice alone", () => {
    show("model", { result: asDegraded(makeResult(), "timeout") });
    expect(notice()!.querySelector("strong")!.textContent).toBe("Search by meaning is unavailable.");
  });
});

describe("what the model wrote stays text (design 10, section 1)", () => {
  it("<script>, <img onerror> and <b> in notFilterable, dropped, semanticQuery and keywords make 0 elements (#parsed-stress)", async () => {
    const user = userEvent.setup();
    show("stress");
    await user.click(screen.getAllByRole("button", { name: "How this search ran" })[0]!);
    expect(document.querySelectorAll("script")).toHaveLength(0);
    expect(document.querySelectorAll("img")).toHaveLength(0);
    expect([...document.querySelectorAll("b")].filter((b) => b.textContent === "bold")).toHaveLength(0);
    expect(document.querySelectorAll("[onerror]")).toHaveLength(0);
    // And the strings are there, as text: in the line under the chips, the panel's rows and the JSON.
    expect(document.querySelector(".unfiltered")!.textContent).toContain("“<script>alert(1)</script>");
    expect(document.querySelector(".unfiltered")!.textContent).toContain("and 17 more");
    const hood = document.getElementById("hood")!;
    expect(hood.querySelector(".reading")!.textContent).toContain('<img src=x onerror="alert(2)">');
    expect(hood.querySelector(".reading")!.textContent).toContain("wizardry <script>alert(1)</script>");
    expect(hood.querySelector("pre")!.textContent).toContain("backend engineer <script>alert(1)</script>");
    // Never a link: no anchor carries any of it.
    expect([...document.querySelectorAll("a")].some((a) => a.textContent!.includes("alert") || (a.getAttribute("href") ?? "").includes("alert"))).toBe(false);
    expect(document.querySelector(".count-tools ~ .teach.machine")!.textContent).toBe("2 values the model returned were not usable and were dropped. See How this search ran.");
  });
});

describe("no model client: PR 7's page exactly", () => {
  it("no square, no legend, no reading lines, no notice, and the form keeps f", () => {
    const address = parseAddress({ q: "backend", f: "reg:EU" });
    render(<SearchScreen address={address} run={{ kind: "result", result: makeResult({ filters: withFilters({ regions: ["EU"] }) }), refusal: null }} href={searchHref(address.q, address.filters)} now={NOW} />);
    expect(screen.getByRole("button", { name: "Region: EU" }).hasAttribute("data-by")).toBe(false);
    expect(document.querySelector(".legend, .unfiltered, .notice")).toBeNull();
    expect((screen.getByRole("search").querySelector('input[name="f"]') as HTMLInputElement).value).toBe("reg:EU");
    expect(document.querySelector(".searchnote")!.textContent).toContain("filters set by hand");
  });
});
