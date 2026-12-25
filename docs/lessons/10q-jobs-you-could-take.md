> **Draft.** Not yet edited by Rúben. Remove this line when the edit pass is done.

# 10q. Filter first, then ask the model

> Code at tag [`lesson-10q`](../../../../tree/lesson-10q). Later fixes don't reach this tag; see `main`
> for the current code.

## The concept

A CV says Lisbon. The match finds jobs with the same skills in San Francisco, Seoul and Sydney, and a
model carefully explains how well they fit. Every sentence is true, and none of it is any use.

Two things decide where a job can be done: the ad's location field, and what the ad's text says. The
field is data, so a filter can read it, for free and the same way every time. The text is prose, so a
model has to read it. Do the filter first, and give the model only the part a filter can't do.

Both need the same answer to one question: where can this person work from? Several places could answer
it (a filter set by hand, a choice on the form, the CV). If the search, the model and the page each work
it out for themselves, one day they will disagree. So decide it once and pass the answer around, with
where it came from.

## What was built

- [`place.ts`](../../../../blob/lesson-10q/src/lib/llm/match/place.ts): the decision. Filters by hand win,
  then a picked country, then the CV's. The search, the model and the outcome all read its value.
- [`profile.ts`](../../../../blob/lesson-10q/src/lib/llm/match/profile.ts): the call that drafts the search
  phrases also returns the country. A CV is untrusted, so the value is one of the ~250 codes the filters
  know, or nothing.
- [`answer-request.ts`](../../../../blob/lesson-10q/src/lib/llm/match/answer-request.ts): a new rule for place,
  and a line built from the filter's own region table ("United Kingdom is in Europe…; it is not in the
  European Union…"), so the model needn't recall geography.
- [`retrieve.ts`](../../../../blob/lesson-10q/src/lib/llm/match/retrieve.ts): every place an ad lists, the
  person's country first, and the passage that says where you must live
  ([lesson 5ag](5ag-the-sentence-that-says-where.md)).
- [`match-place.ts`](../../../../blob/lesson-10q/scripts/match-place.ts): the measurements.
- PR: 10q, issue #102

## What was measured

All measured, with real models. The pilot is 4,190 real jobs.

| What | Before | After | Command |
|---|---|---|---|
| Lisbon CV on the pilot: jobs open to Portugal by a location tag | 0 of 8 | 7 of 8, and 1 with no tag | `match-place.ts pilot backend-lisbon absent`, then `cv` |
| London CV on the pilot: the same for the UK | not run | 7 of 8, and 1 with no tag | `… pilot backend-payments cv` |
| The CV's country, 19 synthetic CVs, twice each | – | 38 of 38 | `… countries 2` |
| "No fit" when, and only when, the ad's words shut the person out: 32 held-out ads | – | 31, 32, then 31 of 32 | `… ads-report` ($0) |
| 16 more held-out ads with "Anywhere in X" and its lookalikes | – | 16 of 16 | the same |
| Cost of one match on the pilot | $0.106 | $0.096 to $0.133 | the ledger |

**Open by tag is not open.** Two of the seven Lisbon jobs are doubtful. They say "Anywhere in France,
Belgium, Spain", an EU tag lets them through, and their text asks for the right to work in those three
countries. The match shows them with a "Location:" line that says so.

Every held-out ad was written and committed before the model saw it. They are full of near-misses: "you
don't need to be based in Berlin", "residents of the EU or UK", "anywhere except the United Kingdom". The
third run came after a review changed the facts sentence and one clause of the rule.

**The one it gets wrong:** "Our legal entity lets us employ people in any EU member state", for someone in
London. Twice in three runs the model called the job strong and quoted the sentence on a "Location:" line.
It read what the company can do, not what that leaves out. We report it and don't tune on it: once you fix
a prompt for a held-out example, it is no longer held out.

What lost:

| Variant | Result |
|---|---|
| Trusting the "Worldwide" tag | 69 of the pilot's 89 come from texts like "Anywhere in France" (query below) |
| Dropping every "Anywhere in X" job without the person's country | It also dropped "Anywhere in Iberia" for Portugal and "Anywhere in Africa" for Nigeria |
| Giving an empty result's match back every time | A visitor can cause one after a paid call, so it is capped |

## Pitfalls

- **A filter is as good as its tags.** The first London run returned a job "Anywhere in France, Belgium,
  Spain" and called it strong. Our location code had read "anywhere" and tagged it Worldwide, and a
  Worldwide job passes every filter. All the unit tests were green. The run on real data found it.
- **A guard can do more harm than the bug.** Our first fix dropped every such job unless another tag let
  it in, and a review found a dozen that people could take. Now a job is dropped only when we know every
  place it names and none includes the person. When we don't know a place, the job stays and the model
  reads it. The tags themselves still need fixing where they are written.
- **Our own summary misled the model.** We wrote "the job is open to people in: anywhere in the world",
  and it believed us over the ad. Now the summary says what the ad *lists*, and that a word like
  "anywhere" may be limited. A wrong fact in a prompt is worse than a missing one.
- **Say only what was confirmed.** The live search server is older than this code and ignores a filter it
  doesn't know. The outcome says remote ads with no place were included only when the answer says so.
- **A free retry is a coupon.** Pick a country with no jobs, get your match back, repeat. An address gets
  three back a day. Count every road to the refund: we capped one, and a search that kept failing was
  another, with no cap.
- **"Nothing found" has several causes.** To know that the place is why, run the same searches without it.

## Try it

In `place.ts`, find `tags.sort((a, b) => a.rank - b.rank)` and delete the sort. Before you run the tests,
guess: which reader is misled, and by which ads?

```sh
pnpm exec vitest run src/lib/llm/match/place.test.ts
```

Then run `pnpm exec tsx scripts/match-place.ts ads-report` and write three ads of your own that should
fool the model. Decide the right answers first.

To count the misread tags in your own corpus:

```sql
select count(*) filter (where location ~* 'anywhere in ') as misread, count(*) as worldwide
from jobs where 'Worldwide' = any(regions);
```
