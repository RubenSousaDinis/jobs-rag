> **Draft.** Not yet edited by Rúben. Remove this line when the edit pass is done.

# 07. Measuring retrieval: gold set, recall@k, MRR, a frozen corpus, pooling bias

> Code at tag [`lesson-07`](../../../../tree/lesson-07). Later fixes don't reach this tag; see `main`
> for the current code.

## The concept

A search change that "looks better" on three queries hasn't been measured. A measurement is a fixed
list of queries with their right answers (the **gold set**), a corpus that doesn't move, and a
number computed the same way every time. The numbers count jobs, not chunks (lesson 06):

- **recall@10**: of all the right answers, the share in the top 10 cards.
- **hit@k**: the share of queries with at least one right answer in the top k.
- **MRR**: the mean of 1 / (rank of the first right card). Rank 1 scores 1, rank 4 scores 0.25.
- **Right in the top 5**: of the cards shown first, the share that is right, averaged per question.

Recall needs the right answers to be found without asking the search. On our small corpus we could
do that. On a real one there are too many ads, so you grade only what a search returned. That is
**pooling**, and it has a bias: a right job outside the pool was never graded, and scores the same
as a wrong one.

## What was built

- [`eval/gold-fixture.ts`](../../../../blob/lesson-07/eval/gold-fixture.ts): 30 queries and 57 right
  answers over 199 synthetic jobs. For each query, a text pattern (not the search) scanned every ad
  for the idea's words, and a person read the ads it matched. That can miss a right ad worded
  another way, but no search result chose what was read. Committed before the eval ran once.
- [`eval/score.ts`](../../../../blob/lesson-07/eval/score.ts): recall, hit and MRR, as pure
  functions.
- [`eval/run.test.ts`](../../../../blob/lesson-07/eval/run.test.ts): the CI gate. A PR that lowers
  recall on the synthetic corpus fails.
- [`eval/snapshot.ts`](../../../../blob/lesson-07/eval/snapshot.ts): a frozen copy of the pilot, the
  real ads of 179 companies and not the whole live corpus (lesson 06b).
- [`eval/gold-real-labels.json`](../../../../blob/lesson-07/eval/gold-real-labels.json): 71 cards
  graded by one person, the top 5 of 15 real questions. 0 is wrong; 1 and 2 are right: 50 cards.
- [`eval/results.ts`](../../../../blob/lesson-07/eval/results.ts): `pooledMetrics`, which computes
  right in the top 5 and its upper bound from a saved row.
- PRs: 6a, 6b, 6c, 6d (`docs/plan.md`).

## What was measured

All measured. Rows are in [`eval/results.json`](../../../../blob/lesson-07/eval/results.json), named
by their `commit`.

**Synthetic corpus**, text search, 30 questions. `pnpm eval --corpus fixture --mode text`:

| Row | recall@10 | hit@10 | MRR |
|---|---|---|---|
| `db524d0`, the first | 94.7% | 93.3% | 0.812 |
| `771bc2e`, the latest | 96.5% | 96.7% | 0.904 |

M10 still fails: it asks about designer handbags, and the right ad is in French, with no shared
word. Vector and hybrid have no row, because this corpus has no committed vectors.

**Real snapshot**, 4,190 jobs, hybrid search (words and vectors together, lesson 05), 15 questions,
71 cards shown. `pnpm eval --corpus snapshot --mode hybrid`, with `--dims 512` for the second row:

| Vector size | Right in the top 5 | hit@5 | MRR | Cards nobody graded | Source |
|---|---|---|---|---|---|
| 256 (deployed) | **49.3%, a floor** | 80.0% | 0.741 | 22 of 71 | row `12c875c` |
| 512 (lost: too big, lesson 03) | 68.0% | 93.3% | 0.817 | 6 of 71 | lesson 06d; never saved as a row |

**49.3% is a floor because 22 of the 71 cards weren't graded.** The graded cards are the top 5 of an
earlier run at 512. At 256 other cards come up, nobody has read them, and each counts as not right.
An ungraded card isn't a wrong card: if all 22 were right, the number would be 78.7%. Today's 512
has 6 ungraded cards too, because the search itself changed after the grading (lesson 06d). They
could lift it to 76.0%.

**So did 256 lose?** On these grades, on every column, but the grades favour 512 and the two ranges
overlap. If 14 of the 22 cards were right, 256 would match 68.0% (computed: 14 ÷ 5 ÷ 15 is 18.7
points). What is measured: 5 of the 50 jobs graded right fell out of 256's top 10. Whether a person
sees fewer good jobs is open.

**Fifteen questions is few.** One question moves hit@5 by 6.7 points (lesson 12d). The gap between
80.0% and 93.3% is two questions.

**recall@10 is left out on purpose.** 512 scores 100% (lesson 06d), but an earlier run of that same
search supplied all the answers, so it could hardly score less.

## Pitfalls

- **Changing the answers after seeing a result.** The eval then measures your tuning. A changed gold
  set gets a new version (a hash of the file) and starts a new series.
- **A synthetic corpus flatters.** For M05, about crop insurance, all ten top cards are from the
  right *company*, and two of its three right jobs are among them. The likely reason, which we
  didn't test: about ten ads per company leave little room to miss. A real company can have
  hundreds.
- **Retuning for one question.** F01, a filtered search for "senior software engineer", returned
  nothing: words in over 10% of chunks are dropped, and the one word left was in neither right ad.
  Lowering the limit to 5% by hand fixed it, but one question is no reason to change a rule for all.
  PR 5d fixed it another way (lesson 05).
- **A tie broken by row id is a hidden variable.** Recall was 98.2% (`f97a3a1`) while equal scores
  kept the order the crawl had written them in. With a stable rule it is 96.5% (`9f27a66`): the old
  figure was luck.

## Try it

Watch pooling turn a win into a loss. No keys, no database: it reads two saved runs over the
synthetic corpus, whose answers no search chose. `ccb6447` is the search before PR 5g made rare
words count for more (lesson 05g), and `771bc2e` is after it.

```sh
cat > /tmp/pool.mjs <<'JS'
import { readFileSync } from "node:fs";
const rows = JSON.parse(readFileSync("eval/results.json", "utf8"));
const ranks = (commit) => rows.find((r) => r.commit === commit).perQuery.flatMap((q) => q.ranks);
const [before, after] = [ranks("ccb6447"), ranks("771bc2e")]; // the same 57 answers, in the same order
const inTop5 = (rank) => rank !== null && rank <= 5;
const count = (run, graded) => run.filter((rank, i) => inTop5(rank) && graded(i)).length;
const show = (name, graded) => console.log(name.padEnd(26), "before", count(before, graded), " after", count(after, graded));
show("all 57 answers", () => true);
show("graded: before's top 5", (i) => inTop5(before[i]));
show("graded: after's top 5", (i) => inTop5(after[i]));
JS
node /tmp/pool.mjs
```

Each number is how many right jobs a run is credited with in its top 5. On the first line, which
search is better? On the second, only the jobs the old search showed were graded, and the winner
changes. The new search put two right jobs in its top 5 that nobody had graded.

Then set `rank <= 5` to `rank <= 1` in `/tmp/pool.mjs`, so only first places count and only first
places were graded, and run `node /tmp/pool.mjs` again. Does the winner still flip? Before you trust
a comparison, ask whose cards were graded.
