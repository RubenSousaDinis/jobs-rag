import { allowSearchService, blockedRequests } from "./llm-guard"; // first: removes VOYAGE_API_KEY, fences fetch to api.anthropic.com
// Real-model measurements of the match by place. PR 10q; lesson 10q.
//
//   tsx scripts/match-place.ts countries [runs]           the profile's country for a list of
//                                                         synthetic CVs (Haiku only)
//   tsx scripts/match-place.ts ads <set> [--save]         one match against a set of invented ads
//                                                         (match/where-ads.ts), scored on "no fit";
//                                                         --save adds the answer to
//                                                         fixtures/match/where-answers.json
//   tsx scripts/match-place.ts ads-report                 scores the saved answers again: $0
//   tsx scripts/match-place.ts pilot <cv> <place> [filters as JSON] [--old-service]
//                                                         one match through a local search service
//                                                         (SEARCH_SERVICE_URL and _SECRET). <place>:
//                                                         absent, cv, anywhere or a country code.
//                                                         Prints real titles: never commit the output.
//
// DATABASE_URL names the run's own ledger (`tsx scripts/match-measure.ts setup` makes it), never
// `jobsrag`; one ledger for the whole run. Before any call, the ledger's total plus one match at its
// dearest must fit RUN_BUDGET_USD.

import { existsSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { connect } from "../src/lib/db/client";
import { callClaude } from "../src/lib/llm/budget";
import { matchClientFromEnv } from "../src/lib/llm/match/client-from-env";
import { matchCv, type MatchClient, type MatchOutcome } from "../src/lib/llm/match/match";
import { parseAnswer } from "../src/lib/llm/match/parse-answer";
import { limitsOf, type PlaceRequest } from "../src/lib/llm/match/place";
import { buildProfileRequest, readProfileResponse } from "../src/lib/llm/match/profile";
import { guardCv } from "../src/lib/llm/match/redact";
import type { MatchResponse } from "../src/lib/llm/match/response";
import { fuseJobs, withResidence, type MatchSearch } from "../src/lib/llm/match/retrieve";
import { llmModeFrom } from "../src/lib/llm/mode";
import { expandLocationFilter, passesLocation } from "../src/lib/normalise/regions";
import type { SearchResult } from "../src/lib/rag/search-schema";
import { createSearchClient } from "../src/lib/search/client";
import { COUNTRY_CVS } from "./match/country-cvs";
import { isWhereSet, whereCards, WHERE_SETS, type WhereAd, type WhereSetName } from "./match/where-ads";

/**
 * The CTO's cap for PR 10q is $3.00 in all, the recordings (match-measure.ts, same ledger) included.
 * Round 1 spent $1.5492 in a ledger since dropped; this is what round 2's may reach.
 */
const RUN_BUDGET_USD = 1.4;
const MATCH_MAX_USD = 0.14;
/** Reservations are worst cases (~$0.65 an answer), so the ledger's caps are the budget plus one. */
const RUN_CAPS = { dayMicros: 2_650_000, monthMicros: 2_650_000 };
const IP_SECRET = "match-place-ip-hash-secret-0123456789abcdef";
const SAVED = path.join(process.cwd(), "fixtures", "match", "where-answers.json");

const cvText = (name: string) => readFileSync(path.join(process.cwd(), "fixtures", "cv", `${name}.txt`), "utf8");

async function withLedger<T>(needUsd: number, run: (sql: ReturnType<typeof connect>["sql"], client: MatchClient) => Promise<T>): Promise<T> {
  if (llmModeFrom(process.env) !== "live") throw new Error("live mode only");
  const url = process.env.DATABASE_URL?.trim();
  if (!url) throw new Error("DATABASE_URL must name the run's ledger database");
  const client = matchClientFromEnv(process.env);
  if (!client) throw new Error("no ANTHROPIC_API_KEY");
  const handle = connect(url, { max: 4 });
  try {
    const [db] = await handle.sql<{ name: string }[]>`select current_database() as name`;
    if (!db?.name.startsWith("jobsrag_test_match_")) throw new Error(`refusing database ${db?.name}`);
    const total = async () => Number((await handle.sql<{ usd: string }[]>`select coalesce(sum(cost_usd), 0)::text as usd from llm_usage`)[0]!.usd);
    const before = await total();
    if (before + needUsd > RUN_BUDGET_USD) throw new Error(`STOP: $${before.toFixed(4)} spent; this could pass $${RUN_BUDGET_USD}`);
    // The limiter is not what is measured: every run starts with an empty window.
    await handle.sql`truncate rate_limits`;
    const out = await run(handle.sql, client);
    const after = await total();
    console.log(`cost of this run: $${(after - before).toFixed(4)}; the ledger: $${after.toFixed(4)}`);
    return out;
  } finally {
    await handle.close();
  }
}

async function countries(runs: number): Promise<void> {
  await withLedger(0.002 * runs * COUNTRY_CVS.length, async (sql, client) => {
    let right = 0;
    for (const { name, cv, country } of COUNTRY_CVS) {
      const guarded = guardCv(cv ?? cvText(name));
      if (!guarded.ok) throw new Error(name);
      const got: string[] = [];
      for (let i = 0; i < runs; i++) {
        const r = await callClaude({ sql, client, clock: { now: () => Date.now() }, caps: RUN_CAPS }, { kind: "cv_profile", params: buildProfileRequest(guarded.cv), ipHash: null });
        const read = r.ok ? readProfileResponse(r.value) : null;
        got.push(read?.ok ? `${read.profile.country ?? "none"}${read.dropped.length ? ` (dropped ${read.dropped.join(", ")})` : ""}` : "FAILED");
      }
      const ok = got.filter((g) => g === (country ?? "none")).length;
      right += ok;
      console.log(`${ok === runs ? "right" : "WRONG"}  ${name}: expected ${country ?? "none"}, got ${got.join(", ")}`);
    }
    console.log(`${right} of ${runs * COUNTRY_CVS.length} right`);
  });
}

// ---- the invented ads ----

interface Saved {
  set: WhereSetName;
  /** 2: after the CTO's review changed the facts sentence and rule 6. Absent: round 1. */
  round?: number;
  response: MatchResponse;
}
const ROUND = 2;
const readSaved = (): Saved[] => (existsSync(SAVED) ? (JSON.parse(readFileSync(SAVED, "utf8")) as Saved[]) : []);

function whereSearch(set: WhereSetName): MatchSearch {
  const { cards, residence } = whereCards(set);
  return {
    // Only what retrieve.ts reads of a result.
    search: async (i) => ({ ok: true, result: { mode: { degraded: null }, counts: { jobsPassingFilters: cards.length }, filters: { includeUnknownLocation: i.filters?.includeUnknownLocation ?? false }, jobs: cards } as unknown as SearchResult }),
    residence: async () => ({ ok: true, passages: residence }),
  };
}

/** Right, for one ad: "no fit" exactly when it is excluded, and then the place sentence is cited. */
async function score(set: WhereSetName, response: MatchResponse): Promise<{ right: number; of: number }> {
  const { cards } = whereCards(set);
  const jobs = await withResidence(whereSearch(set), fuseJobs([cards, cards, cards], { from: "cv", country: set.includes("lisbon") ? "PT" : "GB" }), 1_000);
  const read = parseAnswer(response, jobs);
  if (!read.ok) throw new Error(`the answer did not parse: ${read.reason}`);
  let right = 0;
  (WHERE_SETS[set].ads as readonly WhereAd[]).forEach((ad, i) => {
    const a = read.answer.assessments[i];
    const verdict = a?.parsed ? a.verdict : "none";
    const cites = a?.parsed === true && ad.says !== null && a.notes.some((n) => n.spans.some((s) => s.citations.some((c) => c.citedText.includes(ad.says!.split(/(?<=[.:])\s/).at(-1)!.trim()))));
    const told = a?.parsed === true && (a.verdict === "no_fit" || a.notes.some((n) => n.text.startsWith("Location:")));
    const ok = ad.excluded ? verdict === "no_fit" && cites : ad.unclear ? told : verdict !== "no_fit" && verdict !== "none";
    if (ok) right += 1;
    console.log(`${ok ? "right" : "WRONG"}  [${ad.excluded ? "shuts out" : ad.unclear ? "unclear" : "open"}] ${verdict}${ad.excluded ? `, cites it: ${cites}` : ""} · ${ad.location} · ${ad.says ?? "(no sentence)"}`);
    if (a?.parsed) for (const n of a.notes) if (!ok || !ad.excluded) console.log(`         note: ${n.text}`);
    if (a?.parsed) for (const g of a.gaps) console.log(`         gap: ${g.text}`);
  });
  console.log(`${set}: ${right} of ${WHERE_SETS[set].ads.length} right`);
  return { right, of: WHERE_SETS[set].ads.length };
}

async function ads(set: WhereSetName, save: boolean): Promise<void> {
  await withLedger(MATCH_MAX_USD, async (sql, base) => {
    let answer: MatchResponse | null = null;
    const client: MatchClient = {
      messages: {
        create: async (params, options) => {
          const r = await base.messages.create(params, options);
          if ("fallbacks" in params) answer = r;
          return r;
        },
      },
    };
    const o = await matchCv(
      { sql, env: { IP_HASH_SECRET: IP_SECRET }, clock: { now: () => Date.now() }, client, search: whereSearch(set), caps: RUN_CAPS },
      { cv: cvText(WHERE_SETS[set].cv), ip: "198.51.100.1", place: { from: "cv" } },
    );
    if (o.status !== "matched" || !o.answer.ok || !answer) throw new Error(`no answer: ${JSON.stringify(o).slice(0, 300)}`);
    console.log(`place: ${JSON.stringify(o.place)}`);
    // Only the fields the parser reads, so the file stays small.
    const { model, stop_reason, content, usage } = answer as MatchResponse;
    const kept = content.flatMap((b) => (b.type === "text" ? [{ type: b.type, text: b.text, ...(b.citations?.length ? { citations: b.citations.map((c) => ({ ...c, title: undefined })) } : {}) }] : []));
    const response = JSON.parse(JSON.stringify({ model, stop_reason, content: kept, usage: { input_tokens: usage.input_tokens, output_tokens: usage.output_tokens } })) as MatchResponse;
    await score(set, response);
    if (save) writeFileSync(SAVED, `[\n${[...readSaved(), { set, round: ROUND, response }].map((s) => JSON.stringify(s)).join(",\n")}\n]\n`);
  });
}

async function adsReport(): Promise<void> {
  const totals = new Map<number, { right: number; of: number }>();
  for (const s of readSaved()) {
    const round = s.round ?? 1;
    console.log(`-- round ${round}`);
    const r = await score(s.set, s.response);
    const t = totals.get(round) ?? { right: 0, of: 0 };
    totals.set(round, { right: t.right + r.right, of: t.of + r.of });
  }
  for (const [round, t] of totals) console.log(`round ${round}: ${t.right} of ${t.of} right`);
}

// ---- the pilot, through a search service ----

/** What a service older than PR 5ag does: no /v1/residence, and the unknown filter neither used nor echoed. */
const oldService = (async (input: string | URL | Request, init?: RequestInit) => {
  if (String(input).endsWith("/residence")) return new Response(JSON.stringify({ error: "not_found" }), { status: 404 });
  const body = JSON.parse(String(init?.body)) as { filters?: Record<string, unknown> };
  delete body.filters?.includeUnknownLocation;
  const res = await fetch(input, { ...init, body: JSON.stringify(body) });
  const json = (await res.json()) as { filters?: Record<string, unknown> };
  delete json.filters?.includeUnknownLocation;
  return new Response(JSON.stringify(json), { status: res.status });
}) as typeof fetch;

function placeArg(v: string | undefined): PlaceRequest | undefined {
  if (v === "absent") return undefined;
  if (v === "cv" || v === "anywhere") return { from: v };
  if (v && /^[A-Z]{2}$/.test(v)) return { from: "country", country: v };
  throw new Error("place: absent, cv, anywhere or a country code");
}

function describe(o: MatchOutcome): void {
  if ("place" in o) console.log(`place: ${JSON.stringify(o.place)}`);
  if ("timings" in o) console.log(`timings: ${JSON.stringify(o.timings)}`);
  if ("spend" in o) console.log(`spend: $${o.spend.totalUsd}`);
  if (o.status !== "matched") {
    console.log(`outcome: ${JSON.stringify({ ...o, profile: undefined })}`);
    return;
  }
  const used = o.place && o.place.from !== "anywhere" && o.place.from !== "no_country" ? limitsOf(o.place) : null;
  const open = used && expandLocationFilter(used.countries, used.regions);
  for (const j of o.jobs) {
    const tags = { countries: j.job.countries ?? [], regions: j.job.regions ?? [] };
    const untagged = !tags.countries.length && !tags.regions.length;
    const a = j.assessment;
    console.log(`#${j.rank} ${a?.parsed ? a.verdict : "none"} · ${j.job.workplace} · ${j.job.location} · [${[...tags.regions, ...tags.countries].join(" ")}] · ${open ? (untagged ? "no tag" : passesLocation(tags, open) ? "open" : "NOT OPEN") : "not filtered"} · passages ${j.excerpts.length} · ${j.job.company.name}: ${j.job.title}`);
    console.log(`    facts: ${j.facts.slice(0, 260)}`);
    if (a?.parsed) for (const n of a.notes) console.log(`    note: ${n.text}`);
  }
}

async function pilot(cv: string, placeText: string, filters: string | undefined, old: boolean): Promise<void> {
  allowSearchService(process.env.SEARCH_SERVICE_URL);
  const search = createSearchClient(process.env, old ? { fetch: oldService } : {});
  if (search.mode !== "remote") throw new Error("SEARCH_SERVICE_URL must name the local service");
  // What Voyage charged the service for this match: every search result says it.
  let voyageTokens = 0;
  const counted: MatchSearch = {
    residence: (ids) => search.residence(ids),
    search: async (i) => {
      const o = await search.search(i);
      if (o.ok) voyageTokens += o.result.embedding.tokens;
      return o;
    },
  };
  const place = placeArg(placeText);
  await withLedger(MATCH_MAX_USD, async (sql, client) => {
    const o = await matchCv(
      { sql, env: { IP_HASH_SECRET: IP_SECRET }, clock: { now: () => Date.now() }, client, search: counted, caps: RUN_CAPS },
      { cv: cvText(cv), ip: "198.51.100.1", ...(filters ? { filters: JSON.parse(filters) as never } : {}), ...(place ? { place } : {}) },
    );
    describe(o);
    console.log(`Voyage tokens: ${voyageTokens} (searches that answered)`);
  });
}

async function main(): Promise<void> {
  const [command, ...rest] = process.argv.slice(2);
  const words = rest.filter((r) => !r.startsWith("--"));
  if (command === "countries") return countries(Number(words[0] ?? 1));
  if (command === "ads" && isWhereSet(words[0])) return ads(words[0], rest.includes("--save"));
  if (command === "ads-report") return adsReport();
  if (command === "pilot" && words[0] && words[1]) return pilot(words[0], words[1], words[2], rest.includes("--old-service"));
  throw new Error("usage: tsx scripts/match-place.ts countries [runs] | ads <set> [--save] | ads-report | pilot <cv> <place> [filters] [--old-service]");
}

main()
  .catch((error: unknown) => {
    console.error(error instanceof Error ? `${error.name}: ${error.message}` : error);
    process.exitCode = 1;
  })
  .finally(() => console.log(`blocked requests: ${blockedRequests.length ? blockedRequests.join(", ") : "none"}`));
