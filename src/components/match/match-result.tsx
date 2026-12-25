"use client";

// The match result and the jobs without reasons: design 10 handoff 3.10 to 3.15. PR 10d.
//
// Untrusted text (handoff section 1): every line the model wrote, every passage and section name,
// the model ids and the refusal categories are React children only. Nothing here sets HTML, runs a
// markdown renderer or turns a URL inside such a string into a link. The only links built from the
// outcome are an ad's "View ad" and "Apply", and only for an https URL (safeHref, as PR 7).

import { useRef, useState, type KeyboardEvent, type MouseEvent, type ReactNode } from "react";
import type { MatchNotice, Removed } from "@/lib/llm/match/words";
import { isCountryPlace, type UsedPlace } from "@/lib/llm/match/ad-places";
import { PLACE_WORDS } from "@/lib/llm/match/place-words";
import { removedLong } from "@/lib/llm/match/words";
import { excerpt } from "@/lib/ui/excerpt";
import { ageText, count, daysSince, euroLine, ordinal, safeHref } from "@/lib/ui/format";
import { WORKPLACE_LABELS } from "@/lib/ui/labels";
import {
  answeredParts,
  captionOf,
  droppedLine,
  jobView,
  layout,
  placesView,
  resultHeading,
  resultLead,
  resultNote,
  seconds,
  spendLine,
  VERDICT_WORDS,
  type JobView,
  type LineView,
  type Matched,
  type MatchedJob,
  type PlacesView,
  type Source,
  type SpanView,
} from "@/lib/ui/match-view";
import { ArrowOut } from "../icons";
import { Marked } from "./marked";

/** An id the DOM can hold and a fragment can name: job ids are ours, but keep them to one alphabet. */
export const domId = (jobId: string) => `job-${jobId.replace(/[^A-Za-z0-9_-]/g, "_")}`;

/** A notice of section 6.1: heading, sentence, reason lines, then whatever the caller puts under it. */
export function Notice({ n, role, id, children }: { n: MatchNotice | { heading: string; sentence: string; why: string[] }; role: "alert" | "status" | "note"; id?: string; children?: ReactNode }) {
  return (
    <div className="notice" role={role} id={id} tabIndex={id ? -1 : undefined}>
      <strong>{n.heading}</strong>
      {n.sentence}
      {n.why.map((w, i) => (
        <span className="why machine" key={i}>
          {w}
        </span>
      ))}
      {children}
    </div>
  );
}

function OutLink({ href, label, title }: { href: string; label: string; title: string }) {
  const safe = safeHref(href);
  if (!safe) return null;
  // A new tab: the same tab would destroy a result that cannot be reloaded (handoff, changed rule 2).
  return (
    <a className="link" href={safe} target="_blank" rel="noopener noreferrer" aria-label={`${label}: ${title} (opens in a new tab)`}>
      {label} <ArrowOut />
    </a>
  );
}

function Acts({ job, live = true }: { job: MatchedJob["job"]; live?: boolean }) {
  if (!live || (!safeHref(job.jobUrl) && !safeHref(job.applyUrl))) return null;
  return (
    <p className="acts">
      <OutLink href={job.jobUrl} label="View ad" title={job.title} />
      <OutLink href={job.applyUrl} label="Apply" title={job.title} />
    </p>
  );
}

/** The place a match used, as the page says it (PR 10r). */
export interface PlaceUsed {
  used: UsedPlace;
  sentence: string;
  /** Back to the form's control. It starts no match. Null on the example, which has no form. */
  change: { label: string; onClick(): void } | null;
}

/** The line above the results: which place was used, why, and how to change it (PRD 009). */
function PlaceLine({ place }: { place: PlaceUsed | null }) {
  if (!place) return null;
  return (
    <div className="place-used">
      <p>{place.sentence}</p>
      {place.change ? (
        <button className="link" type="button" onClick={place.change.onClick}>
          {place.change.label}
        </button>
      ) : null}
    </div>
  );
}

const shortPlaces = (v: PlacesView) => `${v.shown.join(" · ")}${v.more ? ` and ${v.more} more` : ""}`;

/** Under a job's places: its main location's text, the whole list, or that the ad names none. */
function MorePlaces({ v, id }: { v: PlacesView; id: string }) {
  const [open, setOpen] = useState(false);
  if (!v.main && !v.more && !v.unplaced) return null;
  return (
    <div className="places">
      {v.unplaced ? <p>{PLACE_WORDS.unplaced}</p> : null}
      {v.main ? <p>{`${PLACE_WORDS.main} ${v.main}.`}</p> : null}
      {v.more ? (
        <>
          <button className="link" type="button" aria-expanded={open} aria-controls={id} onClick={() => setOpen(!open)}>
            {open ? "Show fewer places" : `Show all ${v.all.length} places`}
          </button>
          <p id={id} hidden={!open}>
            {open ? v.all.join(" · ") : null}
          </p>
        </>
      ) : null}
    </div>
  );
}

/** PR 7's two facts lines (company · location · workplace; pay · age), from the card. */
export function Facts({ job, now, place }: { job: MatchedJob["job"]; now: Date; place: UsedPlace | undefined }) {
  const places = placesView(job, place);
  const euro = euroLine(job.salary);
  const age = job.publishedAt ? ageText(daysSince(job.publishedAt, now)) : null;
  const copies = job.copies.length > 1 ? job.copies.length : 0;
  return (
    <>
      <p className="facts">
        <b>{job.company.name}</b>
        <span className="sep" />
        {places ? shortPlaces(places) : copies ? `${count(copies)} locations` : job.location}{" "}
        {job.workplace ? <span className="tag">{WORKPLACE_LABELS[job.workplace]}</span> : <span className="tag tag-none">Workplace not stated</span>}
      </p>
      <p className="facts">
        {job.salary.published !== null ? (
          <>
            <span className="pay">{job.salary.published}</span>
            {euro ? ` ${euro}` : null}
          </>
        ) : (
          (euro ?? "Pay not published")
        )}
        {age && job.publishedAt ? (
          <>
            <span className="sep" />
            <time dateTime={job.publishedAt}>{age}</time>
          </>
        ) : null}
      </p>
      {places ? <MorePlaces v={places} id={`places-${domId(job.jobId)}`} /> : null}
    </>
  );
}

const Uncited = () => <span className="tag tag-none unc">uncited</span>;

/** Spans in order, each followed by its citation numbers. */
function Spans({ spans }: { spans: SpanView[] }) {
  return (
    <span>
      {spans.map((s, i) => (
        <span key={i}>
          {s.text}
          {s.numbers.map((n) => (
            <span className="cn" key={n}>
              <span className="vh">citation </span>
              {n}
            </span>
          ))}
        </span>
      ))}
    </span>
  );
}

/**
 * One answer line: its text with a number after each cited span, and one source row per passage.
 * A "CV: … Job: …" reason is a CV / Job pair (#match-pairs); any other line stays a paragraph.
 */
function Item({ v, uid, open, toggle }: { v: LineView; uid: string; open: ReadonlySet<string>; toggle(id: string): void }) {
  return (
    <div className="item">
      <div className="claim">
        {v.pair ? (
          <dl className="pair">
            <dt>CV</dt>
            <dd>
              <Spans spans={v.pair.cv} />
            </dd>
            <dt>Job</dt>
            <dd>
              <Spans spans={v.pair.job} />
              {v.uncited ? <Uncited /> : null}
            </dd>
          </dl>
        ) : (
          <p>
            <Spans spans={v.spans} />
            {v.uncited ? <Uncited /> : null}
          </p>
        )}
      </div>
      <div className="srcs">
        {v.sources.length === 0 ? <p className="src-none machine">no passage cited for this line</p> : v.sources.map((s) => <SourceRow key={s.key} s={s} id={`${uid}-${s.n}`} open={open.has(`${uid}-${s.n}`)} toggle={toggle} />)}
      </div>
    </div>
  );
}

function SourceRow({ s, id, open, toggle }: { s: Source; id: string; open: boolean; toggle(id: string): void }) {
  const panel = `q-${id}`;
  if (!s.text) {
    return (
      <p className="src-none machine">
        <span className="cn">
          <span className="vh">Citation </span>
          {s.n}
        </span>{" "}
        {s.where} · passage text not returned
      </p>
    );
  }
  return (
    <div className="src">
      <button className="src-btn machine" type="button" aria-expanded={open} aria-controls={panel} onClick={() => toggle(id)}>
        <span className="cn">
          <span className="vh">Citation </span>
          {s.n}
        </span>
        <span className="src-what">{s.where}</span>
        <i className="chev" aria-hidden="true" />
      </button>
      {s.facts ? (
        <div className="cited cited-facts" id={panel} hidden={!open}>
          <p>{s.text}</p>
          <cite>{s.caption}</cite>
        </div>
      ) : (
        <blockquote className="cited" id={panel} hidden={!open}>
          <p>
            <Marked text={s.text} marks={s.marks} />
          </p>
          <cite>{captionOf(s)}</cite>
        </blockquote>
      )}
    </div>
  );
}

const allIds = (v: JobView, uid: string) =>
  (
    [
      ["r", v.reasons],
      ["g", v.gaps],
      ["o", v.notes],
    ] as const
  ).flatMap(([k, ls]) => ls.flatMap((l, i) => l.sources.filter((s) => s.text).map((s) => `${uid}-${k}${i}-${s.n}`)));

/** A job with a verdict, or with a section that did not parse (3.11). */
function FitCard({ v, index, cutHere, selected, onSelect, onKey, now, live, place }: { v: JobView; index: number; cutHere: boolean; selected: boolean; onSelect(): void; onKey(e: KeyboardEvent<HTMLLIElement>, toggleAll: () => void): void; now: Date; live: boolean; place: UsedPlace | undefined }) {
  const j = v.job.job;
  const uid = domId(j.jobId);
  const [open, setOpen] = useState<ReadonlySet<string>>(new Set());
  const ids = allIds(v, uid);
  const allOpen = ids.length > 0 && ids.every((id) => open.has(id));
  const toggle = (id: string) =>
    setOpen((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  const toggleAll = () => setOpen(allOpen ? new Set() : new Set(ids));
  const label = v.verdict ? VERDICT_WORDS[v.verdict] : "No verdict given";
  const items = (k: string, ls: LineView[]) => ls.map((l, i) => <Item key={i} v={l} uid={`${uid}-${k}${i}`} open={open} toggle={toggle} />);
  return (
    <li
      className="card fit"
      id={uid}
      tabIndex={0}
      data-result=""
      data-selected={selected ? "" : undefined}
      aria-label={`${ordinal(index + 1)}: ${label}: ${j.title}, ${j.company.name}`}
      onFocus={onSelect}
      onKeyDown={(e) => onKey(e, toggleAll)}
    >
      <span className="pos" aria-hidden="true">
        {index + 1}
      </span>
      <div className="body">
        <p>
          <span className={`verdict ${v.verdict ? `verdict-${v.verdict}` : "verdict-none"}`}>{label}</span>
        </p>
        <h2 className="title">{j.title}</h2>
        <Facts job={j} now={now} place={place} />
      </div>
      <aside className="note machine" aria-label="What the model read of this ad">
        <p>{v.given}</p>
        {v.hasGaps ? <p>a gap may be answered in a passage the model did not read</p> : null}
        {v.citations > 0 ? (
          <button className="all" type="button" aria-expanded={allOpen} onClick={toggleAll}>
            <span>
              {allOpen ? "Close" : "Open"} all {v.citations} citation{v.citations === 1 ? "" : "s"}
            </span>
            <i className="chev" aria-hidden="true" />
          </button>
        ) : null}
      </aside>
      <div className="items">
        {cutHere ? <p className="facts-only">The answer was cut off in this section: its last line may stop mid-sentence, and lines may be missing.</p> : null}
        {v.raw !== null ? (
          <>
            <div className="notice" role="note">
              <strong>This section could not be split into reasons and gaps.</strong>
              The model wrote about this job without a verdict line, so its text is shown whole, as written, and its citations were dropped. Read it as the model’s opinion, and check the ad yourself.
            </div>
            <h3>The model wrote</h3>
            <div className="item">
              <div className="claim">
                <p className="raw">
                  {v.raw}
                  <Uncited />
                </p>
              </div>
              <div className="srcs">
                <p className="src-none machine">citations dropped: the section has no verdict line</p>
              </div>
            </div>
          </>
        ) : (
          <>
            {v.noneCited ? (
              <div className="notice" role="note">
                <strong>Nothing in this section is tied to the ad.</strong>
                The model cited no passage for this job. Read these lines as its opinion, and check the ad yourself.
              </div>
            ) : null}
            {v.factsOnly ? <p className="facts-only">Every citation here points at this job’s facts (title, company, location, pay), which this site wrote, not at a passage of the ad.</p> : null}
            {v.reasons.length ? (
              <>
                <h3>Why it fits</h3>
                {items("r", v.reasons)}
              </>
            ) : null}
            {v.gaps.length ? (
              <>
                <h3>What the job asks for that your CV does not show</h3>
                {items("g", v.gaps)}
              </>
            ) : null}
            {v.notes.length ? (
              <>
                <h3>The model also wrote</h3>
                {items("o", v.notes)}
              </>
            ) : null}
            {v.empty ? <p className="plain">The model gave a verdict and no reasons for this job.</p> : null}
          </>
        )}
        <Acts job={j} live={live} />
      </div>
    </li>
  );
}

/** A row under the cards: not a fit (its lines), or no section (one machine line). 3.13. */
function RestRow({ v, unreached, live, place }: { v: JobView; unreached: boolean | null; live: boolean; place: UsedPlace | undefined }) {
  const places = placesView(v.job.job, place);
  const j = v.job.job;
  const uid = domId(j.jobId);
  const [open, setOpen] = useState<ReadonlySet<string>>(new Set());
  const toggle = (id: string) =>
    setOpen((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  const lines = [...v.notes, ...v.reasons, ...v.gaps];
  const safe = live ? safeHref(j.jobUrl) : null;
  return (
    <li className="rest-item" id={uid} tabIndex={-1}>
      <div className="rest-head">
        <p>
          <b>{j.title}</b>
          {j.company.name ? (
            <>
              <span className="sep" />
              {j.company.name}
            </>
          ) : null}
        </p>
        {safe ? <OutLink href={safe} label="View ad" title={j.title} /> : null}
      </div>
      {places ? (
        <>
          <p className="facts">{shortPlaces(places)}</p>
          <MorePlaces v={places} id={`places-${uid}`} />
        </>
      ) : null}
      {unreached === null ? (
        lines.map((l, i) => <Item key={i} v={l} uid={`${uid}-n${i}`} open={open} toggle={toggle} />)
      ) : (
        <p className="src-none machine">{unreached ? "the answer was cut off before the model reached this job" : "the model wrote nothing about this job"}</p>
      )}
    </li>
  );
}

const vh = (t: string) => <span className="vh">{t}</span>;

function JumpLink({ jobId, children }: { jobId: string; children: ReactNode }) {
  const id = domId(jobId);
  // A plain fragment link (the browser's Back returns to the list); the target also takes the focus.
  const onClick = (e: MouseEvent<HTMLAnchorElement>) => {
    if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    requestAnimationFrame(() => document.getElementById(id)?.focus());
  };
  return (
    <a href={`#${id}`} onClick={onClick}>
      {children}
    </a>
  );
}

/** The list of the jobs at the top (3.10): the one place the whole answer is visible at once. */
function JobIndex({ views, rest, total }: { views: JobView[]; rest: { v: JobView; label: string }[]; total: number }) {
  return (
    <nav className="index" aria-label={`The ${total} jobs of this result`}>
      <ol>
        {views.map((v) => (
          <li key={v.job.job.jobId}>
            <JumpLink jobId={v.job.job.jobId}>
              <span className={`verdict ${v.verdict ? `verdict-${v.verdict}` : "verdict-none"}`}>
                {v.verdict ? VERDICT_WORDS[v.verdict] : "No verdict"}
                {vh(": ")}
              </span>
              <span className="ix-what">
                <b>{v.job.job.title}</b>
                {v.job.job.company.name ? (
                  <>
                    <span className="sep" />
                    <span className="ix-co">
                      {vh(", ")}
                      {v.job.job.company.name}
                    </span>
                  </>
                ) : null}
              </span>
            </JumpLink>
          </li>
        ))}
        {rest.map(({ v, label }) => (
          <li className="ix-rest" key={v.job.job.jobId}>
            <JumpLink jobId={v.job.job.jobId}>
              <span className="ix-v">
                {label}
                {vh(": ")}
              </span>
              <span className="ix-what">
                <span className="ix-t">{v.job.job.title}</span>
                {v.job.job.company.name ? (
                  <>
                    <span className="sep" />
                    <span className="ix-co">
                      {vh(", ")}
                      {v.job.job.company.name}
                    </span>
                  </>
                ) : null}
              </span>
            </JumpLink>
          </li>
        ))}
      </ol>
    </nav>
  );
}

/**
 * /match/example (PR 10j, PRD 006): the same result about an invented CV. `notices.notSaved` then
 * carries the example's own notice (what it is, when it was made), and the closing lines about the
 * visitor's CV and the "Change the CV" button give way to `footer`.
 */
export interface ResultExample {
  /** Whose CV, in the heading and the lead, in place of "your CV". */
  cv: string;
  /** Inside the notice, under its copy button: the CV itself. */
  aside: ReactNode;
  /** False for invented jobs: their View ad and Apply addresses go nowhere, so no link is shown. */
  liveLinks: boolean;
  footer: ReactNode;
}

export interface ResultProps {
  m: Matched;
  /** Null for an outcome without a place (before PR 10q): the page is then as it was. */
  place: PlaceUsed | null;
  answerMs: number | undefined;
  notices: { notSaved: MatchNotice; cutOff: MatchNotice | null; wordsOnly: MatchNotice | null };
  example?: ResultExample;
  /** "Matched inside: Country Portugal · Seniority Senior", or null without filters. */
  matchedInside: string | null;
  searched: number | null;
  headingRef: React.Ref<HTMLHeadingElement>;
  onCopy(): void;
  onBack(): void;
  now: Date;
}

/** The result: answer.ok (3.10 to 3.14). */
export function MatchResult({ m, place, answerMs, notices, example, matchedInside, searched, headingRef, onCopy, onBack, now }: ResultProps) {
  const l = layout(m);
  const n = m.jobs.length;
  const views = l.cards.map((j) => jobView(j, m.jobs));
  const notFits = l.notFits.map((j) => jobView(j, m.jobs));
  const noSection = l.noSection.map((x) => ({ v: jobView(x.job, m.jobs), unreached: x.unreached }));
  const listRef = useRef<HTMLOListElement>(null);
  const [selected, setSelected] = useState(0);
  const onKey = (e: KeyboardEvent<HTMLLIElement>, toggleAll: () => void, index: number) => {
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    const onCard = e.target === e.currentTarget;
    if (e.key === "j" || e.key === "k" || (onCard && (e.key === "ArrowDown" || e.key === "ArrowUp"))) {
      e.preventDefault();
      const cards = listRef.current ? [...listRef.current.querySelectorAll<HTMLElement>(":scope > li.card")] : [];
      const next = Math.max(0, Math.min(cards.length - 1, index + (e.key === "j" || e.key === "ArrowDown" ? 1 : -1)));
      setSelected(next);
      cards[next]?.focus();
    } else if (e.key === "e" || (onCard && e.key === "Enter")) {
      e.preventDefault();
      toggleAll();
    }
  };
  const parts = answeredParts(m);
  const secs = seconds(answerMs);
  const dropped = droppedLine(m);
  const heading = resultHeading(n, l, example?.cv);
  const live = example?.liveLinks ?? true;
  return (
    <>
      <div className="split">
        <div>
          <h1 className="page-h" tabIndex={-1} ref={headingRef}>
            {heading}
          </h1>
          <p className="lead">
            {resultLead(n, matchedInside !== null, example?.cv, isCountryPlace(place?.used))} Each reason carries a number: open it to read the passage it rests on. A line marked <span className="tag tag-none">uncited</span> has no passage behind it.
          </p>
          <PlaceLine place={place} />
          {matchedInside ? <p className="unfiltered">{matchedInside}</p> : null}
          <Notice n={notices.notSaved} role="note">
            <button className="link" type="button" onClick={onCopy}>
              Copy the result as text
            </button>
            {example?.aside}
          </Notice>
          {notices.cutOff ? <Notice n={notices.cutOff} role="status" /> : null}
          {notices.wordsOnly ? <Notice n={notices.wordsOnly} role="status" /> : null}
        </div>
        <div className="side">
          {n > 1 ? (
            <JobIndex
              views={views}
              rest={[...notFits.map((v) => ({ v, label: "Not a fit" })), ...noSection.map(({ v, unreached }) => ({ v, label: unreached ? "Not reached" : "Not mentioned" }))]}
              total={n}
            />
          ) : null}
          <aside className="searchnote machine" aria-label="How this match ran, in short">
            {resultNote(m, l, searched, example?.cv).map((t, i) => (
              <p key={i}>{t}</p>
            ))}
          </aside>
        </div>
      </div>
      {views.length ? (
        <ol className="results" aria-label="Jobs that fit, strongest first" ref={listRef}>
          {views.map((v, i) => (
            <FitCard
              key={v.job.job.jobId}
              v={v}
              index={i}
              cutHere={l.cutIn === v.job.job.jobId}
              selected={selected === i}
              onSelect={() => setSelected(i)}
              onKey={(e, toggleAll) => onKey(e, toggleAll, i)}
              now={now}
              live={live}
              place={m.place}
            />
          ))}
        </ol>
      ) : (
        <div className="results" aria-hidden="true" />
      )}
      {notFits.length ? (
        <section className="rest" aria-labelledby="rest-h">
          <h2 id="rest-h">{views.length ? "Read by the model, not a fit" : "What the model wrote about each"}</h2>
          <p>One line each, as the model wrote it.</p>
          <ul>
            {notFits.map((v) => (
              <RestRow key={v.job.job.jobId} v={v} unreached={null} live={live} place={m.place} />
            ))}
          </ul>
        </section>
      ) : null}
      {noSection.length ? (
        <section className="rest" aria-labelledby="none-h">
          <h2 id="none-h">No answer for {noSection.length === 1 ? "this job" : `these ${noSection.length} jobs`}</h2>
          <p>
            {l.unreached && l.skipped
              ? "Sent to the model, with no section in its answer: skipped, or after the point where the answer was cut off."
              : l.unreached
                ? "Sent to the model, but the answer was cut off before it reached them."
                : `Sent to the model, but its answer has no section for ${noSection.length === 1 ? "it" : "them"}.`}
          </p>
          <ul>
            {noSection.map(({ v, unreached }) => (
              <RestRow key={v.job.job.jobId} v={v} unreached={unreached} live={live} place={m.place} />
            ))}
          </ul>
        </section>
      ) : null}
      {views.length ? (
        <p className="keys" aria-hidden="true">
          <span>
            on a job: <span className="key">j</span> <span className="key">k</span> next, previous
          </span>
          <span>
            <span className="key">e</span> open its citations
          </span>
        </p>
      ) : null}
      <div className="answered">
        {parts ? (
          <p>
            Reasons written by <span className="mono">{parts.model}</span>
            {parts.declined.length ? (
              <>
                {" after "}
                {parts.declined.map((d, i) => (
                  <span key={i}>
                    {i > 0 ? (i === parts.declined.length - 1 ? " and " : ", ") : null}
                    <span className="mono">{d}</span>
                  </span>
                ))}
                {` declined to answer.${secs ? ` ${secs} seconds in all.` : ""}`}
              </>
            ) : secs ? (
              ` in ${secs} seconds.`
            ) : (
              "."
            )}
          </p>
        ) : null}
        {example ? null : (
          <>
            <p>{removedLong(m.removed)}</p>
            <p>Your CV was not stored: not its text, not the profile drafted from it, not this result.</p>
          </>
        )}
        <p className="machine">{spendLine(m.spend)}</p>
        {dropped ? <p className="machine">{dropped}</p> : null}
        {example ? (
          example.footer
        ) : (
          <div className="go">
            <button className="btn btn-line" type="button" onClick={onBack}>
              Change the CV or the filters
            </button>
            <button className="btn btn-line" type="button" onClick={onCopy}>
              Copy the result as text
            </button>
          </div>
        )}
      </div>
    </>
  );
}

export interface FailedProps {
  m: Matched;
  place: PlaceUsed | null;
  notice: MatchNotice | { heading: string; sentence: string; why: string[]; action: null };
  /** Beside "Match again"; null when the notice offers no new match. */
  againLine: string | null;
  /** The button is refused (no match left today). */
  againRefused: boolean;
  searched: number | null;
  headingRef: React.Ref<HTMLHeadingElement>;
  onAgain(): void;
  onBack(): void;
  now: Date;
}

/** The jobs without reasons: answer.ok === false (3.15). PR 7's card, with no verdict. */
export function MatchFailed({ m, place, notice, againLine, againRefused, searched, headingRef, onAgain, onBack, now }: FailedProps) {
  const n = m.jobs.length;
  const mode = m.searchMode.used === "words_only" ? "words only" : "hybrid";
  const after = "after" in notice ? notice.after : undefined;
  return (
    <>
      <div className="split">
        <div>
          <h1 className="page-h" tabIndex={-1} ref={headingRef}>
            {n === 1 ? "1 job close to your CV, without reasons" : `${n} jobs close to your CV, without reasons`}
          </h1>
          <PlaceLine place={place} />
          <Notice n={notice} role="alert" id="banner">
            {after ? <p className="why">{after}</p> : null}
            {notice.action === "match_again" && againLine ? (
              <div className="go">
                <button className="btn btn-line" type="button" aria-describedby="again" aria-disabled={againRefused || undefined} onClick={onAgain}>
                  Match again
                </button>
                <p id="again">{againLine}</p>
              </div>
            ) : null}
          </Notice>
        </div>
        <div className="side">
          <aside className="searchnote machine" aria-label="How this match ran, in short">
            <p>3 search phrases drafted from your CV</p>
            <p>{`${searched === null ? "" : `${count(searched)} jobs searched · `}${mode} · ${n} kept, at most 2 per company`}</p>
            <p>reasons: not written</p>
          </aside>
        </div>
      </div>
      <ol className="results" aria-label="Jobs closest to your CV, closest first">
        {m.jobs.map((x) => {
          const j = x.job;
          const first = x.excerpts[0];
          const quote = first ? excerpt(first.text, []).text : "";
          return (
            <li className="card" key={j.jobId} tabIndex={0} data-result="" aria-label={`${ordinal(x.rank)}: ${j.title}, ${j.company.name}`}>
              <span className="pos" aria-hidden="true">
                {x.rank}
              </span>
              <div className="body">
                <h2 className="title">{j.title}</h2>
                <Facts job={j} now={now} place={m.place} />
                {first && quote ? (
                  <blockquote className="quote">
                    <p>{quote}</p>
                    <cite>{first.section === "" ? "From the top of the ad" : `From the ad, under “${first.section}”`}</cite>
                  </blockquote>
                ) : (
                  <p className="facts-only">Matched on this job’s facts (title, company, location, pay), not on a passage of the ad.</p>
                )}
                <Acts job={j} />
              </div>
              <aside className="note machine" aria-label="How close">
                <p>
                  {ordinal(x.rank)} closest of {n} to your search phrases
                </p>
              </aside>
            </li>
          );
        })}
      </ol>
      <div className="answered">
        <p>No reasons were written.</p>
        <p>{removedLong(m.removed as Removed)}</p>
        <p>Your CV was not stored: not its text, not the profile drafted from it.</p>
        <p className="machine">{spendLine(m.spend)}</p>
        <div className="go">
          <button className="btn btn-line" type="button" onClick={onBack}>
            Change the CV or the filters
          </button>
        </div>
      </div>
    </>
  );
}
