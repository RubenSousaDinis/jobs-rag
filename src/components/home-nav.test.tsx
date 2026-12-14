// @vitest-environment jsdom
// A search started on the home page says it is running (handoff 3.13). PR 7, review round 1.

import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ExampleLink, HomeMain, HomeStatus, readsHref } from "./home-nav";
import { SearchBox } from "./search-box";

// A navigation that has not landed: router.push returns a promise that never settles, which keeps
// the transition pending, as Next's does while /search waits on the server.
const router = { push: vi.fn(() => new Promise<void>(() => {})), replace: vi.fn(), refresh: vi.fn(), back: vi.fn(), forward: vi.fn(), prefetch: vi.fn() };
vi.mock("next/navigation", () => ({ useRouter: () => router }));

beforeEach(() => {
  router.push.mockClear();
});
afterEach(cleanup);

function home() {
  return render(
    <HomeMain>
      <SearchBox />
      <HomeStatus />
      <ExampleLink href="/search?q=OCaml">OCaml</ExampleLink>
    </HomeMain>,
  );
}

describe("the home page while a search is on its way", () => {
  it("at rest: no status line, main not busy", () => {
    home();
    expect(screen.queryByRole("status")).toBeNull();
    expect(screen.getByRole("main").hasAttribute("aria-busy")).toBe(false);
  });

  it("from the box: the status line under it and aria-busy on main", async () => {
    const user = userEvent.setup();
    home();
    await user.type(screen.getByRole("textbox"), "backend  engineer{Enter}");
    expect(router.push).toHaveBeenCalledWith("/search?q=backend+engineer");
    const status = screen.getByRole("status");
    expect(status.textContent).toBe("Searching the jobsthen ranking them");
    expect(status.querySelector("b")!.textContent).toBe("Searching the jobs");
    expect(screen.getByRole("main").getAttribute("aria-busy")).toBe("true");
    // Under the box: after the form in the document.
    expect(screen.getByRole("search").compareDocumentPosition(status) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(document.querySelector(".skel")).toBeNull();
  });

  it("from an example: the same, and the link still has its href for no JavaScript", async () => {
    const user = userEvent.setup();
    home();
    const link = screen.getByRole("link", { name: "OCaml" });
    expect(link.getAttribute("href")).toBe("/search?q=OCaml");
    await user.click(link);
    expect(router.push).toHaveBeenCalledWith("/search?q=OCaml");
    expect(screen.getByRole("status")).toBeTruthy();
    expect(screen.getByRole("main").getAttribute("aria-busy")).toBe("true");
  });

  it("a modified click (new tab) is left to the browser", () => {
    home();
    const link = screen.getByRole("link", { name: "OCaml" });
    // jsdom cannot open a new tab; stop the browser's default once our handler has passed on it.
    document.addEventListener("click", (e) => e.preventDefault(), { once: true });
    act(() => {
      fireEvent.click(link, { metaKey: true });
    });
    expect(router.push).not.toHaveBeenCalled();
    expect(screen.queryByRole("status")).toBeNull();
  });
});

// PR 9b: once the server reads sentences, the line names the step the visitor is waiting on.
describe("the home page's words once sentences are read", () => {
  function reading() {
    return render(
      <HomeMain reads>
        <SearchBox />
        <HomeStatus />
        <ExampleLink href="/search?q=backend+engineer%2C+Python&f=wp:remote">with filters</ExampleLink>
      </HomeMain>,
    );
  }

  it("a sentence from the box: Reading your sentence, then searching the jobs", async () => {
    const user = userEvent.setup();
    reading();
    await user.type(screen.getByRole("textbox"), "remote nurse in Ireland{Enter}");
    const status = screen.getByRole("status");
    expect(status.querySelector("b")!.textContent).toBe("Reading your sentence");
    expect(status.textContent).toBe("Reading your sentencethen searching the jobs");
  });

  it("an example with filters set by hand carries f, is read by nobody, and keeps PR 7's words", async () => {
    const user = userEvent.setup();
    reading();
    await user.click(screen.getByRole("link", { name: "with filters" }));
    expect(screen.getByRole("status").textContent).toBe("Searching the jobsthen ranking them");
  });

  it("readsHref: only an address without f is read", () => {
    expect(readsHref("/search?q=OCaml")).toBe(true);
    expect(readsHref("/search?q=OCaml&f=")).toBe(false);
    expect(readsHref("/search?q=OCaml&f=wp:remote")).toBe(false);
  });
});
