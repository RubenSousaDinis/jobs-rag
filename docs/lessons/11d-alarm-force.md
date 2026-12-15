> **Draft.** Not yet edited by Rúben. Remove this line when the edit pass is done.

# 11d. Rounding at a boundary: the forced alarm that didn't fire

> A short companion to lesson 12 (PR 11b's alarm). Untagged; the code is on `main` after PR 11d.

## The concept

A comparison is only as exact as the number you hand it. The search service rounds a crawl's age
to one decimal of an hour, so every crawl younger than about 3 minutes reports `0`. The alarm then
checked `ageHours > maxAgeHours`. The forced check, `MAX_AGE_HOURS=0`, was supposed to fail every
time, to prove the e-mail arrives. But a crawl that had just finished, which is exactly when you
run that check, gave `0 > 0`, which is false, so the check passed. The unit tests never caught it
because they used ages like `0.1` and `0.2`, which sit just past the boundary, never on it. A run
against a real database caught it, because a real crawl that just ended really does report `0`.

The fix: stop treating "force a failure" as a special age limit. `maxAgeHours === 0` is its own
rule. It always fails, with its own reason, and every other limit keeps `>`.

## What was built

- `scripts/alarm/judge.mjs`: when the limit is 0, the verdict is "forced check (MAX_AGE_HOURS=0)",
  whatever the age is. `-0 === 0` in JavaScript, so a limit written as `-0` forces too.
- `scripts/alarm/alarm.test.ts`: forced runs with ages `0`, `-0`, `-0.1` and `0.2`; a 36 h limit
  with an age of exactly 36 still passes; and the entry run by bare Node against the real service,
  with a crawl that finished the moment the test started.
- PR: 11d

## What was measured

All on a throwaway local database with the synthetic fixtures (7 jobs, 0 API spend).

| Variant | Forced run, crawl 0 s old (health reports `ageHours: 0`) | Measured / estimated | Command |
|---|---|---|---|
| Chosen: `maxAgeHours === 0` always fails | exit 1, `ALARM: forced check (MAX_AGE_HOURS=0)` | measured | `MAX_AGE_HOURS=0 node scripts/alarm/crawl-alarm.mjs` |
| Before: `ageHours > maxAgeHours` | exit 0, `ok: the last crawl is recent and ended well` | measured | the same, with `main`'s alarm |
| Lost: `ageHours >= maxAgeHours` | fails at `0`, but passes at `-0.1` (clock skew between the database and the service) | reasoned (`-0.1 >= 0` is false), plus a mutation run in which the 4 new and changed tests fail | swap the guard and run `pnpm vitest run scripts/alarm` |

`>=` was kept out because it fixes the case we saw and not the one next to it. It also changes the
36 h default: a crawl exactly 36.0 h old would start to alarm.

## Pitfalls

- Testing next to the edge instead of on it. `0.1` and `0.2` look like "a fresh crawl", but the
  freshest crawl the service can report is `0`, and rounding makes that the common case, not a
  corner.
- Overloading a value. "0 hours" meant both "a limit" and "always fail". The two meanings agree
  everywhere except at the boundary. Giving the second meaning its own branch removes the overlap.
- `-0` exists. `JSON.stringify(-0)` is `"0"`, but a value computed in JavaScript can still be `-0`.
  `===` treats it as `0`, which is what we want here; `Object.is(-0, 0)` would not.

## Try it

Make a fresh crawl on a throwaway database, start the service, and run the forced check within a
minute, once with this branch's `judge.mjs` and once with the old `>` guard put back.

```sh
DATABASE_URL=... pnpm tsx scripts/crawl-daily.ts --once --fixtures fixtures/synthetic
MAX_AGE_HOURS=0 CRAWL_ALARM_URL=http://127.0.0.1:<port> CRAWL_ALARM_SECRET=... node scripts/alarm/crawl-alarm.mjs
```

Look at `lastCrawl.ageHours` in the health answer. If it is `0`, the old guard passes and the new
one fails. Then ask the same question of any threshold in your own code that is fed a rounded number.
