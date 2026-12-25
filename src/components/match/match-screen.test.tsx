// @vitest-environment jsdom
// The match page in the browser, fed the route's own test-state lines through a stubbed fetch. PR 10d.
//
// What it proves, by CTO decision:
//   5. the CV reaches no storage, cookie, history entry, router call, log line or address, and goes
//      out once, in the body of the one POST; the page guards a wait or a result from being left;
//   6. the worst state's markup stays text: no element is made from a model or ad string;
//   7. Cancel aborts, keeps the CV, and says the match counted (state 8);
//   2. each ending's counting sentence comes from `counted`.
// And each 6.1 ending reaches the page with its heading, and focus moves as section 8 says.

import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { EMPTY_FILTERS } from "@/lib/ui/address";
import { HOSTILE, matchTestLines, type MatchTestState } from "@/lib/ui/server/match-test-states";
import { MatchScreen, type MatchScreenProps } from "./match-screen";

const router = { push: vi.fn(), replace: vi.fn(), refresh: vi.fn(), back: vi.fn(), forward: vi.fn(), prefetch: vi.fn() };
vi.mock("next/navigation", () => ({ useRouter: () => router, usePathname: () => "/match", useSearchParams: () => new URLSearchParams() }));

// An invented CV, with a marker no page string contains.
const MARKER = "ZQX-CV-MARKER-7731";
const CV = `Ana Exemplo, backend engineer. ${MARKER}. Eight years of Python, Django and PostgreSQL; rebuilt an invoicing ledger.`;
const NOW = new Date("2026-12-13T14:48:00.000Z");

let fetchMock: ReturnType<typeof vi.fn>;

/** A response streaming the lines; `hang` keeps it open after them, until the request is aborted. */
function streamed(lines: unknown[], signal?: AbortSignal, hang = false): Response {
  const enc = new TextEncoder();
  const body = new ReadableStream<Uint8Array>({
    start(c) {
      for (const l of lines) c.enqueue(enc.encode(`${JSON.stringify(l)}\n`));
      if (!hang) c.close();
      signal?.addEventListener("abort", () => c.error(new DOMException("aborted", "AbortError")));
    },
  });
  return new Response(body, { status: 200, headers: { "content-type": "application/x-ndjson; charset=utf-8" } });
}

const linesOf = (state: MatchTestState) => matchTestLines(state, NOW).map((l) => l.line);

function answerWith(state: MatchTestState, hang = false) {
  fetchMock.mockImplementation((_url: string, init: RequestInit) => Promise.resolve(streamed(linesOf(state), init.signal ?? undefined, hang)));
}
function answerSteps(steps: unknown[]) {
  fetchMock.mockImplementation((_url: string, init: RequestInit) => Promise.resolve(streamed(steps, init.signal ?? undefined, true)));
}

const props = (over: Partial<MatchScreenProps> = {}): MatchScreenProps => ({ initialFilters: EMPTY_FILTERS, initialLeft: 2, initialRefusal: null, corpusJobs: 199, testState: null, exampleKind: "fallback", ...over });
const show = (over: Partial<MatchScreenProps> = {}) => render(<MatchScreen {...props(over)} />);
const box = () => screen.getByLabelText("Your CV, as text") as HTMLTextAreaElement;
const paste = (text = CV) => fireEvent.change(box(), { target: { value: text } });
const submit = () => fireEvent.click(screen.getByRole("button", { name: "Match my CV" }));
const h1 = () => screen.getByRole("heading", { level: 1 });
const banner = () => document.getElementById("banner")!;
const main = () => document.querySelector("main")!;
/**
 * Focus moves in an effect after the screen it belongs to is committed. Wait for the focus itself:
 * waiting for the screen's words and then reading `document.activeElement` at once reads between
 * the commit and the effect on a slow machine (the CI flake of PR 10e).
 */
const focusLandsOn = (target: () => Element) => waitFor(() => expect(document.activeElement).toBe(target()));

async function run(state: MatchTestState, over: Partial<MatchScreenProps> = {}) {
  answerWith(state);
  show(over);
  paste();
  submit();
  // Generous: under a loaded machine the stream and React's renders can take over a second.
  await waitFor(() => expect(h1().textContent).not.toBe("Matching your CV"), { timeout: 5_000 });
}

beforeEach(() => {
  fetchMock = vi.fn();
  vi.stubGlobal("fetch", fetchMock);
  for (const f of Object.values(router)) f.mockReset();
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  vi.useRealTimers();
});

describe("the form", () => {
  it("its fixed words, the box with no name, and the count beside the button", () => {
    show();
    expect(h1().textContent).toBe("Match my CV");
    expect(box().getAttribute("name")).toBeNull();
    expect(box().getAttribute("autocomplete")).toBe("off");
    expect(document.getElementById("left")!.textContent).toBe("3 a day per address · 2 left today");
    expect(main().textContent).toContain("What is stored: nothing of the CV. Not its text, not the result.");
  });

  // #180: an empty box disables the button (PRD 002), and the line beside it says why.
  const matchButton = () => screen.getByRole("button", { name: "Match my CV" }) as HTMLButtonElement;
  const why = () => document.getElementById("match-why")!;

  it("1 · an empty CV: the button disabled, the reason beside it, nothing sent", () => {
    show();
    expect(matchButton().disabled).toBe(true);
    expect(why().hidden).toBe(false);
    expect(why().textContent).toBe("Paste or upload your CV to match.");
    expect(matchButton().getAttribute("aria-describedby")?.split(" ")).toContain("match-why");
    submit();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("1 · whitespace only is still empty: the button stays disabled", () => {
    show();
    paste("   \n\t  ");
    expect(matchButton().disabled).toBe(true);
    expect(why().hidden).toBe(false);
  });

  it("typed text enables the button and hides the reason; clearing it disables it again", async () => {
    const user = userEvent.setup();
    show();
    await user.type(box(), "A");
    expect(matchButton().disabled).toBe(false);
    expect(why().hidden).toBe(true);
    expect(matchButton().getAttribute("aria-describedby")?.split(" ")).not.toContain("match-why");
    await user.clear(box());
    expect(matchButton().disabled).toBe(true);
  });

  it("text filled from an uploaded PDF enables the button", async () => {
    const text = "Backend engineer, 7 years.";
    const page = { getTextContent: async () => ({ items: [{ str: text, hasEOL: true }] }) };
    const reader = { getDocument: () => ({ promise: Promise.resolve({ numPages: 1, getPage: async () => page }), destroy: async () => undefined }) };
    show({ loadPdfReader: () => Promise.resolve(reader) });
    expect(matchButton().disabled).toBe(true);
    const input = document.getElementById("cv-file") as HTMLInputElement;
    Object.defineProperty(input, "files", { value: [new File(["%PDF-1.7\n", "synthetic"], "cv.pdf", { type: "application/pdf" })], configurable: true });
    await act(async () => {
      fireEvent.change(input);
    });
    await waitFor(() => expect(box().value).toContain(text));
    expect(matchButton().disabled).toBe(false);
  });

  it("a refusal takes precedence over empty: the button refused (aria-disabled, focusable), not disabled", async () => {
    show({ initialLeft: 0, initialRefusal: { reason: "rate_limited", action: "cv_match", scope: "ip", retryAt: "2026-12-14T00:00:00.000Z" } });
    expect(matchButton().disabled).toBe(false);
    expect(matchButton().getAttribute("aria-disabled")).toBe("true");
    expect(why().hidden).toBe(true);
    submit();
    await focusLandsOn(banner);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("2 · over the limit: said while typing, cleared when short enough, and nothing sent", () => {
    show();
    paste("x".repeat(15_204));
    expect(document.getElementById("cv-error")!.textContent).toBe("15,204 characters: 204 over the limit of 15,000. Shorten it and match again.");
    submit();
    expect(fetchMock).not.toHaveBeenCalled();
    paste("x".repeat(14_000));
    expect(document.getElementById("cv-error")!.hidden).toBe(true);
    expect(document.getElementById("cv-count")!.textContent).toBe("14,000 of 15,000 characters");
  });

  it("the count is announced at 90 % and at the limit, in the one status region", () => {
    show();
    const live = main().querySelector('[role="status"]')!;
    paste("x".repeat(13_500));
    expect(live.textContent).toBe("1,500 characters left");
    paste("x".repeat(15_000));
    expect(live.textContent).toBe("At the limit");
  });

  it("a refusal on arrival (state 3): the button is refused, stays focusable, and points at the notice", async () => {
    show({ initialLeft: 0, initialRefusal: { reason: "rate_limited", action: "cv_match", scope: "ip", retryAt: "2026-12-14T00:00:00.000Z" } });
    expect(banner().textContent).toContain("Today’s matches are used up for this address.");
    const button = screen.getByRole("button", { name: "Match my CV" });
    expect(button.getAttribute("aria-disabled")).toBe("true");
    paste();
    fireEvent.click(button);
    expect(fetchMock).not.toHaveBeenCalled();
    await focusLandsOn(banner);
    expect(document.getElementById("left")!.textContent).toBe("3 a day per address · none left today. Back at 00:00 UTC.");
  });

  it("7 · not configured on arrival: the notice, no Try again, the button usable", () => {
    show({ initialLeft: null, initialRefusal: { reason: "unavailable", cause: "config" } });
    expect(banner().textContent).toContain("This deployment is not set up to run matches, so none can start.");
    expect(within(banner()).queryByRole("button")).toBeNull();
    expect(screen.getByRole("button", { name: "Match my CV" }).getAttribute("aria-disabled")).toBeNull();
  });
});

describe("privacy (decision 5)", () => {
  it("the CV goes out once, in the body of one POST, and nowhere else", async () => {
    const setItem = vi.spyOn(Storage.prototype, "setItem");
    const push = vi.spyOn(window.history, "pushState");
    const replace = vi.spyOn(window.history, "replaceState");
    const idbOpen = vi.fn();
    vi.stubGlobal("indexedDB", { open: idbOpen });
    const cachesOpen = vi.fn();
    vi.stubGlobal("caches", { open: cachesOpen });
    const cookie = vi.fn();
    Object.defineProperty(document, "cookie", { configurable: true, get: () => "", set: cookie });
    const logs = (["log", "info", "warn", "error", "debug"] as const).map((k) => vi.spyOn(console, k));

    await run("result");
    // then a second screen: back to the form, which still holds the CV, and a cancel
    fireEvent.click(screen.getAllByRole("button", { name: "Change the CV or the filters" })[0]!);
    expect(box().value).toBe(CV);

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe("/api/match");
    expect(init.method).toBe("POST");
    expect(JSON.parse(init.body as string)).toEqual({ cv: CV, place: { from: "cv" } });
    expect(init.cache).toBe("no-store");
    const anywhere = (calls: unknown[][]) => JSON.stringify(calls).includes(MARKER);
    expect(anywhere(setItem.mock.calls)).toBe(false);
    expect(setItem).not.toHaveBeenCalled();
    expect(push).not.toHaveBeenCalled();
    expect(replace).not.toHaveBeenCalled();
    expect(idbOpen).not.toHaveBeenCalled();
    expect(cachesOpen).not.toHaveBeenCalled();
    expect(cookie).not.toHaveBeenCalled();
    for (const f of Object.values(router)) expect(f).not.toHaveBeenCalled();
    for (const l of logs) expect(anywhere(l.mock.calls)).toBe(false);
    expect(window.location.href).not.toContain(MARKER);
    // The CV is in the box and nowhere else in the page. (React mirrors a controlled textarea's value
    // into its text content, so the box's own markup holds it, in memory, like its value.)
    const copy = document.documentElement.cloneNode(true) as HTMLElement;
    copy.querySelectorAll("textarea").forEach((t) => t.remove());
    expect(copy.outerHTML).not.toContain(MARKER);
  });

  it("the filters, when on, go in the body too, and never in the address", async () => {
    answerWith("result");
    show({ initialFilters: { ...EMPTY_FILTERS, countries: ["PT"] } });
    paste();
    submit();
    await waitFor(() => expect(h1().textContent).toBe("4 of 8 jobs fit your CV"));
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe("/api/match");
    expect(JSON.parse(init.body as string)).toMatchObject({ cv: CV, filters: { countries: ["PT"], regions: [] } });
    expect(Object.keys(JSON.parse(init.body as string))).toEqual(["cv", "place", "filters"]);
    expect(screen.getByText(/^Matched inside: Country Portugal$/)).toBeTruthy();
  });

  it("a test state is forwarded in the address, never the CV", async () => {
    await run("result", { testState: "match-result" });
    expect(fetchMock.mock.calls[0]![0]).toBe("/api/match?state=match-result");
  });

  it("leaving is guarded during the wait and on a result, not on the form", async () => {
    const leave = () => {
      const e = new Event("beforeunload", { cancelable: true });
      window.dispatchEvent(e);
      return e.defaultPrevented;
    };
    answerSteps(linesOf("result").slice(0, 2));
    show();
    expect(leave()).toBe(false);
    paste();
    submit();
    await waitFor(() => expect(h1().textContent).toBe("Matching your CV"));
    expect(leave()).toBe(true);
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(leave()).toBe(false);
    cleanup();
    await run("result");
    expect(leave()).toBe(true);
  });
});

describe("untrusted text (decision 6): the worst state", () => {
  it("no element is made from a model or ad string, and the markup reads as text", async () => {
    await run("worst");
    const root = main();
    expect(root.querySelectorAll("script, img, iframe, object, embed, [onerror], [onload], [srcdoc]")).toHaveLength(0);
    // `<b>bold</b>` parsed as markup would be a <b> whose whole text is "bold".
    expect([...root.querySelectorAll("b, strong")].filter((b) => b.textContent === "bold")).toHaveLength(0);
    // Open every citation, so passages are in the DOM too.
    for (const b of screen.getAllByRole("button", { name: /^Open all/ })) fireEvent.click(b);
    expect(root.querySelectorAll("script, img, [onerror]")).toHaveLength(0);
    for (const h of HOSTILE) expect(root.textContent).toContain(h);
    // A URL inside a model or ad string is not a link.
    expect(root.querySelectorAll('a[href*="evil.example"]')).toHaveLength(0);
    // The only links out are the ads', in a new tab, without an opener.
    for (const a of root.querySelectorAll<HTMLAnchorElement>('a[target="_blank"]')) expect(a.rel).toContain("noopener");
  });

  it("the slot table's odd values: states 18, 19, 20, 28, 29 and 32 on the page", async () => {
    await run("worst");
    const text = main().textContent!;
    expect(text).toContain("Nothing in this section is tied to the ad.The model cited no passage for this job. Read these lines as its opinion, and check the ad yourself.");
    expect(text).toContain("Every citation here points at this job’s facts (title, company, location, pay), which this site wrote, not at a passage of the ad.");
    expect(text).toContain("The model gave a verdict and no reasons for this job.");
    expect(text).toContain("This section could not be split into reasons and gaps.");
    expect(text).toContain("citations dropped: the section has no verdict line");
    expect(text).toMatch(/another job’s ad: /);
    expect(text).toContain("dropped from the answer: 2 citations that matched nothing this site sent · 1 section for a job not sent, or sent once and answered twice");
    expect(text).toContain("declined to answer.");
    expect(text).toContain("another model");
    expect(text).toContain("Removed before your CV was sent: 3 e-mail addresses and 12 links.");
    expect(text).toContain("at most $0.4151, paid by this site · booked at the worst case");
  });
});

describe("the wait", () => {
  it("steps move on as lines arrive; focus on the heading", async () => {
    answerSteps(linesOf("result").slice(0, 3));
    show();
    paste();
    submit();
    await waitFor(() => expect(screen.getAllByText(/^done · 1\.1 s$/)).toHaveLength(1));
    expect(h1().textContent).toBe("Matching your CV");
    await focusLandsOn(h1);
    expect(main().getAttribute("aria-busy")).toBe("true");
    expect(screen.getByText("Searching 199 jobs")).toBeTruthy();
    const step2 = screen.getByText("Searching 199 jobs").closest("li")!;
    expect(step2.getAttribute("aria-current")).toBe("step");
    expect(main().textContent).toContain(`${CV.length} characters, held in this tab only.`);
  });

  it("23 · over 20 s: “Taking longer than usual.”, said once", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(NOW);
    answerSteps(linesOf("slow").slice(0, 5));
    show();
    const live = main().querySelector('[role="status"]')!;
    const said: string[] = [];
    new MutationObserver(() => said.push(live.textContent ?? "")).observe(live, { childList: true, characterData: true, subtree: true });
    paste();
    submit();
    // Steps 1 and 2 done, step 3 running: then the clock jumps past 20 s.
    await waitFor(() => expect(main().querySelector('[role="status"]')!.textContent).toBe("Step 3 of 3: Writing the reasons."));
    expect(main().textContent).toContain("Usually 8 to 20 seconds in all, and 90 at the very most.");
    vi.setSystemTime(new Date(NOW.getTime() + 21_000));
    await waitFor(() => expect(main().textContent).toContain("Taking longer than usual. Writing the reasons gives up 60 seconds after it started"), { timeout: 3_000 });
    // The announcement is the effect's own update, one render after the note.
    await waitFor(() => expect(live.textContent).toBe("Taking longer than usual."));
    // Once: the next ticks don't say it again.
    await new Promise((r) => setTimeout(r, 1_100));
    expect(said.filter((t) => t === "Taking longer than usual.")).toHaveLength(1);
  });

  it("8 · Cancel: aborts, back to the form with the CV, and no count the page can't know (#43)", async () => {
    // Step 1 started and done, step 2 started.
    answerSteps(linesOf("result").slice(0, 3));
    show();
    paste();
    submit();
    await waitFor(() => expect(screen.getByText(/^running · \d+ s$/)).toBeTruthy());
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    const signal = (fetchMock.mock.calls[0]![1] as RequestInit).signal!;
    expect(signal.aborted).toBe(true);
    expect(box().value).toBe(CV);
    expect(banner().getAttribute("role")).toBe("status");
    expect(banner().textContent).toBe("Match cancelled.Your CV is still in the box. The cancelled match usually still counts as one of today’s 3: it goes on without you, and only some failures on our side give it back.");
    expect(document.getElementById("left")!.textContent).toBe("3 a day per address");
    await focusLandsOn(banner);
  });

  it("8 · Cancel before any step: the count is unknown, and the page says nothing it can't know", async () => {
    answerSteps([]);
    show();
    paste();
    submit();
    await waitFor(() => expect(h1().textContent).toBe("Matching your CV"));
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(banner().querySelector(".why")).toBeNull();
    expect(document.getElementById("left")!.textContent).toBe("3 a day per address");
  });
});

describe("CTO review round 1: lines the page must not trust, and a window it can't know", () => {
  it("valid JSON of the wrong shape is state 30, not a render: the schema check is what stops it", async () => {
    // Without matchLineSchema this outcome would reach the result screen and fail on `jobs`.
    const wrong = { type: "outcome", outcome: { status: "matched" }, counted: true };
    answerSteps([...linesOf("result").slice(0, 2), wrong]);
    show();
    paste();
    submit();
    await waitFor(() => expect(banner().querySelector("strong")!.textContent).toBe("Something went wrong on our side."), { timeout: 5_000 });
    expect(banner().textContent).toContain("This site cannot tell from here whether the attempt counted as one of today’s 3.");
    expect(h1().textContent).toBe("Match my CV");
    expect(box().value).toBe(CV);
  });

  it("an outcome that counted with no `limit`: the window becomes unknown, not “2 left”", async () => {
    const lines = linesOf("search-down").map((l) => {
      if (l.type !== "outcome") return l;
      const copy = { ...l, counted: true };
      delete copy.limit;
      return copy;
    });
    expect(lines.at(-1)).not.toHaveProperty("limit");
    answerSteps(lines);
    show({ initialLeft: 2 });
    expect(document.getElementById("left")!.textContent).toBe("3 a day per address · 2 left today");
    paste();
    submit();
    await waitFor(() => expect(banner().querySelector("strong")!.textContent).toBe("The match could not run: search is unavailable."), { timeout: 5_000 });
    // Handoff 6.1: "count unknown: `3 a day per address`", and no "{n} left today" in the reason line.
    expect(document.getElementById("left")!.textContent).toBe("3 a day per address");
    expect(main().textContent).not.toContain("left today");
    expect(banner().textContent).toContain("search: unavailable · 3 searches, each that failed retried once");
  });
});

describe("each ending reaches the page with its heading (6.1)", () => {
  it.each<[MatchTestState, string, string]>([
    ["limit-ip", "Today’s matches are used up for this address.", "Each address gets 3 matches a day"],
    ["limit-site", "Today’s matches are used up for everyone.", "and this did not use one of yours."],
    ["budget-day", "Matching is paused until tomorrow.", "This did not use one of your matches."],
    ["budget-month", "Matching is paused until 1 January.", "$40 a month · back on 2027-01-01 at 00:00 UTC"],
    ["budget-race", "Matching is paused until tomorrow.", "This did not use one of your matches."],
    ["counter", "Matching is unavailable right now.", "limits unreachable · no model was called"],
    ["config", "Matching is unavailable right now.", "This deployment is not set up to run matches"],
    ["call-cap", "Matching is unavailable right now.", "That is a fault in this site, not in your CV."],
    ["profile-refused", "Your CV could not be read this time.", "The same text is likely to be declined again."],
    ["profile-timeout", "Your CV could not be read this time.", "claude-haiku-5-5 · no answer after 15 s · the request was stopped · 2 left today"],
    ["profile-error", "Your CV could not be read this time.", "claude-haiku-5-5 · API error, status 529 · 2 left today"],
    ["profile-error", "Your CV could not be read this time.", "This did not use one of your matches."],
    ["profile-invalid", "Your CV could not be read this time.", "answer not usable: not the expected fields"],
    ["search-down", "The match could not run: search is unavailable.", "This did not use one of your matches."],
    ["search-invalid", "The match could not run: search is unavailable.", "If filters are on, switch them off before you match again."],
    ["no-jobs", "No open job matched your CV.", "0 jobs found by 3 searches · hybrid · 1 left today"],
    ["no-jobs-words", "No open job matched your CV.", "Search by meaning was unavailable, so the jobs were looked for by word matching only."],
    ["internal", "Something went wrong on our side.", "This attempt counted as one of today’s 3."],
    ["internal-early", "Something went wrong on our side.", "This did not use one of your matches."],
    ["garbled", "Something went wrong on our side.", "This site cannot tell from here whether the attempt counted as one of today’s 3."],
  ])("%s: a notice over the form, the CV kept, focus on the notice", async (state, heading, part) => {
    await run(state);
    expect(h1().textContent).toBe("Match my CV");
    expect(banner().querySelector("strong")!.textContent).toBe(heading);
    expect(banner().textContent).toContain(part);
    expect(box().value).toBe(CV);
    await focusLandsOn(banner);
  });

  it("cv-empty and cv-too-long from the server: the error under the box, focus in the box", async () => {
    await run("cv-too-long");
    expect(document.getElementById("cv-error")!.textContent).toBe("15,204 characters: 204 over the limit of 15,000. Shorten it and match again.");
    await focusLandsOn(box);
  });

  it("a refusal that refuses the button: the button is refused afterwards", async () => {
    await run("limit-ip");
    expect(screen.getByRole("button", { name: "Match my CV" }).getAttribute("aria-disabled")).toBe("true");
    // `limit` came with the refusal: 3 of 3 used.
    expect(document.getElementById("left")!.textContent).toBe("3 a day per address · none left today. Back at 00:00 UTC.");
  });

  it("Try again starts a new match", async () => {
    await run("search-down");
    fireEvent.click(within(banner()).getByRole("button", { name: "Try again" }));
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(2));
  });

  it("no-jobs inside filters: one Switch off button per chip, which switches it off", async () => {
    await run("no-jobs", { initialFilters: { ...EMPTY_FILTERS, countries: ["PT"] } });
    expect(banner().querySelector("strong")!.textContent).toBe("No open job matched your CV inside these filters.");
    const off = within(banner()).getByRole("button", { name: /^Switch off “/ });
    fireEvent.click(off);
    expect(within(banner()).queryByRole("button", { name: /^Switch off/ })).toBeNull();
  });

  it("a non-200 answer, or a stream with no outcome: state 30, the count unknown", async () => {
    fetchMock.mockResolvedValue(new Response(JSON.stringify({ error: "unsupported_media_type" }), { status: 415 }));
    show();
    paste();
    submit();
    await waitFor(() => expect(banner().querySelector("strong")!.textContent).toBe("Something went wrong on our side."));
    expect(banner().textContent).toContain("This site cannot tell from here whether");
  });
});

describe("the result", () => {
  it("3.10 · heading, lead, the “not saved” notice with the window from `limit`, the index and the closing block", async () => {
    await run("result");
    expect(h1().textContent).toBe("4 of 8 jobs fit your CV");
    await focusLandsOn(h1);
    const text = main().textContent!;
    expect(text).toContain("A model read the 8 open jobs closest to your CV.");
    expect(text).toContain("This result is not saved.It lives in this tab: reload or leave the page and it is gone.");
    expect(text).toContain("1 of 3 left today");
    expect(text).toContain("removed before sending: 1 e-mail address · 1 phone number · 2 links");
    expect(screen.getByRole("navigation", { name: "The 8 jobs of this result" })).toBeTruthy();
    expect(text).toContain("Reasons written by claude-opus-5-5 in 2.4 seconds.");
    expect(text).toContain("2 model calls · $0.0943, paid by this site");
    expect(screen.getByRole("heading", { name: "Read by the model, not a fit" })).toBeTruthy();
    expect(screen.getByRole("heading", { name: "No answer for this job" })).toBeTruthy();
    expect(text).toContain("Sent to the model, but its answer has no section for it.");
    expect(text).toContain("the model wrote nothing about this job");
  });

  it("3.12 · a number opens its passage; Open all; j/k move between jobs; e opens a job's citations", async () => {
    await run("result");
    const first = screen.getAllByRole("listitem").find((li) => li.classList.contains("fit"))!;
    const row = within(first).getAllByRole("button", { name: /^Citation 1/ })[0]!;
    const panel = document.getElementById(row.getAttribute("aria-controls")!)!;
    expect(panel.hidden).toBe(true);
    fireEvent.click(row);
    expect(row.getAttribute("aria-expanded")).toBe("true");
    expect(panel.hidden).toBe(false);
    expect(panel.querySelector("cite")!.textContent).toBe("From the ad, under “You’ll need”");
    first.focus();
    fireEvent.keyDown(first, { key: "e" });
    expect(within(first).getByRole("button", { name: /^Close all/ })).toBeTruthy();
    fireEvent.keyDown(first, { key: "j" });
    expect(document.activeElement).not.toBe(first);
    expect((document.activeElement as HTMLElement).classList.contains("fit")).toBe(true);
  });

  it("ads open in a new tab without an opener (decision 10)", async () => {
    await run("result");
    const links = screen.getAllByRole("link", { name: /^(View ad|Apply):/ });
    expect(links.length).toBeGreaterThan(1);
    for (const a of links) {
      expect(a.getAttribute("target")).toBe("_blank");
      expect(a.getAttribute("rel")?.split(" ")).toEqual(expect.arrayContaining(["noopener", "noreferrer"]));
      expect(a.getAttribute("aria-label")).toMatch(/ \(opens in a new tab\)$/);
    }
  });

  it("PR 10m (#124): a fitting job with no gaps shows its reasons and no gaps heading; one with gaps keeps it", async () => {
    await run("result");
    const GAPS = "What the job asks for that your CV does not show";
    const card = (words: string) => screen.getAllByRole("listitem").find((li) => li.classList.contains("fit") && li.textContent!.includes(words))!;
    const noGaps = within(card("Python and PostgreSQL in production for years") as HTMLElement);
    expect(noGaps.getByRole("heading", { name: "Why it fits" })).toBeTruthy();
    expect(noGaps.queryByRole("heading", { name: GAPS })).toBeNull();
    expect(noGaps.queryByRole("heading", { name: "The model also wrote" })).toBeNull();
    const withGaps = within(card("The job is hybrid in Lisbon; the CV says Porto.") as HTMLElement);
    expect(withGaps.getByRole("heading", { name: GAPS })).toBeTruthy();
  });

  it("16 · one job", async () => {
    await run("one");
    expect(h1().textContent).toBe("The one job found fits your CV");
    expect(screen.queryByRole("navigation", { name: /jobs of this result/ })).toBeNull();
  });

  it("17 · no job fits", async () => {
    await run("none-fit");
    expect(h1().textContent).toBe("None of the 3 jobs fits your CV");
    expect(screen.getByRole("heading", { name: "What the model wrote about each" })).toBeTruthy();
  });

  it("14 · words only", async () => {
    await run("words-only");
    expect(main().textContent).toContain("Search by meaning was unavailable for this match.The jobs below were found by word matching");
  });

  it("27 · cut off: heading, notice, the line in the last section, and the rows not reached", async () => {
    await run("cut");
    expect(h1().textContent).toBe("3 jobs fit your CV; 3 of the 8 were not reached");
    const text = main().textContent!;
    expect(text).toContain("The answer was cut off.The model reached its output limit before it finished. It did not get to the last 3 jobs");
    expect(text).toContain("The answer was cut off in this section");
    expect(text).toContain("the answer was cut off before the model reached this job");
  });

  it("22 · a fallback model answered; 31 · nothing removed, said in full", async () => {
    await run("fallback");
    const text = main().textContent!;
    expect(text).toContain("Reasons written by claude-opus-5 after claude-opus-5-5 declined to answer. 3.6 seconds in all.");
    expect(text).toContain("Nothing was removed before your CV was sent: no e-mail address, phone number or link was found in it.");
  });

  it("Copy the result as text: the clipboard gets the result, and the page says so", async () => {
    const writeText = vi.fn(() => Promise.resolve());
    Object.defineProperty(navigator, "clipboard", { configurable: true, value: { writeText } });
    await run("result");
    await act(async () => {
      fireEvent.click(screen.getAllByRole("button", { name: "Copy the result as text" })[0]!);
    });
    expect(writeText).toHaveBeenCalledTimes(1);
    const copied = (writeText.mock.calls[0] as unknown as [string])[0];
    expect(copied.startsWith("4 of 8 jobs fit your CV\n")).toBe(true);
    expect(copied).not.toContain(MARKER);
    expect(main().querySelector('[role="status"]')!.textContent).toBe("Copied.");
  });
});

describe("PRD 005: CV / Job pairs and the cited sentence", () => {
  const firstCard = () => screen.getAllByRole("listitem").find((li) => li.classList.contains("fit"))!;
  /** Opens a line's first source row and returns its passage. */
  const openFirst = (item: Element) => {
    const row = within(item as HTMLElement).getAllByRole("button", { name: /^Citation \d/ })[0]!;
    fireEvent.click(row);
    const panel = document.getElementById(row.getAttribute("aria-controls")!)!;
    expect(panel.hidden).toBe(false);
    return panel;
  };
  const items = () => Array.from(firstCard().querySelectorAll(".item"));

  it("a labelled reason is a CV / Job pair, the number after the Job line; an unlabelled one stays a paragraph", async () => {
    await run("pairs");
    const [pair, , paragraph] = items();
    const dl = pair!.querySelector("dl.pair")!;
    expect(Array.from(dl.querySelectorAll("dt")).map((d) => d.textContent)).toEqual(["CV", "Job"]);
    const [cv, job] = Array.from(dl.querySelectorAll("dd"));
    expect(cv!.textContent).toBe("Seven years of backend work in Python and Django, on PostgreSQL.");
    expect(cv!.querySelector(".cn")).toBeNull();
    expect(job!.textContent).toBe("Six or more years of backend engineering in Python, with Django and PostgreSQL in production.citation 1");
    expect(paragraph!.querySelector("dl")).toBeNull();
    expect(paragraph!.querySelector(".claim > p")!.textContent).toBe("You want remote work in the EU, and the job is fully remote inside the EUcitation 3citation 4.");
  });

  it("sentences: the opened passage marks the cited part, and the caption says so to a screen reader", async () => {
    await run("pairs");
    const panel = openFirst(items()[0]!);
    expect(Array.from(panel.querySelectorAll("mark")).map((m) => m.textContent)).toEqual(["Six or more years of backend engineering, mostly in Python", "Real production experience of Django and PostgreSQL"]);
    // The rest of the passage stays, unmarked: the context is part of the proof.
    expect(panel.querySelector("p")!.textContent).toContain("You have owned a money-moving system end to end");
    expect(within(panel).getByText("From the ad, under “You’ll need”. The model cited the marked part.")).toBeTruthy();
    // The source row is a disclosure for its passage: the caption is inside the controlled region.
    expect(screen.getAllByRole("button", { name: /^Citation 1/ })[0]!.getAttribute("aria-controls")).toBe(panel.id);
  });

  it("whole: the passage unmarked, and no caption about a marked part", async () => {
    await run("pairs");
    const panel = openFirst(items()[1]!);
    expect(panel.querySelector("mark")).toBeNull();
    expect(panel.querySelector("p")!.textContent).toBe("You will rebuild our ledger as double-entry postings, so that every balance can be explained from its entries.");
    expect(panel.querySelector("cite")!.textContent).toBe("From the ad, under “The job”");
  });

  it("unlocated: the cited sentence alone, unmarked, never a guess", async () => {
    await run("pairs");
    const panel = openFirst(items()[3]!);
    expect(panel.querySelector("mark")).toBeNull();
    expect(panel.querySelector("p")!.textContent).toBe("You have owned a money-moving system, end to end.");
    expect(panel.querySelector("cite")!.textContent).toBe("From the ad, under “You’ll need”");
    expect(main().textContent).not.toContain("<mark>");
  });
});

describe("the jobs without reasons (3.15)", () => {
  it.each<[MatchTestState, string]>([
    ["failed-refused", "but the model declined to answer."],
    ["failed-timeout", "but the model did not answer within 60 seconds."],
    ["failed-error", "but the model’s API answered with an error."],
    ["failed-invalid", "but the model’s answer could not be used."],
    ["failed-counter", "because this site’s budget could not be checked."],
  ])("%s: the notice, Match again with what it costs, and the list", async (state, part) => {
    await run(state);
    expect(h1().textContent).toBe("8 jobs close to your CV, without reasons");
    expect(banner().querySelector("strong")!.textContent).toBe("Couldn’t write the reasons this time.");
    expect(banner().textContent).toContain(part);
    expect(banner().textContent).toContain("Nothing was retried, and this attempt counted as one of today’s 3.");
    expect(screen.getByRole("button", { name: "Match again" })).toBeTruthy();
    expect(document.getElementById("again")!.textContent).toBe("Uses 1 of your 1 left today. Your CV is still held in this tab.");
    expect(main().textContent).toContain("No reasons were written.");
  });

  it("25 · the budget ran out between the calls: no Match again, the sentence in its place", async () => {
    await run("failed-budget");
    expect(banner().textContent).toContain("Matching is paused until tomorrow, so a new match cannot start now. Search still works, with filters set by hand.");
    expect(screen.queryByRole("button", { name: "Match again" })).toBeNull();
  });

  it("a job with no excerpts (its only matched passage was the facts sentence): the facts line, not an empty quote", async () => {
    // Zero excerpts is a real result (retrieve.ts adPassages: 0 to PASSAGES_PER_JOB). PR 10f.
    const lines = linesOf("failed-timeout") as { type: string; outcome?: { jobs?: { excerpts: unknown[] }[] } }[];
    const jobs = lines.find((l) => l.type === "outcome")!.outcome!.jobs!;
    expect(jobs[1]!.excerpts.length).toBeGreaterThan(0);
    jobs[1]!.excerpts = [];
    answerSteps(lines);
    show();
    paste();
    submit();
    await waitFor(() => expect(h1().textContent).toBe("8 jobs close to your CV, without reasons"), { timeout: 5_000 });
    const cards = screen.getAllByRole("listitem").filter((li) => li.hasAttribute("data-result"));
    expect(cards[1]!.querySelector("blockquote")).toBeNull();
    expect(cards[1]!.textContent).toContain("Matched on this job’s facts (title, company, location, pay), not on a passage of the ad.");
    expect(cards[0]!.querySelector("blockquote")).not.toBeNull();
  });

  it("Match again runs a new match with the same CV", async () => {
    await run("failed-timeout");
    answerWith("result");
    fireEvent.click(screen.getByRole("button", { name: "Match again" }));
    await waitFor(() => expect(h1().textContent).toBe("4 of 8 jobs fit your CV"));
    expect(JSON.parse((fetchMock.mock.calls[1]![1] as RequestInit).body as string)).toEqual({ cv: CV, place: { from: "cv" } });
  });
});

describe("user typing, end to end", () => {
  it("a typed CV, Enter in no field submits nothing by itself; the button does", async () => {
    const user = userEvent.setup();
    answerWith("one");
    show();
    await user.type(box(), "An invented CV.");
    expect(fetchMock).not.toHaveBeenCalled();
    await user.click(screen.getByRole("button", { name: "Match my CV" }));
    await waitFor(() => expect(h1().textContent).toBe("The one job found fits your CV"));
  });
});

describe("the example match (PR 10j, PRD 006)", () => {
  const exampleLinks = (root: HTMLElement) => within(root).queryAllByRole("link").filter((a) => a.getAttribute("href") === "/match/example");

  it("under the form, one link to /match/example, worded for the example it opens", () => {
    show();
    expect(exampleLinks(main()).map((a) => a.textContent)).toEqual(["See an example: a synthetic backend engineer’s CV, matched on invented jobs "]);
    cleanup();
    show({ exampleKind: "today" });
    expect(exampleLinks(main()).map((a) => a.textContent)).toEqual(["See an example: a synthetic backend engineer’s CV, matched today "]);
  });

  it.each<MatchTestState>(["limit-ip", "limit-site", "budget-day", "budget-month"])("%s: the used-up refusal links to the example", async (state) => {
    await run(state);
    expect(exampleLinks(banner()).map((a) => a.textContent)).toEqual(["See an example match instead "]);
  });

  it.each<MatchTestState>(["config", "counter", "search-down", "no-jobs"])("%s: a notice that is not a used-up refusal has no example link of its own", async (state) => {
    await run(state);
    expect(exampleLinks(banner())).toEqual([]);
  });

  it("a used-up refusal on arrival links to the example too", () => {
    show({ initialLeft: 0, initialRefusal: { reason: "rate_limited", action: "cv_match", scope: "ip", retryAt: "2026-12-14T00:00:00.000Z" } });
    expect(exampleLinks(banner())).toHaveLength(1);
  });
});

describe("PR 10r (PRD 009): where the visitor can work from", () => {
  const group = () => screen.getByRole("group", { name: "Where you can work from" });
  const radio = (name: string) => within(group()).getByRole("radio", { name }) as HTMLInputElement;
  const country = () => within(group()).getByRole("combobox", { name: "Country" }) as HTMLInputElement;
  const sent = (call = 0) => JSON.parse((fetchMock.mock.calls[call]![1] as RequestInit).body as string) as { place?: unknown };
  const placeText = () => document.querySelector(".place-used")?.textContent ?? null;
  const settled = () => waitFor(() => expect(h1().textContent).not.toBe("Matching your CV"), { timeout: 5_000 });
  const LEFT = "3 a day per address · 2 left today";
  const left = () => document.getElementById("left")!.textContent;

  it("starts on the CV, and sends that", async () => {
    answerWith("place-cv");
    show();
    expect(radio("Read it from my CV").checked).toBe(true);
    paste();
    submit();
    await settled();
    expect(sent()).toEqual({ cv: CV, place: { from: "cv" } });
  });

  it("“Anywhere” is sent, and changing the choice sends nothing and leaves the count alone", async () => {
    const user = userEvent.setup();
    answerWith("place-anywhere");
    show();
    paste();
    await user.click(radio("A country"));
    await user.click(radio("Anywhere, I’d relocate"));
    expect(fetchMock).not.toHaveBeenCalled();
    expect(left()).toBe(LEFT);
    submit();
    await settled();
    expect(sent()).toEqual({ cv: CV, place: { from: "anywhere" } });
    expect(placeText()).toContain("Jobs in any country, because you chose “Anywhere, I’d relocate”.");
  });

  it("a country by keyboard alone: type, arrow, Enter picks it and starts nothing", async () => {
    const user = userEvent.setup();
    answerWith("place-choice");
    show();
    paste();
    radio("Read it from my CV").focus();
    await user.keyboard("{ArrowDown}");
    expect(radio("A country").checked).toBe(true);
    await user.tab();
    expect(document.activeElement).toBe(country());
    await user.keyboard("port");
    expect(within(group()).getAllByRole("option").map((o) => o.textContent)).toEqual(["Portugal"]);
    const active = () => document.getElementById(country().getAttribute("aria-activedescendant") ?? "")?.textContent;
    expect(active()).toBe("Portugal");
    await user.keyboard("{Enter}");
    expect(country().value).toBe("Portugal");
    expect(country().getAttribute("aria-expanded")).toBe("false");
    expect(fetchMock).not.toHaveBeenCalled();
    expect(left()).toBe(LEFT);
    submit();
    await settled();
    expect(sent()).toEqual({ cv: CV, place: { from: "country", country: "PT" } });
    expect(placeText()).toContain("Portugal is the country you picked.");
  });

  it("finds a country by accent, by a later word and by the names people use", async () => {
    const user = userEvent.setup();
    show();
    await user.click(radio("A country"));
    const options = () => within(group()).queryAllByRole("option").map((o) => o.textContent);
    expect(options().length).toBe(0);
    await user.click(country());
    expect(options().length).toBeGreaterThan(200);
    for (const [typed, first] of [["cote", "Côte d’Ivoire"], ["kingdom", "United Kingdom"], ["UK", "United Kingdom"], ["usa", "United States"]] as const) {
      await user.clear(country());
      await user.type(country(), typed);
      expect(options()[0], typed).toBe(first);
    }
    await user.clear(country());
    await user.type(country(), "zzz");
    expect(options()).toEqual([]);
    expect(group().textContent).toContain("No country has that name.");
  });

  it("Escape closes the list; a name typed whole counts as picked, half a name doesn't", async () => {
    const user = userEvent.setup();
    answerWith("place-choice");
    show();
    paste();
    await user.click(radio("A country"));
    await user.type(country(), "Po");
    await user.keyboard("{Escape}");
    expect(country().getAttribute("aria-expanded")).toBe("false");
    submit();
    await focusLandsOn(country);
    expect(fetchMock).not.toHaveBeenCalled();
    expect(country().getAttribute("aria-invalid")).toBe("true");
    expect(group().textContent).toContain("Pick a country from the list, or choose another option.");
    await user.type(country(), "land");
    expect(country().getAttribute("aria-invalid")).toBeNull();
    submit();
    await settled();
    expect(sent()).toEqual({ cv: CV, place: { from: "country", country: "PL" } });
  });

  it("a picked country whose name is then edited is no longer picked", async () => {
    const user = userEvent.setup();
    show();
    paste();
    await user.click(radio("A country"));
    await user.type(country(), "Portugal{Enter}");
    await user.type(country(), "{Backspace}{Backspace}{Escape}");
    submit();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("country and region filters win: said by the control while they are on, and in the line", async () => {
    show();
    expect(group().textContent).not.toContain("wins over");
    cleanup();
    show({ initialFilters: { ...EMPTY_FILTERS, seniority: ["senior"] } });
    expect(group().textContent).not.toContain("wins over");
    cleanup();
    await run("place-filters", { initialFilters: { ...EMPTY_FILTERS, countries: ["PT"], regions: ["EU"] } });
    expect(placeText()).toContain("Jobs that passed the country and region filters set by hand: Portugal, the European Union. Those filters win over “Where you can work from”.");
    cleanup();
    show({ initialFilters: { ...EMPTY_FILTERS, regions: ["EU"] } });
    expect(group().textContent).toContain("A country or region filter is on, below. It wins over this choice.");
    const note = [...group().querySelectorAll("p")].find((p) => p.textContent!.includes("wins over"))!;
    expect(group().getAttribute("aria-describedby")).toBe(note.id);
  });

  it("the CV's country: the line says so, and says ads without a place are in only when confirmed", async () => {
    await run("place-cv");
    expect(placeText()).toContain("Portugal was read from your CV.");
    expect(placeText()).toContain("Remote jobs whose ads give no country this site can read are included too.");
    expect(screen.getByText("The ad’s location doesn’t say which countries.")).toBeTruthy();
    cleanup();
    await run("place-unconfirmed");
    expect(placeText()).toContain("Portugal was read from your CV.");
    expect(main().textContent).not.toMatch(/no country this site|doesn’t say which countries/);
  });

  it("changing the place from a result goes back to the control and starts no match", async () => {
    await run("place-cv");
    fireEvent.click(screen.getByRole("button", { name: "Change where you can work from" }));
    await focusLandsOn(() => radio("Read it from my CV"));
    expect(box().value).toBe(CV);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("no country in the CV: the line says so, and “Pick a country” opens the field, starting no match", async () => {
    await run("place-no-country");
    expect(placeText()).toContain("Your CV doesn’t say clearly where you live, so these jobs can be anywhere. Pick a country to narrow them.");
    fireEvent.click(screen.getByRole("button", { name: "Pick a country" }));
    await focusLandsOn(country);
    expect(radio("A country").checked).toBe(true);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("no jobs, not counted: says so; “Look anywhere instead” sets the control and starts no match", async () => {
    await run("place-no-jobs");
    expect(banner().textContent).toContain("No open job close to your CV lists Portugal or a wider area that includes it.");
    expect(banner().textContent).toContain("but this did not use one of your matches.");
    fireEvent.click(within(banner()).getByRole("button", { name: "Look anywhere instead" }));
    await focusLandsOn(() => radio("Anywhere, I’d relocate"));
    expect(radio("Anywhere, I’d relocate").checked).toBe(true);
    expect(main().querySelector('[role="status"]')!.textContent).toContain("Nothing is sent until you press Match my CV.");
    expect(fetchMock).toHaveBeenCalledTimes(1);
    submit();
    await settled();
    expect(sent(1).place).toEqual({ from: "anywhere" });
  });

  it("no jobs, counted: never says it was free", async () => {
    await run("place-no-jobs-counted");
    expect(banner().textContent).toContain("so this attempt counted as one of today’s 3.");
    expect(main().textContent).not.toContain("did not use one of your matches");
    fireEvent.click(within(banner()).getByRole("button", { name: "Pick a country" }));
    await focusLandsOn(country);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("no jobs inside a country filter: the filter is what to switch off, as “Anywhere” would change nothing", async () => {
    await run("place-no-jobs-filters", { initialFilters: { ...EMPTY_FILTERS, countries: ["PT"] } });
    expect(within(banner()).getByRole("button", { name: "Switch off “Portugal”" })).toBeTruthy();
    expect(within(banner()).queryByRole("button", { name: "Look anywhere instead" })).toBeNull();
  });

  it("a failed search that counted says it counted", async () => {
    await run("search-down-counted");
    expect(banner().textContent).toContain("so this attempt counted as one of today’s 3.");
    expect(main().textContent).not.toContain("did not use one of your matches");
  });

  it("a long list: the visitor's country first, the rest behind a button, and the main location's city", async () => {
    await run("place-cv");
    const card = document.getElementById("job-ql-ledger")!;
    expect(card.querySelector(".facts")!.textContent).toBe("QuarrylanePortugal · Lithuania · Austria and 24 more Remote");
    expect(card.textContent).toContain("Main location in the ad: Vilnius, Lithuania.");
    const more = within(card).getByRole("button", { name: "Show all 27 places" });
    expect(card.textContent).not.toContain("Sweden");
    fireEvent.click(more);
    expect(more.getAttribute("aria-expanded")).toBe("true");
    expect(card.textContent).toContain("Sweden");
    fireEvent.click(more);
    expect(card.textContent).not.toContain("Sweden");
  });

  it("jobs that don't fit, and jobs without reasons, say where they are too", async () => {
    await run("place-cv");
    expect(document.getElementById("job-nw-mobile")!.textContent).toContain("Remote - EMEA");
    cleanup();
    await run("place-failed");
    expect(placeText()).toContain("Portugal was read from your CV.");
    expect(document.querySelector(".results .card")!.textContent).toContain("Portugal · Lithuania · Austria and 24 more");
  });

  it("nothing says a job is open to the visitor", async () => {
    for (const s of ["place-cv", "place-choice", "place-few", "place-no-jobs", "place-no-country"] as const) {
      await run(s);
      expect(main().textContent, s).not.toMatch(/open to (?:you|people)|takes people/i);
      cleanup();
    }
  });

  it("an outcome without a place renders as before: no line, the ad's location alone", async () => {
    await run("result");
    expect(placeText()).toBeNull();
    expect(document.getElementById("job-ql-ledger")!.querySelector(".facts")!.textContent).toContain("Remote - European Union");
    expect(document.getElementById("job-nw-mobile")!.textContent).not.toContain("London");
  });

  it("the copied text says which place was used", async () => {
    const writeText = vi.fn(() => Promise.resolve());
    Object.defineProperty(navigator, "clipboard", { configurable: true, value: { writeText } });
    await run("place-cv");
    fireEvent.click(screen.getAllByRole("button", { name: "Copy the result as text" })[0]!);
    await waitFor(() => expect(writeText).toHaveBeenCalled());
    expect((writeText.mock.calls[0] as unknown as [string])[0]).toContain("Portugal was read from your CV.");
  });

  describe("CTO review, round 1", () => {
    const pickBy = async (typed: string, start = "A country") => {
      const user = userEvent.setup();
      answerWith("place-choice");
      show();
      paste();
      await user.click(radio(start));
      await user.click(country());
      await user.keyboard(typed);
      fireEvent.click(screen.getByRole("button", { name: "Match my CV" }));
      await settled();
      return (sent().place as { country?: string }).country;
    };
    it.each([
      ["typed in full, Enter", "Portugal{Enter}", "PT"],
      ["typed in full, Tab", "United Kingdom{Tab}", "GB"],
      ["typed in full, nothing pressed", "Ireland", "IE"],
      ["typed in full, a longer name after it", "Niger{ArrowDown}{Tab}", "NG"],
      ["typed in full, the shorter name kept", "Niger{Enter}", "NE"],
      ["part of a name, Enter", "portu{Enter}", "PT"],
      ["part of a name, an arrow, Enter", "po{ArrowDown}{Enter}", "PT"],
      ["an alias, Enter", "uk{Enter}", "GB"],
      ["an alias, Tab", "USA{Tab}", "US"],
      ["the whole list, arrows only", "{ArrowDown}{ArrowDown}{Enter}", "AX"],
      ["picked, reopened, one further", "Portugal{Enter}{ArrowDown}{ArrowDown}{Enter}", "PR"],
    ])("1 · %s: %s sends %s", async (_name, typed, code) => {
      expect(await pickBy(typed)).toBe(code);
    });

    it("2 · Enter anywhere in the control sends nothing, so an offer pressed twice is not a second match", async () => {
      const user = userEvent.setup();
      show();
      paste();
      for (const name of ["Read it from my CV", "A country", "Anywhere, I’d relocate"]) {
        await user.click(radio(name));
        await user.keyboard("{Enter}");
      }
      expect(fetchMock).not.toHaveBeenCalled();
      cleanup();
      for (const [state, offer] of [["place-cv", "Change where you can work from"], ["place-no-country", "Pick a country"], ["place-no-jobs", "Look anywhere instead"]] as const) {
        fetchMock.mockClear();
        await run(state);
        screen.getByRole("button", { name: offer }).focus();
        await user.keyboard("{Enter}");
        await waitFor(() => expect(group().contains(document.activeElement)).toBe(true));
        await user.keyboard("{Enter}{Enter}");
        expect(fetchMock, state).toHaveBeenCalledTimes(1);
        cleanup();
      }
    });

    it("3 · a press outside keeps the open list, and so the page, still until the click has landed", async () => {
      const user = userEvent.setup();
      show();
      await user.click(radio("A country"));
      await user.click(country());
      const anywhere = radio("Anywhere, I’d relocate").closest("label")!;
      await user.pointer({ keys: "[MouseLeft>]", target: anywhere });
      await act(() => new Promise((r) => setTimeout(r, 50)));
      expect(country().getAttribute("aria-expanded")).toBe("true");
      await user.pointer({ keys: "[/MouseLeft]", target: anywhere });
      expect(radio("Anywhere, I’d relocate").checked).toBe(true);
      // And it does close once a click elsewhere is over.
      await user.click(radio("A country"));
      await user.click(country());
      expect(country().getAttribute("aria-expanded")).toBe("true");
      await user.click(h1());
      await waitFor(() => expect(country().getAttribute("aria-expanded")).toBe("false"));
    });

    it("4 · a country filter wins also over “A country” with none picked: the match runs", async () => {
      const user = userEvent.setup();
      answerWith("place-filters");
      show({ initialFilters: { ...EMPTY_FILTERS, countries: ["PT"] } });
      paste();
      await user.click(radio("A country"));
      submit();
      await settled();
      expect(sent()).toMatchObject({ place: { from: "cv" }, filters: { countries: ["PT"] } });
    });

    it("6 · no jobs and no country in the CV: both are said, and no country is offered to narrow nothing", async () => {
      await run("place-no-jobs-no-country");
      expect(banner().textContent).toContain("No open job matched your CV.");
      expect(banner().textContent).toContain("Your CV doesn’t say clearly where you live, so no country limited the search.");
      expect(within(banner()).queryByRole("button", { name: "Pick a country" })).toBeNull();
    });

    it("8 · nothing found: the field doesn't claim an open list", async () => {
      const user = userEvent.setup();
      show();
      await user.click(radio("A country"));
      await user.type(country(), "zzz");
      expect(country().getAttribute("aria-expanded")).toBe("false");
      expect(group().textContent).toContain("No country has that name.");
    });

    it("9 · an ad that says “US - Anywhere” is in the result, and no sentence above it is false for it", async () => {
      await run("place-few");
      expect(main().textContent).toContain("US - Anywhere");
      expect(main().textContent).not.toMatch(/jobs from other places|or anywhere in the world/);
      expect(placeText()).toContain("Jobs whose ads list Portugal, a region that includes it, or a word like “anywhere”, which an ad may limit to other places.");
      expect(main().textContent).toContain("No job that failed the filter was added.");
    });
  });
});
