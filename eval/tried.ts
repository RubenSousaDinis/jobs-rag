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
   *  "The account is in {alsoRef}." The path is a link to the file. */
  alsoRef?: string;
  /** The machine's last line: what moved, by question id. */
  moved?: string;
}

export const TRIED: readonly TriedEntry[] = [
  {
    title: "Old ads rank a little lower",
    decision: "kept",
    where: "PR 5q",
    before: "771bc2e",
    after: "0afa4a8",
    tried:
      "When every copy of an ad that the search finds is more than 180 days old, the ad ranks by nine tenths of its score. It gives way to newer ads that matched about as well, and one near the end of the 20 results can drop off them. An ad with no date is left alone. This run is of the code: the live site ranks this way only from the next update of its search service.",
    decided:
      "Kept, although it failed the bar we had set: no right answer may leave the top five, and one did. We changed the bar after seeing this result, so it now counts only right answers posted in the last 180 days. These questions ignore how old an ad is, and every right answer that moved down is one of the six old ones. Newer right answers moved up, and one came back into the top 10.",
    also:
      "A gentler and a harsher demotion, and putting every newer ad before every old one. The gentler one barely moved old ads; the harsher ones pushed old right answers off the first page of ten. No run of these was saved, so no number is shown here.",
    alsoRef: "docs/lessons/5q-stale-rank-down.md",
    moved:
      "Old answers down: M02's second from rank 1 to 5, C02's second from 2 to 8, M07, E03 and F05's first from 1 to 2, E06's first from 2 to 3 · newer answers up: M05's third from 11 to 10, M06 from 9 to 8, three more by one place",
  },
  {
    title: "Rare words count for more in word search",
    decision: "kept",
    where: "PR 5g",
    before: "ccb6447",
    after: "771bc2e",
    tried:
      "Word search used to score every word of the question the same, so in “backend engineer ruby remote” a passage that said “remote” three times beat one that named Ruby. Now a word found in few passages weighs more than a common one, and a word said again adds a little, less each time.",
    decided:
      "Kept. On these synthetic ads no right answer left the top 10, and the first right answer came back higher. On real ads, in a separate series of questions that each name one rare skill, it put many more jobs that mention the skill in the top 10.",
    moved: "M01, M03, M07, M09, C02 and C04 moved up · M02's second answer from rank 2 to rank 8 · M06 from 8 to 9 · C01 from 2 to 4",
  },
  {
    title: "Rare words only, with no credit for repeating a word",
    decision: "not_kept",
    where: "PR 5g",
    before: "ccb6447",
    after: "b20e26d",
    tried:
      "The same weight for rare words, but a passage scored only by which words it contains, not by how often. Every passage naming Ruby then came before every passage without it.",
    decided:
      "Not kept. On the real-ads series it did best of all, but here it lost a right answer from the top 10: M02, “reduce food waste in supermarkets”, whose answer says “food” many times and none of the rarer words, fell from rank 2 to rank 12 behind passages holding one rare word by chance.",
    moved: "M02's second answer from rank 2 to rank 12 · M01, M03, M07, M09, C02 and C04 moved up · M06 from 8 to 9 · C01 from 2 to 5",
  },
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
