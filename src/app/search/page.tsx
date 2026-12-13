// Results: `/search?q=…&f=…` (handoff 4.2 to 4.8). PR 7.
//
// The search runs here, on the server, before anything is sent: no Suspense boundary and no
// loading.js, because React streams a Suspense boundary's content behind a script, and a page
// loaded without JavaScript would then show the loading state for ever. The loading state is the
// client's pending navigation instead (search-state.tsx).

import type { Metadata } from "next";
import { headers } from "next/headers";
import { SearchScreen } from "@/components/search-screen";
import { parseAddress, searchHref } from "@/lib/ui/address";
import { runSearch } from "@/lib/ui/server/run-search";
import { clientIp } from "@/lib/ui/server/search-limit";
import { readTestState } from "@/lib/ui/server/test-states";

type Params = Promise<Record<string, string | string[] | undefined>>;

export async function generateMetadata({ searchParams }: { searchParams: Params }): Promise<Metadata> {
  const { q } = parseAddress(await searchParams);
  return {
    // The query is set as the document's title text by React, never as markup.
    title: q ? `${q.length > 80 ? `${q.slice(0, 79)}…` : q} · jobs-rag search` : "Search · jobs-rag",
    robots: { index: false, follow: false },
  };
}

export default async function SearchPage({ searchParams }: { searchParams: Params }) {
  const params = await searchParams;
  const address = parseAddress(params);
  const now = new Date();
  const run = await runSearch(address, {
    env: process.env,
    ip: clientIp(await headers()),
    now,
    testState: readTestState(process.env, params.state),
  });
  return <SearchScreen address={address} run={run} href={searchHref(address.q, address.filters)} now={now} />;
}
