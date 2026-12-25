"use client";

// /match/example's result (PR 10j, PRD 006): the real match's MatchResult, fed a committed outcome.
// Client only for what MatchResult already does in the browser (citations that open, j/k, copy);
// the data arrives as props from the static page, so nothing here fetches.

import { useRef, useState } from "react";
import { placeSentence } from "@/lib/llm/match/place-words";
import { cutOffNotice } from "@/lib/llm/match/words";
import type { ExampleFile, ExampleOutcome } from "@/lib/match/example/example";
import { cvSummary, EXAMPLE_CV, EXAMPLE_FOOTER, exampleNotice } from "@/lib/match/example/words";
import { layout, resultAsText, resultHeading } from "@/lib/ui/match-view";
import { MatchResult } from "./match-result";

export function MatchExample({ example, outcome }: { example: Omit<ExampleFile, "outcome">; outcome: ExampleOutcome }) {
  const h1 = useRef<HTMLHeadingElement>(null);
  const [live, setLive] = useState("");
  const l = layout(outcome);
  // A row stored before PR 10q has no place, and shows none.
  const place = outcome.place ? { used: outcome.place, sentence: placeSentence(outcome.place, EXAMPLE_CV), change: null } : null;
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(resultAsText(outcome, resultHeading(outcome.jobs.length, l, EXAMPLE_CV), place?.sentence));
      setLive("Copied.");
    } catch {
      setLive("The result could not be copied.");
    }
  };
  return (
    <main className="frame match" id="main">
      <p className="vh" role="status" aria-live="polite">
        {live}
      </p>
      <MatchResult
        m={outcome}
        place={place}
        answerMs={undefined}
        notices={{
          notSaved: exampleNotice(example),
          cutOff: outcome.answer.ok && outcome.answer.truncated ? cutOffNotice(l.unreached) : null,
          // Not the words-only notice: its reason line describes this deployment ("no embedding
          // provider is set up"), not the run that made the example. The margin still says "words only".
          wordsOnly: null,
        }}
        example={{
          cv: EXAMPLE_CV,
          liveLinks: example.jobsAreReal,
          aside: (
            <details className="example-cv">
              <summary>{cvSummary(example.cv.text.length)}</summary>
              <h2 className="vh">{example.cv.title}</h2>
              <pre>{example.cv.text}</pre>
            </details>
          ),
          footer: (
            <>
              <p>{EXAMPLE_FOOTER}</p>
              <div className="go">
                <a className="btn btn-solid" href="/match">
                  Match your own CV
                </a>
                <button className="btn btn-line" type="button" onClick={() => void copy()}>
                  Copy the result as text
                </button>
              </div>
            </>
          ),
        }}
        matchedInside={null}
        searched={example.searched}
        headingRef={h1}
        onCopy={() => void copy()}
        onBack={() => {}}
        now={new Date(example.madeAt)}
      />
    </main>
  );
}
