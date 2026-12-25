"use client";

// "Where you can work from" on the match form (PRD 009, #103). PR 10r.
//
// Three native radios, so the browser gives the name, the arrow keys and the focus. The country is a
// text field with a list under it (the ARIA combobox pattern): ~250 names in a native select can't be
// searched by typing on a phone. The list opens in place, as the filter editor does, so it never sits
// under a phone's keyboard or over the button. Nothing here sends anything.

import { useEffect, useRef, useState, type KeyboardEvent } from "react";
import { PLACE_WORDS } from "@/lib/llm/match/place-words";
import type { PlaceRequest } from "@/lib/llm/match/wire";
import { countryCode, normaliseText } from "@/lib/normalise/location";
import { COUNTRY_CODES_BY_NAME, COUNTRY_NAMES } from "@/lib/ui/labels";

/** The visitor's choice. `country` stays when another option is chosen, for when they come back. */
export interface PlaceChoice {
  from: PlaceRequest["from"];
  country: string | null;
}

export const DEFAULT_PLACE: PlaceChoice = { from: "cv", country: null };

/** The request's `place`, or null while "A country" is chosen and none is picked. */
export function placeRequest(p: PlaceChoice): PlaceRequest | null {
  if (p.from !== "country") return { from: p.from };
  return p.country === null ? null : { from: "country", country: p.country };
}

export const PLACE_GROUP_ID = "place";
export const COUNTRY_INPUT_ID = "place-country";
const LIST_ID = "place-countries";
const optionId = (code: string) => `place-${code}`;

const SEARCHABLE = COUNTRY_CODES_BY_NAME.map((code) => ({ code, name: normaliseText(COUNTRY_NAMES[code]!) }));

/** The countries for what was typed: a name people use ("UK"), names that start so, then a later word. */
function countriesFor(typed: string): readonly string[] {
  const q = normaliseText(typed);
  if (!q) return typed.trim() ? [] : COUNTRY_CODES_BY_NAME;
  const known = countryCode(typed);
  const starts = SEARCHABLE.filter((c) => c.name.startsWith(q));
  const later = SEARCHABLE.filter((c) => c.name.includes(` ${q}`));
  return [...new Set([...(known ? [known] : []), ...[...starts, ...later].map((c) => c.code)])];
}

interface PlaceControlProps {
  value: PlaceChoice;
  onChange(next: PlaceChoice): void;
  /** A country or region filter is on: it wins, and the control says so. */
  overridden: boolean;
  /** "A country" was sent with none picked. */
  error: boolean;
  /** The page's one status region. */
  say(text: string): void;
}

export function PlaceControl({ value, onChange, overridden, error, say }: PlaceControlProps) {
  const option = (from: PlaceChoice["from"], label: string) => (
    <label className="place-opt">
      <input type="radio" name="place" checked={value.from === from} onChange={() => onChange({ ...value, from })} />
      <span>{label}</span>
    </label>
  );
  return (
    <fieldset
      className="place"
      id={PLACE_GROUP_ID}
      aria-describedby={overridden ? "place-note" : undefined}
      onKeyDown={(e) => {
        // Enter in a radio or the field would submit the form, and a match is one of three a day. The
        // offers after a result put the focus here, so a second or a held Enter lands here too.
        if (e.key === "Enter") e.preventDefault();
      }}
    >
      <legend>{PLACE_WORDS.legend}</legend>
      {overridden ? (
        <p className="place-note" id="place-note">
          {PLACE_WORDS.filtersWin}
        </p>
      ) : null}
      {option("cv", PLACE_WORDS.cv)}
      {option("country", PLACE_WORDS.country)}
      {value.from === "country" ? <CountryField country={value.country} onPick={(country) => onChange({ ...value, country })} error={error} say={say} /> : null}
      {option("anywhere", PLACE_WORDS.anywhere)}
    </fieldset>
  );
}

function CountryField({ country, onPick, error, say }: { country: string | null; onPick(code: string | null): void; error: boolean; say(text: string): void }) {
  const [text, setText] = useState(country ? COUNTRY_NAMES[country]! : "");
  // What the list is filtered by; null is the whole list. Apart from `text`: a name typed whole is a
  // pick, and must not swap the list under the row that is active.
  const [query, setQuery] = useState<string | null>(null);
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  const input = useRef<HTMLInputElement>(null);
  const list = useRef<HTMLUListElement>(null);
  const pressed = useRef(false);
  const codes = query === null ? COUNTRY_CODES_BY_NAME : countriesFor(query);
  const listed = open && codes.length > 0;
  const activeCode = listed ? codes[active] : undefined;

  // Is a button or a finger down? The blur it causes must wait for its click (`onBlur`).
  useEffect(() => {
    const down = () => void (pressed.current = true);
    const up = () => void (pressed.current = false);
    window.addEventListener("pointerdown", down, true);
    window.addEventListener("pointerup", up, true);
    window.addEventListener("pointercancel", up, true);
    return () => {
      window.removeEventListener("pointerdown", down, true);
      window.removeEventListener("pointerup", up, true);
      window.removeEventListener("pointercancel", up, true);
    };
  }, []);

  useEffect(() => {
    if (activeCode) document.getElementById(optionId(activeCode))?.scrollIntoView?.({ block: "nearest" });
  }, [activeCode]);

  const show = () => {
    const all = country !== null || !text.trim();
    setQuery(all ? null : text);
    setOpen(true);
    setActive(country ? COUNTRY_CODES_BY_NAME.indexOf(country) : all ? -1 : 0);
  };
  const pick = (code: string) => {
    setText(COUNTRY_NAMES[code]!);
    setOpen(false);
    onPick(code);
  };
  const type = (next: string) => {
    setText(next);
    setQuery(next);
    const found = countriesFor(next);
    setOpen(true);
    if (list.current) list.current.scrollTop = 0;
    setActive(next.trim() && found.length ? 0 : -1);
    // A name typed whole is a pick. Anything else unpicks: the field never sends what it doesn't show.
    onPick(countryCode(next));
    if (next.trim()) say(PLACE_WORDS.found(found.length));
  };
  const onKeyDown = (e: KeyboardEvent) => {
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      if (!open) show();
      else if (codes.length) setActive((a) => (e.key === "ArrowDown" ? (a + 1) % codes.length : a <= 0 ? codes.length - 1 : a - 1));
    } else if (e.key === "Enter") {
      // It never submits the form: the whole control's rule, above.
      if (activeCode) pick(activeCode);
    } else if (e.key === "Escape" && open) {
      e.preventDefault();
      setOpen(false);
    } else if (e.key === "Tab" && activeCode && text.trim()) pick(activeCode);
  };

  // The list is in the page, so closing it moves what is below. Closed at the press, "Anywhere" and
  // the button would leave the pointer before its click: it waits until the press is over.
  const onBlur = () => {
    if (country) setText(COUNTRY_NAMES[country]!);
    const close = () =>
      setTimeout(() => {
        if (document.activeElement !== input.current) setOpen(false);
      }, 0);
    if (!pressed.current) return void close();
    const end = () => {
      window.removeEventListener("pointerup", end);
      window.removeEventListener("pointercancel", end);
      close();
    };
    window.addEventListener("pointerup", end);
    window.addEventListener("pointercancel", end);
  };

  return (
    <div className="place-country">
      <label htmlFor={COUNTRY_INPUT_ID}>{PLACE_WORDS.countryLabel}</label>
      <input
        ref={input}
        id={COUNTRY_INPUT_ID}
        type="text"
        role="combobox"
        aria-autocomplete="list"
        aria-expanded={listed}
        aria-controls={LIST_ID}
        aria-activedescendant={activeCode ? optionId(activeCode) : undefined}
        aria-invalid={error || undefined}
        aria-describedby={error ? "place-error" : undefined}
        autoComplete="off"
        spellCheck={false}
        placeholder={PLACE_WORDS.countryPlaceholder}
        value={text}
        onChange={(e) => type(e.target.value)}
        onClick={() => (open ? undefined : show())}
        onFocus={(e) => e.target.select()}
        onBlur={onBlur}
        onKeyDown={onKeyDown}
      />
      {/* A press on the list must not take the focus from the field. */}
      <ul id={LIST_ID} role="listbox" aria-label={PLACE_WORDS.listLabel} hidden={!listed} ref={list} onMouseDown={(e) => e.preventDefault()}>
        {listed
          ? codes.map((code, i) => (
              <li key={code} id={optionId(code)} role="option" aria-selected={i === active} onClick={() => pick(code)}>
                {COUNTRY_NAMES[code]}
              </li>
            ))
          : null}
      </ul>
      {open && codes.length === 0 ? <p className="place-note">{PLACE_WORDS.noneFound}</p> : null}
      {error ? (
        <p className="field-error" id="place-error" role="alert">
          {PLACE_WORDS.needsCountry}
        </p>
      ) : null}
    </div>
  );
}
