// The results page, from one SearchRun: every state of handoff section 6. PR 7. PR 9c adds the
// reading of the sentence (design 10 handoff 3.3 to 3.7 and 6.2): the chips' square, the lines under
// the chips, the reading's notice (alone or in one box with search by meaning's), the panel's model
// part and the loading words. PR 7f (PRD 008): the sort control, the cards in the address's order,
// and the crawl date above the count line.
//
// A synchronous server component, so the whole page comes in the first response, and so tests can
// render it from a hand-built outcome. Client components hold only what the address does not.

import "server-only";
import type { Refusal } from "@/lib/limits/refusal";
import type { SearchResult } from "@/lib/rag/search-schema";
import type { Address } from "@/lib/ui/address";
import {
  checkedLine,
  countLine,
  emptyState,
  INVALID_WORDS,
  LIST_LABELS,
  machineLines,
  noSalaryToggleLabel,
  NOTHING_CLOSE_WORDS,
  notice,
  nothingClose,
  searchNoteLines,
  UNAVAILABLE_WORDS,
} from "@/lib/ui/copy";
import { underlineStems } from "@/lib/ui/excerpt";
import { ms } from "@/lib/ui/format";
import { orderCards, type SortOrder } from "@/lib/ui/order";
import { pageNotice, parseTiming, readingView, type ReadingView } from "@/lib/ui/reading";
import type { ReadRun } from "@/lib/ui/server/read-sentence";
import type { SearchRun } from "@/lib/ui/server/run-search";
import { DroppedLine, FilterChips, ReadingLines } from "./filter-chips";
import { HoodPanel, type ParseTimingProp } from "./hood-panel";
import { PendingMain } from "./pending-main";
import { HowLine, Stages } from "./reading-parts";
import { ResultCard } from "./result-card";
import { CountToggles, HoodButton, HoodRegion, ResultList, WayButton } from "./results-client";
import { SearchBox } from "./search-box";
import { SearchStateProvider, WhenIdle } from "./search-state";
import { SortControl } from "./sort-control";

function Skeleton() {
  return (
    <div className="results" aria-hidden="true">
      {[0, 1, 2].map((i) => (
        <div className="skel" key={i}>
          <i />
          <i />
          <i />
          <i />
        </div>
      ))}
    </div>
  );
}

/** "Try again": the same address, loaded again. A link, so it works without JavaScript too. */
function TryAgain({ href, className }: { href: string; className: string }) {
  return (
    <a className={className} href={href} data-try-again="">
      Try again
    </a>
  );
}

function HeaderBlock({ r, refusal, reading, href }: { r: SearchResult; refusal: Refusal | null; reading: ReadRun | null; href: string }) {
  const line = countLine(r);
  const n = pageNotice(reading, notice(r, refusal), refusal !== null);
  return (
    <>
      <p className="count" aria-live="polite">
        <strong>{line.strong}</strong>
        {line.rest}
        {line.noSalary ? <span className="wide">{line.noSalary}</span> : null}
      </p>
      <div className="count-tools">
        <CountToggles noSalaryLabel={noSalaryToggleLabel(r)} />
        <HoodButton place="tools" />
      </div>
      {n ? (
        <div className="notice" role="status">
          <strong>{n.heading}</strong>
          {n.sentence}
          {n.why !== null ? <span className="why machine">{n.why}</span> : null}
          {n.parts.length > 0 ? (
            <ul className="parts">
              {n.parts.map((p) => (
                <li key={p.label}>
                  <b>{p.label}</b>
                  <span className="why machine">{p.why}</span>
                </li>
              ))}
            </ul>
          ) : null}
          {n.retry ? <TryAgain href={href} className="link" /> : null}
        </div>
      ) : null}
      <DroppedLine />
      {machineLines(r).map((text, i) => (
        <p className="teach machine" key={i}>
          {text}
        </p>
      ))}
    </>
  );
}

function SearchNote({ r, paused, readingLine }: { r: SearchResult; paused: boolean; readingLine: string | null }) {
  const [first, , ...rest] = searchNoteLines(r, paused);
  return (
    <aside className="searchnote machine" aria-label="How this search ran, in short">
      <p>{first}</p>
      <HowLine prefix={r.timings.total !== undefined ? ms(r.timings.total) : null} fresh={readingLine} />
      {rest.map((line, i) => (
        <p key={i}>{line}</p>
      ))}
      <HoodButton place="margin" />
    </aside>
  );
}

function Body({ r, now, sort }: { r: SearchResult; now: Date; sort: SortOrder }) {
  const empty = emptyState(r);
  if (empty) {
    return (
      <section className="results empty" aria-label="No results">
        <h2>{empty.heading}</h2>
        <p>{empty.text}</p>
        {empty.ways.length > 0 ? (
          <div className="ways">
            {empty.ways.map((w, i) => (
              <WayButton key={i} label={w.label} action={w.kind === "chip" ? { kind: "chip", chipId: w.chipId } : { kind: w.kind }} />
            ))}
          </div>
        ) : null}
      </section>
    );
  }
  // M6: the stems the word search ran with (the dropped ones too when it searched them anyway).
  const stems = underlineStems([...r.terms.kept.map((t) => t.word), ...(r.terms.retried ? r.terms.dropped.map((t) => t.word) : [])]);
  // Nothing close (PR 5m): say so above the list, and keep the list, since a false alarm must not
  // hide good jobs.
  const far = nothingClose(r);
  return (
    <>
      {far ? (
        <div className="notice" role="status">
          <strong>{NOTHING_CLOSE_WORDS.heading}</strong>
          {NOTHING_CLOSE_WORDS.sentence}
        </div>
      ) : null}
      <ResultList label={far ? NOTHING_CLOSE_WORDS.listLabel : LIST_LABELS[sort]}>
        {/* Newest is the same cards in another order (PR 7f): the position follows the list, the
            note keeps the relevance rank its score line explains. */}
        {orderCards(r.jobs, sort).map((card, i) => (
          <ResultCard key={card.jobId} card={card} index={i} rank={r.jobs.indexOf(card) + 1} byRelevance={sort === "relevant"} r={r} stems={stems} now={now} />
        ))}
      </ResultList>
      <p className="keys" aria-hidden="true">
        <span>
          <span className="key">/</span> search
        </span>
        <span>
          on a result: <span className="key">j</span> <span className="key">k</span> next, previous
        </span>
        <span>
          <span className="key">e</span> explain
        </span>
      </p>
    </>
  );
}

export interface ScreenReading {
  /** The server reads sentences (a model client, or the test-states flag): PR 9's address rule. */
  reads: boolean;
  /** This render's reading, or null when no sentence was read. */
  run: ReadRun | null;
  /** The string the search ran on (searchQueryFor). */
  searchedAs: string;
}

const NO_READING: ScreenReading = { reads: false, run: null, searchedAs: "" };

export function SearchScreen({
  address,
  run,
  href,
  now,
  reading = NO_READING,
  checkedAt = null,
}: {
  address: Address;
  run: SearchRun;
  /** The current address, sort included: Try again and the sort control's links start from it. */
  href: string;
  now: Date;
  reading?: ScreenReading;
  /** When the last ok crawl finished (the corpus read), or null when unknown. */
  checkedAt?: string | null;
}) {
  const result = run.kind === "result" ? run.result : null;
  const error = run.kind === "invalid" ? INVALID_WORDS[run.reason] : null;
  // A reading is shown only with results: an invalid or unavailable search has nothing to filter.
  const read = result ? reading.run : null;
  const view: ReadingView | null = read ? readingView(read, reading.searchedAs) : null;
  const timing = read ? parseTiming(read) : null;
  const parse: ParseTimingProp | null = timing ? { ...timing, read: read!.result.ok } : null;
  const checked = result ? checkedLine(checkedAt, now) : null;
  const sortable = result !== null && emptyState(result) === null;
  return (
    <SearchStateProvider q={address.q} filters={result ? result.filters : address.filters} reads={reading.reads} reading={view} sort={address.sort} retry={run.kind === "unavailable" ? (run.retry ?? null) : null}>
      <PendingMain>
        <h1 className="vh">{address.q ? `Search results for ${address.q}` : "Search"}</h1>
        <div className="split">
          <div>
            <SearchBox q={address.q} error={error} />
            {run.kind === "unavailable" ? null : (
              <>
                <FilterChips />
                <ReadingLines />
              </>
            )}
            {checked ? <p className="checked">{checked}</p> : null}
            <WhenIdle fallback={<Stages />}>{result && run.kind === "result" ? <HeaderBlock r={result} refusal={run.refusal} reading={read} href={href} /> : null}</WhenIdle>
          </div>
          <div className="side">
            {result && run.kind === "result" ? <WhenIdle>{<SearchNote r={result} paused={run.refusal !== null} readingLine={view?.noteLine ?? null} />}</WhenIdle> : null}
          </div>
        </div>
        {result ? (
          <HoodRegion>
            <HoodPanel r={result} sort={address.sort} parse={parse} />
          </HoodRegion>
        ) : null}
        {sortable ? <SortControl href={href} /> : null}
        <WhenIdle fallback={<Skeleton />} list>
          {result ? <Body r={result} now={now} sort={address.sort} /> : null}
          {run.kind === "unavailable" ? (
            <section className="results down" role="alert">
              <h2>{UNAVAILABLE_WORDS.heading}</h2>
              <p>{UNAVAILABLE_WORDS.text}</p>
              <TryAgain href={href} className="btn btn-line" />
            </section>
          ) : null}
        </WhenIdle>
      </PendingMain>
    </SearchStateProvider>
  );
}
