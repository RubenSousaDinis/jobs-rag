// `/match` (design 10 handoff 3.8 to 3.15, section 4). PR 10d.
//
// The server renders the form with what it knows before the visitor types: matches left for this
// address (read-only, nothing taken), why matching is closed if it is, the corpus count for the
// wait. Everything after that is the client's (match-screen.tsx): the CV never reaches this file,
// the address never changes, and a reload is an empty form.

import type { Metadata } from "next";
import { headers } from "next/headers";
import { connection } from "next/server";
import { MatchScreen } from "@/components/match/match-screen";
import { matchClientFromEnv } from "@/lib/llm/match/client-from-env";
import { loadExample, MATCH_LINK_READ_MS } from "@/lib/match/example/load";
import { parseAddress } from "@/lib/ui/address";
import { homeCorpus } from "@/lib/ui/server/corpus";
import { matchAvailability, type MatchAvailability } from "@/lib/ui/server/match-availability";
import { firstLoad } from "@/lib/ui/server/match-page";
import { readAvailabilityTestState, readMatchTestState, testAvailability } from "@/lib/ui/server/match-test-states";
import { clientIp } from "@/lib/ui/server/search-limit";
import { ROBOTS_CLOSED } from "@/lib/ui/site-indexing";
import { testStatesOn } from "@/lib/ui/server/test-states";

export const metadata: Metadata = {
  title: "Match my CV · jobs-rag",
  robots: ROBOTS_CLOSED,
};

type Params = Promise<Record<string, string | string[] | undefined>>;

export default async function MatchPage({ searchParams }: { searchParams: Params }) {
  await connection();
  const params = await searchParams;
  const env = process.env;
  const now = new Date();
  // Which example the link under the form names (PR 10l: one read-only row from the app database,
  // capped at MATCH_LINK_READ_MS, the fallback on any failure or timeout). Started first so it
  // overlaps the reads below.
  const example = loadExample(now, undefined, { timeoutMs: MATCH_LINK_READ_MS });
  const availabilityState = readAvailabilityTestState(env, params.state);
  const matchState = readMatchTestState(env, params.state);
  let availability: MatchAvailability;
  if (availabilityState) availability = testAvailability(availabilityState, now);
  else if (matchClientFromEnv(env) !== null) availability = await matchAvailability({ env }, clientIp(await headers()));
  // The flag without a client: the form as it would be with matches left, and no database read.
  else if (testStatesOn(env)) availability = testAvailability("ok", now);
  // No client and no flag (today, until PR 10b): not set up, said before anything is pasted.
  else availability = { ok: false, unavailable: "config" };
  const { left, refusal } = firstLoad(availability);
  const corpus = await homeCorpus(env);
  return (
    <MatchScreen
      initialFilters={parseAddress(params).filters}
      initialLeft={left}
      initialRefusal={refusal}
      corpusJobs={corpus?.jobs ?? null}
      testState={matchState ? `match-${matchState}` : null}
      exampleKind={(await example).kind}
    />
  );
}
