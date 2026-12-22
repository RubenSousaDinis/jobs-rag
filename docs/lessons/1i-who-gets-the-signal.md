> **Draft.** Not yet edited by Rúben. Remove this line when the edit pass is done.

# 1i. Who gets the signal? A graceful stop that a wrapper cut short

> Code at tag [`lesson-1i`](../../../../tree/lesson-1i). Later fixes don't reach this tag; see `main`
> for the current code.

## The concept

`docker stop` sends SIGTERM to the first process in the container. After a grace period, 10 seconds by
default, it sends SIGKILL. A **graceful stop** uses that time: stop accepting, finish the requests in
flight, close the database connections, exit.

But the signal goes to the first process, which is not always your program. An init process, a
package manager or a language runner can sit in between. Each one has its own idea of how to pass a
signal on, and how long to wait. **Your graceful stop is only as patient as the least patient process
above it.**

## What was built

Our container started the service with the `tsx` command, which runs TypeScript. It starts the script
in a child process. On SIGTERM it waits 30 ms for the child to say it got the signal, sends SIGTERM to
the child, waits 30 ms more, and then sends SIGKILL. A child that is busy for that long never runs its
handler.

[Lesson 05v](05v-deterministic-time-in-tests.md) found this on the crawler, where it cost one log line.
On the search service it costs a visitor their answer.

- [`Dockerfile`](../../../../blob/lesson-1i/deploy/self-hosted/Dockerfile) and
  [`compose.yaml`](../../../../blob/lesson-1i/deploy/self-hosted/compose.yaml): the service and the
  crawler start with `node --import tsx`. That is the same loader, in one process.
- [`package.json`](../../../../blob/lesson-1i/package.json): `tsx` is now a production dependency. The
  image used to install it globally, and Node doesn't look in the global folder for `--import tsx`.
- [`stop.test.ts`](../../../../blob/lesson-1i/src/service/stop.test.ts): reads the start command from
  those two files, runs it, and stops it with a search in flight.
- [`block-loop.mjs`](../../../../blob/lesson-1i/src/service/test-support/block-loop.mjs): makes the
  service busy at a moment the test picks. It is preloaded through `NODE_OPTIONS`, so neither the
  product code nor the command changes.

## What was measured

Each run holds one search on a database lock, blocks the service's event loop, sends SIGTERM to the
start command, and then releases the lock. The Mac has 10 cores and was busy: load average 71 to 94
for the first two rows, 47 at the start of the third.

| Where | Blocked for | `tsx` command: searches answered | `node --import tsx`: searches answered |
|---|---|---|---|
| Processes on the Mac | 1 ms | 40 of 40 | 40 of 40 |
| Processes on the Mac | 100 ms | 1 of 40 | 40 of 40 |
| The real container, `docker stop` | 1 s | 0 of 10 | 10 of 10 |

All values are measured. The first row matters as much as the others: a service that isn't busy stops
well with either command. That is why nobody noticed. We blocked the loop on purpose, so these are
rates *given* a busy service. We did not measure how often the live one is that busy.

The image is the same size (605 MB), because it holds the same packages in another folder.

**What lost:** keeping the global install and linking it into `node_modules`. It leaves `package.json`
alone, but the packages `tsx` itself needs would still be installed outside the lockfile. If the
service can't start without a package, it is a production dependency.

## Pitfalls

- "It forwards signals" is half an answer. Ask what it does when the child is slow.
- A test that stops an idle service passes with the wrapper. The failure needs a request in flight
  *and* a busy process.
- Make the test's block long, not short. We measured with 100 ms, but the committed test blocks for
  1 s. A wrapper then loses even when the machine is slow, and the right command has nothing to race.
- A test with its own copy of the start command keeps passing when the Dockerfile changes.
- Three time limits stack up here: 4 s for a search, 10 s for Docker, 15 s for the service's own hard
  exit. With the database lock never released, the caller got a 503 and the container stopped in 4.1
  to 8.1 s. That is inside Docker's 10 s, but the service's 15 s limit can never be reached there.

## Try it

Put the wrapper back and watch the test fail:

```sh
sed -i.bak 's/"node", "--import", "tsx"/"tsx"/' deploy/self-hosted/Dockerfile
DATABASE_URL=postgres://… pnpm vitest run src/service/stop.test.ts
mv deploy/self-hosted/Dockerfile.bak deploy/self-hosted/Dockerfile
```

The status is `null`: the connection was cut. Now change the test's block from 1,000 to 1 and run it
again with the wrapper. It passes. Explain why that version of the test would be worse than none.
