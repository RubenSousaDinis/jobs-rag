// The git side of the lesson-tag check: what the remote has, and which paths a commit holds.
// PR 13d (#37). Tags are always read from the remote, never from the local clone: old clones carry
// lesson tags that point at commits from before the repo's history was rewritten.

import { execFileSync } from "node:child_process";
import { LESSONS_DIR, MAP_FILE, TEMPLATE_FILE, findLessonLinks, findMentions, parseTagMap } from "./lesson-links";
import type { LessonLink, MalformedLink, TagMap } from "./lesson-links";

export function git(cwd: string, ...args: string[]): string {
  return execFileSync("git", args, {
    cwd,
    encoding: "utf8",
    maxBuffer: 64 * 1024 * 1024,
    stdio: ["ignore", "pipe", "pipe"],
  });
}

export function gitOk(cwd: string, ...args: string[]): boolean {
  try {
    git(cwd, ...args);
    return true;
  } catch {
    return false;
  }
}

export interface RemoteState {
  main: string;
  /** Tag name to commit. */
  tags: Map<string, string>;
}

export function readRemote(cwd: string, remote: string): RemoteState {
  const refs = new Map<string, string>();
  const out = git(cwd, "ls-remote", remote, "refs/heads/main", "refs/tags/lesson-*");
  for (const line of out.split("\n").filter(Boolean)) {
    const [sha = "", ref = ""] = line.split("\t");
    refs.set(ref, sha);
  }
  const main = refs.get("refs/heads/main");
  if (!main) throw new Error(`no main branch on ${remote}`);
  const tags = new Map<string, string>();
  for (const [ref, sha] of refs) {
    if (!ref.startsWith("refs/tags/") || ref.endsWith("^{}")) continue;
    // An annotated tag is listed twice; the "^{}" line is the commit it points at.
    tags.set(ref.slice("refs/tags/".length), refs.get(`${ref}^{}`) ?? sha);
  }
  return { main, tags };
}

/** Fetches only the commits this clone lacks. Writes no branch or tag. */
export function ensureCommits(cwd: string, remote: string, shas: Iterable<string>): void {
  const missing = [...new Set(shas)].filter((sha) => !gitOk(cwd, "cat-file", "-e", `${sha}^{commit}`));
  if (missing.length === 0) return;
  // --depth on a full clone would cut its history, so it is only for clones that are already shallow.
  const depth = isShallow(cwd) ? ["--depth=1"] : [];
  git(cwd, "fetch", "-q", "--no-tags", "--no-write-fetch-head", ...depth, remote, ...missing);
}

/**
 * Makes `main`'s list of commits complete, so "is this commit on main" has an answer. A full clone
 * already has it. A shallow one (CI) gets the commits without their files, which takes about a
 * second. Call it after `ensureCommits`: that one fetches files, and skips commits it already sees.
 */
export function ensureMainHistory(cwd: string, remote: string, main: string): void {
  ensureCommits(cwd, remote, [main]);
  if (isShallow(cwd)) {
    git(cwd, "fetch", "-q", "--no-tags", "--no-write-fetch-head", "--unshallow", "--filter=tree:0", remote, main);
  }
}

export function isOnMain(cwd: string, commit: string, main: string): boolean {
  return gitOk(cwd, "merge-base", "--is-ancestor", commit, main);
}

export function isShallow(cwd: string): boolean {
  return git(cwd, "rev-parse", "--is-shallow-repository").trim() === "true";
}

/** Every file and directory of a commit. */
export function pathsAt(cwd: string, commit: string): Set<string> {
  return new Set(git(cwd, "ls-tree", "-r", "-t", "-z", "--full-tree", "--name-only", commit).split("\0"));
}

export interface Docs {
  files: string[];
  links: LessonLink[];
  malformed: MalformedLink[];
  /** Every lesson tag named anywhere in a file, with that file. */
  mentions: Map<string, string>;
  map: TagMap;
}

/** The lessons, the README and the tag map as committed at `commit`. */
export function readDocs(cwd: string, commit: string): Docs {
  const listed = git(cwd, "ls-tree", "-z", "--full-tree", "--name-only", commit, "README.md", `${LESSONS_DIR}/`)
    .split("\0")
    .filter(Boolean);
  const files = listed.filter((f) => f.endsWith(".md") && f !== TEMPLATE_FILE);
  const docs: Docs = { files, links: [], malformed: [], mentions: new Map(), map: {} };
  for (const file of files) {
    const text = git(cwd, "show", `${commit}:${file}`);
    const found = findLessonLinks(file, text);
    for (const tag of findMentions(text)) if (!docs.mentions.has(tag)) docs.mentions.set(tag, file);
    docs.links.push(...found.links);
    docs.malformed.push(...found.malformed);
  }
  if (listed.includes(MAP_FILE)) docs.map = parseTagMap(git(cwd, "show", `${commit}:${MAP_FILE}`));
  return docs;
}
