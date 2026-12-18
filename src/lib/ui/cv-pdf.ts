// A CV's PDF, read in this browser (PR 10k; PRD 002's amendment, #91; design 10 handoff 11).
//
// The file never leaves the page: it is checked here, its text is taken out by PDF.js in a worker
// served from this site, and only that text reaches the CV box. What the box shows is what the
// server gets, so the text is assembled one way only (11.3) and never cleaned behind the visitor's
// back.
//
// PDF.js is about 1.7 MB of script. It is imported here on the first pick and not before, so the
// match page's first load is unchanged (the brief's acceptance 2; PRD 002, "home and /match load no
// larger than before").

import { MAX_PDF_BYTES } from "@/lib/llm/match/redact";

export { MAX_PDF_BYTES };

/** Why a file was refused before reading (11.3, step 2). */
export type FileRefusal = { kind: "not_pdf" } | { kind: "too_large"; bytes: number };

const PDF_MAGIC = "%PDF-";

async function firstBytes(file: Blob, n: number): Promise<Uint8Array> {
  const part = file.slice(0, n);
  if (typeof part.arrayBuffer === "function") return new Uint8Array(await part.arrayBuffer());
  // jsdom's Blob has no arrayBuffer(); browsers and Node do.
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(new Uint8Array(r.result as ArrayBuffer));
    r.onerror = () => reject(r.error);
    r.readAsArrayBuffer(part);
  });
}

/**
 * The checks before PDF.js loads, in the handoff's order: the type or the name, then the first five
 * bytes, then the size. The bytes come before the size so that a large .docx renamed to .pdf is
 * called "not a PDF", which is what it is.
 */
export async function checkPdfFile(file: File): Promise<FileRefusal | null> {
  if (file.type !== "application/pdf" && !/\.pdf$/i.test(file.name)) return { kind: "not_pdf" };
  const head = await firstBytes(file, PDF_MAGIC.length);
  if (String.fromCharCode(...head) !== PDF_MAGIC) return { kind: "not_pdf" };
  if (file.size > MAX_PDF_BYTES) return { kind: "too_large", bytes: file.size };
  return null;
}

/**
 * What PDF.js's getTextContent gives per item; marked-content items have no `str`. `transform` is
 * the item's text matrix in page space (x at [4], the baseline at [5]) and `width` its advance, so
 * an item ends at transform[4] + width.
 */
export interface TextItemLike {
  str?: string;
  hasEOL?: boolean;
  width?: number;
  height?: number;
  transform?: readonly number[];
}

/**
 * How close, as a share of the font's height, the next item must start to where the previous one
 * ended to count as the same word. Helvetica's space is 0.278 of the size and PDF.js itself only
 * starts calling a gap a space at about 0.1 (its spaceInFlowMin), so 0.05 keeps every real gap and
 * absorbs rounding in the writer's positions.
 */
const TOUCH = 0.05;

/**
 * Whether `next` starts where `prev` ends on the same baseline: one word split across items. A word
 * processor draws a ligature glyph (fi, fl, ff, ffi, ffl) from a second font when its first font's
 * 8-bit encoding has no room for it, and PDF.js starts a new item on every such font change (#140).
 * Items without geometry (fakes, marked content) never touch, which keeps the old space.
 */
function touches(prev: TextItemLike, next: TextItemLike): boolean {
  const a = prev.transform;
  const b = next.transform;
  if (!a || !b || prev.width === undefined) return false;
  const size = next.height || Math.hypot(b[2] ?? 0, b[3] ?? 0);
  if (!size) return false;
  const sameLine = Math.abs((b[5] ?? 0) - (a[5] ?? 0)) < size * 0.5;
  return sameLine && Math.abs((b[4] ?? 0) - ((a[4] ?? 0) + prev.width)) < size * TOUCH;
}

/**
 * One page's text: items joined within a line, a newline where PDF.js says a line ends (`hasEOL`).
 * Two items are joined with nothing when they touch (see `touches`) and with one space otherwise.
 * Blank items are not joined: PDF.js emits " " for a gap and "" to carry a line end, and joining
 * those would put runs of spaces in the box. A " " still marks a gap, and its `hasEOL` still counts.
 */
export function pageText(items: readonly TextItemLike[]): string {
  const lines: string[] = [];
  let line = "";
  let prev: TextItemLike | null = null;
  let gap = false;
  for (const item of items) {
    if (typeof item.str !== "string") continue;
    if (item.str.trim()) {
      if (prev) line += !gap && touches(prev, item) ? "" : " ";
      line += item.str;
      prev = item;
      gap = false;
    } else if (prev) gap = true;
    if (item.hasEOL) {
      lines.push(line);
      line = "";
      prev = null;
      gap = false;
    }
  }
  lines.push(line);
  return lines.join("\n");
}

/** The document's text: one blank line between pages, then trimmed. Nothing else is changed. */
export function documentText(pages: readonly string[]): string {
  return pages.join("\n\n").trim();
}

/**
 * Whether the text is worth putting in the box. A scan's only text is often a page number or a
 * stamp, so text without a single letter counts as none (PRD 002, #91: "a scan whose only text is a
 * page number counts as no text found").
 */
export function hasCvText(text: string): boolean {
  return /\p{L}/u.test(text);
}

/** How a read ended. `cancelled`: another file was picked while this one was read. */
export type ReadOutcome =
  | { ok: true; text: string; pages: number }
  | { ok: false; reason: "no_text" | "locked" | "unreadable" | "reader_failed" | "cancelled" };

/** The parts of PDF.js this file uses, so tests can hand in the Node build or a fake. */
export interface PdfReader {
  getDocument(params: { data: Uint8Array; isEvalSupported?: boolean; enableXfa?: boolean; verbosity?: number }): {
    promise: Promise<{ numPages: number; getPage(n: number): Promise<{ getTextContent(): Promise<{ items: readonly TextItemLike[] }> }> }>;
    destroy(): Promise<void>;
  };
}

let reader: Promise<PdfReader> | null = null;
let readerReady = false;
let worker: Worker | null = null;
let workerFailed = false;

/** Whether PDF.js is already on the page (the reading panel says "loading the PDF reader" if not). */
export const isReaderLoaded = () => readerReady;

/**
 * PDF.js and its worker, on the first call only. The legacy build: the modern one calls
 * ES2026 methods (`Uint8Array.prototype.toHex`, measured failing in Chromium 131), and a CV is
 * often picked on an older phone. The worker is a file of this site's build (the
 * `new URL(…, import.meta.url)` pattern makes the bundler emit it), never a CDN. A failed import is
 * forgotten, so choosing the file again tries again (U9 asks the visitor to do just that).
 */
export function loadReader(): Promise<PdfReader> {
  reader ??= import("pdfjs-dist/legacy/build/pdf.mjs").then((pdfjs) => {
    if (worker === null) {
      workerFailed = false;
      worker = new Worker(new URL("pdfjs-dist/legacy/build/pdf.worker.min.mjs", import.meta.url), { type: "module" });
      worker.addEventListener("error", () => {
        workerFailed = true;
      });
      pdfjs.GlobalWorkerOptions.workerPort = worker;
    }
    readerReady = true;
    return pdfjs as unknown as PdfReader;
  });
  reader.catch(() => {
    reader = null;
  });
  return reader;
}

export interface ReadHooks {
  /** Called with each page as it starts: `page p of t`. */
  onPage?(p: number, t: number): void;
  /** True once this read was replaced by another pick; the read stops at the next await. */
  cancelled?(): boolean;
  /** Where PDF.js comes from: the browser build by default; tests pass the Node build or a fake. */
  load?(): Promise<PdfReader>;
}

const isPassword = (e: unknown) => typeof e === "object" && e !== null && (e as { name?: string }).name === "PasswordException";

/** Read a PDF's text in this browser. Never throws: every way it can end is a ReadOutcome. */
export async function readPdf(file: Blob, hooks: ReadHooks = {}): Promise<ReadOutcome> {
  const cancelled = hooks.cancelled ?? (() => false);
  let pdfjs: PdfReader;
  try {
    pdfjs = await (hooks.load ?? loadReader)();
  } catch {
    return { ok: false, reason: "reader_failed" };
  }
  if (cancelled()) return { ok: false, reason: "cancelled" };
  let data: Uint8Array;
  try {
    data = await firstBytes(file, file.size);
  } catch {
    return { ok: false, reason: "unreadable" };
  }
  // No standard-font, CMap or wasm URL is given: PDF.js then fetches nothing, and text extraction
  // needs none of them for the fonts CVs embed.
  // isEvalSupported: false: the files are untrusted, and older PDF.js compiled a PDF's functions with
  // `new Function` when eval was allowed (the CVE-2024-4367 path). 6.5.438 has no eval path and
  // ignores the option (cv-pdf.test.ts checks both); it stays so a downgrade can't reopen it.
  const task = pdfjs.getDocument({ data, isEvalSupported: false, enableXfa: false, verbosity: 0 });
  try {
    const doc = await task.promise;
    const pages: string[] = [];
    for (let p = 1; p <= doc.numPages; p++) {
      if (cancelled()) return { ok: false, reason: "cancelled" };
      hooks.onPage?.(p, doc.numPages);
      const page = await doc.getPage(p);
      pages.push(pageText((await page.getTextContent()).items));
    }
    if (cancelled()) return { ok: false, reason: "cancelled" };
    const text = documentText(pages);
    return hasCvText(text) ? { ok: true, text, pages: doc.numPages } : { ok: false, reason: "no_text" };
  } catch (e) {
    if (cancelled()) return { ok: false, reason: "cancelled" };
    if (isPassword(e)) return { ok: false, reason: "locked" };
    if (workerFailed) {
      // The worker's file did not arrive (offline after the main file came): the reader failed to
      // load, not this PDF. Start over on the next pick.
      worker?.terminate();
      worker = null;
      reader = null;
      readerReady = false;
      return { ok: false, reason: "reader_failed" };
    }
    return { ok: false, reason: "unreadable" };
  } finally {
    void task.destroy().catch(() => undefined);
  }
}
