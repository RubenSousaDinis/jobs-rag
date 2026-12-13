"use client";

// The chip row, "+ Filter" and the filter editor (handoff 3.2 to 3.4). PR 7.
//
// A chip is a toggle: switching it off searches again without that value and leaves the chip in
// its place, struck through, so it can be switched back to see what it removed. The editor opens in
// place (a disclosure, not a dialog); every switch searches again and keeps the focus where it is.

import { useId, useRef, useState, type FormEvent, type KeyboardEvent } from "react";
import { canonicalList, type AddressFilters } from "@/lib/ui/address";
import { chipRow, hasChip, type Chip, type ChipField } from "@/lib/ui/chips";
import {
  COUNTRY_CODES_BY_NAME,
  COUNTRY_NAMES,
  EMPLOYMENT_LABELS,
  EMPLOYMENT_TYPES,
  FUNCTIONS,
  POSTED_CHOICES,
  REGIONS,
  SENIORITIES,
  WORKPLACES,
  WORKPLACE_LABELS,
  functionLabel,
  postedLabel,
  salaryLabel,
  seniorityLabel,
} from "@/lib/ui/labels";
import { useSearchState, type SearchState } from "./search-state";

function chipFor(field: ChipField, value: string | number): Chip {
  // Only id, field and value matter to the state; the label is rebuilt by chipRow.
  const key = { workplace: "wp", countries: "c", regions: "reg", salaryMinEur: "pay", functions: "fn", seniority: "sen", postedWithinDays: "days", employmentTypes: "emp", companies: "co" }[field];
  return { id: `${key}:${value}`, field, value, label: String(value), ariaLabel: String(value) };
}

export function CheckToggle({ pressed, label, onToggle }: { pressed: boolean; label: string; onToggle(): void }) {
  return (
    <button className="check" type="button" aria-pressed={pressed} onClick={onToggle}>
      <i aria-hidden="true" />
      {label}
    </button>
  );
}

export function FilterChips() {
  const state = useSearchState();
  const [open, setOpen] = useState(false);
  const addRef = useRef<HTMLButtonElement>(null);
  if (!state) return null;
  const row = chipRow(state.filters, state.offChips);
  const anyOn = row.some((c) => c.on);
  const close = () => {
    setOpen(false);
    addRef.current?.focus();
  };
  return (
    <>
      <div className="chips" role="group" aria-label="Filters. Switch one off to see what it removed.">
        {row.map((c) => (
          <button key={c.id} className="chip" type="button" aria-pressed={c.on} aria-label={c.ariaLabel} onClick={() => state.switchChip(c)}>
            <span>{c.label}</span>
          </button>
        ))}
        <button ref={addRef} className="chip chip-add" type="button" aria-expanded={open} aria-controls="editor" onClick={() => setOpen((o) => !o)}>
          <span>Filter</span>
        </button>
        {anyOn ? (
          <button className="link" type="button" onClick={state.clearChips}>
            Clear
          </button>
        ) : null}
      </div>
      {open ? <Editor state={state} onClose={close} /> : <div id="editor" hidden />}
    </>
  );
}

function Switch({ pressed, label, onPress }: { pressed: boolean; label: string; onPress(): void }) {
  return (
    <button className="chip opt" type="button" aria-pressed={pressed} onClick={onPress}>
      <span>{label}</span>
    </button>
  );
}

function Editor({ state, onClose }: { state: SearchState; onClose(): void }) {
  const f = state.filters;
  const ids = useId();
  const [floor, setFloor] = useState(typeof f.salaryMinEur === "number" ? String(Math.round(f.salaryMinEur / 1000)) : "");

  /** A list switch: on adds the value (and switches its chip back on), off works like the chip. */
  const toggle = (field: Exclude<ChipField, "salaryMinEur" | "postedWithinDays">, value: string) => {
    const chip = chipFor(field, value);
    if (hasChip(f, chip)) state.switchChip(chip);
    else state.setFilters({ ...f, [field]: canonicalList(field, [...f[field], value]) }, { on: [chip] });
  };
  const list = (field: Exclude<ChipField, "salaryMinEur" | "postedWithinDays">, values: readonly string[], label: (v: string) => string) => (
    <div className="opts">
      {values.map((v) => (
        <Switch key={v} pressed={f[field].includes(v)} label={label(v)} onPress={() => toggle(field, v)} />
      ))}
    </div>
  );

  const setFloorValue = (e: FormEvent) => {
    e.preventDefault();
    const k = Number(floor.replace(/[^\d]/g, ""));
    if (!k) return;
    const chip = chipFor("salaryMinEur", k * 1000);
    state.setFilters({ ...f, salaryMinEur: k * 1000 }, { on: [chip] });
  };

  const onKeyDown = (e: KeyboardEvent) => {
    if (e.key === "Escape") {
      e.preventDefault();
      onClose();
    }
  };

  const days = typeof f.postedWithinDays === "number" ? f.postedWithinDays : null;
  const pay = typeof f.salaryMinEur === "number" ? f.salaryMinEur : null;
  return (
    <div className="editor" id="editor" role="group" aria-label="Add or change filters" onKeyDown={onKeyDown}>
      <fieldset>
        <legend>Workplace</legend>
        {list("workplace", WORKPLACES, (v) => WORKPLACE_LABELS[v as keyof typeof WORKPLACE_LABELS])}
        <CheckToggle
          pressed={f.includeUnknownWorkplace}
          label="Include jobs that state no workplace"
          onToggle={() => state.setFilters({ ...f, includeUnknownWorkplace: !f.includeUnknownWorkplace })}
        />
      </fieldset>
      <fieldset>
        <legend>Region</legend>
        {list("regions", REGIONS, (v) => v)}
        <div className="row">
          <label htmlFor={`${ids}-country`}>Or a country</label>
          <select
            id={`${ids}-country`}
            value=""
            onChange={(e) => {
              const code = e.target.value;
              if (code && !f.countries.includes(code)) toggle("countries", code);
            }}
          >
            <option value="">Add a country…</option>
            {COUNTRY_CODES_BY_NAME.map((code) => (
              <option key={code} value={code}>
                {COUNTRY_NAMES[code]}
              </option>
            ))}
          </select>
        </div>
      </fieldset>
      <fieldset>
        <legend>Salary</legend>
        <form className="row" onSubmit={setFloorValue}>
          <label htmlFor={`${ids}-floor`}>At least €</label>
          <input
            id={`${ids}-floor`}
            type="text"
            inputMode="numeric"
            pattern="[0-9]*"
            maxLength={4}
            placeholder="100"
            aria-describedby={`${ids}-unit`}
            value={floor}
            onChange={(e) => setFloor(e.target.value)}
          />
          <span id={`${ids}-unit`}>k a year</span>
          <button className="btn btn-line" type="submit">
            Set
          </button>
          {pay !== null ? (
            <button className="link" type="button" onClick={() => state.switchChip(chipFor("salaryMinEur", pay))} aria-label={`Remove ${salaryLabel(pay)}`}>
              Remove
            </button>
          ) : null}
        </form>
        <CheckToggle pressed={f.includeNoSalary} label="Include jobs with no published salary" onToggle={() => state.setFilters({ ...f, includeNoSalary: !f.includeNoSalary })} />
      </fieldset>
      <fieldset>
        <legend>Seniority</legend>
        {list("seniority", SENIORITIES, seniorityLabel)}
      </fieldset>
      <fieldset>
        <legend>Function</legend>
        {list("functions", FUNCTIONS, functionLabel)}
      </fieldset>
      <fieldset>
        <legend>Posted</legend>
        <div className="opts">
          {POSTED_CHOICES.map((d) => (
            <Switch
              key={d}
              pressed={days === d}
              label={postedLabel(d)}
              onPress={() => {
                // One at a time: another choice replaces it, the pressed one clears it.
                if (days === d) state.switchChip(chipFor("postedWithinDays", d));
                else state.setFilters({ ...f, postedWithinDays: d } as AddressFilters, { on: [chipFor("postedWithinDays", d)] });
              }}
            />
          ))}
        </div>
      </fieldset>
      <fieldset>
        <legend>Employment type</legend>
        {list("employmentTypes", EMPLOYMENT_TYPES, (v) => EMPLOYMENT_LABELS[v as keyof typeof EMPLOYMENT_LABELS])}
      </fieldset>
      <div className="done">
        <p>Each switch searches again. No model is called.</p>
        <button className="btn btn-line" type="button" onClick={onClose}>
          Done
        </button>
      </div>
    </div>
  );
}
