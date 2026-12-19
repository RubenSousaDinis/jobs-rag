> **Draft.** Not yet edited by Rúben. Remove this line when the edit pass is done.

# 11e. A health check that searches: synthetic probes

> A short companion to lesson 12 (PR 11b's alarm). Untagged; the code is on `main` after PR 11e.

## The concept

A health check answers the question you asked it, not the one you care about. Ours asked "does
Postgres answer `select ... from crawl_runs`?" and Postgres always did. Twice live search still
crawled for hours: on 12-17 because the corpus had outgrown what the queries were tuned for, and on
12-19 because the server swapped Postgres' cache out, so every search read its indexes from disk. A
one-row select reads one page; a search reads the HNSW graph and the full-text index. Both times
the CEO found out by searching.

The fix is a **synthetic probe**: the check does a small piece of the real work, and is judged on
the real metric (time). Here the service runs the same vector query and text query that `search()`
runs, with a stored chunk vector as the query, so it costs no Voyage call and no LLM call. An alarm
asks for it every 2 hours and e-mails only when two asks 35 s apart are both bad.

## What was built

- [`src/service/search-probe.ts`](../../src/service/search-probe.ts): one retrieval through
  `search()`'s own `termsAndCorpus`, `textSide` and `vectorSide` (no copied SQL), timed per side.
- [`src/service/server.ts`](../../src/service/server.ts): `GET /v1/health?probe=search` behind the
  health secret, through the existing `cachedReply`: at most one probe per 30 s, one at a time, cut
  at 5 s (`timeout`), never in a search slot. Without the secret it is plain health.
- [`scripts/alarm/judge.mjs`](../../scripts/alarm/judge.mjs) (`judgeSearchProbe`),
  [`alarm.mjs`](../../scripts/alarm/alarm.mjs) (`runSearchAlarm`),
  [`search-alarm.mjs`](../../scripts/alarm/search-alarm.mjs) and
  [`.github/workflows/search-alarm.yml`](../../.github/workflows/search-alarm.yml): the alarm,
  reusing crawl-alarm's two secrets. `max_ms=0` forces a failure to prove the e-mail.
- PR: 11e (#159)

## What was measured

Local only: a throwaway database on the stand-in Postgres, 3 synthetic jobs, 9 chunks with stand-in
vectors. $0, no Voyage tokens, no requests outside 127.0.0.1.

| Variant | Metric | Value | Measured / estimated | Command |
|---|---|---|---|---|
| Chosen: probe, fresh | `ms` / `vectorMs` / `textMs` / `rows` | 15 / 11 / 15 / 12 | measured | `curl -H "Authorization: Bearer …" localhost:18911/v1/health?probe=search` |
| Chosen: probe, inside the 30 s window | `ageMs`, new queries | 2,063, none | measured | the same, 2 s later |
| Old health (no probe) | what it proves | the database answers one select | measured | `curl … /v1/health` |
| Alarm, healthy service | exit, wall time | 0, 0.07 s | measured | `node scripts/alarm/search-alarm.mjs` |
| Alarm, forced (`MAX_MS=0`) | exit, wall time | 1, 35.2 s (two asks) | measured | `MAX_MS=0 node scripts/alarm/search-alarm.mjs` |
| Lost: one ask, fail at once | e-mails per transient stall | one per stall | reasoned | — |
| Lost: a real query through Voyage | cost per probe | 1 embedding call, and a dependency on Voyage being up | reasoned | — |
| GitHub Actions | minutes a month | ~360 (720 if every run were bad) of 2,000 | estimated: 12 runs a day × 30, 1 min billed each | — |

The server numbers, the ones that matter, are not here: the CTO measures them after merge. 9 chunks
fit in a few pages of cache, so 15 ms says the code path works, not how fast the real corpus is.

## Pitfalls

- **A probe that is too cheap proves nothing.** A one-word query whose word is in more than 10% of
  chunks is dropped by the text side (`MAX_DF`), which then runs no SQL at all and reports 0 ms.
  The probe uses four words and falls back to the dropped ones when none is kept.
- **A probe anyone can trigger is a lever.** It runs real index scans. So it sits behind the health
  secret, is single-flight, and runs at most twice a minute however hard it is asked.
- **The retry has to miss the cache.** The service caches the probe for 30 s. A second ask after
  30 s would read the first result back and "confirm" it. The alarm waits 35 s.
- **A time limit is not a cancel.** At 5 s the caller gets `timeout`, but the statements run on
  until Postgres' 4 s `statement_timeout` ends each one; single-flight keeps a second probe from
  piling on in the meantime.

## Try it

On a throwaway database with the synthetic corpus, start the service, then make search slow on
purpose and watch the probe see it while plain health does not:

```sh
psql "$DATABASE_URL" -c "drop index chunks_tsv_idx"     # throwaway database only
curl -H "Authorization: Bearer $SERVICE_HEALTH_SECRET" "http://127.0.0.1:8080/v1/health?probe=search"
curl "http://127.0.0.1:8080/v1/health"
```

With 9 chunks the difference is small; load more synthetic chunks until `textMs` moves. Then ask
of your own health checks: which real work do they skip?
