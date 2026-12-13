// The results page, from one SearchRun: every state of handoff section 6. PR 7.
//
// A synchronous server component, so the whole page comes in the first response, and so tests can
// render it from a hand-built outcome. Client components hold only what the address does not.

import "server-only";
import type { Refusal } from "@/lib/limits/refusal";
import type { SearchResult } from "@/lib/rag/search-schema";
import type { Address } from "@/lib/ui/address";
import { countLine, emptyState, INVALID_WORDS, machineLines, noSalaryToggleLabel, notice, searchNoteLines, UNAVAILABLE_WORDS } from "@/lib/ui/copy";
import { underlineStems } from "@/lib/ui/excerpt";
import type { SearchRun } from "@/lib/ui/server/run-search";
import { FilterChips } from "./filter-chips";
import { HoodPanel } from "./hood-panel";
import { PendingMain } from "./pending-main";
import { ResultCard } from "./result-card";
import { CountToggles, HoodButton, HoodRegion, ResultList, WayButton } from "./results-client";
import { SearchBox } from "./search-box";
import { SearchStateProvider, WhenIdle } from "./search-state";

function Stages() {
  return (
    <p className="stages" role="status">
      <b>Searching the jobs</b>
      <span>then ranking them</span>
    </p>
  );
}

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
    <a className={className} href={href}>
      Try again
    </a>
  );
}

function HeaderBlock({ r, refusal, href }: { r: SearchResult; refusal: Refusal | null; href: string }) {
  const line = countLine(r);
  const n = notice(r, refusal);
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
          <span className="why machine">{n.why}</span>
          {n.retry ? <TryAgain href={href} className="link" /> : null}
        </div>
      ) : null}
      {machineLines(r).map((text, i) => (
        <p className="teach machine" key={i}>
          {text}
        </p>
      ))}
    </>
  );
}

function SearchNote({ r, paused }: { r: SearchResult; paused: boolean }) {
  return (
    <aside className="searchnote machine" aria-label="How this search ran, in short">
      {searchNoteLines(r, paused).map((line, i) => (
        <p key={i}>{line}</p>
      ))}
      <HoodButton place="margin" />
    </aside>
  );
}

function Body({ r, now }: { r: SearchResult; now: Date }) {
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
  return (
    <>
      <ResultList>
        {r.jobs.map((card, i) => (
          <ResultCard key={card.jobId} card={card} index={i} r={r} stems={stems} now={now} />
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

export function SearchScreen({ address, run, href, now }: { address: Address; run: SearchRun; href: string; now: Date }) {
  const result = run.kind === "result" ? run.result : null;
  const error = run.kind === "invalid" ? INVALID_WORDS[run.reason] : null;
  return (
    <SearchStateProvider q={address.q} filters={result ? result.filters : address.filters}>
      <PendingMain>
        <h1 className="vh">{address.q ? `Search results for ${address.q}` : "Search"}</h1>
        <div className="split">
          <div>
            <SearchBox q={address.q} error={error} />
            {run.kind === "unavailable" ? null : <FilterChips />}
            <WhenIdle fallback={<Stages />}>{result && run.kind === "result" ? <HeaderBlock r={result} refusal={run.refusal} href={href} /> : null}</WhenIdle>
          </div>
          <div className="side">{result && run.kind === "result" ? <WhenIdle>{<SearchNote r={result} paused={run.refusal !== null} />}</WhenIdle> : null}</div>
        </div>
        {result ? (
          <HoodRegion>
            <HoodPanel r={result} />
          </HoodRegion>
        ) : null}
        <WhenIdle fallback={<Skeleton />}>
          {result ? <Body r={result} now={now} /> : null}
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
