> **Draft.** Not yet edited by Rúben. Remove this line when the edit pass is done.

# 5u. A watchdog that only starts things

> Code at tag [`lesson-5u`](../../../../tree/lesson-5u). Later fixes don't reach this tag; see `main`
> for the current code.

## The concept

A restart policy is a promise made by one process about other processes. `restart: unless-stopped`
asks the Docker daemon to restart our containers. When the daemon itself restarts, the promise
depends on the daemon starting cleanly and on its memory of which containers were running. On our
server it didn't keep that promise: twice on one day the daemon restarted, and the database, the
search service and the crawler stayed down for 19 h and then 12 h, until a person typed `up` (#204).
We never proved why.

You don't have to know why to stop it from hurting. A **watchdog** is a small program that runs on a
timer from outside the thing it watches, checks the state you want, and, if the state is wrong,
nudges it back. It has to be **idempotent**: running it twice does the same as running it once,
and running it when all is well does nothing. That is what makes a 5-minute timer safe. The other
half of the idea is **least power**: the watchdog may only start containers. It cannot build,
pull, migrate, stop or delete, so a bug in it can't cost data.

## What was built

- [`deploy/self-hosted/ensure-up.sh`](../../../../blob/lesson-5u/deploy/self-hosted/ensure-up.sh):
  the watchdog. Exits 0 and changes nothing when the daemon isn't ready (`docker info` fails or
  hangs past a timeout), when a hold file exists (maintenance), or when another run still holds the
  lock. Asks `docker compose ps --status running --services` what is running in *this* project,
  and runs `up -d --no-build --no-recreate` only for what isn't. One log line per action.
- [`scripts/ensure-up.test.ts`](../../../../blob/lesson-5u/scripts/ensure-up.test.ts): runs the
  real script with a fake `docker` first on `PATH` that records every call.
- [`deploy/self-hosted/README.md`](../../../../blob/lesson-5u/deploy/self-hosted/README.md),
  "Watchdog: ensure-up": install, hold file, reading the log.
- PR: #211 (issue #210).

## What was measured

| Variant | Metric | Value | Measured / estimated | Command |
|---|---|---|---|---|
| Chosen: start only what is down | docker calls when all is running | 2 (`info`, `ps`), no log line | measured, fake docker | `pnpm vitest run scripts/ensure-up.test.ts` |
| Chosen | docker calls with `service` down | 4: `info`, `ps`, `up` core, `up` crawler | measured, fake docker | same |
| Chosen | wall time of one acting run, against the fake docker (not a real daemon) | 0.24 s | measured, fake docker | `time bash deploy/self-hosted/ensure-up.sh <repo>` with the fake `docker` first on `PATH` |
| Lost: plain `up -d` every 5 min | recreates a running container whose config drifted | yes, by compose's design | judgment | — |
| Lost: match `docker ps` names | right answer when two projects exist | no | judgment | — |

We never measured the real outage the watchdog fixes: there is no root shell on the server from
here, and Docker isn't running on the development Mac. The CTO installs it and proves it by stopping
the service once. The worst case for downtime is 5 minutes to the next run, plus the time `up` takes.

The plain-`up` variant lost because `up` without `--no-recreate` replaces a container whose
definition changed since it was created. A watchdog that can quietly recreate the database is a
watchdog with more power than its job needs. Name matching lost because `docker ps` sees every
container on the host: a stray container called `db` would mean "all fine".

## Later: a watchdog that hid its reason (PR 5af)

On the server, every scheduled run logged "daemon not ready" while Docker was running (issue #96).
The script could not say why, because it sent the error from `docker info` to `/dev/null` and printed
one message for every failure.

We have a likely cause, not a proven one. A scheduler often starts programs with a shorter `PATH`
than a shell does. If that `PATH` lacks the folder `docker` is in, the command is never found, and the
old script reported that as a daemon problem. We reproduced this with a bare `PATH` on a development
Mac. The new version is not on the server yet, so its log hasn't confirmed it there.

The fix splits one message into four:

| What happened | Before | After | "After" measured with |
|---|---|---|---|
| `docker info` failed | daemon not ready, exit 0 | the same, with its exit code and reason | real client 28.0.1, no daemon |
| `docker info` hung | daemon not ready, exit 0 | the same, "timed out after 20s" | fake docker, 2 s limit |
| `docker` isn't on `PATH` | daemon not ready, exit 0 | tries `/usr/local/bin/docker`; if absent, an error with the `PATH`, exit 1 | bare `PATH`, fake docker |
| `docker` can't be started | daemon not ready, exit 0 | an error with its name, exit 1 | a path with no file |

Of the "before" column, we ran only the `PATH` row. The others are read from the old code, which had one
message for all of them.

Telling a timeout from a failure needs more than the exit code. GNU `timeout` exits 124, an older
busybox one 143, and any program may exit with those numbers itself. The script says "timed out" only
if a `timeout` command exists and the limit has passed. It counts whole seconds, so it can be
wrong in the last second before the limit.

Our first version of this fix still hid the reason. It logged the last line of stderr, and the fake
`docker` printed one tidy error there. The real client prints two lines:

```text
ERROR: Cannot connect to the Docker daemon at unix:///nonexistent.sock. Is the docker daemon running?
errors pretty printing info
```

So the log said "errors pretty printing info" (measured, client 28.0.1). Client 20.10 prints the
`ERROR:` line to stdout instead (read in its source, not run). The script now looks for that line in
both streams, and the fake prints the real shapes. You can see the real one without a daemon:
`DOCKER_HOST=unix:///nonexistent.sock docker info`.

The old tests passed all along, because each put a fake `docker` first on `PATH`. They never tried
the scheduler's situation. The new ones build a `PATH` without `docker`.

The rule: "I couldn't check" and "I checked, and it's down" are different results, so log them
differently. Copy a fake's output from the real program. And test a scheduled job by letting the
scheduler run it.

## Pitfalls

- **The daemon can hang instead of failing.** `docker info` is wrapped in `timeout`, or each run
  would wait forever and the next one would start on top of it.
- **Runs pile up.** A hung `up` plus a 5-minute timer is a fork bomb in slow motion. The script takes
  a lock (`flock` on its own file, opened read-only, or an `mkdir` lock with a stale cutoff where
  `flock` doesn't exist) and skips while it's held. A killed run's `mkdir` lock is cleared after
  60 minutes.
- **Root in a user's folder.** The log sits in a directory a normal user can write. A root process
  that appends to `ensure-up.log` would follow a symlink planted there and append to
  `/etc/whatever`. The script refuses a log that is a symlink, and trims through `mktemp` + `mv`,
  which replaces the name rather than writing through it. For the same reason the README installs a
  root-owned copy of the script instead of running the one in the repo.
- **The wrong project is worse than no watchdog.** If the scheduled task doesn't set the same
  `COMPOSE_FILE` and `COMPOSE_PROJECT_NAME` as the deploy, `up` creates a second stack, with a new,
  empty database volume. The README says so in bold.
- **macOS ships bash 3.2 and no `flock`.** The tests run there too, so the script avoids newer bash
  features, and the lock has an `mkdir` fallback, tested on the Mac; Linux CI tests `flock`.

## Try it

Run the watchdog against a fake `docker` and watch it act once, then stay quiet (10 minutes).

```sh
D=$(mktemp -d); mkdir -p $D/bin $D/repo/deploy/self-hosted
printf '#!/bin/sh\necho "docker $*" >&2\n[ "$1" = info ] && exit 0\nfor a; do [ "$a" = ps ] && { for s in $RUNNING; do echo $s; done; exit 0; }; done\n' > $D/bin/docker
chmod +x $D/bin/docker
RUNNING="db crawler" PATH=$D/bin:$PATH bash deploy/self-hosted/ensure-up.sh $D/repo; cat $D/ensure-up.log
RUNNING="db service crawler" PATH=$D/bin:$PATH bash deploy/self-hosted/ensure-up.sh $D/repo; cat $D/ensure-up.log
```

The first run prints two `up` calls and writes one log line; the second prints only `info` and
`ps`, and the log is unchanged. Now `touch $D/repo/.hold-ensure-up` and run it again: no calls at
all. That is idempotence and least power, in three runs.
