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

import path from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { ensureCommits, ensureMainHistory, git, gitOk, isOnMain, isShallow, pathsAt, readDocs, readRemote } from "./lesson-git";
import type { Docs } from "./lesson-git";
import { LESSONS_DIR, MAP_FILE, findLessonLinks, ownLesson } from "./lesson-links";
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
      `${m.file}:${m.line}  ${m.target}\n    names a lesson tag in a form this check can't follow, or that GitHub can't.` +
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

    const more = links.length > 1 ? ` (and ${links.length - 1} more)` : "";
    const where = `${links[0]?.file}:${links[0]?.line}  ${tag}${more}`;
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
      waiting.push(tag);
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

  const mappedCommits = Object.values(docs.map).map((m) => m.commit);
  ensureCommits(cwd, remote, [...mappedCommits, ...[...lookups.values()].map((l) => l.commit).filter((c) => c !== "HEAD")]);
  if (mappedCommits.length) ensureMainHistory(cwd, remote, state.main);
  for (const [tag, { commit }] of Object.entries(docs.map)) {
    if (isOnMain(cwd, commit, state.main)) continue;
    problems.push(
      `${MAP_FILE}  ${tag}\n    its commit ${commit.slice(0, 7)} isn't on main.` +
        `\n    Fix: use the commit of main that merged the lesson (\`git log main -- <lesson file>\`).`,
    );
  }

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

export interface TagPlan {
  tag: string;
  lesson?: string;
  links: number;
  /**
   * done: on the remote. ready: missing, and its commit is known. unclear: missing, and a person has
   * to choose. not merged: the lesson is only on this branch. not linked: named in a text, but no
   * link needs it.
   */
  state: "done" | "ready" | "unclear" | "not merged" | "not linked";
  commit?: string;
  why: string;
}

export interface TagTable {
  /** `main` on the remote when the table was made. */
  main: string;
  tags: TagPlan[];
}

/** Every tag the lessons and the README use, and the commit of `main` it belongs on. */
export function planTags(options: { cwd: string; remote?: string }): TagTable {
  const { cwd, remote = "origin" } = options;
  if (isShallow(cwd)) throw new Error("this clone has no history: run `git fetch --unshallow` first");
  const docs = readDocs(cwd, "HEAD");
  const state = readRemote(cwd, remote);
  ensureCommits(cwd, remote, [state.main]);

  const plans: TagPlan[] = [];
  for (const [tag, links] of Map.groupBy(docs.links, (l) => l.tag)) {
    const lesson = ownLesson(tag, docs.files);
    const tagged = state.tags.get(tag);
    const place = tagged
      ? ({ state: "done", commit: tagged, why: docs.map[tag]?.why ?? "on the remote" } as const)
      : placeTag(cwd, state.main, tag, lesson, links, docs);
    plans.push({ tag, lesson, links: links.length, ...place });
  }
  for (const [tag, file] of docs.mentions) {
    if (plans.some((p) => p.tag === tag)) continue;
    plans.push({ tag, lesson: file, links: 0, state: "not linked", why: `named in ${file}, but no link uses it` });
  }
  return { main: state.main, tags: plans.sort((a, b) => (a.tag < b.tag ? -1 : 1)) };
}

function placeTag(
  cwd: string,
  main: string,
  tag: string,
  lesson: string | undefined,
  links: readonly LessonLink[],
  docs: Docs,
): Pick<TagPlan, "state" | "commit" | "why"> {
  const mapped = docs.map[tag];
  if (mapped) {
    const { commit, why } = mapped;
    if (!isOnMain(cwd, commit, main)) {
      return { state: "unclear", why: `the map's commit ${commit.slice(0, 7)} isn't on main` };
    }
    const broken = brokenAt(cwd, commit, links);
    if (broken[0]) return { state: "unclear", why: `the map's commit ${commit.slice(0, 7)} has no ${broken[0].path}` };
    return { state: "ready", commit, why };
  }
  if (!lesson) return { state: "unclear", why: `no lesson file ${LESSONS_DIR}/${tag.slice("lesson-".length)}-*.md` };

  // Each commit of main is one merged PR. The tag belongs on one that changed the lesson, once the
  // lesson linked to its own tag.
  const edits = git(cwd, "log", "--first-parent", "--reverse", "--format=%H", main, "--", lesson)
    .split("\n")
    .filter(Boolean)
    .filter((c) => gitOk(cwd, "cat-file", "-e", `${c}:${lesson}`))
    .filter((c) => findLessonLinks(lesson, git(cwd, "show", `${c}:${lesson}`)).links.some((l) => l.tag === tag));
  if (edits.length === 0) return { state: "not merged", why: "the lesson doesn't link to it on main yet" };

  const fits = edits.filter((c) => brokenAt(cwd, c, links).length === 0);
  const [only] = fits;
  if (fits.length === 1 && only) {
    const why = edits.length === 1 ? "the only merge that changed the lesson" : "the only merge that has every linked path";
    return { state: "ready", commit: only, why };
  }
  const why = only
    ? `${fits.length} merges fit (${fits.map((c) => c.slice(0, 7)).join(", ")}): choose one in ${MAP_FILE}`
    : `no merge that changed the lesson has every linked path (${brokenAt(cwd, edits.at(-1) ?? main, links)[0]?.path})`;
  return { state: "unclear", why };
}

/** `git push` arguments that create the tags straight on the remote, with no local tag involved. */
function pushArgs(remote: string, plans: readonly TagPlan[]): string[] {
  const ready = plans.filter((p) => p.state === "ready");
  // --atomic: all or none, so a failure can't leave half the links working.
  return ready.length ? ["push", "--atomic", remote, ...ready.map((p) => `${p.commit}:refs/tags/${p.tag}`)] : [];
}

/**
 * Creates the plan's missing tags whose commit is known, and returns their names. It takes the plan
 * instead of making one, so what is pushed is what the person read.
 */
export function pushTags(options: { cwd: string; plan: TagTable; remote?: string }): string[] {
  const { cwd, plan, remote = "origin" } = options;
  if (!gitOk(cwd, "merge-base", "--is-ancestor", plan.main, "HEAD")) {
    throw new Error(`this branch is behind main on ${remote}, so a new lesson could be missed: run \`git pull\` first`);
  }
  const args = pushArgs(remote, plan.tags);
  if (args.length) git(cwd, ...args);
  return plan.tags.filter((p) => p.state === "ready").map((p) => p.tag);
}

function runCheck(cwd: string, mode: CheckMode, remote: string): boolean {
  const { problems, waiting, links, tags } = checkLessons({ cwd, mode, remote });
  if (waiting.length) {
    console.log(`${waiting.length} tags aren't on ${remote} yet: ${waiting.join(" ")}`);
    console.log(`Their links were checked at the commit in ${MAP_FILE}, or in this branch for a new lesson.`);
    console.log(`After the merge, on an up-to-date main: ${PUSH_COMMAND}`);
  }
  if (problems.length) {
    console.error(`${problems.length} problems with the lessons' code links:\n\n${problems.join("\n\n")}`);
    return false;
  }
  console.log(`ok: ${links} links to ${tags} lesson tags, none broken (${tags - waiting.length} tags on ${remote})`);
  return true;
}

function runTags(cwd: string, push: boolean, remote: string): boolean {
  const plan = planTags({ cwd, remote });
  const plans = plan.tags;
  console.log("| Tag | State | Commit | Merged as | Links | Why |\n|---|---|---|---|---|---|");
  for (const p of plans) {
    const subject = p.commit ? git(cwd, "log", "-1", "--format=%s", p.commit).trim().replaceAll("|", "\\|") : "";
    console.log(`| ${p.tag} | ${p.state} | ${p.commit?.slice(0, 7) ?? ""} | ${subject} | ${p.links} | ${p.why} |`);
  }
  if (push) {
    const pushed = pushTags({ cwd, remote, plan });
    console.log(`\ncreated ${pushed.length} tags on ${remote}${pushed.length ? `: ${pushed.join(" ")}` : ""}`);
  } else {
    const args = pushArgs(remote, plans);
    console.log(args.length ? `\nDry run. --push would run:\n\ngit ${args.join(" ")}` : "\nNo tag to create.");
  }
  return !plans.some((p) => p.state === "unclear");
}

function main(): void {
  const { values, positionals } = parseArgs({
    allowPositionals: true,
    options: {
      remote: { type: "string", default: "origin" },
      push: { type: "boolean", default: false },
      strict: { type: "boolean", default: false },
      "after-merge": { type: "boolean", default: false },
    },
  });
  const cwd = process.cwd();
  const [command] = positionals;
  let ok: boolean;
  if (command === "tags") ok = runTags(cwd, values.push, values.remote);
  else if (command === "check") {
    ok = runCheck(cwd, values.strict ? "strict" : values["after-merge"] ? "after-merge" : "pr", values.remote);
  } else throw new Error("usage: lesson-tags.ts <check|tags> [options]");
  if (!ok) process.exitCode = 1;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main();
