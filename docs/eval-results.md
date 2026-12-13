# Eval results

One row per saved run, appended by `pnpm eval --save` (spec §10, §20.4); the same rows, with full
precision, are in `eval/results.json`. Rows are never edited. A changed gold set has a new version
(the first 12 hex characters of the sha256 of the gold file) and starts a new series.

- **Corpus** `fixture`: the synthetic corpus in `fixtures/corpus` (20 boards, 199 listed jobs),
  gold set `eval/gold-fixture.ts` (30 queries, 57 right answers, labelled by reading the ads, no
  pooling). Anyone can reproduce these rows with no keys. They will look better than real ads:
  the corpus is ours and cleaner. The `snapshot` series (real ads) starts in PR 6b.
- **Metrics**, at job level: recall@10 (right answers found in the top 10 cards, averaged per
  answer), hit@10 (queries with at least one right answer in the top 10), MRR (1 / rank of the
  first right card, within the 20 returned). The group columns are recall@10 per query group.
- **Commit** is the short sha the run was made at, `+dirty` if tracked files had changes.
  **Vectors** is `none` for text mode, else the model and the sha256 of the vector files used.

| Date | Commit | Corpus | Mode | Gold | Queries | recall@10 | hit@10 | MRR | meaning | exact-term | filter | cv | Vectors |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| 2026-12-13 | db524d0 | fixture | text | 8c6b97bdc810 | 30 | 94.7% | 93.3% | 0.812 | 92.9% | 100.0% | 84.6% | 100.0% | none |
| 2026-12-13 | 4482ec4 | fixture | text | 8c6b97bdc810 | 30 | 98.2% | 96.7% | 0.846 | 92.9% | 100.0% | 100.0% | 100.0% | none |
| 2026-12-13 | f97a3a1 | fixture | text | 8c6b97bdc810 | 30 | 98.2% | 96.7% | 0.846 | 92.9% | 100.0% | 100.0% | 100.0% | none |
