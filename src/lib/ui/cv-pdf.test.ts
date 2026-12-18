// The PDF's checks and the text's assembly (PR 10k; design 10 handoff 11.3). The reads run the real
// PDF.js (its Node build) over the synthetic PDFs of src/test/pdf-fixtures.ts: never a real CV.

import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { describe, expect, it } from "vitest";
import { cvPdfs, fixtureCv } from "@/test/pdf-fixtures";
import { checkPdfFile, documentText, hasCvText, MAX_PDF_BYTES, pageText, readPdf, type PdfReader } from "./cv-pdf";

const pdfs = cvPdfs();
const asFile = (name: keyof typeof pdfs, type = "application/pdf") => new File([pdfs[name] as Uint8Array<ArrayBuffer>], name, { type });
const nodePdfjs = () => import("pdfjs-dist/legacy/build/pdf.mjs") as unknown as Promise<PdfReader>;

describe("checkPdfFile: type, then the first bytes, then the size", () => {
  it("a PDF passes, by its type or by its name alone", async () => {
    expect(await checkPdfFile(asFile("backend-payments.pdf"))).toBeNull();
    expect(await checkPdfFile(new File([pdfs["backend-payments.pdf"] as Uint8Array<ArrayBuffer>], "CV.PDF", { type: "" }))).toBeNull();
  });

  it("a .docx by type and name is not a PDF", async () => {
    const docx = new File(["PK\x03\x04"], "cv-2026.docx", { type: "application/vnd.openxmlformats-officedocument.wordprocessingml.document" });
    expect(await checkPdfFile(docx)).toEqual({ kind: "not_pdf" });
  });

  it("a .docx renamed to .pdf is caught by its first bytes: not a PDF, not unreadable", async () => {
    expect(await checkPdfFile(asFile("cv-2026.docx.pdf"))).toEqual({ kind: "not_pdf" });
  });

  it("an image with a PDF name is not a PDF", async () => {
    expect(await checkPdfFile(new File([new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d])], "scan.pdf", { type: "image/png" }))).toEqual({ kind: "not_pdf" });
  });

  it("over 10 MiB is too large; exactly 10 MiB is not", async () => {
    const head = new TextEncoder().encode("%PDF-1.7\n");
    const sized = (n: number) => new File([head, new Uint8Array(n - head.length)], "big.pdf", { type: "application/pdf" });
    expect(await checkPdfFile(sized(MAX_PDF_BYTES))).toBeNull();
    expect(await checkPdfFile(sized(MAX_PDF_BYTES + 1))).toEqual({ kind: "too_large", bytes: MAX_PDF_BYTES + 1 });
  });

  it("the bytes come before the size: a large renamed .docx is not a PDF", async () => {
    const big = new File([new Uint8Array(MAX_PDF_BYTES + 10).fill(0x50)], "cv.pdf", { type: "application/pdf" });
    expect(await checkPdfFile(big)).toEqual({ kind: "not_pdf" });
  });
});

describe("the text, built exactly as 11.3 says", () => {
  it("items joined by a space, a newline on hasEOL", () => {
    expect(pageText([{ str: "Backend", hasEOL: false }, { str: "engineer", hasEOL: true }, { str: "Summary", hasEOL: true }, { str: "Go", hasEOL: false }])).toBe("Backend engineer\nSummary\nGo");
  });

  it("blank items are not joined, but their line ends count; marked-content items are skipped", () => {
    expect(pageText([{ str: "Perfil", hasEOL: false }, { str: " ", hasEOL: false }, { str: "WCAG", hasEOL: false }, { str: "", hasEOL: true }, {}, { str: "React", hasEOL: true }])).toBe("Perfil WCAG\nReact\n");
  });

  // Bug #140: a ligature glyph drawn from a second font arrives as its own item, touching its
  // neighbours. Items that touch (one ends where the next starts) are one word; a gap is a space.
  const at = (str: string, x: number, width: number, hasEOL = false, y = 800) => ({ str, hasEOL, width, height: 10, transform: [10, 0, 0, 10, x, y] });

  it("items that touch are one word: no space around a ligature's item", () => {
    expect(pageText([at("Pro", 50, 15.56), at("fi", 65.56, 5), at("le", 70.56, 7.78)])).toBe("Profile");
  });

  it("a real gap between items stays a space, with or without PDF.js's blank item", () => {
    expect(pageText([at("Senior", 50, 28.9), at(" ", 78.9, 2.78), at("fi", 81.68, 5), at("ntech", 86.68, 25)])).toBe("Senior fintech");
    expect(pageText([at("Senior", 50, 28.9), at("fintech", 81.68, 30)])).toBe("Senior fintech");
    // Two columns on one baseline, and an item on another line without hasEOL, are never glued.
    expect(pageText([at("Designer", 40, 40), at("Skills", 330, 25)])).toBe("Designer Skills");
    expect(pageText([at("Ana", 50, 15), at("Silva", 65, 20, false, 786)])).toBe("Ana Silva");
  });

  it("a blank line between pages, then trim(); nothing else changes", () => {
    expect(documentText(["  page one\nline  ", "page two\n"])).toBe("page one\nline  \n\npage two");
  });

  it("text with no letter is no text: a scan's page numbers", () => {
    expect(hasCvText("1\n\n2")).toBe(false);
    expect(hasCvText("")).toBe(false);
    expect(hasCvText("Ana")).toBe(true);
    expect(hasCvText("设计师")).toBe(true);
  });
});

describe("readPdf, with the real PDF.js over synthetic PDFs", () => {
  it("one column: the CV's lines, in order, page by page", async () => {
    const seen: string[] = [];
    const out = await readPdf(asFile("backend-payments.pdf"), { load: nodePdfjs, onPage: (p, t) => seen.push(`${p}/${t}`) });
    const want = fixtureCv("backend-payments.txt")
      .trim()
      .split("\n")
      .filter((l) => l)
      .map((l) => l.trimStart())
      .join("\n");
    expect(out).toEqual({ ok: true, text: want, pages: 1 });
    expect(seen).toEqual(["1/1"]);
  });

  it("two columns: everything is there, out of order (what the source line warns about)", async () => {
    const out = await readPdf(asFile("cv-designer-2026.pdf"), { load: nodePdfjs });
    expect(out.ok).toBe(true);
    const text = (out as { text: string }).text;
    expect(text).toContain("Competências");
    expect(text).toContain("Licenciatura em Design de Comunicação, 2018.");
    // The right column's heading lands on the same line as the left column's text.
    expect(text.split("\n").some((l) => l.startsWith("Designer de produto") && l.includes("Competências"))).toBe(true);
  });

  it("many pages: joined by a blank line, over 15,000 characters, never cut", async () => {
    const out = await readPdf(asFile("backend-payments-long.pdf"), { load: nodePdfjs });
    expect(out.ok && out.pages).toBeGreaterThan(1);
    const text = (out as { text: string }).text;
    expect(text.length).toBeGreaterThan(15_000);
    expect(text).toContain("\n\n");
  });

  it("ligatures (fi, fl, ff, ffi, ffl), as their own items, come out as plain letters with no spaces inserted (#140)", async () => {
    const out = await readPdf(asFile("cv-ligatures.pdf"), { load: nodePdfjs });
    expect(out).toEqual({
      ok: true,
      pages: 1,
      text: ["Profile", "Senior fintech engineer, payments certification.", "English (fluent), Portuguese (native)", "Staff engineer: efficient offline sync", "Profile", "English (fluent)"].join("\n"),
    });
  });

  it("a scan whose only text is page numbers: no text", async () => {
    expect(await readPdf(asFile("scanned-cv.pdf"), { load: nodePdfjs })).toEqual({ ok: false, reason: "no_text" });
  });

  it("a password: locked", async () => {
    expect(await readPdf(asFile("locked-cv.pdf"), { load: nodePdfjs })).toEqual({ ok: false, reason: "locked" });
  });

  it("a broken file: could not be read", async () => {
    expect(await readPdf(asFile("broken-cv.pdf"), { load: nodePdfjs })).toEqual({ ok: false, reason: "unreadable" });
  });

  it("the reader failing to load: reader_failed, and PDF.js is never asked", async () => {
    expect(await readPdf(asFile("backend-payments.pdf"), { load: () => Promise.reject(new Error("offline")) })).toEqual({ ok: false, reason: "reader_failed" });
  });

  it("a read replaced by another pick stops: cancelled", async () => {
    let stale = false;
    const out = await readPdf(asFile("backend-payments-long.pdf"), {
      load: nodePdfjs,
      cancelled: () => stale,
      onPage: (p) => {
        if (p === 2) stale = true;
      },
    });
    expect(out).toEqual({ ok: false, reason: "cancelled" });
  });
});

describe("hardening: untrusted files never reach eval (CVE-2024-4367)", () => {
  it("getDocument is called with isEvalSupported: false", async () => {
    const seen: unknown[] = [];
    const spy: PdfReader = {
      getDocument: (params) => {
        seen.push(params);
        return { promise: Promise.reject(new Error("stop")), destroy: async () => undefined };
      },
    };
    await readPdf(asFile("backend-payments.pdf"), { load: async () => spy });
    expect(seen).toHaveLength(1);
    expect(seen[0]).toMatchObject({ isEvalSupported: false, enableXfa: false });
  });

  it("the PDF.js we ship has no `new Function` in its main file or its worker", () => {
    const req = createRequire(import.meta.url);
    for (const f of ["pdfjs-dist/legacy/build/pdf.mjs", "pdfjs-dist/legacy/build/pdf.worker.min.mjs"]) {
      expect(readFileSync(req.resolve(f), "utf8")).not.toContain("new Function(");
    }
  });
});
