> **Draft.** Not yet edited by Rúben. Remove this line when the edit pass is done.

# 05w. The flaky test was right

> Code at tag [`lesson-05w`](../../../../tree/lesson-05w). Later fixes don't reach this tag; see `main`
> for the current code.

## The concept

A Postgres query sees a frozen snapshot of the *rows*. It doesn't see a frozen *index*. Normally you
can't tell, because each row an index returns is checked for visibility. But two scans of one index
in the same statement can catch it in two states, and a query that assumes the scans agree breaks.

GIN, the word index, makes this easy to hit. Adding a passage means touching one entry per word, so
new passages first go to a small unsorted *pending list*. Later a vacuum moves them to the main
index, one word at a time. Until it finishes, a scan reads both places: it finds the passage whole
in the list, and in the main index with only the words moved so far.

## What was built

Word search reads candidates in tiers (lesson 05h): passages with all the query's words, then those
with all but one, and so on, joined with `UNION ALL`. The tiers can't overlap, on paper. Mid-move,
a passage with "backend", "postgresql" and "python" is in the top tier (from the list) and also in
"exactly one of them" (from the index, where only "backend" has arrived). It comes back twice, and
rank fusion adds a score for each appearance, so it jumps the queue.

The fix in [`search.ts`](../../../../blob/lesson-05w/src/lib/rag/search.ts) keeps each passage once:
`distinct on` over the keys the query already sorts by. The test in
[`search-order.test.ts`](../../../../blob/lesson-05w/src/lib/rag/search-order.test.ts) runs a vacuum
throttled to a crawl (`vacuum_cost_delay`), which holds the index mid-move while it searches.

## What was measured

| Check | Before | After |
|---|---|---|
| Passages returned mid-move (117 match) | 132 | 117 |
| Searches with a changed order, vacuum or list flush looping beside them | 17 of 480, all CI's exact order | 0 of 480 |
| The test file on fresh databases | 1 CI failure; 0 of 25 locally, under CPU load | 0 of 25 fail |
| Fixture eval, text mode | recall@10 96.5%, MRR 0.904 | the same, line for line |
| Median time, 10 queries, 62,440 passages | 9–49 ms | mostly within 2 ms; worst +7 ms on one run, +2 ms on another |

**What lost.** The first theory was *dead rows*: the test updates every row, and tier sizes count the
old copies. It is a real effect, but it couldn't cause this failure: the query matches 117 passages
and the cap is 2,000. Computing the rare-word flag after the cut, to save work, was slower.

**What stays open.** Past the cap, dead rows do move results a little. On the 62,440-passage copy,
with 20% of rows updated and not vacuumed, 8 queries kept 16 to 20 of their 20 cards, always with
the same first card. A vacuum restores the clean order exactly.

## Pitfalls

- The usual suspicion is that a flaky test has a sloppy setup. Here a rerun would have hidden a bug
  that visitors could meet whenever a crawl's new rows were being moved.
- Use the failure's own output. CI's diff gave the exact wrong order, so a reproduction could be
  checked against it rather than merely "also failing".
- Repeating the test under load found nothing in 25 runs. Running the suspected background work in
  a loop beside it found it in seconds.
- Disjoint conditions don't make `UNION ALL` branches disjoint if each branch reads the index at a
  different moment.

## Try it

Remove `distinct on (…)` from `textQuery` and run `pnpm vitest run src/lib/rag/search-order.test.ts`.
Then set `vacuum_cost_delay` to `0` in the test. What does it report, and why is that better than a
pass?
