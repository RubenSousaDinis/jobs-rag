> **Draft.** Not yet edited by Rúben. Remove this line when the edit pass is done.

# 13d. Links that prove themselves

> Code at tag [`lesson-13d`](../../../../tree/lesson-13d). Later fixes don't reach this tag; see `main`
> for the current code.

## The concept

A lesson quotes code, and code changes. If the lesson links to `main`, the link soon shows something
else. So these lessons link to a **git tag**, a fixed name for one commit. The link then always shows
the code the lesson describes.

That only works if the tag exists. A tag can only be made after the merge, because the merge creates
the commit it names. So for a few minutes every new lesson has broken links, and that is normal. A
check has to allow those minutes without allowing a link that stays broken.

The idea that solves it: **allow what is new, not what is missing**. A pull request may use a tag that
`main` has never mentioned. Once `main` mentions it, the tag must exist.

## What was built

- [`lesson-links.ts`](../../../../blob/lesson-13d/scripts/lesson-links.ts): finds the links in a
  text. It resolves each one as GitHub does, so a missing `../` is caught too.
- [`lesson-git.ts`](../../../../blob/lesson-13d/scripts/lesson-git.ts): asks the remote for its tags,
  fetches the commits it lacks, and lists the files in each.
- [`lesson-tags.ts`](../../../../blob/lesson-13d/scripts/lesson-tags.ts): the check and the tag
  command.
- [`tags.json`](../../../../blob/lesson-13d/docs/lessons/tags.json): the commit agreed for each of
  the 40 older tags, with the reason.
- PR: 13d (issue #37).

What the check does when a tag is missing depends on where it runs:

| Where | Tag is new in this change | `main` already links to it |
|---|---|---|
| Pull request | allowed; paths checked in the branch | **fails** |
| `main`, after a merge | reported | reported |
| `--strict`, before the launch | **fails** | **fails** |

So `main` never turns red while someone is typing the tag command. If they forget, the next pull
request can't merge.

To place an old tag, the command lists the merges that changed the lesson and keeps those where every
linked file exists. If one is left, that is the commit. If several are left, it prints them and
stops, and a person chooses.

## What was measured

Everything was run on 2026-12-22, before any tag existed. The letter says which command gave it.

| Variant | Metric | Value | Measured / estimated | Command |
|---|---|---|---|---|
| Before | Lesson tags on GitHub, for the 41 that lessons linked to | 0 | Measured | A |
| Chosen: a person decides when several merges fit | Broken links, of 199 to 41 tags | 0 | Measured | B |
| | Older tags with one possible merge / several | 31 / 9 | Measured | C |
| | Time of the check in CI | @SECS@ s | Measured | the step's time in the PR's CI run |
| Lost: always take the first merge | Broken links | 8 | Measured | D |
| Lost: always take the last merge | Broken links | 0 | Measured | D |
| | Tags on a different commit from the chosen one, of 40 | 7 | Measured | D |
| Lost: link to `main`, with no tags | Linked files that already differ on `main`, of 144 | 67 | Measured | E |
| Lost: allow a missing tag for an hour | | not run | | |

- **A:** `git ls-remote --tags origin 'lesson-*'`
- **B:** `pnpm lessons:check`; after the push of the tags to a local copy, `pnpm lessons:check --strict`
- **C:** remove `docs/lessons/tags.json`, commit, run `pnpm lessons:tags`
- **D:** put each lesson's first or last merge in `tags.json`, commit, run `pnpm lessons:check`
- **E:** a throwaway script, not committed: it compared each linked file at its tag with `main`

**Why they lost.** The first merge breaks lessons that took more than one pull request, such as 01 and
10. The last merge has no broken link, so the check can't object, but lesson 09 would then show the
project two features later than the one it teaches. Links to `main` never break and slowly become
wrong. A time limit would make the same commit pass now and fail later with no change to it.

## Pitfalls

- **Don't trust local tags.** This repo's history was rewritten once. Old clones still hold three
  lesson tags that point at commits `main` doesn't have. The check reads tags from the remote, and
  the command pushes by commit, so no local tag is involved.
- **"New" needs a second condition.** A typo such as 50 for 05 is also a tag `main`
  has never seen. So a new tag must belong to a lesson file with that number, and that lesson must
  link to it.
- **A link the check can't read must fail.** The first version skipped links such as `raw/` or
  `blob/Lesson-02`. A skipped link looks the same as a good one, so now it is reported.
- **CI has almost no git history.** It downloads one commit, so the script fetches the rest of
  `main`. We first fetched only the list of commits, without files, to save time. It passed the tests
  and crashed git on the CI machine. The full history was about 1 MB more: measure before saving.
- **A path that exists can still be the wrong code.** The check knows the file is there. It doesn't
  know the text still describes it. That is why a person chose when several merges fit.

## Try it

See the forgotten tag for yourself. You need a full clone. Nothing is pushed to GitHub: the copy plays
its part, with its lesson tags removed.

```sh
git checkout lesson-13d && pnpm install
git clone --bare . /tmp/copy.git
git -C /tmp/copy.git tag -l 'lesson-*' | xargs git -C /tmp/copy.git tag -d
git push -f /tmp/copy.git HEAD:refs/heads/main
pnpm lessons:check --remote /tmp/copy.git --after-merge   # main, just after a merge
pnpm lessons:check --remote /tmp/copy.git                 # the next pull request
pnpm lessons:tags --remote /tmp/copy.git --push
pnpm lessons:check --remote /tmp/copy.git --strict
```

The first check passes and the second fails on the same files. What is the only difference between
the two, and who would notice if the second one didn't exist?
