"use client";

// The parts of "How this search ran" and of the margin note that come from the reading of the
// sentence (design 10 handoff 3.6). PR 9c.
//
// Client components because the reading outlives its render: after a change by hand the address
// carries `f`, the server reads nothing, and the panel still shows how the sentence was read, with
// the filters the search then ran with as a second block. Every string the model wrote arrives here
// inside the ReadingView's plain strings and is rendered as a text node (handoff section 1).

import { Fragment } from "react";
import { READING_WORDS, RETRY_WORDS } from "@/lib/ui/reading-words";
import { useSearchState } from "./search-state";

/** Column 1's first section: "How your sentence was read". Nothing when no sentence was read. */
export function ReadingSection() {
  const reading = useSearchState()?.reading ?? null;
  if (!reading) return null;
  return (
    <>
      <h3>{READING_WORDS.heading}</h3>
      <p className="machine">{reading.callLine}</p>
      {reading.ok ? (
        <>
          <dl className="reading machine">
            {reading.rows.map((row) => (
              <Fragment key={row.label}>
                <dt>{row.label}</dt>
                <dd>{row.value}</dd>
              </Fragment>
            ))}
          </dl>
          <p className="muted">{READING_WORDS.readNote}</p>
        </>
      ) : (
        <p className="muted">{READING_WORDS.notReadNote}</p>
      )}
    </>
  );
}

/**
 * Column 2: the model's answer as JSON, then either "The search ran with exactly these filters." or,
 * after a change by hand, the filters the search ran with (PR 7's block). Without a reading, PR 7's
 * block alone. `filtersJson` and `filtersNote` are PR 7's, rendered on the server for this search.
 */
export function FiltersColumn({ heading, filtersJson, filtersNote, filtersOn }: { heading: string; filtersJson: string; filtersNote: string; filtersOn: boolean }) {
  const state = useSearchState();
  const reading = state?.reading ?? null;
  const ranWith = (note: string) => (
    <>
      <h3>{heading}</h3>
      <pre className="json">{filtersJson}</pre>
      <p className="muted">{note}</p>
    </>
  );
  if (!reading) return ranWith(filtersNote);
  if (!reading.ok || reading.json === null) {
    // Not read: the search ran unfiltered, unless filters were set by hand since.
    return ranWith(state?.edited && filtersOn ? filtersNote : READING_WORDS.noFilter);
  }
  return (
    <>
      <h3>{READING_WORDS.jsonHeading}</h3>
      <pre className="json">{reading.json}</pre>
      <p className="muted">
        {reading.cached ? READING_WORDS.jsonCachePrefix : ""}
        {READING_WORDS.jsonNote}
      </p>
      {state?.edited ? ranWith(READING_WORDS.changed) : <p className="muted">{READING_WORDS.exactly}</p>}
    </>
  );
}

/**
 * The words while a search is on its way (handoff 3.13; design 10 handoff 3.7): "Reading your
 * sentence" when the sentence will be read first, PR 7's words otherwise (the address carries `f`).
 * During the page's own retry (PR 7j) they say so; its announcement is RetryStatus's, so this line
 * is not a live region then.
 */
export function Stages() {
  const state = useSearchState();
  if (state?.retrying) {
    return (
      <p className="stages">
        <b>{RETRY_WORDS.stage}</b>
        <span>{RETRY_WORDS.then}</span>
      </p>
    );
  }
  const reading = state?.pendingReading ?? false;
  return (
    <p className="stages" role="status">
      <b>{reading ? READING_WORDS.readingStage : "Searching the jobs"}</b>
      <span>{reading ? READING_WORDS.readingThen : "then ranking them"}</span>
    </p>
  );
}

/**
 * The margin note's second line: `{ms} · {how the filters came}`. `fresh` is this render's reading
 * line; without one, the filters were changed by hand after a reading, or set by hand.
 */
export function HowLine({ prefix, fresh }: { prefix: string | null; fresh: string | null }) {
  const state = useSearchState();
  const how = fresh ?? (state?.edited ? READING_WORDS.editedNote : READING_WORDS.handNote);
  return <p>{prefix ? `${prefix} · ${how}` : how}</p>;
}
