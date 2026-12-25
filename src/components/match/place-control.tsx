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
    <fieldset className="place" id={PLACE_GROUP_ID} aria-describedby={overridden ? "place-note" : undefined}>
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
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  const list = useRef<HTMLUListElement>(null);
  // A picked name opens the whole list, not a list of itself.
  const codes = country && text === COUNTRY_NAMES[country] ? COUNTRY_CODES_BY_NAME : countriesFor(text);
  const activeCode = open ? codes[active] : undefined;

  useEffect(() => {
    if (activeCode) document.getElementById(optionId(activeCode))?.scrollIntoView?.({ block: "nearest" });
  }, [activeCode]);

  const show = () => {
    setOpen(true);
    setActive(country ? codes.indexOf(country) : -1);
  };
  const pick = (code: string) => {
    setText(COUNTRY_NAMES[code]!);
    setOpen(false);
    onPick(code);
  };
  const type = (next: string) => {
    setText(next);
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
      // Always: Enter in this field picks, and must never submit the form (a match is one of three a day).
      e.preventDefault();
      if (activeCode) pick(activeCode);
    } else if (e.key === "Escape" && open) {
      e.preventDefault();
      setOpen(false);
    } else if (e.key === "Tab" && activeCode && text.trim()) pick(activeCode);
  };

  return (
    <div className="place-country">
      <label htmlFor={COUNTRY_INPUT_ID}>{PLACE_WORDS.countryLabel}</label>
      <input
        id={COUNTRY_INPUT_ID}
        type="text"
        role="combobox"
        aria-autocomplete="list"
        aria-expanded={open}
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
        onBlur={() => {
          setOpen(false);
          if (country) setText(COUNTRY_NAMES[country]!);
        }}
        onKeyDown={onKeyDown}
      />
      <ul id={LIST_ID} role="listbox" aria-label={PLACE_WORDS.listLabel} hidden={!open || codes.length === 0} ref={list}>
        {open
          ? codes.map((code, i) => (
              // The press must not take the focus from the field: its blur would close the list first.
              <li key={code} id={optionId(code)} role="option" aria-selected={i === active} onMouseDown={(e) => e.preventDefault()} onClick={() => pick(code)}>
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
