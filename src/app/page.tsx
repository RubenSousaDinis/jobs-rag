// Home (handoff 3.14, 4.1). PR 7.
//
// The only request it makes is the corpus numbers (cached five minutes, src/lib/ui/server/corpus.ts);
// without them it shows the heading without a number and no corpus line (M1). The example card is
// fixed, synthetic content copied from the mock: an illustration, not a live result.

import { connection } from "next/server";
import { NoteLines } from "@/components/result-card";
import { ExampleLink, HomeMain, HomeStatus } from "@/components/home-nav";
import { ArrowOn } from "@/components/icons";
import { SearchBox } from "@/components/search-box";
import { EMPTY_FILTERS, searchHref, type AddressFilters } from "@/lib/ui/address";
import { count, utcDateTime } from "@/lib/ui/format";
import { homeCorpus } from "@/lib/ui/server/corpus";
import { matchLinksShown } from "@/lib/ui/server/match-page";

const EXAMPLES: { q: string; hint: string; filters: AddressFilters }[] = [
  {
    q: "backend engineer, Python",
    hint: "with 4 filters",
    filters: { ...EMPTY_FILTERS, workplace: ["remote"], regions: ["EU"], salaryMinEur: 100_000, functions: ["engineering"] },
  },
  { q: "making video games accessible to blind players", hint: "by meaning", filters: EMPTY_FILTERS },
  { q: "OCaml", hint: "exact word", filters: EMPTY_FILTERS },
  { q: "delivery driver, cargo bike", hint: "copies collapse", filters: EMPTY_FILTERS },
];

export default async function Home() {
  // The corpus numbers are read at request time (and cached in memory), never baked in at build.
  await connection();
  const corpus = await homeCorpus(process.env);
  return (
    <HomeMain>
      <div className="split">
        <div>
          <h1>
            Search {corpus ? `${count(corpus.jobs)} ` : ""}open jobs in plain words, then see <em>why each result ranked where it did.</em>
          </h1>
          <SearchBox />
          <HomeStatus />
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
          {corpus ? (
            <p className="corpus">
              {count(corpus.jobs)} jobs at {count(corpus.companies)} companies
              {corpus.lastCrawlAt ? ` · updated ${utcDateTime(corpus.lastCrawlAt)}` : ""}
            </p>
          ) : null}
          {/* Design 10 handoff 3.2: shown only when a match can run (PR 10d, decision 3). A plain
              link: /match starts a fresh document, so its leave-the-page guard covers Back. */}
          {matchLinksShown(process.env) ? (
            <p className="more">
              <a className="link" href="/match">
                Or paste your CV and see which of these jobs fit, and why <ArrowOn />
              </a>
            </p>
          ) : null}
        </div>
        <div className="side">
          <div className="specimen" role="group" aria-label="An example of a result and its note">
            <h2>Every result carries a note like this one</h2>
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
        </div>
      </div>
    </HomeMain>
  );
}
