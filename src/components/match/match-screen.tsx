"use client";

// `/match`: the form, the wait and the result, on one address (design 10 handoff 3.8 to 3.15).
// PR 10d.
//
// Privacy (spec §11, CTO decision 5) is this file's first job. The CV lives in this component's
// state and nowhere else: not in the address, not in localStorage, sessionStorage, IndexedDB, a
// cookie, the history state or a cache, never logged, and sent only in the body of the one POST to
// /api/match (match-screen.test.tsx spies on each of those). The textarea has no `name`, so even a
// form submitted before the page's script runs carries nothing of it; `autocomplete="off"` keeps the
// browser from restoring it after a reload. The result lives here too, so a reload is an empty form,
// and the page asks before it is left while a wait or a result is on screen.
//
// The answer is read as it streams (wire.ts): step lines move the wait on, the outcome line picks
// the screen. Whether an attempt counted is the outcome's `counted`, never a guess.

import { useEffect, useLayoutEffect, useRef, useState, type FormEvent } from "react";
import { MAX_CV_CHARS } from "@/lib/llm/match/redact";
import { isCountryPlace, type UsedPlace } from "@/lib/llm/match/ad-places";
import { hasPlaceFilters, noJobsInPlaceNotice, placeSentence, PLACE_WORDS } from "@/lib/llm/match/place-words";
import type { WireOutcome, WireOutcomeLine } from "@/lib/llm/match/wire";
import {
  answerFailedNotice,
  cancelledNotice,
  cutOffNotice,
  cvCount,
  cvCountAnnouncement,
  cvError,
  cvTooLong,
  FORM_WORDS,
  internalNotice,
  leftLine,
  matchAgainLine,
  MATCH_NEEDS_CV,
  noJobsNotice,
  notSavedNotice,
  profileNotice,
  refusalNotice,
  searchNotice,
  WAIT_WORDS,
  wordsOnlyNotice,
  PDF_WORDS,
  type MatchNotice,
} from "@/lib/llm/match/words";
import { requestFilters, type AddressFilters } from "@/lib/ui/address";
import { chipsOf, type Chip } from "@/lib/ui/chips";
import { layout, resultAsText, resultHeading, type Matched } from "@/lib/ui/match-view";
import { ndjsonLines, parseLine } from "@/lib/ui/match-stream";
import { EXAMPLE_PATH, EXAMPLE_REFUSAL_LINK, exampleLinkText, type ExampleKind } from "@/lib/match/example/words";
import { ArrowOn, ArrowOut } from "../icons";
import { FilterChips } from "../filter-chips";
import { LocalFiltersProvider, useSearchState } from "../search-state";
import { CvFileRow, CvReading, CvSource, useCvPdf, useScrollBoxTop, type CvPdf } from "./cv-file";
import { MatchFailed, MatchResult, Notice, type PlaceUsed } from "./match-result";
import { COUNTRY_INPUT_ID, DEFAULT_PLACE, PLACE_GROUP_ID, PlaceControl, placeRequest, type PlaceChoice } from "./place-control";

type Refusal = Extract<WireOutcome, { status: "refused" }>["refusal"];
export type LimiterRefusal = Exclude<Refusal, { reason: "cv_empty" | "cv_too_long" }>;

export interface MatchScreenProps {
  /** The address's `f`, if it had one (PR 7's format). */
  initialFilters: AddressFilters;
  /** Matches left today for this address, from the first load's availability; null when unknown. */
  initialLeft: number | null;
  /** Why matching is closed on arrival (a limit, a budget, the counter, no model client), or null. */
  initialRefusal: LimiterRefusal | null;
  /** Jobs in the corpus, for "Searching 199 jobs"; null when unknown. */
  corpusJobs: number | null;
  /** A `match-…` test state to forward to the route; only ever set by the server when its flag is on. */
  testState: string | null;
  /** Which example /match/example shows (PR 10j, PRD 006), for the link under the form. */
  exampleKind: ExampleKind;
  /** Where PDF.js comes from (PR 10k); tests hand in a fake. The browser build by default. */
  loadPdfReader?: () => Promise<import("@/lib/ui/cv-pdf").PdfReader>;
}

/** A refusal that means "no match for you today": it links to the example (PRD 006, flow 3). */
const usedUp = (n: FormNoticeSource | null) => n?.type === "refusal" && (n.refusal.reason === "rate_limited" || n.refusal.reason === "budget_exhausted");

type Step = { state: "waiting" | "running" | "done" | "failed"; startedAt?: number; ms?: number };
const STEP_INDEX = { profile: 0, search: 1, answer: 2 } as const;

/** What the form's notice says; kept as its source so the "in 9 h" part can follow the clock. */
type FormNoticeSource =
  | { type: "refusal"; refusal: LimiterRefusal; counted: boolean }
  | { type: "outcome"; outcome: Exclude<WireOutcome, { status: "matched" | "refused" }>; counted: boolean; filtered: boolean }
  | { type: "cancelled" }
  | { type: "internal"; counted: boolean | null };

type View =
  | { kind: "form"; notice: FormNoticeSource | null }
  | { kind: "wait"; startedAt: number; steps: Step[] }
  | { kind: "result"; line: WireOutcomeLine & { outcome: Matched }; filtered: string | null };

const MATCH_URL = "/api/match";
const freshSteps = (): Step[] => [{ state: "waiting" }, { state: "waiting" }, { state: "waiting" }];
const hasFilters = (f: AddressFilters) => chipsOf(f).length > 0;
/** "Country: Portugal" → "Country Portugal", as the result's "Matched inside" line writes it. */
const matchedInside = (f: AddressFilters) => (hasFilters(f) ? `Matched inside: ${chipsOf(f).map((c) => c.ariaLabel.replace(": ", " ")).join(" · ")}` : null);

function formNotice(src: FormNoticeSource, left: number | null, now: Date | null): MatchNotice | { heading: string; sentence: string; why: string[]; action: null } {
  switch (src.type) {
    case "refusal":
      return refusalNotice(src.refusal, { counted: src.counted, left, now });
    case "cancelled":
      return cancelledNotice();
    case "internal":
      return internalNotice(src.counted);
    case "outcome": {
      const o = src.outcome;
      const ctx = { counted: src.counted, left, now };
      if (o.status === "no_jobs") return noJobsInPlaceNotice(o.place, src.filtered, o.searchMode.used === "words_only", o.removed, ctx) ?? noJobsNotice(src.filtered, o.searchMode.used === "words_only", o.removed, ctx);
      if (o.step === "search") return searchNotice(o.failure.reason, o.removed, ctx);
      if (o.step === "internal") return internalNotice(src.counted);
      // A failure this page has no words for: the outcome's own message (decision 1).
      return profileNotice(o.failure, o.removed, o.spend, ctx) ?? { heading: FORM_WORDS.title, sentence: o.message, why: [], action: null };
    }
  }
}

/** Where focus can be sent: a new screen's heading, its notice, the CV box, or the place control. */
type FocusTarget = "h1" | "banner" | "cv" | "place" | "country";

/** The browser's clock, after the first render only: the server's render has none (no "in 9 h"). */
function useNow(tickMs: number | null): Date | null {
  const [now, setNow] = useState<Date | null>(null);
  useEffect(() => {
    // Read the clock in a task, not in the effect's body: one render later, the same for hydration.
    const first = setTimeout(() => setNow(new Date()), 0);
    const t = tickMs === null ? null : setInterval(() => setNow(new Date()), tickMs);
    return () => {
      clearTimeout(first);
      if (t !== null) clearInterval(t);
    };
  }, [tickMs]);
  return now;
}

export function MatchScreen({ initialFilters, initialLeft, initialRefusal, corpusJobs, testState, exampleKind, loadPdfReader }: MatchScreenProps) {
  const [cv, setCv] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [filters, setFilters] = useState<AddressFilters>(initialFilters);
  const [offChips, setOffChips] = useState<readonly Chip[]>([]);
  const [place, setPlace] = useState<PlaceChoice>(DEFAULT_PLACE);
  const [placeError, setPlaceError] = useState(false);
  const [left, setLeft] = useState<number | null>(initialLeft);
  const [blocked, setBlocked] = useState(initialRefusal !== null && refusalNotice(initialRefusal, { counted: false, left: null, now: null }).refuses === true);
  const [view, setView] = useState<View>({ kind: "form", notice: initialRefusal ? { type: "refusal", refusal: initialRefusal, counted: false } : null });
  const [live, setLive] = useState("");
  const now = useNow(view.kind === "wait" ? 1_000 : 60_000);

  const run = useRef(0);
  const abort = useRef<AbortController | null>(null);
  const announced = useRef<string | null>(null);
  const slowSaid = useRef(false);
  const h1 = useRef<HTMLHeadingElement>(null);
  const box = useRef<HTMLTextAreaElement>(null);
  // Where focus goes once the next screen is on the page. State, not a ref: it commits in the same
  // render as the screen it belongs to, so an effect flushed before that render can't consume it.
  // A fresh object each time, so the same target asked twice (a refused button) moves focus again.
  const [focusReq, setFocusReq] = useState<{ to: FocusTarget } | null>(null);
  const setFocus = (to: FocusTarget | null) => setFocusReq(to ? { to } : null);

  // Focus moves with the screen (handoff section 8): the h1 of a new screen, or the notice.
  // A layout effect, not a passive one (PR 10e): the commit that swaps the screen removes the element
  // that had focus (the wait's heading, Cancel), and focus falls to <body>. A passive effect runs
  // after the browser may have painted, so for a moment the notice is on screen with focus on <body>,
  // and a screen reader can announce that drop before the move. A layout effect runs in the same
  // commit, before paint, so focus goes from the old screen straight to the new one.
  useLayoutEffect(() => {
    if (!focusReq) return;
    if (focusReq.to === "h1") h1.current?.focus();
    else if (focusReq.to === "cv") box.current?.focus();
    else if (focusReq.to === "place") document.querySelector<HTMLElement>(`#${PLACE_GROUP_ID} input:checked`)?.focus();
    else if (focusReq.to === "country") document.getElementById(COUNTRY_INPUT_ID)?.focus();
    else document.getElementById("banner")?.focus();
  }, [focusReq]);

  // Ask before the page is left while a wait or a result is on screen (handoff, changed rule 3).
  const guarded = view.kind !== "form";
  useEffect(() => {
    if (!guarded) return;
    const ask = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = "";
    };
    window.addEventListener("beforeunload", ask);
    return () => window.removeEventListener("beforeunload", ask);
  }, [guarded]);

  // "Taking longer than usual", once (state 23).
  const slow = view.kind === "wait" && now !== null && (now.getTime() - view.startedAt) / 1_000 > WAIT_WORDS.slowAfterS;
  useEffect(() => {
    if (slow && !slowSaid.current) {
      slowSaid.current = true;
      setLive(WAIT_WORDS.slowHeading);
    }
  }, [slow]);

  const steps = WAIT_WORDS.steps(corpusJobs);

  const setCvText = (next: string) => {
    setCv(next);
    // State 2 shows while typing; any error clears as soon as the text is valid again (3.8).
    const err = cvError(next);
    setError((prev) => (next.length > MAX_CV_CHARS ? err : prev !== null ? err : null));
    const say = cvCountAnnouncement(next.length);
    if (say !== announced.current) {
      announced.current = say;
      if (say) setLive(say);
    }
  };

  const pdf = useCvPdf({ cv, fill: setCvText, say: setLive, load: loadPdfReader });
  useScrollBoxTop(pdf.filled);

  const onCvChange = (next: string) => {
    setCvText(next);
    pdf.boxEdited();
  };

  const showForm = (notice: FormNoticeSource | null, focusOn: "banner" | "h1" | null) => {
    setView({ kind: "form", notice });
    setFocus(notice && focusOn === "banner" ? "banner" : focusOn === "h1" ? "h1" : null);
  };

  const onOutcome = (line: WireOutcomeLine, sentFilters: AddressFilters) => {
    const o = line.outcome;
    // The window after this attempt: the route's, when the limiter answered; unknown when the
    // attempt counted without one; unchanged when it did not count.
    if (line.limit) setLeft(Math.max(0, line.limit.max - line.limit.used));
    else if (line.counted) setLeft(null);
    if (o.status === "matched") {
      setView({ kind: "result", line: line as WireOutcomeLine & { outcome: Matched }, filtered: matchedInside(sentFilters) });
      setFocus("h1");
      return;
    }
    if (o.status === "refused") {
      const r = o.refusal;
      if (r.reason === "cv_empty" || r.reason === "cv_too_long") {
        setError(r.reason === "cv_empty" ? cvError("") : cvTooLong(r.length, r.maxChars));
        setView({ kind: "form", notice: null });
        setFocus("cv");
        return;
      }
      if (refusalNotice(r, { counted: line.counted, left: null, now: null }).refuses) setBlocked(true);
      showForm({ type: "refusal", refusal: r, counted: line.counted }, "banner");
      return;
    }
    showForm({ type: "outcome", outcome: o, counted: line.counted, filtered: hasFilters(sentFilters) }, "banner");
  };

  const start = async () => {
    // While a PDF is read the button is refused, and says why (11.2); the focus stays.
    if (pdf.reading) {
      setLive(PDF_WORDS.liveStillReading(pdf.reading.name));
      return;
    }
    const err = cvError(cv);
    if (err) {
      setError(err);
      setFocus("cv");
      return;
    }
    if (blocked) {
      setFocus("banner");
      return;
    }
    // With a country or region filter on, the server ignores `place` (`decidePlace`): a country not
    // picked yet must not stop the match under a line that says the filter wins.
    const where = placeRequest(place) ?? (hasPlaceFilters(filters) ? placeRequest(DEFAULT_PLACE) : null);
    if (where === null) {
      setPlaceError(true);
      setView((v) => (v.kind === "form" ? v : { kind: "form", notice: null }));
      setFocus("country");
      return;
    }
    const id = ++run.current;
    abort.current?.abort();
    const controller = new AbortController();
    abort.current = controller;
    slowSaid.current = false;
    const sentFilters = filters;
    setView({ kind: "wait", startedAt: Date.now(), steps: freshSteps() });
    setFocus("h1");
    const stale = () => id !== run.current;
    const body = JSON.stringify({ cv, place: where, ...(hasFilters(sentFilters) ? { filters: requestFilters(sentFilters) } : {}) });
    try {
      const res = await fetch(testState ? `${MATCH_URL}?state=${encodeURIComponent(testState)}` : MATCH_URL, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body,
        signal: controller.signal,
        cache: "no-store",
        credentials: "same-origin",
      });
      if (stale()) return;
      if (!res.ok || !res.body) {
        showForm({ type: "internal", counted: null }, "banner");
        return;
      }
      for await (const text of ndjsonLines(res.body)) {
        if (stale()) return;
        const parsed = parseLine(text);
        if (!parsed.ok) {
          controller.abort();
          showForm({ type: "internal", counted: null }, "banner");
          return;
        }
        const line = parsed.line;
        if (line.type === "step") {
          const i = STEP_INDEX[line.step];
          setView((v) => {
            if (v.kind !== "wait") return v;
            const next = v.steps.slice();
            next[i] = line.state === "started" ? { state: "running", startedAt: Date.now() } : { state: line.state === "done" ? "done" : "failed", ms: line.ms };
            return { ...v, steps: next };
          });
          if (line.state === "started") setLive(`Step ${i + 1} of 3: ${steps[i]!.name}.`);
          continue;
        }
        onOutcome(line, sentFilters);
        return;
      }
      if (!stale()) showForm({ type: "internal", counted: null }, "banner");
    } catch {
      // A cancel aborts on purpose and has already shown the form; anything else is ours.
      if (!stale()) showForm({ type: "internal", counted: null }, "banner");
    }
  };

  const cancel = () => {
    run.current++;
    abort.current?.abort();
    // The match goes on, on the server: it may not have taken a slot yet, and it can still give one
    // back (match.ts header). This page no longer hears about it, so what is left is unknown.
    setLeft(null);
    showForm({ type: "cancelled" }, "banner");
  };

  const onSubmit = (e: FormEvent) => {
    e.preventDefault();
    void start();
  };

  const back = () => showForm(null, "h1");

  // Each of these only changes the form. A match uses one of the visitor's three a day, so none of
  // them may start one (PRD 009): the visitor does, with Match my CV.
  const changePlace = (next: PlaceChoice) => {
    setPlace(next);
    setPlaceError(false);
  };
  const toPlace = () => {
    showForm(null, null);
    setFocus("place");
  };
  const pickCountry = () => {
    changePlace({ ...place, from: "country" });
    setView((v) => (v.kind === "form" ? v : { kind: "form", notice: null }));
    setFocus("country");
  };
  const lookAnywhere = () => {
    changePlace({ ...place, from: "anywhere" });
    setFocus("place");
    setLive(PLACE_WORDS.liveAnywhere);
  };
  const placeUsed = (used: UsedPlace | undefined): PlaceUsed | null =>
    used ? { used, sentence: placeSentence(used), change: used.from === "no_country" ? { label: PLACE_WORDS.pick, onClick: pickCountry } : { label: PLACE_WORDS.change, onClick: toPlace } } : null;

  const copy = async (m: Matched) => {
    const text = resultAsText(m, resultHeading(m.jobs.length, layout(m)), m.place ? placeSentence(m.place) : null);
    try {
      await navigator.clipboard.writeText(text);
      setLive("Copied.");
    } catch {
      setLive("The result could not be copied.");
    }
  };

  return (
    <LocalFiltersProvider
      filters={filters}
      offChips={offChips}
      onChange={(f, off) => {
        setFilters(f);
        // The control's note is above the filters, so a change there is said, not only shown.
        if (hasPlaceFilters(f) && !hasPlaceFilters(filters)) setLive(`${PLACE_WORDS.legend}: ${PLACE_WORDS.filtersWin}`);
        setOffChips(off);
      }}
    >
      <main className="frame match" id="main" aria-busy={view.kind === "wait" || undefined}>
        {/* One status element from the first render; only its text changes (PR 7's carried note). */}
        <p className="vh" role="status" aria-live="polite">
          {live}
        </p>
        {view.kind === "form" ? (
          <Form
            cv={cv}
            error={error}
            left={left}
            blocked={blocked}
            notice={view.notice ? formNotice(view.notice, left, now) : null}
            noticeRole={view.notice?.type === "cancelled" ? "status" : "alert"}
            switchOff={view.notice?.type === "outcome" && view.notice.outcome.status === "no_jobs" && view.notice.filtered ? chipsOf(filters) : []}
            place={{ value: place, onChange: changePlace, overridden: hasPlaceFilters(filters), error: placeError && !hasPlaceFilters(filters), say: setLive }}
            noJobsPlace={view.notice?.type === "outcome" && view.notice.outcome.status === "no_jobs" && isCountryPlace(view.notice.outcome.place) ? { onAnywhere: lookAnywhere, onCountry: pickCountry } : null}
            exampleKind={exampleKind}
            exampleInNotice={usedUp(view.notice)}
            h1={h1}
            box={box}
            pdf={pdf}
            onCv={onCvChange}
            onSubmit={onSubmit}
            onRetry={() => void start()}
            onRefused={() => setFocus("banner")}
            onStillReading={(file) => setLive(PDF_WORDS.liveStillReading(file))}
          />
        ) : view.kind === "wait" ? (
          <Wait chars={cv.length} steps={view.steps} names={steps} now={now} slow={slow} h1={h1} onCancel={cancel} />
        ) : view.line.outcome.answer.ok ? (
          <MatchResult
            m={view.line.outcome}
            place={placeUsed(view.line.outcome.place)}
            answerMs={view.line.timings?.answerMs}
            notices={{
              notSaved: notSavedNotice(left, view.line.outcome.removed),
              cutOff: view.line.outcome.answer.truncated ? cutOffNotice(layout(view.line.outcome).unreached) : null,
              wordsOnly: view.line.outcome.searchMode.used === "words_only" ? wordsOnlyNotice(view.line.outcome.searchMode.reason) : null,
            }}
            matchedInside={view.filtered}
            searched={corpusJobs}
            headingRef={h1}
            onCopy={() => void copy((view as { line: { outcome: Matched } }).line.outcome)}
            onBack={back}
            now={now ?? new Date()}
          />
        ) : (
          <Failed m={view.line.outcome} place={placeUsed(view.line.outcome.place)} counted={view.line.counted} left={left} now={now} searched={corpusJobs} h1={h1} onAgain={() => (left === 0 ? setFocus("banner") : void start())} onBack={back} />
        )}
      </main>
    </LocalFiltersProvider>
  );
}

function Failed({ m, place, counted, left, now, searched, h1, onAgain, onBack }: { m: Matched; place: PlaceUsed | null; counted: boolean; left: number | null; now: Date | null; searched: number | null; h1: React.Ref<HTMLHeadingElement>; onAgain(): void; onBack(): void }) {
  const answer = m.answer as Extract<Matched["answer"], { ok: false }>;
  const known = answerFailedNotice(answer.failure, m.jobs.length, m.removed, m.spend, { counted, left, now });
  const notice = known ?? { heading: "Couldn’t write the reasons this time.", sentence: answer.message, why: [], action: null as null };
  // No match left: the button stays, refused, and says why beside it (as the form's button does).
  const againLine = left === 0 ? leftLine(0) : matchAgainLine(left);
  return <MatchFailed m={m} place={place} notice={notice} againLine={againLine} againRefused={left === 0} searched={searched} headingRef={h1} onAgain={onAgain} onBack={onBack} now={now ?? new Date()} />;
}

interface FormProps {
  cv: string;
  error: string | null;
  left: number | null;
  blocked: boolean;
  notice: ReturnType<typeof formNotice> | null;
  noticeRole: "alert" | "status";
  /** State 10: one "Switch off" button per chip that is on. */
  switchOff: Chip[];
  place: React.ComponentProps<typeof PlaceControl>;
  /** No jobs in the control's place: the two ways on. Neither starts a match. */
  noJobsPlace: { onAnywhere(): void; onCountry(): void } | null;
  exampleKind: ExampleKind;
  /** The notice is a "used up" refusal: it carries the link to the example too. */
  exampleInNotice: boolean;
  h1: React.Ref<HTMLHeadingElement>;
  box: React.Ref<HTMLTextAreaElement>;
  pdf: CvPdf;
  onCv(next: string): void;
  onSubmit(e: FormEvent): void;
  onRetry(): void;
  onRefused(): void;
  onStillReading(file: string): void;
}

function Form({ cv, error, left, blocked, notice, noticeRole, switchOff, place, noJobsPlace, exampleKind, exampleInNotice, h1, box, pdf, onCv, onSubmit, onRetry, onRefused, onStillReading }: FormProps) {
  const counted = cvCount(cv.length);
  // While a PDF is read the button is refused as when matching is closed; pressing it says why.
  const refused = blocked || pdf.reading !== null;
  // Nothing to match (#180, PRD 002): truly disabled, unlike a refusal. A refusal wins, so the
  // button keeps saying why matching is closed even over an empty box. Server-rendered disabled
  // too: without the script the form cannot match anyway (the noscript notice points to /search).
  const empty = !refused && !cv.trim();
  return (
    <div className="split">
      <div>
        <h1 className="page-h" tabIndex={-1} ref={h1}>
          {FORM_WORDS.title}
        </h1>
        <p className="lead">{FORM_WORDS.lead}</p>
        <noscript>
          <p className="notice">
            {FORM_WORDS.noscript} <a href="/search">{FORM_WORDS.noscriptLink}</a>.
          </p>
        </noscript>
        {notice ? (
          <Notice n={notice} role={noticeRole} id="banner">
            {noJobsPlace ? (
              <div className="ways">
                <button className="btn btn-line" type="button" onClick={noJobsPlace.onAnywhere}>
                  {PLACE_WORDS.lookAnywhere}
                </button>
                <button className="btn btn-line" type="button" onClick={noJobsPlace.onCountry}>
                  {PLACE_WORDS.pick}
                </button>
              </div>
            ) : null}
            {switchOff.length ? <SwitchOffButtons chips={switchOff} /> : null}
            {notice.action === "try_again" ? (
              <button className="link" type="button" onClick={onRetry}>
                Try again
              </button>
            ) : null}
            {exampleInNotice ? (
              <a className="link" href={EXAMPLE_PATH}>
                {EXAMPLE_REFUSAL_LINK} <ArrowOn />
              </a>
            ) : null}
          </Notice>
        ) : null}
        <form onSubmit={onSubmit} noValidate>
          <label className="cv-label" htmlFor="cv">
            {FORM_WORDS.label}
          </label>
          <p className="cv-hint" id="cv-hint">
            {FORM_WORDS.hint}
          </p>
          {pdf.reading ? <CvReading r={pdf.reading} /> : null}
          {/* No `name`: nothing of the CV can leave in a form submission. No `maxlength`: a paste over
              the limit arrives whole and is refused in words, not cut in silence (3.8). While a PDF
              is read it stays in the DOM, hidden, so the label still points at it (11.2). */}
          <textarea
            ref={box}
            className="cv"
            id="cv"
            value={cv}
            onChange={(e) => onCv(e.target.value)}
            spellCheck={false}
            autoComplete="off"
            placeholder={FORM_WORDS.placeholder}
            aria-describedby={`cv-hint cv-count${pdf.source !== null ? " cv-source" : ""}${error ? " cv-error" : ""}`}
            aria-invalid={error ? true : undefined}
            hidden={pdf.reading !== null}
          />
          {pdf.source !== null && !pdf.reading ? <CvSource name={pdf.source} /> : null}
          <p className="cv-count" id="cv-count" hidden={counted === null}>
            {counted}
          </p>
          <p className="field-error" id="cv-error" role="alert" hidden={error === null}>
            {error}
          </p>
          <CvFileRow pdf={pdf} />
          <PlaceControl {...place} />
          <div className="cv-filters">
            <h2>
              {FORM_WORDS.filtersHeading} <span>{FORM_WORDS.filtersOptional}</span>
            </h2>
            <FilterChips label={FORM_WORDS.filtersLabel} editorNote={FORM_WORDS.editorNote} />
          </div>
          <div className="privacy">
            <h2>{FORM_WORDS.privacyHeading}</h2>
            {FORM_WORDS.privacy.map(([b, rest]) => (
              <p key={b}>
                <b>{b}</b> {rest}
              </p>
            ))}
          </div>
          <div className="go">
            <button
              className="btn btn-solid"
              type={refused ? "button" : "submit"}
              aria-describedby={empty ? "match-why left" : "left"}
              aria-disabled={refused || undefined}
              disabled={empty}
              onClick={
                refused
                  ? (e) => {
                      // Refused, not removed: it stays in the tab order and says why (3.8).
                      e.preventDefault();
                      if (pdf.reading) onStillReading(pdf.reading.name);
                      else onRefused();
                    }
                  : undefined
              }
            >
              {FORM_WORDS.button}
            </button>
            <div className="go-lines">
              <p id="match-why" hidden={!empty}>
                {MATCH_NEEDS_CV}
              </p>
              <p id="left">{leftLine(left)}</p>
            </div>
          </div>
        </form>
        <p className="example-link">
          <a className="link" href={EXAMPLE_PATH}>
            {exampleLinkText(exampleKind)} <ArrowOn />
          </a>
        </p>
      </div>
      <div className="side">
        <aside className="searchnote machine" aria-label="What a match runs, in short">
          {FORM_WORDS.margin.map((t) => (
            <p key={t}>{t}</p>
          ))}
        </aside>
      </div>
    </div>
  );
}

/** State 10's buttons: each switches its chip off on the form, through the chips' own state. */
function SwitchOffButtons({ chips }: { chips: Chip[] }) {
  const state = useSearchState();
  if (!state) return null;
  return (
    <div className="ways">
      {chips.map((c) => (
        <button key={c.id} className="btn btn-line" type="button" onClick={() => state.switchChip(c)}>
          Switch off “{c.label}”
        </button>
      ))}
    </div>
  );
}

function Wait({ chars, steps, names, now, slow, h1, onCancel }: { chars: number; steps: Step[]; names: ReturnType<typeof WAIT_WORDS.steps>; now: Date | null; slow: boolean; h1: React.Ref<HTMLHeadingElement>; onCancel(): void }) {
  const word = (s: Step) => {
    if (s.state === "waiting") return "waiting";
    if (s.state === "running") return `running · ${now && s.startedAt ? Math.max(0, Math.floor((now.getTime() - s.startedAt) / 1_000)) : 0} s`;
    return `${s.state === "done" ? "done" : "stopped"} · ${((s.ms ?? 0) / 1_000).toFixed(1)} s`;
  };
  return (
    <div className="split">
      <div>
        <h1 className="page-h" tabIndex={-1} ref={h1}>
          {WAIT_WORDS.title}
        </h1>
        <p className="lead">{WAIT_WORDS.lead(chars)}</p>
        <ol className="steps" aria-label="Steps">
          {names.map((n, i) => {
            const s = steps[i]!;
            return (
              <li className="step" key={n.name} data-state={s.state === "failed" ? "done" : s.state} aria-current={s.state === "running" ? "step" : undefined}>
                <span className="n" aria-hidden="true">
                  {i + 1}
                </span>
                <b>{n.name}</b>
                <span className="st">{word(s)}</span>
                <p>{n.text}</p>
              </li>
            );
          })}
        </ol>
        <p className="wait-note">
          {slow ? (
            <>
              <b>{WAIT_WORDS.slowHeading}</b> {WAIT_WORDS.slow}
            </>
          ) : (
            WAIT_WORDS.usually
          )}
        </p>
        <p className="wait-note">
          {WAIT_WORDS.keepOpen}{" "}
          <a className="link" href="/search" target="_blank" rel="noopener">
            {WAIT_WORDS.searchLink} <ArrowOut />
          </a>
          .
        </p>
        <div className="go">
          <button className="btn btn-line" type="button" aria-describedby="cancel-what" onClick={onCancel}>
            {WAIT_WORDS.cancel}
          </button>
          <p id="cancel-what">{WAIT_WORDS.cancelNote}</p>
        </div>
      </div>
      <div className="side" />
    </div>
  );
}
