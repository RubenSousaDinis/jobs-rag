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
  fetches only the commits it lacks, and lists the files in each.
- [`lesson-tags.ts`](../../../../blob/lesson-13d/scripts/lesson-tags.ts): the check and the tag
  command.
- [`tags.json`](../../../../blob/lesson-13d/docs/lessons/tags.json): the commit agreed for each of
  the 41 older tags, with the reason.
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

Every number is measured, on 2026-12-22.

| What | Value | Command |
|---|---|---|
| Lesson tags on GitHub before | 0 of the 41 that lessons link to | `git ls-remote --tags origin 'lesson-*'` |
| Older tags with exactly one possible merge | @ONE@ of 41 | `pnpm lessons:tags`, without `tags.json` |
| Older tags where a person had to choose | @MANY@ of 41 | same |
| Linked files missing at the chosen commit | 0 | `pnpm lessons:check` |
| Links checked, with all tags made in a local copy | @LINKS@ links, @TAGS@ tags, 0 broken | `pnpm lessons:check --strict` |

**What lost.**

- *Link to `main`.* No tags to manage, but the code under the link drifts away from the text.
- *Always take the first merge.* Lesson 01 was started in one pull request and finished in the next.
  At the first one, four of the files it links don't exist.
- *Always take the last merge.* Lesson 09 gained two sections about later work. The last merge is a
  different state of the project from the one the lesson teaches.
- *Allow a missing tag for an hour.* The same commit would pass and then fail with no change to it.

## Pitfalls

- **Don't trust local tags.** This repo's history was rewritten once. Old clones still hold three
  lesson tags that point at commits `main` doesn't have. The check reads tags from the remote, and
  the command pushes by commit, so no local tag is involved.
- **"New" needs a second condition.** A typo such as `lesson-50` for `lesson-05` is also a tag `main`
  has never seen. So a new tag must belong to a lesson file with that number, and that lesson must
  link to it.
- **CI has almost no git history.** It downloads one commit. Fetching the other commits by their
  exact ids takes about a second and a half. Using the same `--depth=1` in a developer's full clone
  would cut its history, so the script only does that when the clone is already shallow.
- **A path that exists can still be the wrong code.** The check knows the file is there. It doesn't
  know the text still describes it. That is why a person chose when several merges fit.

## Try it

See the forgotten tag for yourself. You need a full clone, and nothing is pushed to GitHub.

```sh
git clone --bare . /tmp/copy.git
git push -f /tmp/copy.git HEAD:refs/heads/main
pnpm lessons:check --remote /tmp/copy.git --after-merge   # main, just after a merge
pnpm lessons:check --remote /tmp/copy.git                 # the next pull request
pnpm lessons:tags --remote /tmp/copy.git --push
pnpm lessons:check --remote /tmp/copy.git --strict
```

If your clone has lesson tags already, delete them from the copy first:
`git -C /tmp/copy.git tag -l 'lesson-*' | xargs git -C /tmp/copy.git tag -d`.

The first check passes and the second fails on the same files. What is the only difference between
the two, and who would notice if the second one didn't exist?
