// `/match/example`: one match anyone can read without a CV or a match left (PRD 006, issue #70).
// PR 10j.
//
// Static: no model client, no limiter, no ledger, no request API (page.test.tsx walks the imports).
// Its one database read is the newest daily example (load.ts → store.ts, PR 10l), read-only, with
// the committed fallback on any failure. Revalidating hourly lets the daily example (made once a
// UTC day by /api/cron/match-example) replace the fallback within the hour, and the fallback return
// when it goes stale. No robots of its own: it is our page, not a visitor's query,
// so it follows the layout's (PR 13a), unlike /match.

import type { Metadata } from "next";
import { MatchExample } from "@/components/match/match-example";
import { outcomeOf } from "@/lib/match/example/example";
import { loadExample } from "@/lib/match/example/load";

export const dynamic = "force-static";
export const revalidate = 3600;

export const metadata: Metadata = {
  title: "An example CV match · jobs-rag",
  description: "An invented backend engineer’s CV matched against open jobs: verdicts, reasons and the passages of each ad they rest on.",
};

export default async function MatchExamplePage() {
  const e = await loadExample(new Date());
  // The outcome travels once, narrowed; the rest is the file's few small fields.
  const example = { version: e.version, kind: e.kind, madeAt: e.madeAt, jobsAreReal: e.jobsAreReal, cv: e.cv, searched: e.searched };
  return <MatchExample example={example} outcome={outcomeOf(e)} />;
}
