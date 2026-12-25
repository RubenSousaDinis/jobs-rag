// @vitest-environment jsdom
// The page asks once more by itself when the server offers a retry: what the visitor sees and hears
// meanwhile, and that nothing makes it ask twice. PR 7j, issue #104.

import { act, cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { renderToString } from "react-dom/server";
import { use, useState } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { parseAddress, searchHref } from "@/lib/ui/address";
import type { SearchRun } from "@/lib/ui/server/run-search";
import { makeResult, NOW } from "@/test/search-fixtures";
import { SearchScreen } from "./search-screen";

const router = { push: vi.fn(), replace: vi.fn(), refresh: vi.fn(), back: vi.fn(), forward: vi.fn(), prefetch: vi.fn() };
vi.mock("next/navigation", () => ({ useRouter: () => router }));

const STILL = "Still trying";
const DOWN = "Search is unavailable right now.";
const DONE: SearchRun = { kind: "result", result: makeResult(), refusal: null };
let n = 0;
/** A failed search with a retry on offer: a new id each time, as the server gives. */
const offer = (): SearchRun => ({ kind: "unavailable", retry: `offer-${++n}` });

/** The server's answer to the refresh that is waiting. */
const server: { settle(run: SearchRun): void } = { settle: () => {} };
const answer = (run: SearchRun) => act(async () => server.settle(run));

/** The page as the router drives it: a refresh keeps the old screen until the server's answer lands. */
function Page({ first, q = "backend engineer" }: { first: SearchRun; q?: string }) {
  const address = parseAddress({ q });
  const [next, setNext] = useState<Promise<SearchRun> | null>(null);
  router.refresh.mockImplementation(() => {
    setNext(new Promise((resolve) => Object.assign(server, { settle: resolve })));
  });
  return <SearchScreen address={address} run={next ? use(next) : first} href={searchHref(address.q, address.filters)} now={NOW} />;
}
function SearchPageFor({ q, run }: { q: string; run: SearchRun }) {
  const address = parseAddress({ q });
  return <SearchScreen address={address} run={run} href={searchHref(q, address.filters)} now={NOW} />;
}
const show = async (first: SearchRun) => act(async () => render(<Page first={first} />));
const text = () => document.body.textContent ?? "";

beforeEach(() => {
  for (const f of Object.values(router)) f.mockReset();
});
afterEach(cleanup);

describe("a failed search the server offers to retry", () => {
  it("asks once more by itself and says so, in the loading state, then shows the results", async () => {
    await show(offer());
    expect(router.refresh).toHaveBeenCalledTimes(1);
    expect(document.querySelector(".stages")!.textContent).toContain(STILL);
    expect(document.querySelectorAll(".skel")).toHaveLength(3);
    expect(screen.getByRole("main").getAttribute("aria-busy")).toBe("true");
    expect(text()).not.toContain(DOWN);
    await answer(DONE);
    expect(text()).not.toContain(STILL);
    expect(screen.getAllByRole("listitem").length).toBeGreaterThan(0);
  });

  it("tells a screen reader through a live region that was there before, outside the busy main", async () => {
    await show(offer());
    const region = document.querySelector("[data-retry-status]")!;
    expect(region.getAttribute("role")).toBe("status");
    expect(region.closest("main")).toBeNull();
    expect(region.textContent).toBe("");
    await waitFor(() => expect(region.textContent).toContain(STILL));
    expect(document.querySelector("[data-retry-status]")).toBe(region);
    await answer({ kind: "unavailable" });
    await waitFor(() => expect(region.textContent).toBe(""));
    expect(text()).toContain(DOWN);
  });

  it("failed again: today's screen, with Try again, and nothing else is asked", async () => {
    await show(offer());
    await answer({ kind: "unavailable" });
    expect(screen.getByRole("alert").textContent).toContain(DOWN);
    expect(screen.getByRole("link", { name: "Try again" }).getAttribute("href")).toBe("/search?q=backend+engineer");
    expect(router.refresh).toHaveBeenCalledTimes(1);
  });

  it("the answer offers another retry (it was counted as a new search): still only one", async () => {
    await show(offer());
    await answer(offer());
    expect(router.refresh).toHaveBeenCalledTimes(1);
    expect(screen.getByRole("alert").textContent).toContain(DOWN);
  });

  it("Back to a failed search it already retried shows the screen and asks nothing", async () => {
    const first = offer();
    await show(first);
    cleanup();
    await show(first);
    expect(router.refresh).toHaveBeenCalledTimes(1);
    expect(screen.getByRole("alert").textContent).toContain(DOWN);
  });

  it("Back to another search, which the server runs again and offers to retry: that one gets its own", async () => {
    // Back is the router's, not the page's: the same mounted page, another search's answer.
    const view = await act(async () => render(<SearchPageFor q="search a" run={offer()} />));
    await act(async () => view.rerender(<SearchPageFor q="search a" run={{ kind: "unavailable" }} />));
    expect(router.refresh).toHaveBeenCalledTimes(1);
    await act(async () => view.rerender(<SearchPageFor q="search b" run={offer()} />));
    expect(router.refresh).toHaveBeenCalledTimes(2);
  });

  it("a keyboard user already on Try again keeps a place: main while it retries, the link again after", async () => {
    const html = renderToString(<Page first={{ kind: "unavailable", retry: "focus-1" }} />);
    const container = document.createElement("div");
    document.body.append(container);
    container.innerHTML = html;
    container.querySelector<HTMLElement>("a.btn-line")!.focus();
    await act(async () => render(<Page first={{ kind: "unavailable", retry: "focus-1" }} />, { container, hydrate: true }));
    expect(document.activeElement).toBe(screen.getByRole("main"));
    await answer({ kind: "unavailable" });
    expect(document.activeElement).toBe(screen.getByRole("link", { name: "Try again" }));
  });

  it("a new sentence sent while it retries is a search like any other", async () => {
    await show(offer());
    const user = userEvent.setup();
    await user.clear(screen.getByRole("textbox"));
    await user.type(screen.getByRole("textbox"), "data engineer{Enter}");
    expect(router.push).toHaveBeenCalledWith("/search?q=data+engineer");
    expect(text()).not.toContain(STILL);
  });

  it("no retry on offer: today's screen, nothing asked", async () => {
    await show({ kind: "unavailable" });
    expect(router.refresh).not.toHaveBeenCalled();
    expect(screen.getByRole("alert").textContent).toContain(DOWN);
  });

  it("without JavaScript the response is today's screen, not a wait that never ends", () => {
    const html = renderToString(<Page first={offer()} />);
    expect(html).toContain(DOWN);
    expect(html).toContain("Try again");
    expect(html).not.toContain(STILL);
  });
});
