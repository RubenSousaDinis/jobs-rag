// Breaks each rule of PR 10o and PR 10q on purpose, one at a time, and lists the tests that notice. No
// model call. PR 10q's cases need the local Postgres (match.test.ts, on its own throwaway database).
//
//   pnpm exec tsx scripts/match/break-its.ts
//
// It edits the source files and puts each back before the next, also when a run fails. Run it on a
// clean tree: `git status` shows it if the process is killed halfway.

import { spawnSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";

const PARSER = "src/lib/llm/match/parse-answer.ts";
const PROMPT = "src/lib/llm/match/answer-request.ts";
const PLACE = "src/lib/llm/match/place.ts";
const AD_PLACES = "src/lib/llm/match/ad-places.ts";
const LOCATION = "src/lib/normalise/location.ts";
const MATCH = "src/lib/llm/match/match.ts";
const RETRIEVE = "src/lib/llm/match/retrieve.ts";
const PROFILE = "src/lib/llm/match/profile.ts";
const FACTS = "src/lib/rag/facts.ts";
const GUARD = "scripts/llm-guard.ts";
const ROUTE = "src/lib/ui/server/match-route.ts";
const TESTS = ["place", "match", "profile"].map((n) => `src/lib/llm/match/${n}.test.ts`).concat("src/lib/ui/server/match-route.test.ts", "src/lib/llm/match/parse-answer.test.ts", "src/lib/llm/match/answer-request.test.ts", "src/lib/normalise/anywhere.test.ts", "scripts/match/place-count.test.ts", "scripts/llm-guard.test.ts");

const CASES: [name: string, file: string, from: string, to: string][] = [
  ["the Location label is not read", PARSER, "const place = LOCATION.test(finished.text) || ", "const place = "],
  ["the Location label is read under Gaps only", PARSER, "LOCATION.test(finished.text) || (listed", "(listed === gaps && LOCATION.test(finished.text)) || (listed"],
  ["a line that is only the location stays a gap", PARSER, "if ([...names, ...places.map(plain)].includes(text)) return true;", ""],
  ["a line that cites the ad can move", PARSER, 'if (blocks.length === 0 || blocks.some((b) => b.kind !== "facts")) return false;', ""],
  ["every facts-only gap moves", PARSER, "return names.some((n) => namesWhole(rest, n));", "return true;"],
  ["no facts-only gap moves", PARSER, "return names.some((n) => namesWhole(rest, n));", "return false;"],
  ["the location matches inside a word", PARSER, "return names.some((n) => namesWhole(rest, n));", "return names.some((n) => rest.includes(n));"],
  ["the location matches inside the title or company", PARSER, "return names.some((n) => namesWhole(rest, n));", "return names.some((n) => namesWhole(text, n));"],
  ["dropped instead of moved", PARSER, "(place ? notes : listed).push(finished);", "if (!place) listed.push(finished);"],
  ["moved lines are not counted", PARSER, "if (place && listed === gaps) movedGaps += 1;", ""],
  ["prompt: place may be a gap", PROMPT, "6. Place is never a gap:", "6. Place:"],
  ["prompt: nothing about an ad that excludes", PROMPT, "- If the ad excludes people who live where the CV says the person lives, the job does not fit:", "- Otherwise:"],
  // PR 10q
  ["the CV's country is not checked against the closed list", PROFILE, "const country = p.country === null ? null : knownCountry(isoCode(p.country));", "const country = p.country;"],
  ["a picked country is not checked by the route", ROUTE, "knownCountry(p.country) !== null", "p.country !== null"],
  ["filters set by hand don't win", PLACE, "if (countries.length || regions.length) return", "if (request.from !== \"cv\" && !cvCountry && (countries.length || regions.length)) return"],
  ["the CV's country wins over a picked one", PLACE, 'if (request.from === "country") return', 'if (request.from === "country" && cvCountry === null) return'],
  ["ads with no place tag are not asked for", PLACE, "...limits, includeUnknownLocation: true }", "...limits }"],
  ["the flag is claimed without the service confirming it", RETRIEVE, "unplacedIncluded: results.every((r) => r.filters.includeUnknownLocation)", "unplacedIncluded: true"],
  ["the slot goes back although a filter was set by hand", MATCH, "inForce && !narrowsByHand(input.filters) &&", "inForce &&"],
  ["the slot goes back although the place is not the reason", MATCH, "if (!without.ok || without.jobs.length > 0) await", "await"],
  ["the slot goes back without a daily cap", MATCH, "if (await takeEmptyGiveBack(", "if (true || await takeEmptyGiveBack("],
  ["the person's country is not first, so a long list drops it", AD_PLACES, "tags.sort((a, b) => a.rank - b.rank)", "tags"],
  ["'Anywhere in France' is anywhere", RETRIEVE, "cards.filter((card) => stillOpen(card, place))", "cards"],
  ["our outage during the check costs the visitor the match", MATCH, "if (!without.ok || without.jobs.length > 0)", "if (without.ok && without.jobs.length > 0)"],
  ["a failing search gives every match back, with no cap", MATCH, "(inForce && found.searches.answered > 0 ? giveBackEmpty() : giveBack())", "giveBack()"],
  ["an outage of every search goes through the cap", MATCH, "inForce && found.searches.answered > 0 ?", "inForce ?"],
  ["'Anywhere in Iberia' is dropped: an unknown place excludes", LOCATION, "if (!known) return null;", "if (!known) continue;"],
  ["'Anywhere in France | Worldwide' is not anywhere", AD_PLACES, "!card.location.split(PLACE_SEPARATOR).some((p) => saysAnywhere(p) && namesNoPlace(p))", "true"],
  ["a Worldwide tag is always believed", AD_PLACES, 'if (!regions.includes("Worldwide")) return false;', "return false;"],
  ["a Worldwide tag from a second location is believed", AD_PLACES, "return !(namesNoPlace(card.location) && regions.length === 1 && !card.countries?.length);", "return false;"],
  ["'Anywhere in Asia' shuts out the Gulf", LOCATION, 'name === "asia" ? null : ', ""],
  ["a territory is not its country", PLACE, "flatMap((c) => [c, territoryOf(c) ?? c])", "map((c) => c)"],
  ["'Anywhere in Europe' shuts out Turkey", PLACE, "if (x.regions.length && person.countries.some((c) => !regionsAreComplete(c) && territoryOf(c) === null)) return false;", ""],
  ["the model is told what a territory is not in", PLACE, "if (!regionsAreComplete(c)) {", "if (false) {"],
  ["the facts say the job is open in each place", FACTS, "places: ${named", "places, and the job is open to people in each of them: ${named"],
  ["the facts don't say 'anywhere' may be limited", RETRIEVE, "anywhereUnclear: worldwideUnclear(card),", ""],
  ["a skill that mentions a listed place is moved", PARSER, "return names.some((n) => namesWhole(rest, n));", "return [...names, ...places.map(plain)].some((n) => namesWhole(rest, n));"],
  ["UK and EL are no country", PROFILE, 'UK: "GB", EL: "GR"', ""],
  ["the guard lets a paid script reach any local port", GUARD, "origin !== searchOrigin", 'host !== "127.0.0.1"'],
  ["a failed residence read fails the match", RETRIEVE, ".catch(() => null);", ";"],
  ["a match without a place reads the residence passages", MATCH, "const jobs = place ? await", "const jobs = true ? await"],
  ["prompt: nothing about a permit", PROMPT, "or the ad asks for a right to work or a place to live that the CV doesn't mention, ", ""],
];

let survived = 0;
for (const [name, file, from, to] of CASES) {
  const source = readFileSync(file, "utf8");
  if (source.split(from).length !== 2) throw new Error(`${name}: the code to break is not in ${file} exactly once`);
  let out = "";
  try {
    writeFileSync(file, source.replace(from, () => to));
    out = spawnSync("pnpm", ["exec", "vitest", "run", "--reporter=json", ...TESTS], { encoding: "utf8" }).stdout;
  } finally {
    writeFileSync(file, source);
  }
  const report = JSON.parse(out.slice(out.indexOf("{"))) as { testResults: { assertionResults: { status: string; fullName: string }[] }[] };
  const failed = report.testResults.flatMap((t) => t.assertionResults).filter((a) => a.status === "failed");
  if (failed.length === 0) survived += 1;
  console.log(`${failed.length ? "caught" : "SURVIVED"}: ${name} (${failed.length} failed${failed[0] ? `, e.g. "${failed[0].fullName}"` : ""})`);
}
console.log(`${CASES.length - survived} of ${CASES.length} caught`);
if (survived) process.exitCode = 1;
