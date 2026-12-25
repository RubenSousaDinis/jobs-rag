// Results: `/search?q=…&f=…` (handoff 4.2 to 4.8). PR 7.
//
// The search runs here, on the server, before anything is sent: no Suspense boundary and no
// loading.js, because React streams a Suspense boundary's content behind a script, and a page
// loaded without JavaScript would then show the loading state for ever. The loading state is the
// client's pending navigation instead (search-state.tsx).
//
// For the same reason the retry of a search the service didn't answer (PR 7j) is not awaited here:
// this response is the first failure, whole, with Try again, and the browser then asks once more.

import type { Metadata } from "next";
import { headers } from "next/headers";
import { SearchScreen } from "@/components/search-screen";
import { parseClientFromEnv } from "@/lib/llm/parse/client-from-env";
import { hasFilterParam, parseAddress, searchHref } from "@/lib/ui/address";
import { homeCorpus } from "@/lib/ui/server/corpus";
import { readSentence, readsSentences, searchFiltersFor, searchQueryFor } from "@/lib/ui/server/read-sentence";
import { runSearch } from "@/lib/ui/server/run-search";
import { clientIp } from "@/lib/ui/server/search-limit";
import { ROBOTS_CLOSED } from "@/lib/ui/site-indexing";
import { readTestState } from "@/lib/ui/server/test-states";

type Params = Promise<Record<string, string | string[] | undefined>>;

export async function generateMetadata({ searchParams }: { searchParams: Params }): Promise<Metadata> {
  const { q } = parseAddress(await searchParams);
  return {
    // The query is set as the document's title text by React, never as markup.
    title: q ? `${q.length > 80 ? `${q.slice(0, 79)}…` : q} · jobs-rag search` : "Search · jobs-rag",
    robots: ROBOTS_CLOSED,
  };
}

export default async function SearchPage({ searchParams }: { searchParams: Params }) {
  const params = await searchParams;
  const address = parseAddress(params);
  const now = new Date();
  const ip = clientIp(await headers());
  const testState = readTestState(process.env, params.state);
  const byHand = hasFilterParam(params);
  // PR 7f: the crawl date above the count line, from the home page's cached corpus read (five
  // minutes per instance), started now so it overlaps the reading and the search.
  const corpus = homeCorpus(process.env);
  // PR 9c: an address without `f` is a sentence to read, before the search and in the same render,
  // so the first response holds the filtered results with or without JavaScript. With no model
  // client (no key and not replay, PR 9b) nothing is read and the page is PR 7's.
  const reading = await readSentence(address, byHand, { env: process.env, ip, now, testState });
  const searchedAs = searchQueryFor(address.q, reading);
  // Whether a second render would read this sentence for free. No reading is fine when none was due;
  // with a model and no `f` it means the reading broke.
  const kept = reading ? reading.result.ok && reading.result.cached : byHand || parseClientFromEnv(process.env) === null;
  const run = await runSearch({ q: searchedAs, filters: searchFiltersFor(address, reading) }, { env: process.env, ip, now, testState, readingNotKept: !kept });
  const checkedAt = (await corpus)?.lastCrawlAt ?? null;
  const reads = readsSentences(process.env);
  // "Try again" and the current address: `f=` stays when it was there (by hand); a reading has none.
  // The sort stays too, so a retry and the sort links keep it (PR 7f).
  const href = searchHref(address.q, address.filters, { byHand: byHand && reads, sort: address.sort });
  return <SearchScreen address={address} run={run} href={href} now={now} reading={{ reads, run: reading, searchedAs }} checkedAt={checkedAt} />;
}
