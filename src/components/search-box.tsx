"use client";

// The wrapping search box (handoff 3.1). PR 7.
//
// A textarea that grows with its text and never holds a line break: Enter submits (with or without
// Shift), a pasted line break becomes a space. Without JavaScript it is still a GET form to /search
// that carries the filters that are on, so a search works with nothing but HTML.

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, type FormEvent, type KeyboardEvent } from "react";
import { formatFilters, normaliseQueryText, searchHref } from "@/lib/ui/address";
import { useHomeNav } from "./home-nav";
import { SearchIcon } from "./icons";
import { useSearchState } from "./search-state";

/**
 * The box's limit: MAX_QUERY_CHARS in src/lib/rag/filters.ts, not imported here because that file
 * brings zod into the browser bundle. A test holds the two (and the invalid message) together.
 */
export const BOX_MAX_CHARS = 2000;

const EMPTY_MESSAGE = "Type a few words to search for. Filters narrow the jobs down; your words rank them.";

/** Browsers without `field-sizing: content` (Firefox and older Safari) get the same growth from script. */
function autosize(t: HTMLTextAreaElement | null) {
  if (!t || typeof CSS === "undefined" || CSS.supports("field-sizing", "content")) return;
  t.style.height = "auto";
  t.style.height = `${t.scrollHeight}px`;
}

export function SearchBox({ q = "", error = null }: { q?: string; error?: string | null }) {
  const router = useRouter();
  const state = useSearchState();
  const home = useHomeNav();
  const ref = useRef<HTMLTextAreaElement>(null);
  const [value, setValue] = useState(q);
  const [emptyError, setEmptyError] = useState(false);
  // Back and Forward change the address's query under a mounted box: follow it.
  const [forQ, setForQ] = useState(q);
  if (forQ !== q) {
    setForQ(q);
    setValue(q);
    setEmptyError(false);
  }
  const message = emptyError ? EMPTY_MESSAGE : error;

  useEffect(() => {
    const t = ref.current;
    autosize(t);
    const onResize = () => autosize(ref.current);
    window.addEventListener("resize", onResize);
    void document.fonts?.ready.then(() => autosize(ref.current));
    // "/" anywhere outside a field focuses the box and selects its text (handoff 3.1).
    const onKey = (e: globalThis.KeyboardEvent) => {
      if (e.key !== "/" || e.metaKey || e.ctrlKey || e.altKey || e.defaultPrevented) return;
      const target = e.target as HTMLElement | null;
      if (target?.closest("input, textarea, select, [contenteditable='true']")) return;
      e.preventDefault();
      ref.current?.focus();
      ref.current?.select();
    };
    document.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("resize", onResize);
      document.removeEventListener("keydown", onKey);
    };
  }, []);

  useEffect(() => autosize(ref.current), [value]);

  // An invalid search keeps (or puts) the focus in the box.
  useEffect(() => {
    if (message) ref.current?.focus();
  }, [message]);

  const submit = (e?: FormEvent) => {
    e?.preventDefault();
    const text = normaliseQueryText(value);
    if (!text) {
      // Empty is never sent (state 14): the box says why and keeps the focus.
      setEmptyError(true);
      ref.current?.focus();
      return;
    }
    setEmptyError(false);
    if (state) state.submit(text);
    else if (home) home.go(searchHref(text));
    else router.push(searchHref(text));
  };

  const onKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    // Enter that confirms an input method's composition is not a search (Safari reports keyCode 229).
    if (e.key === "Enter" && (e.nativeEvent.isComposing || e.keyCode === 229)) return;
    if (e.key === "Enter") {
      e.preventDefault();
      submit();
    } else if (e.key === "Escape") {
      e.currentTarget.blur();
    }
  };

  // Once sentences are read, a submitted sentence is read afresh, so no `f` goes with it (design 10
  // handoff, section 4); PR 7 carried the filters over.
  const f = state && !state.reads ? formatFilters(state.filters) : "";
  return (
    <>
      <form className="search" role="search" action="/search" method="get" onSubmit={submit}>
        <label className="search-field" data-invalid={message ? "" : undefined}>
          <span className="vh">Describe the job you want</span>
          <textarea
            ref={ref}
            id="q"
            name="q"
            rows={1}
            maxLength={BOX_MAX_CHARS}
            placeholder="Describe the job you want"
            autoComplete="off"
            autoCapitalize="off"
            spellCheck={false}
            enterKeyHint="search"
            value={value}
            aria-invalid={message ? true : undefined}
            aria-describedby={message ? "q-error" : undefined}
            onChange={(e) => setValue(e.target.value.replace(/[\r\n]+/g, " "))}
            onKeyDown={onKeyDown}
          />
          <kbd className="key" aria-hidden="true">
            /
          </kbd>
        </label>
        {/* Without JavaScript the form encodes this value a second time. That is safe only because no
            value the address can hold contains ; , : or % (closed lists and company slugs), the
            characters formatFilters encodes; a second encoding would change them. */}
        {f ? <input type="hidden" name="f" value={f} /> : null}
        {state?.sort === "newest" ? <input type="hidden" name="sort" value="newest" /> : null}
        <button className="btn btn-solid" type="submit" aria-label="Search">
          <SearchIcon />
          <span aria-hidden="true">Search</span>
        </button>
      </form>
      {message ? (
        <p className="field-error" id="q-error" role="alert">
          {message}
        </p>
      ) : null}
    </>
  );
}
