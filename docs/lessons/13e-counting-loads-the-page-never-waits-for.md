> **Draft.** Not yet edited by Rúben. Remove this line when the edit pass is done.

# 13e. Counting loads the page never waits for

> Code at tag [`lesson-13e`](../../../../tree/lesson-13e). Later fixes don't reach this tag; see `main`
> for the current code.

## The concept

After a launch you want to know which link brought people. The usual answer is an analytics script in
the page. This site promises no third-party script and no cookie, so the server counts instead: one
number per day, per page and per site or app the visitor came from. Nothing else about the load is kept.

A counter like that is the least important thing in the request. If it breaks, nobody should notice
except the person reading the numbers. So the design question isn't how to count. It is how to make
sure the page never waits for the count, and never fails with it.

The idea is to separate the answer from the work. The server sends the page, and the write is handed to
**`waitUntil`**, which keeps the process alive until the write ends without holding the answer back.

## What was built

- [`src/proxy.ts`](../../../../blob/lesson-13e/src/proxy.ts): Next runs this before each of the six
  pages. It can't live in the pages: three of them are built ahead and served without running page code.
- [`src/lib/page-loads/countable.ts`](../../../../blob/lesson-13e/src/lib/page-loads/countable.ts): the
  rules. Headers in, a path and a referrer out, or nothing.
- [`src/lib/page-loads/store.ts`](../../../../blob/lesson-13e/src/lib/page-loads/store.ts): the one
  statement that adds a load, and the cap on hosts.
- [`src/lib/page-loads/counter.ts`](../../../../blob/lesson-13e/src/lib/page-loads/counter.ts): the
  connection, its time limits, and the one log line an hour when counting fails.
- [`scripts/visits.ts`](../../../../blob/lesson-13e/scripts/visits.ts): `pnpm visits --days 7` prints
  the counts and why they are approximate.
- [`src/test/built/page-loads.built.ts`](../../../../blob/lesson-13e/src/test/built/page-loads.built.ts):
  the built app with a working database and with three broken ones.
- PR: 13e

The counter is off unless `PAGE_LOADS=on`, so merging the code changes nothing until someone decides to.

The visitor's browser writes the `Referer` header, so anyone can put anything in it. The code keeps the
name of the site or Android app only, sends anything else to `(unreadable)`, and keeps about 200 outside
names a day. Later ones become `(other)`. The cap is read without a lock, so loads arriving together can
pass it: by at most the number of connections writing at once, less one.

## What was measured

Ten loads of the home page in each state, in turn with ten that aren't counted because they say they are
Googlebot. Same server, same database, on a laptop. The last two rows differ only in the code:

| State of the database | Counted: median (slowest) | Not counted: median (slowest) | Measured / estimated | Command |
|---|---|---|---|---|
| Working | 6.1 ms (9.0) | 4.8 ms (8.8) | measured | `pnpm build && pnpm test:built` |
| Table missing | 8.7 ms (16.6) | 6.6 ms (13.9) | measured | same |
| Unreachable | 6.6 ms (15.4) | 6.3 ms (13.0) | measured | same |
| Takes the connection, never answers | 8.0 ms (17.7) | 6.2 ms (14.0) | measured | same |
| The same. Lost: the page waits for the count | 8.2 ms (3,037) | 7.9 ms (13.2) | measured | "Try it", below |

`/match` is the exception in the fourth state. It reads that database itself, and its slowest load took
about 330 ms, counted or not. The counter doesn't cause that, and it can't fix it.

An analytics product lost before any measurement, because it adds a script to the page. Counting inside
the pages lost too, because the pages built ahead would never count.

## Pitfalls

- **The median hid the bug.** The first version of the speed test compared medians. I broke the code on
  purpose, so that the page waited for the counter, and the test passed. One load took 3 seconds. The
  other nine were quick, because the database client fails fast for a while after a failed connection.
  The test now compares the slowest
  load. It catches a page that stalls, not one that got a little slower.
- **Next hides its own headers.** When you follow a link inside a Next app, the browser fetches data, not
  a page, and marks it with an `rsc` header. Next removes that header before the proxy sees the request.
  The rule reads the browser's `Sec-Fetch-Dest` header instead: `document` is a page being opened.
- **Know what isn't counted.** In a real Chrome, a search typed on the home page and a click on the logo
  added no row: they stay in the open document. So the `/search` count is far from the number of searches.
  The header's and footer's links do count, because this site makes them plain links.
- **A host name can look like your marker.** `(none)` is a legal host in a URL: `http://(none)/` parses.
  The code checks host names against its own pattern, so nobody can write a marker by hand.
- **Server-side time limits need a server that answers.** Postgres can cancel a slow statement, but not
  when the connection has gone silent. Without a limit on the client, the test for that case was still
  waiting when its 60 seconds ran out.
- **"The last migration" moves.** An older test undid the newest migration to run it again. Adding a
  migration broke it. It now undoes that one and every later one, so the next migration
  still has to add its undo there.
- None of this ran on Vercel. There, what the proxy does to the caching of the built-ahead pages is still
  to be checked.

## Try it

Make the page wait, and see which number tells you. In `src/proxy.ts`, replace the function with:

```ts
export function proxy(request: NextRequest, event: NextFetchEvent): Promise<void> {
  void event;
  return countPageLoad(request);
}
```

```sh
export DATABASE_URL=postgres://jobsrag:jobsrag@localhost:55432/jobsrag
pnpm build && pnpm test:built
```

The "database silent" test fails at the home page. In the line it printed, compare the two medians, then
the two slowest loads. Now make the test compare medians instead: in `page-loads.built.ts`, change
`Math.max(...counted) - Math.max(...control)` to `median(counted) - median(control)` and run the second
line again. What does it say about the broken code?

```sh
git checkout src/proxy.ts src/test/built/page-loads.built.ts
```
