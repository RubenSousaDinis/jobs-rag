> **Draft.** Not yet edited by Rúben. Remove this line when the edit pass is done.

# 5p. The host said "don't swap"; the container never heard

> Code at tag [`lesson-5p`](../../../../tree/lesson-5p). Later fixes don't reach this tag; see `main`
> for the current code.

## The concept

`vm.swappiness` tells the Linux kernel how willing it is to push anonymous and shared memory to swap
instead of dropping file cache. 1 means "almost never". For a database that keeps its hot pages in
shared memory (Postgres's `shared_buffers`), swapping is the worst case: a page the search needs in
20 ms now waits on a spinning disk.

The catch is where the setting lives. Containers run inside memory cgroups. On **cgroup v2** there is
no per-cgroup swappiness: every container follows the host's `vm.swappiness`. On **cgroup v1** each
memory cgroup has its own `memory.swappiness`, set when the cgroup is created, and the kernel uses
that one for pages charged to the container. Changing the host value later does not reach containers
that already exist (on the server, the db container read 60 after the host was set to 1). So on a cgroup v1 host
the knob that matters is per container: Compose's `mem_swappiness`.

## What was built

- [`deploy/self-hosted/compose.yaml`](../../../../blob/lesson-5p/deploy/self-hosted/compose.yaml):
  `mem_swappiness: 1` on `db` and `service`. Not on `crawler`, a nightly batch job whose pages can
  swap without hurting anyone.
- [`scripts/self-hosted-compose.test.ts`](../../../../blob/lesson-5p/scripts/self-hosted-compose.test.ts):
  reads the compose file and fails if either service loses the key. No YAML parser is a dependency,
  so it reads the file's own indentation (service names at two spaces, keys at four), and a test
  on a synthetic snippet shows it ignores comments, nested keys and other top-level sections.
- PR: see `docs/plan.md`, row 5p (bug #162).

## What was measured

| Moment | Metric | Value | Measured / estimated | Source |
|---|---|---|---|---|
| Incident, host swappiness 60 | Postgres shared memory resident | 1.32 GB of 2 GB `shared_buffers` | measured | #158 |
| Incident | Vector stage of a live search | 2–3.6 s (normal ~20 ms) | measured | #158 |
| After host `vm.swappiness=1` | Shared memory resident, ~20 min | 2.08 → 1.87 GB | measured | #162 |
| After host `vm.swappiness=1` | Swap in use, same window | 2,033 → 2,223 MB | measured | #162 |
| After host `vm.swappiness=1` | `memory.swappiness` inside the db container | 60 | measured | #162 |
| This PR, `docker compose config` | `mem_swappiness` on db and service | 1 | measured | PR evidence |
| This PR, after deploy | container `memory.swappiness`, shared memory held | not measured yet | — | CTO deploy |

The host fix lost: it was right for the host and invisible to the containers. The alternative of
turning swap off for the database (`memswap_limit` equal to the memory limit and enforced) also
lost: when Postgres runs out of room with no swap, the kernel's OOM killer ends a backend, and a
killed database is worse than a slow one.

## Pitfalls

- Reading the host value and trusting it. `sysctl vm.swappiness` said 1; the container's
  `/sys/fs/cgroup/memory/memory.swappiness` said 60. Check the value where the process lives.
- The new value only applies to a container created after the change: `docker compose up -d` with
  a changed config recreates it, but a plain restart does not.
- On cgroup v2 (most current distributions, Docker Desktop) Docker ignores `mem_swappiness`, so a
  local `docker compose up` proves nothing about the server. The real check is on the server.
- The compose file already sets `memswap_limit` equal to `mem_limit`, which on paper means "no swap
  for this container", yet the container swapped. A likely reason, not verified: the server kernel
  lacks swap accounting, so Docker cannot enforce that limit. That is why swappiness is the lever.

## Try it

On any Linux host with Docker, find which cgroup version you run and what a container sees:

```sh
stat -fc %T /sys/fs/cgroup     # cgroup2fs = v2, tmpfs = v1
docker run --rm --memory-swappiness 1 alpine \
  cat /sys/fs/cgroup/memory/memory.swappiness   # v1 only; on v2 the file does not exist
```

On v1 you will see 1 with the flag and 60 without it. On v2 the file is missing and Docker prints a
warning that the option was discarded: the host's `vm.swappiness` is the only knob.
