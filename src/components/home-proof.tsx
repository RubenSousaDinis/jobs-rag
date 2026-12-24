"use client";

// The home page's example reason (design 14 handoff 4, 5.4, 10). PR 7c.
//
// The figure is labelled as an example, so a screen reader never takes the quote for the visitor's
// own result. Every string in `r` came from the model or an ad: React text nodes only (Design 10's
// untrusted-text rule). The passage is server-rendered closed (the server snapshot below); from
// 1180 px the client snapshot opens it as the page hydrates, before paint, in the margin column, so
// the left column never moves. A tap on the button then decides, at any width.

import { useId, useState, useSyncExternalStore } from "react";
import type { HomeReason } from "@/lib/match/example/home-reason";
import { HOME_WORDS as W } from "@/lib/ui/home-words";
import { VERDICT_WORDS } from "@/lib/ui/match-view";
import { ArrowOut } from "./icons";
import { Marked } from "./match/marked";

const WIDE = "(min-width: 1180px)";

const wideQuery = () => (typeof window.matchMedia === "function" ? window.matchMedia(WIDE) : null);
function subscribeWide(onChange: () => void) {
  const q = wideQuery();
  q?.addEventListener("change", onChange);
  return () => q?.removeEventListener("change", onChange);
}
const isWide = () => wideQuery()?.matches ?? false;
const serverWide = () => false;

function Check() {
  return (
    <svg width="12" height="12" viewBox="0 0 12 12" aria-hidden="true">
      <path d="M2 6.5l2.5 2.5L10 3.5" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

export function ExampleReason({ r }: { r: HomeReason }) {
  const wide = useSyncExternalStore(subscribeWide, isWide, serverWide);
  // null until the visitor taps: until then the width decides (handoff 5.4).
  const [chosen, setChosen] = useState<boolean | null>(null);
  const open = chosen ?? wide;
  const panel = `ex-q${useId().replace(/[^A-Za-z0-9_-]/g, "")}`;
  return (
    <figure className="ex" aria-label={W.figureLabel}>
      <figcaption className="ex-cap">{r.real ? W.captionToday : W.captionFallback}</figcaption>
      <p className="ex-job">
        {/* The picked job's own verdict (CPO, #139): a possible fit never reads as strong. */}
        <span className={`verdict verdict-${r.verdict}`}>{VERDICT_WORDS[r.verdict]}</span>
        {r.title}
        <span className="co">{r.company}</span>
      </p>
      <dl className="pair">
        <dt>CV</dt>
        <dd>{r.cv}</dd>
        <dt>Job</dt>
        <dd className="job">
          <span className="ex-quote">{`“${r.sentence}”`}</span>
          <span className="cn" aria-hidden="true">
            1
          </span>
        </dd>
      </dl>
      <button className="src-btn machine" type="button" aria-expanded={open} aria-controls={panel} onClick={() => setChosen(!open)}>
        <span className="cn">1</span> <Check />
        <span>{W.check}</span>
        <i className="chev" aria-hidden="true" />
      </button>
      <blockquote className="cited" id={panel} hidden={!open}>
        {/* The card shows part of the passage (cutPassage); an ellipsis stands for each part left out. */}
        <p>
          {r.cut.before ? "… " : null}
          <Marked text={r.passage} marks={[r.mark]} />
          {r.cut.after ? " …" : null}
        </p>
        <cite>
          {W.from(r.section)}
          {r.jobUrl ? (
            <>
              {" · "}
              {/* A new tab, like every other link to an ad (PR 7b): the installed app may have no Back button (PR 7h). */}
              <a href={r.jobUrl} target="_blank" rel="noopener noreferrer" aria-label={`${W.viewAd}: ${r.title} (opens in a new tab)`}>
                {W.viewAd} <ArrowOut />
              </a>
            </>
          ) : null}
        </cite>
      </blockquote>
    </figure>
  );
}
