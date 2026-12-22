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

- PR: [#30](https://github.com/RubenSousaDinis/jobs-rag/pull/30) (issue #27).

## What was measured

Every number is measured, on a laptop with Postgres 17.9. The letter says which command produced it.

| Check | Before | After | Command |
|---|---|---|---|
| Passages returned mid-move (117 match) | 132 | 117 | A |
| The test file on 25 fresh databases | 0 fail, under CPU load (CI had failed once) | 0 fail | A, repeated |
| Fixture eval, text mode | recall@10 96.5%, MRR 0.904 | the same, line for line | B |
| Searches with a changed order, vacuum or list flush looping beside them | 17 of 480, all CI's exact order | 0 of 480 | C |
| Median time, 10 queries, 62,440 passages | 9–49 ms | mostly within 2 ms; the worst query +7 ms in each of two runs | C |

- **A:** `pnpm vitest run src/lib/rag/search-order.test.ts`. For "before", remove `distinct on (…)`.
- **B:** `pnpm eval --corpus fixture`
- **C:** throwaway scripts, not committed, so no command reruns these. The first looped `vacuum` or
  `select gin_clean_pending_list(…)` on a fresh fixture database while searching. The second copied
  the fixture 40 times and timed the old and new code in turn.

**What lost.** The first theory was *dead rows*: the test updates every row, and tier sizes count the
old copies. It is a real effect, but it couldn't cause this failure: the query matches 117 passages
and the cap is 2,000. Computing the rare-word flag after the cut, to save work, was slower.

**What stays open.** The fix runs after the 2,000-passage cap. When a query matches more than that,
a duplicate still uses up a slot, and tier sizes count it, so the passages read can still change
mid-move. That comes from reading the query; it wasn't measured. Past the cap, dead rows also move
results a little (command C). On the 62,440-passage copy,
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
