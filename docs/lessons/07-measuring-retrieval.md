> **Draft.** Not yet edited by Rúben. Remove this line when the edit pass is done.

# 07. Measuring retrieval: gold set, recall@k, MRR, a frozen corpus, pooling bias

> Code at tag [`lesson-07`](../../../../tree/lesson-07). Later fixes don't reach this tag; see `main`
> for the current code.

## The concept

A search change "looks better" on the three queries you tried. That is not a measurement. A
measurement is a fixed list of queries with their right answers (the **gold set**), a corpus that
doesn't move, and a number computed the same way every time. The numbers count jobs, not chunks
(lesson 06):

- **recall@10**: of all the right answers, the share in the top 10 cards.
- **hit@k**: the share of queries with at least one right answer in the top k.
- **MRR**: the mean of 1 / (rank of the first right card). Rank 1 scores 1, rank 4 scores 0.25.
- **Right in the top 5**: of the cards shown first, the share that is right, averaged per question.

Recall needs every right answer to be known. On a small corpus you can read every ad. On a real one
you can't, so you grade only what a search returned. That is **pooling**, and it has a bias: a right
job outside the pool was never graded, and scores the same as a wrong one.

## What was built

- [`eval/gold-fixture.ts`](../../../../blob/lesson-07/eval/gold-fixture.ts): 30 queries and 57 right
  answers over the 199 synthetic jobs. Every ad was read, so there is no pool. Committed before the
  eval ran once.
- [`eval/score.ts`](../../../../blob/lesson-07/eval/score.ts): recall, hit and MRR, as pure functions.
- [`eval/run.test.ts`](../../../../blob/lesson-07/eval/run.test.ts): the CI gate. A PR that lowers
  recall on the synthetic corpus fails.
- [`eval/snapshot.ts`](../../../../blob/lesson-07/eval/snapshot.ts): the frozen copy of the real
  corpus (lesson 06b). Jobs close every day; the copy doesn't change.
- [`eval/gold-real-labels.json`](../../../../blob/lesson-07/eval/gold-real-labels.json): 71 grades by
  one person, for the top 5 cards of 15 real questions. 0 is wrong; 1 and 2 count as right.
- [`eval/results.ts`](../../../../blob/lesson-07/eval/results.ts): `pooledMetrics`, which computes
  right in the top 5 and its upper bound from a saved row.
- PRs: 6a (harness), 6b and 6c (snapshot, grading), 6d (first real row). Rows in `docs/plan.md`.

## What was measured

All measured. The saved rows are in [`eval/results.json`](../../../../blob/lesson-07/eval/results.json),
named here by their `commit`.

**Synthetic corpus**, text search, 30 questions, `pnpm eval --corpus fixture --mode text`:

| Row | recall@10 | hit@10 | MRR |
|---|---|---|---|
| `db524d0`, the first | 94.7% | 93.3% | 0.812 |
| `771bc2e`, the latest | 96.5% | 96.7% | 0.904 |

One question still fails outright: M10 asks about genuine designer handbags, and the right ad is in
French. Text search finds no shared word. Vector and hybrid have no row here, because the synthetic
corpus has no committed vectors.

**Real snapshot**, 4,190 jobs at 179 companies, hybrid search, 15 questions, 71 cards shown:

| Vector size | Right in the top 5 | hit@5 | MRR | Cards nobody graded | Source |
|---|---|---|---|---|---|
| 256 (deployed) | **49.3%, a floor** | 80.0% | 0.741 | 22 of 71 | row `12c875c` |
| 512 (lost: too big, lesson 03) | 68.0% | 93.3% | 0.817 | 6 of 71 | lesson 06d; never saved as a row |

**49.3% is a floor because 22 of the 71 cards weren't graded.** The grades were made on the top 5 of
the search at 512. At 256 the search brings up other cards, nobody has read them, and each one counts
as not right. An ungraded card isn't a wrong card. If all 22 were right, the number would be 78.7%, so
the truth is between the two.

**So did 256 lose?** On these grades, on every column. But the grades favour 512, whose cards they
are. If 14 of the 22 ungraded cards were right, 256 would match 512's 68.0% (computed: each card is
worth 1/5 of a question, and 14 ÷ 5 ÷ 15 is 18.7 points). And 512 has 6 ungraded cards of its
own, which could lift it to 76.0% (lesson 06d). The two ranges overlap. What we can say: 256 ranks the
jobs already graded right lower on the whole, and 5 of those 50 fell out of its top 10.
Whether a person sees fewer good jobs is open until the cards are graded.

**Fifteen questions is few.** One question moves hit@5 by 6.7 points (lesson 12d). The gap between
80.0% and 93.3% is two questions.

**recall@10 isn't in the real table on purpose.** At 512 it is 100%: every job graded right came from
that search's own top 5. A number you get by construction measures nothing.

## Pitfalls

- **Changing the answers after seeing a result.** The eval then measures your tuning. A changed gold
  set gets a new version (a hash of the file) and starts a new series.
- **A synthetic corpus flatters.** We wrote the ads, and they are cleaner than real ones. For M05, about
  crop insurance, all ten top cards are from the right *company*, and with about ten ads per company
  that alone puts two of the three right jobs there. A real company can have hundreds of ads.
- **A tie broken by row id is a hidden variable.** Recall was 98.2% (`f97a3a1`) while equal
  scores kept the order the crawl had written them in. With a stable rule it is 96.5% (`9f27a66`). The
  number fell and the search didn't get worse: the old figure was luck.
- **A search that quietly fell back.** Without vectors, `search()` returns text results and says so.
  The harness refuses to score that run as "vector" or "hybrid".

## Try it

Watch pooling turn a win into a loss. No keys, no database: it reads two saved runs over the synthetic
corpus, where every right answer is known. `ccb6447` is the search before PRs 5g and 5h (rare words count for
more, and the text search has a limit), and `771bc2e` is after them.

```sh
cat > /tmp/pool.mjs <<'JS'
import { readFileSync } from "node:fs";
const rows = JSON.parse(readFileSync("eval/results.json", "utf8"));
const ranks = (commit) => rows.find((r) => r.commit === commit).perQuery.flatMap((q) => q.ranks);
const [before, after] = [ranks("ccb6447"), ranks("771bc2e")]; // the same 57 answers, in the same order
const inTop5 = (rank) => rank !== null && rank <= 5;
const count = (run, graded) => run.filter((rank, i) => inTop5(rank) && graded(i)).length;
const show = (name, graded) => console.log(name.padEnd(26), "before", count(before, graded), " after", count(after, graded));
show("every answer known", () => true);
show("graded: before's top 5", (i) => inTop5(before[i]));
show("graded: after's top 5", (i) => inTop5(after[i]));
JS
node /tmp/pool.mjs
```

Each number is how many right jobs a run is credited with in its top 5. Read the first line: which
search is better? Now read the second, where only the jobs the old search showed were ever graded. The
winner changes, and neither search did. The new search put two right jobs in its top 5 that nobody had
graded.

Then set `rank <= 5` to `rank <= 1` in `/tmp/pool.mjs`, so only first places count and only first places
were graded, and run `node /tmp/pool.mjs` again. Does the winner still flip? Before you trust a
comparison, ask whose cards were graded.
