// One result card and its note (handoff 3.9, 3.10). PR 7. A server component: everything here is
// rendered as text nodes; the client parts (CardItem, NoteToggle, CopiesToggle) only open and close.
//
// Untrusted text (handoff section 1): the title, company, location, pay, section, passage and every
// copy's location come from employers' ads. They are only ever React children here; links take an
// ad's URL only when it parses as https (safeHref).

import "server-only";
import { Fragment } from "react";
import type { JobCard, SearchResult } from "@/lib/rag/search-schema";
import { excerpt, markSegments, passageText, type Segment } from "@/lib/ui/excerpt";
import { count, euroLine, ordinal, safeHref } from "@/lib/ui/format";
import { WORKPLACE_LABELS } from "@/lib/ui/labels";
import { FACTS_ONLY, quotedPassage } from "@/lib/ui/job-facts";
import { locationLine } from "@/lib/ui/location-line";
import { noteView, type NoteView } from "@/lib/ui/note";
import { postedLabel } from "@/lib/ui/posted";
import { ArrowOut } from "./icons";
import { CardItem, CopiesToggle, NoteToggle } from "./results-client";

export function Marked({ segments }: { segments: Segment[] }) {
  return (
    <>
      {segments.map((s, i) => (typeof s === "string" ? s : <mark key={i}>{s.mark}</mark>))}
    </>
  );
}

function OutLink({ href, label, name }: { href: string | null; label: string; name: string }) {
  if (!href) return null;
  // A new tab, so the results stay where they were (CEO, 2026-12-15); the same words as the match
  // result's links, so a screen reader hears it before leaving.
  return (
    <a className="link" href={href} target="_blank" rel="noopener noreferrer" aria-label={`${label}: ${name} (opens in a new tab)`}>
      {label} <ArrowOut />
    </a>
  );
}

function Dot() {
  return <i className="mk" aria-hidden="true" />;
}
function Diamond({ none = false }: { none?: boolean }) {
  return <i className={`mk mk-dia${none ? " mk-none" : ""}`} aria-hidden="true" />;
}

function Lane({ at, kind }: { at: number | null; kind: "meaning" | "words" }) {
  return (
    <span className={`lane ${kind}`} aria-hidden="true">
      {at === null ? null : <i style={{ left: `${(at * 100).toFixed(1)}%` }} />}
    </span>
  );
}

/** The note's lines: by meaning, by words, the sum, the best passage (also used on the home page's example). */
export function NoteLines({ v }: { v: Pick<NoteView, "meaning" | "words" | "vectorLane" | "textLane" | "sum" | "best" | "textOnly"> }) {
  return (
    <dl className="note-lines machine">
      <dt>
        <Dot />
        by meaning
      </dt>
      <dd>
        {v.meaning}
        <Lane at={v.vectorLane} kind="meaning" />
      </dd>
      <dt>
        <Diamond />
        by words
      </dt>
      <dd>
        {v.words}
        <Lane at={v.textLane} kind="words" />
      </dd>
      <dt className="vh">Score</dt>
      <dd className="sum">{v.sum}</dd>
      <dt>best passage</dt>
      <dd>{v.best}</dd>
    </dl>
  );
}

function Note({ v, id, stems, byRelevance }: { v: NoteView; id: string; stems: string[]; byRelevance: boolean }) {
  const narrow = (
    <>
      <span className="narrow">
        {v.textOnly ? null : (
          <>
            {v.short.meaning !== null ? <Dot /> : <i className="mk mk-none" aria-hidden="true" />}
            {v.short.meaning !== null ? `meaning #${v.short.meaning}` : "meaning: none"}
            {" · "}
          </>
        )}
        {v.short.words !== null ? (
          <>
            <Diamond />
            {`words #${v.short.words}`}
          </>
        ) : (
          <>
            <Diamond none />
            words: none
          </>
        )}
      </span>
      <span className="narrow">Why {v.ordinal}</span>
    </>
  );
  return (
    <aside className="note" aria-label={`Why this ranked ${v.ordinal}${byRelevance ? "" : " by relevance"}`}>
      <NoteLines v={v} />
      <NoteToggle id={id} narrow={narrow} wide={v.wide}>
        {v.checks.length > 0 ? (
          <>
            <h4>Filters it passed, and by what</h4>
            <dl className="checks">
              {v.checks.map((c, i) => (
                <Fragment key={i}>
                  <dt>{c.label}</dt>
                  <dd>{c.why}</dd>
                </Fragment>
              ))}
            </dl>
          </>
        ) : null}
        <h4>Every passage that matched</h4>
        {v.passages.map((p, i) => (
          <div className="passage" key={i}>
            <header>
              <span className={p.best ? "best" : undefined}>
                {p.section}
                {p.best ? " · best" : ""}
              </span>
              <span>
                <Dot />
                {p.vectorRank !== null ? `#${p.vectorRank}` : "–"}
                {"  "}
                <Diamond none={p.textRank === null} />
                {p.textRank !== null ? `#${p.textRank}` : "–"} = {p.score}
              </span>
            </header>
            <p className={p.facts ? "facts-text" : undefined}>
              <Marked segments={markSegments(passageText(p.text), stems)} />
            </p>
          </div>
        ))}
        <p className="rrf">{v.rrf}</p>
      </NoteToggle>
    </aside>
  );
}

/**
 * `index` is the card's place in the list as shown; `rank` its place by relevance (the search's
 * order), which the note explains. They differ only under Newest (PR 7f).
 */
export function ResultCard({
  card,
  index,
  rank = index + 1,
  byRelevance = true,
  r,
  stems,
  now,
}: {
  card: JobCard;
  index: number;
  rank?: number;
  byRelevance?: boolean;
  r: SearchResult;
  stems: string[];
  now: Date;
}) {
  const position = index + 1;
  const v = noteView(card, rank, r, now);
  const copies = card.copies.length > 1 ? card.copies : null;
  // Never the facts passage this site wrote (handoff 0, item 8): the next matched passage, or a line.
  const quoted = quotedPassage(card);
  const quote = quoted ? excerpt(quoted.text, stems) : null;
  const euro = euroLine(card.salary);
  const posted = postedLabel(card.publishedAt, now);
  const domId = `job-${card.jobId}`;
  return (
    <CardItem index={index} label={`${ordinal(position)}: ${card.title}, ${card.company.name}`}>
      <span className="pos" aria-hidden="true">
        {position}
      </span>
      <div className="body">
        <h2 className="title">{card.title}</h2>
        <p className="facts">
          <b>{card.company.name}</b>
          <span className="sep" />
          {copies ? `${count(copies.length)} locations` : locationLine(card, r.filters)}{" "}
          {card.workplace ? <span className="tag">{WORKPLACE_LABELS[card.workplace]}</span> : <span className="tag tag-none">Workplace not stated</span>}
        </p>
        <p className="facts">
          {card.salary.published !== null ? (
            <>
              <span className="pay">{card.salary.published}</span>
              {euro ? ` ${euro}` : null}
            </>
          ) : euro ? (
            euro
          ) : (
            "Pay not published"
          )}
          {posted && card.publishedAt ? (
            <>
              <span className="sep" />
              <time className={posted.old ? "old" : undefined} dateTime={card.publishedAt}>
                {posted.text}
              </time>
            </>
          ) : null}
        </p>
        {quoted && quote?.text ? (
          <blockquote className="quote">
            <p>
              <Marked segments={markSegments(quote.text, stems)} />
            </p>
            <cite>{quoted.section === "" ? "From the top of the ad" : `From the ad, under “${quoted.section}”`}</cite>
          </blockquote>
        ) : quoted ? null : (
          <p className="facts-only">{FACTS_ONLY}</p>
        )}
        {copies ? (
          <CopiesToggle id={`${domId}-copies`} label={`The same ad in ${count(copies.length)} locations`}>
            {copies.map((c) => (
              <li key={c.jobId}>
                <span>
                  {c.location}
                  {c.publishedAt ? <span className="muted"> · {postedLabel(c.publishedAt, now)!.text}</span> : null}
                </span>
                <span className="acts">
                  <OutLink href={safeHref(c.jobUrl)} label="View ad" name={`${card.title}, ${c.location}`} />
                  <OutLink href={safeHref(c.applyUrl)} label="Apply" name={`${card.title}, ${c.location}`} />
                </span>
              </li>
            ))}
          </CopiesToggle>
        ) : (
          <p className="acts">
            <OutLink href={safeHref(card.jobUrl)} label="View ad" name={card.title} />
            <OutLink href={safeHref(card.applyUrl)} label="Apply" name={card.title} />
          </p>
        )}
      </div>
      <Note v={v} id={`${domId}-more`} stems={stems} byRelevance={byRelevance} />
    </CardItem>
  );
}
