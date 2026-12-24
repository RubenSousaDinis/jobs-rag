// Breaks each rule of PR 10o on purpose, one at a time, and lists the tests that notice. No model
// call, no database.
//
//   pnpm exec tsx scripts/match/break-its.ts
//
// It edits two source files and puts each back before the next, also when a run fails. Run it on a
// clean tree: `git status` shows it if the process is killed halfway.

import { spawnSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";

const PARSER = "src/lib/llm/match/parse-answer.ts";
const PROMPT = "src/lib/llm/match/answer-request.ts";
const TESTS = ["src/lib/llm/match/parse-answer.test.ts", "src/lib/llm/match/answer-request.test.ts", "scripts/match/place-count.test.ts"];

const CASES: [name: string, file: string, from: string, to: string][] = [
  ["the Location label is not read", PARSER, "const place = LOCATION.test(finished.text) || ", "const place = "],
  ["the Location label is read under Gaps only", PARSER, "LOCATION.test(finished.text) || (listed", "(listed === gaps && LOCATION.test(finished.text)) || (listed"],
  ["a line that is only the location stays a gap", PARSER, "if (text === location) return true;", ""],
  ["a line that cites the ad can move", PARSER, 'if (blocks.length === 0 || blocks.some((b) => b.kind !== "facts")) return false;', ""],
  ["every facts-only gap moves", PARSER, "return namesWhole(rest, location);", "return true;"],
  ["no facts-only gap moves", PARSER, "return namesWhole(rest, location);", "return false;"],
  ["the location matches inside a word", PARSER, "return namesWhole(rest, location);", "return rest.includes(location);"],
  ["the location matches inside the title or company", PARSER, "return namesWhole(rest, location);", "return namesWhole(text, location);"],
  ["dropped instead of moved", PARSER, "(place ? notes : listed).push(finished);", "if (!place) listed.push(finished);"],
  ["moved lines are not counted", PARSER, "if (place && listed === gaps) movedGaps += 1;", ""],
  ["prompt: place may be a gap", PROMPT, "6. Place is never a gap:", "6. Place:"],
  ["prompt: nothing about an ad that excludes", PROMPT, "- If the ad excludes people who live where the CV says the person lives, the job does not fit:", "- Otherwise:"],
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
