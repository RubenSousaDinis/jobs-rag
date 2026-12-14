// "What didn't work, and what did" on /eval: one entry per change to the search, newest first.
// PR 12a; design 12, handoff 3.10, 5.4 and 6.2 (the words are the handoff's, word for word).
//
// The words are the entry's; the numbers are not here. An entry names the two saved rows it compares
// by commit, and the page reads the numbers from those rows, so a typed number can never disagree
// with eval/results.json. tried.test.ts fails when a named commit has no row, and when `also` holds a
// digit: "Also tried." is for something tried with no saved run, so it has no figure of any kind.
//
// Entries 2 and 3 end at "No run in this project yet." while spec Q9 is open (handoff 9, CTO round 1,
// point 3). The longer sentence for a yes is in handoff 6.2; it is not used until then.

import type { Mode } from "./score";

export interface TriedEntry {
  title: string;
  decision: "kept" | "not_kept" | "unmeasured";
  /** Where it happened, e.g. "PR 5d". Omitted for an unmeasured entry. */
  where?: string;
  /** Commits of the two saved rows compared, as saved in ResultRow.commit. */
  before?: string;
  after?: string;
  /** Needed when a commit has rows of more than one mode. */
  mode?: Mode;
  /** After "What was tried." */
  tried: string;
  /** After "Kept." / "Not kept." / "Not measured yet." */
  decided: string;
  /** After "Also tried.": something tried with no saved run. Words only: no figure. */
  also?: string;
  /** A path in the repository where the account of `also` is. Shown after it as
   *  "The account is in {alsoRef}." A link when SITE.repoUrl is set, mono text when not. */
  alsoRef?: string;
  /** The machine's last line: what moved, by question id. */
  moved?: string;
}

export const TRIED: readonly TriedEntry[] = [
  {
    title: "A fixed order for passages with the same score",
    decision: "kept",
    where: "PR 5f",
    before: "f97a3a1",
    after: "9f27a66",
    tried:
      "Word search gives many passages exactly the same score. Their order used to follow the order the passages were written into the database, which changes every time the database is built. Now it follows each passage's place in its ad.",
    decided:
      "Kept, although the score went down: the old score depended on an order that a fresh build would not repeat, so it could not be reproduced. One question lost an answer from the top 10: M05's third answer went from rank 8 to rank 11.",
    moved: "M05: 3 of 3 → 2 of 3 in the top 10 · M01, M03 and M06 moved down inside the top 10 · E04, E06 and E07 changed order",
  },
  {
    title: "Common words inside a filtered search",
    decision: "kept",
    where: "PR 5d",
    before: "db524d0",
    after: "4482ec4",
    tried:
      "Word search drops the words that appear in more than 10% of passages, such as “senior” and “engineer”. When the filters leave only a few jobs, those dropped words now get a second pass.",
    decided:
      "One question changed: F01, a filtered search for “senior software engineer”, went from nothing returned to both right jobs at ranks 1 and 2. No other question moved.",
    also:
      "A lower threshold for dropping common words fixed the same question. Not kept: one question is not a reason to retune a rule that every search uses. It was tried by hand and no run was saved, so no number is shown for it.",
    alsoRef: "docs/lessons/07-measuring-retrieval.md",
    moved: "F01: 0 of 2 → 2 of 2 · no other question moved",
  },
  {
    title: "Rerank",
    decision: "unmeasured",
    tried: "A second model reads the first results and puts them in a new order.",
    decided: "No run in this project yet.",
  },
  {
    title: "Contextual retrieval",
    decision: "unmeasured",
    tried: "Before a passage is embedded, a model writes one sentence that places it in its ad.",
    decided: "No run in this project yet.",
  },
];
