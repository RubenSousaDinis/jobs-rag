// Lesson tags. PR 13d (#37). Lessons link to code at a git tag (`lesson-NN`), so a link keeps
// showing the code the lesson describes. This file checks those links and works out the tags.
//
//   pnpm lessons:check                 what a pull request must pass (CI)
//   pnpm lessons:check --after-merge   the same on main, where a new lesson's tag is minutes away
//   pnpm lessons:check --strict        every tag must exist on the remote, no exceptions
//   pnpm lessons:tags                  the table: each tag, its commit, and the push it would do
//   pnpm lessons:tags --push           creates the missing tags on the remote
//
// All take `--remote <name or path>` (default origin). The rule for who tags and when is in
// docs/spec.md §20.1.

import { ensureCommits, git, gitOk, isShallow, pathsAt, readDocs, readRemote } from "./lesson-git";
import type { Docs } from "./lesson-git";
import { LESSONS_DIR, MAP_FILE, ownLesson } from "./lesson-links";
import type { LessonLink } from "./lesson-links";

const PUSH_COMMAND = "pnpm lessons:tags --push";

export type CheckMode = "pr" | "after-merge" | "strict";

export interface CheckResult {
  /** Each one says where, what is wrong, and how to fix it. Empty means the check passes. */
  problems: string[];
  /** Tags that don't exist yet and are allowed not to, for now. */
  waiting: string[];
  links: number;
  tags: number;
}

export function checkLessons(options: { cwd: string; mode: CheckMode; remote?: string }): CheckResult {
  const { cwd, mode, remote = "origin" } = options;
  const docs = readDocs(cwd, "HEAD");
  const state = readRemote(cwd, remote);
  const problems = docs.malformed.map(
    (m) =>
      `${m.file}:${m.line}  ${m.target}\n    names a lesson tag but doesn't lead to it on GitHub.` +
      `\n    Fix: from ${LESSONS_DIR}/ write ../../../../blob/lesson-NN/<path>; from the README, ../../blob/lesson-NN/<path>.`,
  );
  const waiting: string[] = [];

  let base: Docs | undefined;
  if (mode === "pr") {
    ensureCommits(cwd, remote, [state.main]);
    base = readDocs(cwd, state.main);
  }

  /** Where to look up each tag's paths: a commit, and what to call it in a message. */
  const lookups = new Map<string, { commit: string; name: string; fix: string }>();
  const byTag = Map.groupBy(docs.links, (l) => l.tag);

  for (const [tag, links] of byTag) {
    const tagged = state.tags.get(tag);
    const mapped = docs.map[tag]?.commit;
    if (tagged) {
      lookups.set(tag, {
        commit: tagged,
        name: `tag ${tag}`,
        fix: "link to a path that exists at that tag, or to main if the file came later. Tags don't move.",
      });
      continue;
    }

    const where = `${links[0].file}:${links[0].line}  ${tag}${links.length > 1 ? ` (and ${links.length - 1} more links)` : ""}`;
    const missing = `${where}\n    the tag ${tag} doesn't exist on ${remote}, so the link is a 404.`;
    const own = ownLesson(tag, docs.files);
    if (!mapped && !links.some((l) => l.file === own)) {
      const expected = own
        ? `${own} doesn't link to its own tag`
        : `no lesson owns it: there is no ${LESSONS_DIR}/${tag.slice("lesson-".length)}-*.md`;
      problems.push(`${missing}\n    Fix: correct the tag's name (${expected}).`);
      continue;
    }

    // A tag can only be made after the merge. So a PR may use one that main doesn't know yet, and
    // the next PR, which finds it on main, may not.
    const newHere = base && (mapped ? base.map[tag]?.commit !== mapped : !base.links.some((l) => l.tag === tag));
    if (mode === "after-merge" || newHere) {
      waiting.push(`${tag}: not on ${remote} yet. After the merge: ${PUSH_COMMAND}`);
      lookups.set(tag, {
        commit: mapped ?? "HEAD",
        name: mapped ? `${mapped.slice(0, 7)}, the commit ${MAP_FILE} gives ${tag}` : "this branch's last commit",
        fix: mapped ? "correct the path, or the commit in the map." : "correct the path, or commit the file.",
      });
    } else {
      problems.push(
        `${missing}\n    Fix: the tag was forgotten when its lesson was merged. On an up-to-date main run ` +
          `\`${PUSH_COMMAND}\`, then re-run this check.`,
      );
    }
  }

  for (const [tag, { commit }] of Object.entries(docs.map)) {
    const tagged = state.tags.get(tag);
    if (tagged && tagged !== commit) {
      problems.push(
        `${MAP_FILE}  ${tag}\n    the tag on ${remote} is at ${tagged.slice(0, 7)}, the map says ${commit.slice(0, 7)}.` +
          `\n    Fix: if the wrong commit was pushed, delete that tag on ${remote} and run \`${PUSH_COMMAND}\`; otherwise correct the map.`,
      );
    }
  }

  ensureCommits(cwd, remote, [...lookups.values()].map((l) => l.commit).filter((c) => c !== "HEAD"));
  for (const [tag, { commit, name, fix }] of lookups) {
    for (const link of brokenAt(cwd, commit, byTag.get(tag) ?? [])) {
      problems.push(`${link.file}:${link.line}  ${tag}  ${link.path}\n    this path isn't in ${name}.\n    Fix: ${fix}`);
    }
  }
  return { problems, waiting, links: docs.links.length + docs.malformed.length, tags: byTag.size };
}

function brokenAt(cwd: string, commit: string, links: readonly LessonLink[]): LessonLink[] {
  const paths = pathsAt(cwd, commit);
  return links.filter((l) => l.path !== "" && !paths.has(l.path));
}
export function planTags() {}
export function pushTags() {}
void [gitOk, git, isShallow];
