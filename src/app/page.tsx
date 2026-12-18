// Home (handoff 3.14, 4.1). PR 7; PR 7c lays out the first screen as design 14, direction A: search
// first, then the proof card with one example reason, then "Try one" and the closed why-ranked note.
//
// Two reads, both cached in this instance's memory: the corpus numbers (five minutes,
// src/lib/ui/server/corpus.ts) and the example reason (an hour, home-reason.ts: the daily example's
// first cited reason, else the committed fallback's). Neither calls a model. Without the corpus the
// sub-line drops its count and time (state nocorpus); without a model client the card's button
// gives way to the paused line (state paused), and the example stays.

import { connection } from "next/server";
import { ExampleReason } from "@/components/home-proof";
import { NoteLines } from "@/components/result-card";
import { ExampleLink, HomeMain, HomeStatus } from "@/components/home-nav";
import { ArrowOn } from "@/components/icons";
import { SearchBox } from "@/components/search-box";
import { cachedHomeReason } from "@/lib/match/example/home-reason";
import { searchHref } from "@/lib/ui/address";
import { count } from "@/lib/ui/format";
import { HOME_EXAMPLES as EXAMPLES } from "@/lib/ui/home-examples";
import { HOME_WORDS as W, updatedWords } from "@/lib/ui/home-words";
import { homeCorpus } from "@/lib/ui/server/corpus";
import { matchLinksShown } from "@/lib/ui/server/match-page";
import { readsSentences } from "@/lib/ui/server/read-sentence";

export default async function Home() {
  // The corpus numbers are read at request time (and cached in memory), never baked in at build.
  await connection();
  const now = new Date();
  const [corpus, reason] = await Promise.all([homeCorpus(process.env), cachedHomeReason(now)]);
  const sub = corpus ? W.sub(corpus.lastCrawlAt ? updatedWords(corpus.lastCrawlAt, now) : null) : null;
  // Design 10 handoff 3.2: the links to /match only when a match can run (PR 10d, decision 3). Hidden
  // means no client is configured, never the daily cap, so the paused line names no reopening time.
  const matching = matchLinksShown(process.env);
  return (
    <HomeMain reads={readsSentences(process.env)}>
      <div className="hero-lead">
        <h1>{W.h1}</h1>
        <p className="hero-sub">
          {corpus && sub ? (
            <>
              <b>{count(corpus.jobs)}</b>
              {sub.afterCount}
              {sub.updated}
            </>
          ) : (
            W.subNoCorpus
          )}
        </p>
        <SearchBox />
        <HomeStatus />
      </div>

      <section className="proof" aria-labelledby="edge">
        <h2 id="edge">
          {W.edge.lead}
          <em>{W.edge.em}</em>
        </h2>
        <ExampleReason r={reason} />
        <div className="proof-go">
          {matching ? (
            <>
              <a className="btn btn-line" href="/match">
                {W.match} <ArrowOn />
              </a>
              <p className="claims">
                {W.claims.lead}
                <a href="/about#data">{W.claims.link}</a>
              </p>
            </>
          ) : (
            <p className="paused-line">
              <b>{W.paused(false)}</b>{" "}
              <a className="link" href="/match/example">
                {W.pausedLink}
              </a>
            </p>
          )}
        </div>
      </section>

      <div className="below">
        <div className="examples">
          <h2>Try one</h2>
          {EXAMPLES.map((e) => (
            <ExampleLink key={e.q} href={searchHref(e.q, e.filters)}>
              <span>{e.q}</span>
              <small>
                {e.hint} <ArrowOn />
              </small>
            </ExampleLink>
          ))}
        </div>
        <details className="why-ranked">
          <summary>
            {W.whyRanked} <small>{W.whyRankedSmall}</small>
            <i className="chev" aria-hidden="true" />
          </summary>
          <div className="inner">
            <p>{W.whyRankedLead}</p>
            <p className="title">Compiler Engineer, Workflow DSL</p>
            <blockquote className="quote">
              <p>
                Most people write Wickframe workflows in Go, TypeScript or <mark>Python</mark> using our SDKs. That works, but durable execution puts a strange rule on
                your code: it has to be deterministic on replay.
              </p>
            </blockquote>
            <NoteLines
              v={{
                textOnly: false,
                meaning: "passage #10 of 13",
                words: "passage #5 of 5",
                vectorLane: Math.log(10) / Math.log(200),
                textLane: Math.log(5) / Math.log(200),
                sum: "1/(60+10) + 1/(60+5) = 0.0297 → 3rd",
                best: "“the problem” · 2 of 7 matched",
              }}
            />
          </div>
        </details>
      </div>
    </HomeMain>
  );
}
