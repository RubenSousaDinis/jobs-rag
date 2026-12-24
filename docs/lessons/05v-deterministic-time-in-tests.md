> **Draft.** Not yet edited by Rúben. Remove this line when the edit pass is done.

# 05v. A flaky test is a race you haven't named yet

> Code at tag [`lesson-05v`](../../../../tree/lesson-05v). Later fixes don't reach this tag; see `main`
> for the current code.

## The concept

A test that reads the wall clock, or the order rows happen to sit in, races things it doesn't
control: the scheduler, the disk, how the database was built. On a fast laptop the race always goes
one way, so the test passes. On a shared CI runner it sometimes goes the other way, and a ~7 minute
run fails on code nobody touched.

The usual fixes, a longer timeout or a retry, hide the race. The fix that lasts names it: find the
input the test assumed was fixed, then pin it (fake timers, an injected clock, a fixed order) or
make the assertion state what the code actually guarantees.

## What was built

Three tests flaked on GitHub runners (issue #219). Each was diagnosed before anything changed.

- **The match answer's 20 s hang.** The answer call gets a 50 ms timer, then the code reserves a
  ledger row in Postgres, then it calls the model. The fake model only listened for the signal's
  `abort` event. When the reservation took over 50 ms, the signal had already aborted before the
  fake was called, the event never came, and the test waited out vitest's 20 s limit. Real `fetch`
  rejects at once on an aborted signal, so the fake had drifted from the dependency it stood in for.
  The fix is one test helper, `hangsUntilAborted`, that does what `fetch` does. Production code is
  unchanged.
- **The candidate cap's "61 ≤ 60".** It isn't a timing bug. The text side reads a small job-id
  slice of its last word tier, and on a slice this small Postgres reads it from the job-id index
  alone, testing the words as a filter. Chunks of those jobs without the words are read, then
  dropped. How many come before the Limit fills depends on heap order, and the fixture crawl's two
  workers write a different order on every build. The test asserted "heap rows ≤ cap". The bound
  the code really has is "cap plus the slice's own chunks", which still fails a plan that reads a
  whole tier (585 rows).
- **The fast path's swapped card.** Not reproduced locally (see below). The test now prints each
  card's vector and text ranks when it fails, so the next CI failure shows which side moved.

## What was measured

| Test | Before | After |
|---|---|---|
| match timeouts, timer firing before the call (1 ms limit) | 3 of 3 hang 20 s | 3 of 3 pass |
| match timeouts, as committed (50 ms), 50 runs | 0 failures seen locally | 50 of 50 pass |
| candidate cap, 30 fresh builds | 3 of 30 fail (61) | 30 of 30 pass |
| candidate cap, table in (job_id, hash) order | 70 (fails) | passes |
| candidate cap, Limit and slice removed (break-it) | fails | fails (585) |
| fast path, ~300 local runs (alone, 5 in parallel, CPU saturated, beside the full suite) | 0 failures | unchanged |

What lost: pinning the heap order for the cap test. In (job_id, hash) order the same plan reads
70 rows, so pinning would have pinned a failure, and "≤ 60" was never a true property of the code.

## Later: a time limit that also hit the setup (PR 5y)

The warm-up lifts Postgres' statement timeout for itself: `begin`, then `set local
statement_timeout = 0`. Its test used a 1 ms limit, so that any wait would be too long. But those two
statements run before the limit is gone. On a busy machine they sometimes took over 1 ms and were
cancelled (issue #36).

The error said "canceling statement due to user request", though nobody cancelled anything. When the
timer fires, Postgres only sets a flag, and checks it a little later. If the statement ends in
between, Postgres forgets that a timer set the flag, and reports the default reason. So this wording
can also mean a timeout.

| Check | Before (1 ms) | After (500 ms) |
|---|---|---|
| the test, four at a time | 6 of 100 fail | 0 of 200 fail |
| the same with 20 CPU burners | not run | 0 of 100 fail |
| the test with the lift removed | not run | 40 of 40 fail |

To choose the limit, we ran only `begin` and the lift, thousands of times, on an overloaded machine.
Limits up to 100 ms still cancelled some. 250 ms and 500 ms cancelled none.

A longer limit alone is not enough: the old test then needs a sleep that is longer still. The new one
has no sleep. It waits until Postgres shows the warm-up blocked on a lock. Then it starts a second
statement with the same limit and the same lock, but no lift. When that one is cancelled, the warm-up,
which started waiting first, is past the limit too.

The rule: a limit made tiny for a test applies to everything on that connection, setup included.

## Later: tests that failed because the machine was busy (PR 5aa)

Two tests failed on a busy Mac with nothing wrong in the code (issue #47). They needed different
fixes, because the busy machine did a different thing to each.

**The cost limit.** The CV guard's test timed one call and allowed 50 ms. The call takes about 3 ms,
but a wall clock also counts the time a process waits for a core. We measured four ways to check the
cost, on correct code, with 60 CPU burners on 10 cores (load average about 140):

| Method | Wrongly over the limit | Worst value |
|---|---|---|
| one wall-clock sample, 50 ms | 58 of 400 | 257 ms |
| ratio between 15,000 and 3,750 characters, limit 8 | 115 of 400 | 1,042 |
| CPU time, 50 ms | 0 of 400 | 22 ms |
| best of 5 wall-clock samples, 50 ms | 0 of 400 | 23 ms |

The ratio looked like the principled choice, and it lost: it divides by a call of under 1 ms, so one
pause changes it completely. It was over the limit 3 times in 1,000 even without the burners. The
test now uses CPU time and the best of five. CPU time leaves out the waiting. The best of five leaves
out a garbage collection that lands on one sample. With either original quadratic pattern put back,
all five samples are far over the limit (119 to 415 ms).

**The missing log line.** One test stops the daily crawl through `tsx` and expected the line "SIGTERM:
stopping now". Once, the line was missing. We ran the same scenario 40 times under load, and logged
every signal to a file. In 12 of 40 the line was missing, and in all 12 `tsx` had killed the crawl. `tsx`
forwards SIGTERM, waits 30 ms for its child to acknowledge it, and then sends SIGKILL. A child that
gets no CPU for 30 ms never runs its handler. Blocking the child's event loop for 100 ms at a time
gives the same result 10 times out of 10, without the burners.

So this was a real race, but not in the test's reading of the output, which was our first guess. The
test asserted something the wrapper doesn't promise. Now there are two tests: through the wrapper,
the crawl ends and its lock is free; without the wrapper, the handler prints its line and exits 143.

> **2026-12-22, PR 1i:** the wait above was wrong. `tsx` waits 30 ms *before* it forwards SIGTERM and
> 30 ms after, so SIGKILL comes about 60 ms after the signal, and the child has 30 ms from the moment
> it gets it. PR 1i also took the wrapper out of the container, and one test of the shipped command
> replaced these two ([lesson 1i](1i-who-gets-the-signal.md)).

| Test file, 20 runs each | Old version fails | New version fails |
|---|---|---|
| cost limit, beside the full suite | 4 | 0 |
| cost limit, beside the full suite and 30 burners | 20 | 0 |
| crawl, beside the full suite | 0 | 0 |
| crawl, beside the full suite and 30 burners | 5 | 0 |

The rule: before you loosen a limit, find out what the busy machine takes away. If it is time on a
core, measure CPU time. If it is a guarantee you never had, assert the one you have.

## Later: a wait that counted turns, not time (PR 10p)

The profile deadline's test fakes `setTimeout`, and waits for the real database work before the model
call. It waited 10,000 turns of the event loop. A loop count isn't a length of time: on a fast
database the turns lasted long enough, and on a slow one they ran out before the call (issue #88).

The new wait checks every 5 ms, with the real `setTimeout` kept from before the fake, for up to 30 s.
It also stops when the match ends without a call.

| The test file | Before | After |
|---|---|---|
| 150 ms added to every database query | 3 of 3 runs fail | 0 of 10 fail |

`vi.waitFor` looks like the ready-made answer, but under fake timers it moves the faked clock forward
on every check. The wait would use up the deadline under test.

Breaking the code on purpose found a second problem. With the deadline 1 ms early, the old test still
passed. It checked that the match was "still pending" 1 ms before the deadline, and it was, but only
because the match was still writing to the database after the abort. The test now checks the request's
abort signal, and fails when the deadline is 1 ms early or 1 ms late.

The rule: wait for the event, with a limit in real time. And when a test says "not yet", make sure
that nothing else can keep it true.

## Pitfalls

- "Passes alone, fails in the suite" points at shared, uncontrolled input (time, load, order), not
  at the code under test. Raise the failure rate (load, many builds, a 1 ms limit) before you change
  anything.
- A fake that only listens for `abort` misses a signal that aborted before the call. Check
  `signal.aborted` first, as `fetch` does.
- A plan's row counts include rows a filter dropped. Which rows those are can depend on physical
  order, which a rebuild changes.
- Not every flake gets caught in a lab. When it won't reproduce, make the next failure explain
  itself rather than loosening the assertion.

## Try it

Set the answer timeout in `match.test.ts`'s "the answer times out at the limit" to `answerMs: 1`.
Then swap `hangsUntilAborted` back for a fake that only adds an `abort` listener, and run
`pnpm vitest run src/lib/llm/match/match.test.ts -t "times out"`. Explain why it hangs.
