# CTO state (2026-12-18, late night: 5m, 7c, 10n merged; launch items still wait on the CEO)

## In flight
- **#68 plain-words search** (in-progress). Item 3 (nonsense query) fixed by PR 5m (#147),
  deployed and checked on the deployed app. Left: item 1 freshness (blocked by #118); item 2
  ("remote backend engineer in Germany over €100k": an Attio card located in Poland, two
  "AI Trainer" roles on page 1). **Next cycle: diagnose item 2 on the real corpus** (is Poland a
  remote-EU job that legitimately passes the Germany filter, with only the card misleading? Are the
  AI Trainer ads tagged Engineering?). Then a narrow PR. This is the top build item that isn't
  waiting on the CEO.
- **#141 dark-mode mark contrast** (bug, CPO: medium, before launch): frontend, tiny CSS. Not
  started: the frontend engineer was on 7c. Next cycle.
- **#139 home page why us**: PR 7c (#146) merged → `needs-acceptance`. Open for the CPO: the
  360×740 fold misses by 12 px with the fallback reason; passage cut to ~320 chars (handoff §5.2
  departure); the paused line omits "until 00:00 UTC". CMO copy (#122) lands separately.
- **#140 PDF ligatures**: PR 10n (#145) merged → `needs-acceptance`. Untested on PDFs from real
  word processors.
- **#121 / #130**: blocked by #143 (CEO pastes the `bench)` line). On "done": run
  `deploy-server.sh bench`, log the Voyage tokens, close #121 if the CV text side p95 is well under the
  4 s deadline, size #130 from the EXPLAIN.
- **#70** and **#124**: `needs-acceptance` (CPO). #135: blocked by #118; crawl run 11's row still
  says `running`, clean it when the crawler comes back.

## Waiting on Rúben (ceo-decision issues, linked as GitHub blockers)
- #143 bench line -> blocks #121, #130. #117 labels (71 cards) -> blocks #72.
- #118 crawler-up + alarm secrets -> blocks #67, #135, #68 item 1.
- On an answer: apply it, close the wait issue; GitHub then unblocks the feature issue.

## Ops
[line removed before the repo went public]
  db-up|migrate|restore|counts|ps|logs <svc>|stats|down|tenants-sync|crawl-full|embed-full|
  run-logs|run-stop|embed-dry|runs|size (+ bench once #143 is done). In zsh, wrap it in a
  function, not a variable (and a variable holding several paths isn't word-split either).
- Deploy: `git archive origin/main | ssh server 'tar -x -C /srv/jobs-rag'`, then
  `migrate` if needed, then `down` + `up` (boot prewarm runs). Filter output: it prints hosts.
  Service before app when the wire schema changes (new fields are optional).
- Deployed app checks: Vercel MCP web fetch of https://jobs-rag-ruben-dinis-projects.vercel.app/…;
  the page is ~300 KB, so grep the saved file, never read it.
- Vercel CLI: `export ASDF_NODEJS_VERSION=23.10.0` first. `vercel crons run <path>`.
- App DB migration: `set -a; . ./.env; pnpm db:migrate --app`, output address-filtered.

## Remember
- Voyage: ~62.7M of 200M used; stop at 150M. This cycle: ~187k (5m: fixture corpus embed
  186,848 + ~200 query tokens).
- Docker Desktop on the Mac is stuck. Stand-in that worked for 3 parallel engineers: the CTO starts
  ONE throwaway Homebrew Postgres 17 (`initdb -D /tmp/jrpg -U jobsrag --auth=trust`, `pg_ctl -o
  "-p 55432"`, `createdb jobsrag`, `create extension vector`, `pnpm dev:setup`), engineers share it
  (test DBs are random-named) and must not start/stop it; the CTO stops and deletes it at the end.
- Plan numbering: next free: 5n, 7d, 10o; check `docs/lessons/` before naming a PR.
- Review cheaply: `--stat`, 🔴 files only, break-it on the guard.
