// @vitest-environment jsdom
// The CV form's PDF states on the match page (PR 10k; design 10 handoff 11.5, U1 to U11), each with
// its words, where they go, what the status region says and where the focus is. PDF.js is a fake
// here, handed in through `loadPdfReader`: the real one runs in cv-pdf.test.ts and in the browser
// (scripts/cv-pdf-browser.ts).

import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { EMPTY_FILTERS } from "@/lib/ui/address";
import type { PdfReader, TextItemLike } from "@/lib/ui/cv-pdf";
import { MatchScreen, type MatchScreenProps } from "./match-screen";

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), replace: vi.fn() }), usePathname: () => "/match", useSearchParams: () => new URLSearchParams() }));

const PDF_HEAD = "%PDF-1.7\n";
const pdfFile = (name = "backend-payments.pdf", size?: number) =>
  new File(size ? [PDF_HEAD, new Uint8Array(size - PDF_HEAD.length)] : [PDF_HEAD, "synthetic"], name, { type: "application/pdf" });

/** Lines of text as PDF.js items: one item per line, hasEOL on each. */
const items = (text: string): TextItemLike[] => text.split("\n").map((str) => ({ str, hasEOL: true }));

interface Fake {
  load: () => Promise<PdfReader>;
  /** Resolves the open read's next page. */
  release(): void;
}

/** A PDF.js stand-in: `pages` per document, or an error to throw on open; `hold` keeps each page until released. */
function fakeReader(pages: string[] | Error, hold = false): Fake {
  const waiting: (() => void)[] = [];
  const reader: PdfReader = {
    getDocument: () => ({
      promise:
        pages instanceof Error
          ? Promise.reject(pages)
          : Promise.resolve({
              numPages: pages.length,
              getPage: (n: number) =>
                new Promise((resolve) => {
                  const go = () => resolve({ getTextContent: async () => ({ items: items(pages[n - 1]!) }) });
                  if (hold) waiting.push(go);
                  else go();
                }),
            }),
      destroy: async () => undefined,
    }),
  };
  return { load: () => Promise.resolve(reader), release: () => waiting.shift()?.() };
}

const CV_TEXT = "Backend engineer, 7 years.\nPython, Go, PostgreSQL.";
const props = (over: Partial<MatchScreenProps> = {}): MatchScreenProps => ({ initialFilters: EMPTY_FILTERS, initialLeft: 2, initialRefusal: null, corpusJobs: 199, testState: null, exampleKind: "fallback", ...over });
const show = (fake: Fake = fakeReader([CV_TEXT])) => render(<MatchScreen {...props({ loadPdfReader: fake.load })} />);
const box = () => screen.getByLabelText("Your CV, as text") as HTMLTextAreaElement;
const input = () => document.getElementById("cv-file") as HTMLInputElement;
const button = () => document.getElementById("cv-file-btn") as HTMLButtonElement;
const fileError = () => document.getElementById("cv-file-error")!;
const live = () => screen.getByRole("status");
const source = () => document.getElementById("cv-source");

async function pick(file: File) {
  Object.defineProperty(input(), "files", { value: [file], configurable: true });
  await act(async () => {
    fireEvent.change(input());
  });
}

beforeEach(() => {
  vi.stubGlobal("fetch", vi.fn());
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("U1 · idle", () => {
  it("“or”, the button, the hint; the input hidden, nameless, never a tab stop; the new words elsewhere", () => {
    show();
    const b = screen.getByRole("button", { name: "Choose a PDF" });
    expect(b.getAttribute("type")).toBe("button");
    expect(b.getAttribute("aria-describedby")).toBe("cv-file-hint");
    expect(b.hasAttribute("disabled") || b.hasAttribute("aria-disabled")).toBe(false);
    expect(document.getElementById("cv-file-hint")!.textContent).toBe("PDF, up to 10 MB. Read on this device, never sent.");
    expect(document.querySelector(".cv-file .or")!.getAttribute("aria-hidden")).toBe("true");
    const i = input();
    expect(i.hidden).toBe(true);
    expect(i.tabIndex).toBe(-1);
    expect(i.hasAttribute("name")).toBe(false);
    expect(i.multiple).toBe(false);
    expect(i.accept).toBe("application/pdf,.pdf");
    expect(fileError().hidden).toBe(true);
    expect(fileError().getAttribute("role")).toBe("alert");
    expect(document.querySelector(".lead")!.textContent).toMatch(/^Paste your CV, or choose its PDF\./);
    expect(document.getElementById("cv-hint")!.textContent).not.toContain("No file upload");
    expect(document.querySelector(".privacy p")!.textContent).toBe(
      "A PDF stays on this device. This browser takes the text out of it and puts it in the box above. The file is never sent: only the text in the box is, when you press Match my CV.",
    );
    expect(document.querySelector(".searchnote")!.textContent).toContain("a PDF is read in this browser, never sent");
  });

  it("the button opens the system picker (clicks the input)", () => {
    show();
    const click = vi.spyOn(input(), "click");
    fireEvent.click(button());
    expect(click).toHaveBeenCalledOnce();
  });
});

describe("U3 · reading", () => {
  it("the panel in the box's place, the textarea hidden but labelled; loading the reader, then page p of t; Match refused", async () => {
    const fake = fakeReader(["page one", "page two", "page three"], true);
    // PDF.js itself still on its way: the first pick's "loading the PDF reader".
    let loaded: () => void = () => undefined;
    const arrived = new Promise<void>((r) => (loaded = r));
    show({ ...fake, load: () => arrived.then(fake.load) });
    button().focus();
    await pick(pdfFile());
    await waitFor(() => expect(document.getElementById("cv-reading")).not.toBeNull());
    const panel = document.getElementById("cv-reading")!;
    expect(panel.querySelector(".name")!.textContent).toBe("Reading backend-payments.pdf…");
    expect(panel.querySelector(".machine")!.textContent).toBe("loading the PDF reader");
    expect(panel.dataset.pages).toBe("unknown");
    expect(box().hidden).toBe(true);
    expect(live().textContent).toBe("Reading backend-payments.pdf.");
    expect(button().textContent).toBe("Choose another PDF");
    await act(async () => loaded());
    await waitFor(() => expect(panel.querySelector(".machine")!.textContent).toBe("page 1 of 3"));
    await act(async () => fake.release());
    await waitFor(() => expect(panel.querySelector(".machine")!.textContent).toBe("page 2 of 3"));
    expect(panel.dataset.pages).toBe("known");
    // The status region said "Reading …" once, never the pages.
    expect(live().textContent).toBe("Reading backend-payments.pdf.");

    const match = screen.getByRole("button", { name: "Match my CV" });
    expect(match.getAttribute("aria-disabled")).toBe("true");
    fireEvent.click(match);
    expect(live().textContent).toBe("Still reading backend-payments.pdf.");
    expect(fetch).not.toHaveBeenCalled();
    expect(document.activeElement).toBe(button());
  });
});

describe("U4 · filled", () => {
  it("the text in the box, the source line, the announcement; the focus stays on the button", async () => {
    show();
    button().focus();
    await pick(pdfFile());
    await waitFor(() => expect(box().value).toBe(CV_TEXT));
    expect(box().hidden).toBe(false);
    expect(source()!.textContent).toBe("Text from backend-payments.pdf. Check it: two-column CVs can come out in the wrong order. Your file stays on this device.");
    expect(source()!.querySelector("b")!.textContent).toBe("backend-payments.pdf");
    expect(box().getAttribute("aria-describedby")).toBe("cv-hint cv-count cv-source");
    expect(live().textContent).toBe(`Text from backend-payments.pdf is in the box: ${CV_TEXT.length} characters. Check it before you match.`);
    expect(button().textContent).toBe("Choose another PDF");
    expect(document.activeElement).toBe(button());
    expect(input().value).toBe("");
  });

  it("an edit removes the source line; what the box shows is what is sent", async () => {
    show();
    await pick(pdfFile());
    await waitFor(() => expect(source()).not.toBeNull());
    fireEvent.change(box(), { target: { value: `${CV_TEXT}\nFixed by hand.` } });
    expect(source()).toBeNull();
    expect(box().getAttribute("aria-describedby")).toBe("cv-hint cv-count");
  });

  it("the file name is text, never markup", async () => {
    show();
    await pick(pdfFile("<img src=x onerror=alert(1)>.pdf"));
    await waitFor(() => expect(source()).not.toBeNull());
    expect(source()!.querySelector("img")).toBeNull();
    expect(source()!.querySelector("b")!.textContent).toBe("<img src=x onerror=alert(1)>.pdf");
  });
});

describe("the file's errors (U5 to U9): the words, the box unchanged, never the box's error", () => {
  const cases: [string, () => Fake, File, string][] = [
    ["U5 · no text found", () => fakeReader(["1", "2"]), pdfFile("scan.pdf"), "No text found in this PDF. Paste the text instead."],
    ["U6 · not a PDF, by type", () => fakeReader([CV_TEXT]), new File(["PK"], "cv-2026.docx", { type: "application/msword" }), "cv-2026.docx is not a PDF. Save it as a PDF, or paste the text."],
    ["U6 · not a PDF, a renamed .docx", () => fakeReader([CV_TEXT]), new File(["PK\x03\x04"], "cv-2026.pdf", { type: "application/pdf" }), "cv-2026.pdf is not a PDF. Save it as a PDF, or paste the text."],
    ["U7 · too large", () => fakeReader([CV_TEXT]), pdfFile("portfolio-and-cv.pdf", 14_890_000), "portfolio-and-cv.pdf is 14.2 MB, over the limit of 10 MB. Paste the text instead."],
    ["locked with a password (the PRD's words)", () => fakeReader(Object.assign(new Error("No password given"), { name: "PasswordException" })), pdfFile("locked.pdf"), "This PDF is locked with a password. Paste the text instead."],
    ["U8 · could not be read", () => fakeReader(Object.assign(new Error("Invalid PDF structure."), { name: "InvalidPDFException" })), pdfFile("broken.pdf"), "This PDF could not be read. Paste the text instead."],
    ["U9 · the reader did not load", () => ({ load: () => Promise.reject(new TypeError("Failed to fetch dynamically imported module")), release: () => undefined }), pdfFile(), "The PDF reader did not load. Check your connection and choose the file again, or paste the text."],
  ];
  for (const [name, fake, file, words] of cases) {
    it(name, async () => {
      const f = fake();
      const load = vi.fn(f.load);
      show({ ...f, load });
      await pick(file);
      await waitFor(() => expect(fileError().hidden).toBe(false));
      expect(fileError().textContent).toBe(words);
      expect(button().getAttribute("aria-describedby")).toBe("cv-file-hint cv-file-error");
      expect(box().value).toBe("");
      expect(box().hasAttribute("aria-invalid")).toBe(false);
      expect(document.getElementById("cv-error")!.hidden).toBe(true);
      expect(document.getElementById("cv-reading")).toBeNull();
      expect(button().textContent).toBe("Choose a PDF");
      // Refused before reading: PDF.js is never loaded.
      if (name.startsWith("U6") || name.startsWith("U7")) expect(load).not.toHaveBeenCalled();
    });
  }

  it("a file error stays until the box changes, and the box's text is kept through it", async () => {
    show(fakeReader(["1"]));
    fireEvent.change(box(), { target: { value: "" } });
    await pick(pdfFile("scan.pdf"));
    await waitFor(() => expect(fileError().hidden).toBe(false));
    fireEvent.change(box(), { target: { value: "typed" } });
    expect(fileError().hidden).toBe(true);
  });
});

describe("U10 · over 15,000 characters", () => {
  it("filled whole, never cut; the source line and the box's error at once", async () => {
    const long = "Backend engineer, payments. ".repeat(600).trim();
    show(fakeReader([long]));
    await pick(pdfFile("backend-payments-long.pdf"));
    await waitFor(() => expect(box().value).toBe(long));
    expect(source()).not.toBeNull();
    expect(box().getAttribute("aria-invalid")).toBe("true");
    expect(box().getAttribute("aria-describedby")).toBe("cv-hint cv-count cv-source cv-error");
    expect(document.getElementById("cv-error")!.textContent).toBe(`${long.length.toLocaleString("en")} characters: ${(long.length - 15_000).toLocaleString("en")} over the limit of 15,000. Shorten it and match again.`);
  });
});

describe("U11 · replacing text the visitor wrote", () => {
  const typed = "My CV, typed by hand.";
  async function ask() {
    show();
    fireEvent.change(box(), { target: { value: typed } });
    await pick(pdfFile("cv-designer-2026-v2.pdf"));
    await waitFor(() => expect(document.getElementById("cv-replace")).not.toBeNull());
    return document.getElementById("cv-replace")!;
  }

  it("asked inline, never a dialog: the heading names the group, the focus on it, the box in view", async () => {
    const confirm = vi.spyOn(window, "confirm");
    const n = await ask();
    expect(n.getAttribute("role")).toBe("group");
    expect(screen.getByRole("group", { name: "Replace the text in the box?" })).toBe(n);
    expect(n.textContent).toContain("It has text you wrote or changed. The text from cv-designer-2026-v2.pdf would take its place, and yours would be lost.");
    await waitFor(() => expect(document.activeElement).toBe(n));
    expect(box().value).toBe(typed);
    expect(confirm).not.toHaveBeenCalled();
  });

  it("Replace the text: reads, fills, the focus on the button", async () => {
    await ask();
    fireEvent.click(screen.getByRole("button", { name: "Replace the text" }));
    await waitFor(() => expect(box().value).toBe(CV_TEXT));
    expect(document.getElementById("cv-replace")).toBeNull();
    expect(document.activeElement).toBe(button());
  });

  it("Keep my text: nothing changes, the focus on the button, “Kept your text.”", async () => {
    await ask();
    fireEvent.click(screen.getByRole("button", { name: "Keep my text" }));
    expect(document.getElementById("cv-replace")).toBeNull();
    expect(box().value).toBe(typed);
    expect(document.activeElement).toBe(button());
    expect(live().textContent).toBe("Kept your text.");
  });

  it("Escape inside it is Keep my text", async () => {
    const n = await ask();
    fireEvent.keyDown(n, { key: "Escape" });
    expect(document.getElementById("cv-replace")).toBeNull();
    expect(box().value).toBe(typed);
    expect(live().textContent).toBe("Kept your text.");
  });

  it("typing in the box makes it go", async () => {
    await ask();
    fireEvent.change(box(), { target: { value: `${typed} More.` } });
    expect(document.getElementById("cv-replace")).toBeNull();
  });

  it("not asked when the box holds exactly what the last PDF filled in", async () => {
    show();
    await pick(pdfFile("first.pdf"));
    await waitFor(() => expect(box().value).toBe(CV_TEXT));
    await pick(pdfFile("second.pdf"));
    await waitFor(() => expect(source()?.textContent).toContain("second.pdf"));
    expect(document.getElementById("cv-replace")).toBeNull();
  });
});

describe("a pick while a file is read", () => {
  it("cancels the first read: only the second file's text lands", async () => {
    const fake = fakeReader(["first file's text"], true);
    show(fake);
    await pick(pdfFile("first.pdf"));
    await waitFor(() => expect(document.querySelector("#cv-reading .machine")!.textContent).toBe("page 1 of 1"));
    await pick(pdfFile("second.pdf"));
    await waitFor(() => expect(document.querySelector("#cv-reading .name")!.textContent).toBe("Reading second.pdf…"));
    await act(async () => fake.release());
    await act(async () => fake.release());
    await waitFor(() => expect(source()?.textContent).toContain("second.pdf"));
  });
});
