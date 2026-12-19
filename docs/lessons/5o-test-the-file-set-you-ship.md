> **Draft.** Not yet edited by Rúben. Remove this line when the edit pass is done.

# 5o. Test the file set you ship

> Code at tag [`lesson-5o`](../../../../tree/lesson-5o). Later fixes don't reach this tag; see `main`
> for the current code.

## The concept

PR 5l built `pnpm search:bench --live` to time the search on the machine that runs it. Its tests
passed, typecheck and lint passed, and a local run printed real numbers. The first run on the
machine died before printing a line:

```
Error [ERR_MODULE_NOT_FOUND]: Cannot find module '/app/src/lib/rag/test-support/corpus'
  imported from /app/scripts/search-bench.ts
```

Nothing in 5l's evidence was wrong, but all of it ran in a dev checkout. The service image is a
different file set: its build context (`deploy/self-hosted/Dockerfile.dockerignore`) keeps only a
few folders and drops every `*.test.ts`, `test-support/` and `test-fixtures/`, on purpose, so test
helpers that write fake data never reach the machine that holds the real data. It also installs
production dependencies only. A check that runs where every file exists can't see a missing file.

Two facts about ES modules make this worse than it looks:

1. **Static imports load before any code runs.** `scripts/search-bench.ts` imported the stand-in
   vector helpers at the top for its `--scratch` mode. `--live` never calls them, but Node resolves
   every static import before `main()` starts, so one missing module kills every mode.
2. **A dynamic `import()` loads only when its line runs.** Moving the import into the one function
   that needs it makes the dependency as conditional as the code path.

## What was built

- [`scripts/search-bench.ts`](../../../../blob/lesson-5o/scripts/search-bench.ts): the
  `test-support/corpus` import moved from the top into `scratchBench()` as `await import(...)`, and a
  `--help` that prints the usage with no database and no Voyage key, so "does it load?" is a
  one-line check anywhere.
- [`scripts/search-bench-image.test.ts`](../../../../blob/lesson-5o/scripts/search-bench-image.test.ts):
  walks the static imports from `scripts/search-bench.ts` (relative and `@/` paths, skipping
  `import type`, which tsx erases, and `import()`, which is lazy). Every local module must pass the
  dockerignore's rules, read from the file itself, and every package must be in `dependencies`,
  because the image runs `pnpm install --prod`. A dockerignore line the parser doesn't know fails
  the test, so the guard can't drift from the file it mirrors.

## What was measured

| Check | Before (main) | After | Command |
|---|---|---|---|
| Load in a copy filtered like the image (277 files, 3.2 MB) | `ERR_MODULE_NOT_FOUND …/test-support/corpus` | prints the usage, 0.6 s | `pnpm search:bench --live --help` |
| `--live` in that copy, no database reachable | same error | `live bench failed: ECONNREFUSED` (got past loading) | `DATABASE_URL=postgres://…@127.0.0.1:1/… pnpm search:bench --live` |
| `--scratch` in a dev checkout, no database reachable | reaches the database | still reaches it: `connect ECONNREFUSED`, so the lazy import resolved | `pnpm search:bench --scratch` |
| Guard test with the static import put back | — | fails: `src/lib/rag/test-support/corpus.ts (imported by scripts/search-bench.ts)` | `pnpm vitest run scripts/search-bench-image.test.ts` |

What lost: building the real image and running the script inside it. That is the most faithful
check, but Docker was off-limits for this PR, so the image's file set was rebuilt by copying with
the same exclusions. That copy still used the dev `node_modules`, so the "production packages only"
half is covered by the test, not by the run.

## Pitfalls

- **"Tests pass" is about the checkout the tests ran in.** Every file the image drops is present in
  CI and on a laptop. Evidence for something that runs in an image has to come from the image's
  file set, or from a test that models it.
- **Keep the exclusion; fix the import.** Making the dockerignore keep `test-support/` would have
  fixed the error in one line, and shipped a helper that writes fake embeddings next to the real
  database. That helper refuses the shared database by name, which is one guard; not shipping it is
  a second.
- **A guard that copies the rules drifts.** Hard-coding "no `test-support`" in the test would pass
  forever after someone adds `**/fixtures/**` to the dockerignore. Reading the dockerignore, and
  failing on lines the test doesn't understand, keeps one source of truth.
- **Type-only imports are free, but only if they're marked.** `import type { X }` disappears at
  build time; `import { X }` used only as a type may or may not, depending on compiler settings. The
  walker treats the second kind as a real import, which can only make it stricter.
- **A name is not a folder.** `src/lib/llm/match/test-support.ts` is a file, and the dockerignore's
  `**/test-support/**` matches folders, so that file is in the image. The guard uses the same rule.

## Try it

Put a static import of any test helper back at the top of `scripts/search-bench.ts`, for example
`import { loadFixtureCorpus } from "../src/lib/rag/test-support/corpus";`, and run

```sh
pnpm vitest run scripts/search-bench-image.test.ts
```

Read the failure: it names the module and its importer. Then point the walk at another entry the
image runs, such as `scripts/service.ts` or `scripts/crawl.ts`, and see whether it passes.
