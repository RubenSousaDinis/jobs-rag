# Eval results

One row per saved run, appended by `pnpm eval --save` (spec §10, §20.4); the same rows, with full
precision, are in `eval/results.json`. Rows are never edited. A changed gold set has a new version
(the first 12 hex characters of the sha256 of the gold file) and starts a new series.

- **Corpus** `fixture`: the synthetic corpus in `fixtures/corpus` (20 boards, 199 listed jobs),
  gold set `eval/gold-fixture.ts` (30 queries, 57 right answers, labelled by reading the ads, no
  pooling). Anyone can reproduce these rows with no keys. They will look better than real ads:
  the corpus is ours and cleaner. The `snapshot` series (real ads) starts in PR 6b.
- **Corpus** `snapshot (slim round, labels: hybrid top 5)`: the frozen real-ads snapshot, scored on
  the 15 slim questions whose hybrid top 5 was graded (PR 6c, 6d). Recall is 100% for the pooled
  run by construction, so these rows leave the recall cells out (`— (pooled)`) and give the
  headline in the last cell: right in the top 5 (per question, right ÷ shown, then the mean),
  hit@5, the question count and the vector size searched.
- **Metrics**, at job level: recall@10 (right answers found in the top 10 cards, averaged per
  answer), hit@10 (queries with at least one right answer in the top 10), MRR (1 / rank of the
  first right card, within the 20 returned). The group columns are recall@10 per query group.
- **Commit** is the short sha the run was made at, `+dirty` if tracked files had changes.
  **Vectors** is `none` for text mode, else the model and the sha256 of the vector files used.

## Filter eval: query → filters (PR 9b)

A separate series, written by hand (`--save` does not write it): the reading of a sentence into
filters, scored on `eval/gold-filters.ts` (30 invented sentences; F01–F20 may guide a prompt change,
F21–F30 are held out). Exact match per field, every field on every sentence (a filter nobody asked
for is a miss), 9 fields × 30 = 270. Model `claude-haiku-5-5`, effort low, structured output.
Command: `pnpm exec tsx scripts/parse-measure.ts filters` (live with a key; `LLM_MODE=replay`
replays the recorded run with no key).

| Date | Commit | Gold | Prompt | All fields | Tune (F01–F20) | Held out (F21–F30) | Sentences all right | Timeouts | Note |
|---|---|---|---|---|---|---|---|---|---|
| 2026-12-13 | 5f37035+dirty | gold-filters 30 | PR 9a | 269 / 270 (99.6%) | 179 / 180 | 90 / 90 | 29 / 30 | 0 | Miss: F17 "entry-level" → no seniority |
| 2026-12-13 | 5f37035+dirty | gold-filters 30 | 9a + "entry-level is junior" (variant) | 268 / 270 (99.3%) | 178 / 180 | 90 / 90 | 29 / 30 | 1 | F17 fixed; F16 timed out at 2.5 s (2 fields lost to the fallback) |
| 2026-12-13 | 5f37035+dirty | gold-filters 30 | 9a, system prompt cached (variant) | 269 / 270 (99.6%) | 179 / 180 | 90 / 90 | 29 / 30 | 0 | Latency and cost only: no change in p50; not adopted |
| 2026-12-13 | 5f37035+dirty | gold-filters 30 | PR 9b (adopted) | 269 / 270 (99.6%) | 179 / 180 | 90 / 90 | 29 / 30 | 0 | Miss: F06 "last 3 days" → no window. **Recorded** in `fixtures/llm/` |
| 2026-12-13 | 5f37035+dirty | gold-filters 30 | PR 9b (adopted) | 270 / 270 (100%) | 180 / 180 | 90 / 90 | 30 / 30 | 0 | Same prompt, run again: F06 right this time |

Read with care: the labels follow the prompt's own written rules where a sentence could be read two
ways, so this set measures whether the model follows those rules, not whether the rules are right.
Run to run, the same prompt moved by one field (F06), as much as the one change that was adopted.

## Named-skill series (PR 5g, `pnpm eval:skills --save`)

A separate series on a real corpus: 20 queries "<role> <tech>" (`eval/named-skill.ts`), 18
technologies each under 2% of chunks, 6 of them with the remote filter. Relevance is computed, not
labelled: a job is relevant when one of its passages contains the tech as a whole word (and it is
remote, for a remote query). It rewards the mention, not the fit, and it shares the text side's
view of the world (a word match), so it measures whether a rare word pulls its jobs up, never
whether the search understands. Units are cards (copies of one ad count once). precision@10 over
10 cards; recall@20 over min(relevant, 20). Rows carry ids and numbers only, no ad text.

- **Corpus** `pilot`: the pilot snapshot of 2026-12-15 (4,190 jobs, 33,604 chunks), restored into a
  throwaway database. Not reproducible without that dump, which is not in the repository.

| Date | Commit | Corpus | Mode | Series | precision@10 | recall@20 | No relevant card in the top 10 |
|---|---|---|---|---|---|---|---|
| 2026-12-15 | 9627469 | pilot | text | b8e89a2380c9 | 43.5% | 48.7% | 3 of 20 |
| 2026-12-15 | b20e26d | pilot | text | b8e89a2380c9 | 93.0% | 98.0% | 0 of 20 |
| 2026-12-15 | 771bc2e | pilot | text | b8e89a2380c9 | 78.5% | 74.0% | 1 of 20 |
| 2026-12-15 | eeefa46 | pilot | hybrid | b8e89a2380c9 | 76.0% | 71.9% | 0 of 20 |
| 2026-12-15 | a8fc293 | pilot | hybrid | b8e89a2380c9 | 88.0% | 89.6% | 0 of 20 |
<!-- named-skill rows -->

## Retrieval (`--save`)

| Date | Commit | Corpus | Mode | Gold | Queries | recall@10 | hit@10 | MRR | meaning | exact-term | filter | cv | Vectors |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| 2026-12-13 | db524d0 | fixture | text | 8c6b97bdc810 | 30 | 94.7% | 93.3% | 0.812 | 92.9% | 100.0% | 84.6% | 100.0% | none |
| 2026-12-13 | 4482ec4 | fixture | text | 8c6b97bdc810 | 30 | 98.2% | 96.7% | 0.846 | 92.9% | 100.0% | 100.0% | 100.0% | none |
| 2026-12-13 | f97a3a1 | fixture | text | 8c6b97bdc810 | 30 | 98.2% | 96.7% | 0.846 | 92.9% | 100.0% | 100.0% | 100.0% | none |
| 2026-12-14 | 9f27a66 | fixture | text | 8c6b97bdc810 | 30 | 96.5% | 96.7% | 0.840 | 85.7% | 100.0% | 100.0% | 100.0% | none |
| 2026-12-15 | ccb6447 | fixture | text | 8c6b97bdc810 | 30 | 96.5% | 96.7% | 0.840 | 85.7% | 100.0% | 100.0% | 100.0% | none |
| 2026-12-15 | b20e26d | fixture | text | 8c6b97bdc810 | 30 | 94.7% | 96.7% | 0.904 | 78.6% | 100.0% | 100.0% | 100.0% | none |
| 2026-12-15 | 771bc2e | fixture | text | 8c6b97bdc810 | 30 | 96.5% | 96.7% | 0.904 | 85.7% | 100.0% | 100.0% | 100.0% | none |
| 2026-12-20 | 7e9759d | snapshot (slim round, labels: hybrid top 5) | hybrid | b1a15d52c2c5 | 15 | — (pooled) | — (pooled) | 0.741 | — | — | — | — | right in top 5 49.3% · hit@5 80.0% · 15 questions · 256 dims · snapshot eval.chunks (33604 vectors, 256 dims cut at query time from eval.chunks' 512) + eval.query_cache |
| 2026-12-20 | 12c875c | snapshot (slim round, labels: hybrid top 5) | hybrid | b1a15d52c2c5 | 15 | — (pooled) | — (pooled) | 0.741 | — | — | — | — | right in top 5 49.3% (a floor: 22 of 71 cards ungraded; 78.7% if all were right) · hit@5 80.0% · 15 questions · 256 dims · graded at 512 dims · snapshot eval.chunks (33604 vectors, 256 dims cut at query time from eval.chunks' 512) + eval.query_cache |
| 2026-12-24 | 0afa4a8 | fixture | text | 8c6b97bdc810 | 30 | 98.2% | 96.7% | 0.844 | 92.9% | 100.0% | 100.0% | 100.0% | none |
