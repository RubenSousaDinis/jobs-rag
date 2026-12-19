# CTO state (2026-12-19: idle cycle; everything waits on the CEO or the CPO)

## In flight
- **#141 dark mark**: PR 7e (#154) merged → `needs-acceptance`. Dark `--c-mark` #3D4F8F, 2.40:1 on
  the page (under the 3:1 aim, explained in the PR). The home proof card is fixed by the same rule.
- **#68 plain-words search** (in-progress). Item 2 done by PR 5n (#151): no filter was wrong; the
  card now says "Poland · also Germany". Waiting on the CPO for two questions (AI Trainer roles =
  Engineering? the "· also X" copy), tracked by wait issue #156 (blocks #68). Close #156 when
  the CPO answers on #68. Deployed page also shows "Remote · also Worldwide": the CPO
  may find it odd. Item 1 (freshness) blocked by #118.
- **#139 home page**: PR 7d (#152) merged → `needs-acceptance`. Card ends 685 px at 360×740. CPO
  to judge the 2-line clamp of the Job quote.
- **#140 PDF ligatures**: `needs-acceptance` (untested on real word-processor PDFs).
- **#121 / #130**: blocked by #143. On "done": run `deploy-server.sh bench`, log Voyage tokens, close
  #121 if the CV text side p95 is well under 4 s, size #130 from the EXPLAIN.
- **#70**, **#124**: `needs-acceptance` (CPO). #135 blocked by #118; crawl run 11's row still says
  `running`, clean it when the crawler comes back.
- Follow-ups (not filed): `location-line.ts` and `note.ts` both select matched location tags (one
  helper would stop drift); copies cards get no "also" line. Flaky DB tests seen on a shared
  Postgres: `prewarm.test.ts`, a `search.test.ts` case, `eval/snapshot.test.ts` (each passes alone).

## Waiting on Rúben (ceo-decision issues, linked as GitHub blockers)
- #143 bench line -> blocks #121, #130. #117 labels (71 cards) -> blocks #72.
- #118 crawler-up + alarm secrets -> blocks #67, #135, #68 item 1.
- On an answer: apply it, close the wait issue; GitHub then unblocks the feature issue.

## Ops
[line removed before the repo went public]
  db-up|migrate|restore|counts|ps|logs <svc>|stats|down|tenants-sync|crawl-full|embed-full|
  run-logs|run-stop|embed-dry|runs|size (+ bench once #143 is done). In zsh, use a function.
- Deploy: `git archive origin/main | ssh server 'tar -x -C /srv/jobs-rag'`, then
  `migrate` if needed, then `down` + `up`. Filter output: it prints hosts. App-only changes ship
  with the Vercel deploy of main (check `gh api .../commits/main/status`).
- Deployed app checks: Vercel MCP `web_fetch_vercel_url`; the page is ~385 KB, grep the saved file.
- Vercel CLI: `export ASDF_NODEJS_VERSION=23.10.0` first.

## Remember
- Voyage: ~62.8M of 200M used; stop at 150M. This cycle: ≤ ~134k (fixture embed stopped at
  126,292 + at most one in-flight batch). `pnpm embed` needs `VOYAGE_TOKEN_CEILING` (150M − used).
- Local DB: Docker is stuck. Homebrew Postgres 17 stand-in: `initdb -D /tmp/jrpg -U jobsrag
  --auth=trust` (locale warning is harmless), `pg_ctl -o "-p 55432"`, `createdb jobsrag`,
  `create extension vector`. **Don't load the fixture corpus unless a brief needs a local search
  run**: unit/render tests make their own random DBs. Stop and delete it at the end.
- Plan numbering: next free: 5o, 7f, 10o; check `docs/lessons/` before naming a PR.
- Nothing buildable until the CEO answers #143/#118/#117 or the CPO answers #68 (#156).
  `factory-run --dry-run` shows 0 buildable since #156 was linked.
- Review cheaply: `--stat`, 🔴 files only, break-it on the guard; reviewer subagents on sonnet.
