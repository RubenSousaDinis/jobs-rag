> **Draft.** Not yet edited by Rúben. Remove this line when the edit pass is done.

# 5ab. A red run with every test green

> Code at tag [`lesson-5ab`](../../../../tree/lesson-5ab). Later fixes don't reach this tag; see `main`
> for the current code.

## The concept

A test runner is a program with several processes. Workers run the test files and report to a main
process, and the main process answers. If a worker can't read an answer in time, the runner reports
an error of its own, and the run fails even though every test passed.

Node reads messages in its **event loop**, and only when no other JavaScript is running. A test that
calls `spawnSync` stops the loop until the command ends. The surprise is what happens between two such
tests: nothing. The runner awaits promises there, and promises run before the loop moves on. So a
file of synchronous tests is one long block, however short each test is.

## What was built

- [`yield-between-tests.ts`](../../../../blob/lesson-5ab/src/test/yield-between-tests.ts): a setup
  file. After each test it waits for one `setImmediate`, so the loop turns and the worker reads its mail.
- [`yield-between-tests.test.ts`](../../../../blob/lesson-5ab/src/test/yield-between-tests.test.ts):
  two synchronous tests that fail without the setup file.
- [`vitest.config.ts`](../../../../blob/lesson-5ab/vitest.config.ts): idle Postgres connections close
  after 1 s, at most six workers, and 60 s before a test counts as hung.
- [`search-embed-deadline.test.ts`](../../../../blob/lesson-5ab/src/lib/rag/search-embed-deadline.test.ts):
  checks a deadline by order, not by the clock.
- Three tests used a very short model timeout, or a 1 s wait, where the timeout was not their subject.
- PR: [#63](https://github.com/RubenSousaDinis/jobs-rag/pull/63) (issue #61).

## What was measured

All measured on a 10-core Mac that other programs were also using. A small script, loaded into each
process, logged every time the event loop stopped for over 1 s.

**The first cause.** `scripts/lesson-tags.test.ts` has 41 tests that run `git` synchronously. In a run
on its own that failed, its worker's loop stopped once, for 63.2 s, the whole file. The worker used
1.9 s of CPU in that time: it was waiting for `git`, not working. Vitest gives each answer 60 s. The main
process never stopped for over 1 s.

The same error appears on demand with 22 tests that each run `sleep 3`: red before the setup file,
green after it.

**The second and third causes** showed up only once the first was gone. Real tests failed when two
suites ran side by side:

- Postgres allows 100 connections. One suite peaked at 62 and 77, and most were idle. The second suite
  got "too many clients already". Closing idle connections brought the peak to 38 and 48.
- With nine workers per suite, the suites slowed each other past real limits, such as the search
  service's 1 s for its corpus counts.

Each row is 10 runs, as five pairs of suites side by side. Old and new pairs took turns. "Old" is the
old config with the current test files.

| Config | Exit 0 | Runner timeouts | Longest block in a run | Refused connections |
|---|---|---|---|---|
| Old | 0 of 10 | 10 | 72 to 95 s | 262 |
| New | 10 of 10 | 0 | 5 to 11 s | 0 |

What lost:

| Tried | Result |
|---|---|
| Only the setup file, two suites side by side | no runner timeouts, but real tests still failed |
| Setup file and idle connections, 9 workers | 8 of 10 pass |
| The same with longer hang limits, 9 workers | 3 of 4 pass, then stopped |
| Five workers | 23% slower alone (75 s to 92 s, 3 runs each) |
| Fewer workers instead of the setup file | the block was still 27 s: shorter, not gone |

Six workers cost about 10% alone: a median of 85 s against 75 s, a mean of 91 s against 84 s, in six
pairs of runs that took turns. The noise was as big as the cost: single runs took 69 to 111 s with the
old config and 73 to 114 s with the new.

**The deadline test.** The search gives its embedding step 2 s, and the test allowed 2.2 s on the clock.
With 60 CPU burners, 2 of 40 searches passed 2.2 s. In both, a plain 2 s timer in the same process was
at least as late. The code was fine; every timer was late. Now the test starts a 2.2 s timer right after
the search and asks which came first. A late process delays both and swaps neither: the order held
40 times out of 40. With the deadline removed, or made 500 ms longer, the test fails.

## Pitfalls

- The first probe looked only for processes with "vitest" in their command. The workers run from
  another package, `tinypool`, so it logged nothing. An empty log proves nothing until you have seen
  the probe catch something.
- The first cause was not the only one. The runner's error was gone, but the exit code, which is what
  we promised, was still red.
- It is not finished. A test in `search-order.test.ts` failed twice in the old config's 10 runs and once
  in another run with the new one. We don't know why yet.
- An early trial of five workers looked useless, because refused connections were still failing tests. Change
  one thing at a time, and retry what lost once a bigger cause is gone.
- Vitest has an option to ignore unhandled errors. It would have hidden this one, and every real one.
  A failing test, an unhandled rejection and an uncaught error still fail the run; we checked each.
- We ran the old and new deadline checks 15 times each under load. Both passed every time, so that
  comparison showed nothing. The evidence is the timer measurement.

## Try it

Remove the `setupFiles` line from `vitest.config.ts` and run:

```sh
pnpm vitest run src/test/yield-between-tests.test.ts
```

The second test fails. Now add `await new Promise((r) => setTimeout(r, 0))` to the end of the first test
(and make it `async`). It passes again. Then try `await Promise.resolve()` instead, and explain the
difference.
