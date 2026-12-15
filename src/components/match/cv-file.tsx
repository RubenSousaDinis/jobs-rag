"use client";

// The CV form's PDF picker (PR 10k; design 10 handoff 11; PRD 002's amendment, #91).
//
// The file stays in this tab: checked, read by PDF.js in a worker from this site, and dropped. Only
// its text goes into the CV box, through the same path as a paste (`fill`), so the count, the
// limit's error and what is sent are the textarea's as before. Every failure leaves the box exactly
// as it was.
//
// State lives in `useCvPdf`, owned by MatchScreen beside the CV; the parts below only draw it.

import { useEffect, useLayoutEffect, useRef, useState, type ChangeEvent, type KeyboardEvent } from "react";
import { PDF_WORDS } from "@/lib/llm/match/words";
import { checkPdfFile, isReaderLoaded, readPdf, type ReadHooks, type ReadOutcome } from "@/lib/ui/cv-pdf";

export interface Reading {
  name: string;
  /** Pages, once PDF.js has opened the file; null while it loads or opens. */
  page: number | null;
  total: number | null;
  /** First pick only: PDF.js itself is still being fetched. */
  loadingReader: boolean;
}

export interface CvPdf {
  reading: Reading | null;
  fileError: string | null;
  /** The name of the file waiting on "Replace the text in the box?", or null. */
  replacing: string | null;
  /** The file the box's text came from, while the box still holds exactly that text. */
  source: string | null;
  /** "Choose another PDF": a PDF is being read, or the box holds text that came from one. */
  another: boolean;
  /** Bumped on each fill, so the box can scroll to its top once it is back on screen. */
  filled: number;
  pick(): void;
  onFile(e: ChangeEvent<HTMLInputElement>): void;
  replace(): void;
  keep(): void;
  /** The visitor typed in the box: a file error goes, a pending question goes (as "Keep my text"). */
  boxEdited(): void;
}

export interface CvPdfOptions {
  cv: string;
  /** Put text in the box as a paste would. */
  fill(text: string): void;
  /** The page's one status region. */
  say(text: string): void;
  /** Where PDF.js comes from; tests hand in a fake. */
  load?: ReadHooks["load"];
}

const failure: Record<Exclude<ReadOutcome, { ok: true }>["reason"], string | null> = {
  no_text: PDF_WORDS.noText,
  locked: PDF_WORDS.locked,
  unreadable: PDF_WORDS.unreadable,
  reader_failed: PDF_WORDS.readerFailed,
  cancelled: null,
};

export function useCvPdf({ cv, fill, say, load }: CvPdfOptions): CvPdf {
  const [reading, setReading] = useState<Reading | null>(null);
  const [fileError, setFileError] = useState<string | null>(null);
  const [pending, setPending] = useState<File | null>(null);
  const [from, setFrom] = useState<{ name: string; text: string } | null>(null);
  const [filled, setFilled] = useState(0);
  const [focusNotice, setFocusNotice] = useState(0);
  // Each read's number; a newer pick makes an older read's result stale (the first read is cancelled).
  const readId = useRef(0);

  useLayoutEffect(() => {
    if (focusNotice) document.getElementById("cv-replace")?.focus();
  }, [focusNotice]);

  const source = from && cv === from.text ? from.name : null;
  // "Edited" (11.3): text that differs from what a PDF last filled in, or any text when none did.
  const edited = cv.trim() !== "" && (from === null || cv !== from.text);

  const start = async (file: File) => {
    const id = ++readId.current;
    const stale = () => id !== readId.current;
    setReading({ name: file.name, page: null, total: null, loadingReader: !isReaderLoaded() });
    say(PDF_WORDS.liveReading(file.name));
    const out = await readPdf(file, {
      load,
      cancelled: stale,
      onPage: (page, total) => {
        if (!stale()) setReading({ name: file.name, page, total, loadingReader: false });
      },
    });
    if (stale()) return;
    setReading(null);
    if (out.ok) {
      fill(out.text);
      setFrom({ name: file.name, text: out.text });
      setFilled((n) => n + 1);
      // After fill(): its count announcement, if any, gives way to this one.
      say(PDF_WORDS.liveFilled(file.name, out.text.length));
      return;
    }
    const words = failure[out.reason];
    if (words) setFileError(words);
  };

  const onFile = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0] ?? null;
    // Reset, so that choosing the same file again fires `change` again (11.2).
    e.target.value = "";
    if (!file) return;
    // A new pick replaces whatever was going on: a read in progress, a question, an old error.
    readId.current++;
    setReading(null);
    setPending(null);
    setFileError(null);
    const refused = await checkPdfFile(file);
    if (refused) {
      setFileError(refused.kind === "not_pdf" ? PDF_WORDS.notPdf(file.name) : PDF_WORDS.tooLarge(file.name, refused.bytes));
      return;
    }
    if (edited) {
      setPending(file);
      setFocusNotice((n) => n + 1);
      return;
    }
    void start(file);
  };

  // By id, as the page's other focus moves (match-screen.tsx): the elements are drawn by CvFileRow.
  const focusButton = () => document.getElementById("cv-file-btn")?.focus();

  const replace = () => {
    const file = pending;
    setPending(null);
    focusButton();
    if (file) void start(file);
  };

  const keep = () => {
    setPending(null);
    focusButton();
    say(PDF_WORDS.liveKept);
  };

  return {
    reading,
    fileError,
    replacing: pending?.name ?? null,
    source,
    another: reading !== null || (from !== null && cv.trim() !== ""),
    filled,
    pick: () => document.getElementById("cv-file")?.click(),
    onFile: (e) => void onFile(e),
    replace,
    keep,
    boxEdited: () => {
      setFileError(null);
      setPending(null);
    },
  };
}

/** Once the box is back with a PDF's text, it shows the text's start (11.3, step 5). */
export function useScrollBoxTop(filled: number) {
  useEffect(() => {
    const box = document.getElementById("cv");
    if (filled && box) box.scrollTop = 0;
  }, [filled]);
}

const FileIcon = () => (
  <svg viewBox="0 0 16 16" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.5">
    <path d="M4 1.75h5.25L12.25 4.75v9.5H4z" />
    <path d="M9 1.75v3.25h3.25" />
  </svg>
);

/** In the box's place while a PDF is read: the same size, so nothing under it moves. */
export function CvReading({ r }: { r: Reading }) {
  const known = r.page !== null && r.total !== null;
  const done = known ? Math.round(((r.page! - 1) / r.total!) * 100 + 100 / r.total! / 2) : 0;
  return (
    <div className="cv-reading" id="cv-reading" data-pages={known ? "known" : "unknown"} style={{ "--done": `${done}%` } as React.CSSProperties}>
      <p className="name">{PDF_WORDS.reading(r.name)}</p>
      <div className="bar" aria-hidden="true">
        <i />
      </div>
      <p className="machine">{known ? PDF_WORDS.page(r.page!, r.total!) : r.loadingReader ? PDF_WORDS.loadingReader : ""}</p>
    </div>
  );
}

export function CvSource({ name }: { name: string }) {
  return (
    <p className="cv-source" id="cv-source">
      {PDF_WORDS.sourceBefore}
      <b>{name}</b>
      {PDF_WORDS.sourceAfter}
    </p>
  );
}

/** "or", the picker's button, the hidden input, the hint; then the file's own error, then the question. */
export function CvFileRow({ pdf }: { pdf: CvPdf }) {
  const onKey = (e: KeyboardEvent) => {
    if (e.key === "Escape") {
      e.preventDefault();
      pdf.keep();
    }
  };
  return (
    <>
      <div className="cv-file">
        <span className="or" aria-hidden="true">
          {PDF_WORDS.or}
        </span>
        {/* Never disabled: a pick while a file is read cancels that read (11.2). */}
        <button className="btn btn-line" type="button" id="cv-file-btn" aria-describedby={`cv-file-hint${pdf.fileError ? " cv-file-error" : ""}`} onClick={pdf.pick}>
          <FileIcon />
          {pdf.another ? PDF_WORDS.chooseAgain : PDF_WORDS.choose}
        </button>
        {/* No `name`: the file is never part of a form submission. */}
        <input type="file" id="cv-file" accept="application/pdf,.pdf" tabIndex={-1} hidden onChange={pdf.onFile} />
        <p className="cv-file-hint" id="cv-file-hint">
          {PDF_WORDS.hint}
        </p>
      </div>
      <p className="field-error" id="cv-file-error" role="alert" hidden={pdf.fileError === null}>
        <span>{pdf.fileError}</span>
      </p>
      {pdf.replacing !== null ? (
        <div className="notice cv-replace" id="cv-replace" role="group" aria-labelledby="cv-replace-h" tabIndex={-1} onKeyDown={onKey}>
          <strong id="cv-replace-h">{PDF_WORDS.replaceHeading}</strong>
          {PDF_WORDS.replaceSentence(pdf.replacing)}
          <div className="ways">
            <button className="btn btn-solid" type="button" onClick={pdf.replace}>
              {PDF_WORDS.replaceYes}
            </button>
            <button className="btn btn-line" type="button" onClick={pdf.keep}>
              {PDF_WORDS.replaceNo}
            </button>
          </div>
        </div>
      ) : null}
    </>
  );
}
