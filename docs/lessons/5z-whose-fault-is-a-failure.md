> **Draft.** Not yet edited by Rúben. Remove this line when the edit pass is done.

# 5z. Whose fault is a failure? Deciding who pays for it

> Code at tag [`lesson-5z`](../../../../tree/lesson-5z). Later fixes don't reach this tag; see `main`
> for the current code.

## The concept

A visitor gets three CV matches a day. The app takes one of the three, a **slot**, before it calls
the model. When the match then fails, someone pays for the failure: the visitor, who loses a slot, or
the site, which gives the slot back.

"Never charge for a failure" sounds fair, but it opens a hole. If a visitor can cause a failure on
purpose, a free retry is an unlimited retry, and each retry can cost real money. So the question is
not "did it fail?" but **"could the visitor have caused it?"** An outage is ours, so we pay. A refusal
that the visitor's own text can trigger is charged like any other attempt. Often the honest answer is
"not that we know of", and then a second limit has to bound what we got wrong.

## What was built

- [`match.ts`](../../../../blob/lesson-5z/src/lib/llm/match/match.ts): one `giveBack` helper, called
  at the profile step and at the search step. The header comment lists every
  failure and who pays.
- [`rate-limit.ts`](../../../../blob/lesson-5z/src/lib/limits/rate-limit.ts): `giveBackAddressSlot`,
  from [lesson 5r](5r-three-searches-one-failure.md). Only its comment changed.
- [`serialise.ts`](../../../../blob/lesson-5z/src/lib/llm/match/serialise.ts): `countedOf` no longer
  guesses for a failure. Each failure carries its own `counted`.
- [`redact.ts`](../../../../blob/lesson-5z/src/lib/llm/match/redact.ts): replaces broken Unicode in
  the CV (see Pitfalls).
- PR: [#44](https://github.com/RubenSousaDinis/jobs-rag/pull/44) (issue #43).

| How the profile step ends | Can the visitor cause it? | The slot |
|---|---|---|
| The call times out, the API errors, or it can't be reached | Not that we know of | Given back |
| The budget or the ledger refuses the call | No, and nothing was sent | Given back |
| The model refuses the CV | Yes, with the text | Kept |
| The model's profile is unusable | Yes, with the text | Kept |

The site's own limit, 30 matches a day, never gives anything back. It counts every match that took a
slot, paid for or not, so it bounds an address that keeps getting its slot back. The spending ledger
has a row for every call that was sent, and none for a call the budget refused.

The page says which one happened, on a phone in light and dark:

![The notice after an API error, light: "This did not use one of your matches", 2 left today](images/5z-profile-outage-360-light.png)
![The same notice in dark](images/5z-profile-outage-360-dark.png)

## What was measured

A real run of the match route on 2026-12-22, with the real Anthropic SDK client, a local HTTP server
in place of the API, and a real Postgres. One address, one attempt after another. All measured; no
paid call was made. The script was a throwaway and is not in the repo.

| Attempt | `counted` | `limit.used` | Address row | Site row | Requests the server saw |
|---|---|---|---|---|---|
| Model refuses the CV | true | 1 | none → 1 | none → 1 | 1 |
| API answers 529 | false | 1 | 1 → 1 | 1 → 2 | 1 |
| No answer, stopped after 15 s | false | 1 | 1 → 1 | 2 → 3 | 1 |
| Connection refused | false | 1 | 1 → 1 | 3 → 4 | 0 |
| CV with a broken emoji, API answers 529 | false | 1 | 1 → 1 | 4 → 5 | 1 |
| Budget spent between the check and the call | false | 1 | 1 → 1 | 5 → 6 | 0 |

In the fifth row the server was set to answer 529 to anything, so it says nothing about how the real
API treats that CV. It shows that the broken half had been replaced before the request was sent.

To see the same rule yourself, run the tests that hold it. They use a fake client and a real
Postgres, and check `counted`, `limit.used` and both rows:

```sh
DATABASE_URL=postgres://…/postgres pnpm vitest run src/lib/llm/match/match.test.ts -t "#43"
```

What lost: giving the slot back on every failure, which is the simplest rule. It was rejected by
reasoning, not by a measurement. A CV written to be refused would then buy a paid call each time,
until one address had used the site's 30 matches.

## Pitfalls

- **An "outage" the visitor can cause.** The rule treats every API error as ours.
  JSON can carry half of an emoji, such as `"\ud83d"`, which is not valid Unicode. The CV check let it
  through to the request. An API that rejects such a body would answer with an error, and the visitor
  would get the slot back every time. The check now replaces it with `U+FFFD`. We did not test how
  the real API answers, because that needs a real call. Before you call an error "ours", look for an
  input that causes it.
- **Claiming more than we know.** Closing one hole doesn't prove there is no other. A CV might still
  cause a 4xx, or slow the call past its limit; we measured neither. We give those back anyway,
  because a 4xx can also be our own fault (a wrong request, a problem with the API account), and the
  site's 30 a day bounds the rest.
- **The page that had stopped listening.** After "Cancel" the match goes on, on the server, and may
  give its slot back. The page used to say "counted" and show a number. Now it says "usually still
  counts" and shows none.

  ![The notice after Cancel: "usually still counts as one of today's 3"](images/5z-cancelled-360-light.png)
- **The refund that a later crash forgets.** `matchCv` catches anything unexpected and used to answer
  "this counted" whenever a slot had been taken. If the code threw after the give-back, the page would
  have charged for a slot already returned. The state now records whether the slot is still held.
- **Promising a refund that failed.** The give-back is a database write, and it can fail. The page
  says "did not use one of your matches" only after the write has returned a row.
- **What this does not solve.** During an outage one visitor can press "Try again" many times, and
  each try still takes one of the site's 30. The address limit used to stop that after three.

## Try it

Make a refused CV free, and see what catches it. In `src/lib/llm/match/match.ts`, find the comment
"The slot stays taken" and add this line above it:

```ts
if (read.reason === "model_refused") await giveBack();
```

Run the command above. One test fails, and its name says why the slot is kept. Then think as an
attacker: which other outcomes in the table could you trigger from the CV box alone?
