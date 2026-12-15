> **Draft.** Not yet edited by Rúben. Remove this line when the edit pass is done.

# 06b. Measuring on real ads: a frozen snapshot and a pooled gold set

> Code at tag [`lesson-06b`](../../../../tree/lesson-06b). Later fixes don't reach this tag; see `main`
> for the current code.

## The concept

A synthetic corpus tells you whether the code still does what it did. It can't tell you whether
search is good, because you wrote the ads and the queries. For that you need real ads, and real
ads move: jobs close every day, so a list of "right answers" that points at the live corpus rots
under you. The fix has two parts. Freeze a copy of the corpus that never changes, and label it by
**pooling**: run every ranking you plan to compare, take each one's top 10, and judge only that
union. Nobody can read 4,190 ads per query; a few hundred judgements in total is a morning.

Pooling has a known bias, and it is worth saying out loud: a right job that no ranking put in its
top 10 is never labelled, so it counts as wrong for every ranking alike. And a ranking you invent
later is scored against labels that never saw its candidates, until you pool again.

## What was built

- [`eval/snapshot.ts`](../../../../blob/lesson-06b/eval/snapshot.ts): copies `jobs` and `chunks`
  (vectors included) into schema `eval`, with its own word statistics, company names and query
  cache, in one transaction. Refuses to run twice. Writes a manifest of ids and hashes, no ad text.
- [`eval/gold-real.ts`](../../../../blob/lesson-06b/eval/gold-real.ts): 31 queries in four groups,
  written before any search ran, four of them typed by the product's first real user.
- [`eval/pool.ts`](../../../../blob/lesson-06b/eval/pool.ts) and
  [`eval/label-page.ts`](../../../../blob/lesson-06b/eval/label-page.ts): the pool, and a
  self-contained page to grade it with three keys.
- [`src/lib/rag/search.ts`](../../../../blob/lesson-06b/src/lib/rag/search.ts): two candidate fixes
  for common words in job titles, and a second way to score a job from its chunks, all behind an
  option the app never sets.
- PR: #(this PR)

The trick that makes the production search run on the snapshot unchanged: the eval connects with
`search_path = eval, public`. Unqualified `jobs` and `chunks` then mean `eval.jobs` and
`eval.chunks`. Before the first query, the eval asks Postgres where each table name resolves and
refuses if any of them lands in `public`, because a missing `eval.query_cache` would otherwise send
the cache's writes to the live table without an error.

## What was measured

| What | Value | Measured / estimated | Command |
|---|---|---|---|
| Snapshot frozen | 4,190 jobs at 179 boards, 33,604 chunks, all with a vector, 28,824 terms, 55.8 s | measured | `pnpm eval:snapshot` |
| Manifest size | 284 KB (16 hex characters of hash per job) | measured | same |
| Pool, text rankings only (3 of 8) | 443 judgements, 1 to 26 per query, median 13 | measured | `pnpm eval:pool --text-only` |
| Added by one text ranking alone | job-df 84, all-then-any 48, plain text 32 | measured | same |
| Labelling time for the text pool | 111–148 min at 15–20 s a judgement | estimated | same |
| Fixture eval, text (unchanged) | recall@10 96.5%, hit@10 96.7%, MRR 0.904 | measured | `pnpm eval --corpus fixture` |

No ranking is compared yet: that needs the labels. The one result so far is about cost. The two
common-word candidates each find jobs the plain text search doesn't put in its top 10 (84 and 48
across 31 queries), which is exactly why they must be pooled: leaving them out would score them
against labels that never saw what they found.

## Pitfalls

- **The common-word statistics belong to the corpus.** Copying `jobs` and `chunks` alone would have
  left the search reading `term_stats` from the live corpus, so the frozen eval would drift a little
  every day. The snapshot carries its own.
- **The order the labeller sees is a bias.** If the page showed "hybrid's #1" first, grades would
  lean towards hybrid. Candidates are shuffled per query by a hash, and the page never says which
  ranking found a job.
- **Copies of one ad.** A job posted in five cities is five rows and one card. The pool merges them
  into one candidate, and scoring keeps one labelled id per ad, or one card would count as five
  right answers.
- **Ad text in the browser.** The page embeds real ads. They go in as JSON with every `<` escaped
  and reach the screen only through `textContent`; a test feeds it `</script><img onerror=…>`.

## Try it

Freeze your own corpus and pool it in text mode (no keys needed):

```sh
pnpm eval:snapshot
pnpm eval:pool --text-only
open fixtures/real/eval-labelling.html
```

Grade ten candidates and watch the median seconds a judgement in the header. Then look at the
"found by one ranking only" line the pool printed: that number is what each extra ranking costs the
labeller, and it is the honest price of comparing it.
