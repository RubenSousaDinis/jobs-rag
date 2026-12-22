// PR 13d (#37): the lesson-link check and the tag command, over a small real git repo. Each case
// builds a "GitHub" (a bare repo) and a working clone in a temp folder, commits lessons, and runs
// the same functions the CLI runs. No mocks: tags, shallow clones and pushes are real git.

import { execFileSync, spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { findLessonLinks } from "./lesson-links";
import { checkLessons, planTags, pushTags } from "./lesson-tags";

const dirs: string[] = [];
afterEach(() => {
  for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true });
});

const IDENTITY = ["-c", "user.name=Test", "-c", "user.email=test@example.com", "-c", "commit.gpgsign=false"];

function git(cwd: string, ...args: string[]): string {
  return execFileSync("git", [...IDENTITY, ...args], { cwd, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] }).trim();
}

/** A bare remote and a clone whose `main` holds one tagged-to-be lesson, 01. */
function setup() {
  const root = mkdtempSync(path.join(os.tmpdir(), "lesson-tags-"));
  dirs.push(root);
  const remote = path.join(root, "github.git");
  const work = path.join(root, "work");
  git(root, "init", "-q", "--bare", "-b", "main", remote);
  git(root, "init", "-q", "-b", "main", work);
  git(work, "remote", "add", "origin", remote);

  const repo = {
    root,
    remote,
    work,
    /** Commits `files` (null deletes one) on the current branch and returns the commit. */
    commit(files: Record<string, string | null>, message = "change"): string {
      for (const [name, text] of Object.entries(files)) {
        const file = path.join(work, name);
        if (text === null) rmSync(file);
        else {
          mkdirSync(path.dirname(file), { recursive: true });
          writeFileSync(file, text);
        }
      }
      git(work, "add", "-A");
      git(work, "commit", "-q", "-m", message);
      return git(work, "rev-parse", "HEAD");
    },
    push: () => git(work, "push", "-q", "origin", "HEAD:main"),
    branch: () => git(work, "checkout", "-q", "-b", "pr"),
    tagRemote: (tag: string, sha: string) => git(work, "push", "-q", "origin", `${sha}:refs/tags/${tag}`),
    /** What CI has: HEAD only, no history, no tags. */
    shallowClone(): string {
      const dir = path.join(root, "ci");
      git(root, "clone", "-q", "--depth=1", "--no-tags", `file://${remote}`, dir);
      return dir;
    },
  };
  return repo;
}

/** A lesson that links one file and its own tree at a tag. */
const lesson = (tag: string, file = "src/a.ts") =>
  `# Lesson\n\n> Code at tag [\`${tag}\`](../../../../tree/${tag}).\n\nSee [\`a\`](../../../../blob/${tag}/${file}#L10).\n`;

describe("checkLessons", () => {
  it("passes when the tag is on the remote and holds every linked path", () => {
    const r = setup();
    const sha = r.commit({ "docs/lessons/01-a.md": lesson("lesson-01"), "src/a.ts": "a" });
    r.push();
    r.tagRemote("lesson-01", sha);
    // The file is gone from main since: the link still works, because it points at the tag.
    r.branch();
    r.commit({ "src/a.ts": null });
    const result = checkLessons({ cwd: r.work, mode: "pr" });
    expect(result.problems).toEqual([]);
    expect(result.links).toBe(2);
  });

  it("fails when a linked file isn't in the tag, naming file, line, tag and path", () => {
    const r = setup();
    const sha = r.commit({ "docs/lessons/01-a.md": lesson("lesson-01", "src/gone.ts"), "src/a.ts": "a" });
    r.push();
    r.tagRemote("lesson-01", sha);
    const { problems } = checkLessons({ cwd: r.work, mode: "pr" });
    expect(problems).toHaveLength(1);
    expect(problems[0]).toContain("docs/lessons/01-a.md:5");
    expect(problems[0]).toContain("lesson-01");
    expect(problems[0]).toContain("src/gone.ts");
    expect(problems[0]).toContain("Fix:");
  });

  it("reads the remote's tags, not a stale tag of the same name in the clone", () => {
    const r = setup();
    const old = r.commit({ "src/old.ts": "old" });
    const sha = r.commit({ "docs/lessons/01-a.md": lesson("lesson-01"), "src/a.ts": "a" });
    r.push();
    git(r.work, "tag", "lesson-01", old);
    r.tagRemote("lesson-01", sha);
    expect(checkLessons({ cwd: r.work, mode: "pr" }).problems).toEqual([]);
    expect(git(r.work, "rev-parse", "lesson-01")).toBe(old);
  });

  it("follows an annotated tag to its commit", () => {
    const r = setup();
    r.commit({ "docs/lessons/01-a.md": lesson("lesson-01"), "src/a.ts": "a" });
    r.push();
    git(r.work, "tag", "-a", "lesson-01", "-m", "annotated");
    git(r.work, "push", "-q", "origin", "refs/tags/lesson-01");
    expect(checkLessons({ cwd: r.work, mode: "strict" }).problems).toEqual([]);
  });

  it("lets a PR add a lesson before its tag exists, and checks its links in the branch", () => {
    const r = setup();
    r.commit({ "README.md": "x" });
    r.push();
    r.branch();
    r.commit({ "docs/lessons/02-b.md": lesson("lesson-02"), "src/a.ts": "a" });
    const ok = checkLessons({ cwd: r.work, mode: "pr" });
    expect(ok.problems).toEqual([]);
    expect(ok.waiting).toEqual(["lesson-02"]);

    r.commit({ "docs/lessons/02-b.md": lesson("lesson-02", "src/typo.ts") });
    const { problems } = checkLessons({ cwd: r.work, mode: "pr" });
    expect(problems).toHaveLength(1);
    expect(problems[0]).toContain("src/typo.ts");
  });

  it("lets a later PR complete a lesson that had no tag link on main", () => {
    const r = setup();
    r.commit({ "docs/lessons/02-b.md": "# Draft, not tagged yet\n", "src/a.ts": "a" });
    r.push();
    r.branch();
    r.commit({ "docs/lessons/02-b.md": lesson("lesson-02") });
    expect(checkLessons({ cwd: r.work, mode: "pr" }).problems).toEqual([]);
  });

  it("keeps main green right after the merge, then fails the next PR if the tag was forgotten", () => {
    const r = setup();
    const merged = r.commit({ "docs/lessons/02-b.md": lesson("lesson-02"), "src/a.ts": "a" });
    r.push();
    const main = checkLessons({ cwd: r.work, mode: "after-merge" });
    expect(main.problems).toEqual([]);
    expect(main.waiting).toEqual(["lesson-02"]);

    r.branch();
    r.commit({ "src/other.ts": "b" });
    const next = checkLessons({ cwd: r.work, mode: "pr" });
    expect(next.problems).toHaveLength(1);
    expect(next.problems[0]).toContain("docs/lessons/02-b.md:3");
    expect(next.problems[0]).toContain("pnpm lessons:tags --push");

    r.tagRemote("lesson-02", merged);
    expect(checkLessons({ cwd: r.work, mode: "pr" }).problems).toEqual([]);
  });

  it.each(["pr", "after-merge"] as const)("fails in %s mode on a tag that no lesson owns", (mode) => {
    const r = setup();
    r.commit({ "README.md": "x" });
    r.push();
    r.branch();
    r.commit({ "docs/lessons/02-b.md": lesson("lesson-20"), "src/a.ts": "a" });
    const { problems } = checkLessons({ cwd: r.work, mode });
    expect(problems).toHaveLength(1);
    expect(problems[0]).toContain("docs/lessons/20-");
  });

  it("fails on a link with the wrong number of ../, which GitHub would answer with a 404", () => {
    const r = setup();
    const sha = r.commit({ "docs/lessons/01-a.md": "[a](../../../blob/lesson-01/src/a.ts)", "src/a.ts": "a" });
    r.push();
    r.tagRemote("lesson-01", sha);
    const { problems } = checkLessons({ cwd: r.work, mode: "pr" });
    expect(problems).toHaveLength(1);
    expect(problems[0]).toContain("docs/lessons/01-a.md:1");
  });

  it.each([
    "../../../../raw/lesson-01/src/a.ts",
    "../../../../blame/lesson-01/src/a.ts",
    "../../../../commits/lesson-01",
    "../../../../releases/tag/lesson-01",
    "../../../../blob/refs/tags/lesson-01/src/a.ts",
    "../../../../blob/Lesson-01/src/a.ts",
    "../../blob/lesson-01/src/a.ts",
    "../../../../blob/lesson-01/src/%zz.ts",
    "https://raw.githubusercontent.com/RubenSousaDinis/jobs-rag/lesson-01/src/a.ts",
    "http://github.com/RubenSousaDinis/jobs-rag/blob/lesson-01/src/a.ts",
    "https://www.github.com/RubenSousaDinis/jobs-rag/blob/lesson-01/src/a.ts",
  ])("fails on a tag link in a form it can't check: %s", (target) => {
    const { links, malformed } = findLessonLinks("docs/lessons/01-a.md", `Text\n[a](${target})`);
    expect(links).toEqual([]);
    expect(malformed).toEqual([{ file: "docs/lessons/01-a.md", line: 2, target }]);
  });

  it.each([
    "  [a]: ../../../../blob/lesson-01/src/a.ts",
    "> [a]: ../../../../blob/lesson-01/src/a.ts",
    '<a href="../../../../blob/lesson-01/src/a.ts">a</a>',
    "See https://github.com/RubenSousaDinis/jobs-rag/blob/lesson-01/src/a.ts?plain=1#L3",
  ])("finds the link however it is written: %s", (text) => {
    expect(findLessonLinks("docs/lessons/01-a.md", text).links).toMatchObject([{ tag: "lesson-01", path: "src/a.ts" }]);
  });

  it("leaves alone links that only look like a tag: files on main, and other sites", () => {
    const text = [
      "[a](../../scripts/lesson-tags.ts)",
      "[b](images/lesson-01.png)",
      "[c](../../../../blob/main/scripts/lesson-git.ts)",
      "[d](https://example.com/lesson-01)",
      "[e](https://github.com/someone/course/tree/lesson-01)",
    ].join("\n");
    expect(findLessonLinks("docs/lessons/01-a.md", text)).toEqual({ links: [], malformed: [] });
  });

  it("checks the README's links too", () => {
    const r = setup();
    r.commit({ "README.md": "x" });
    r.push();
    r.branch();
    r.commit({ "README.md": "\n[01](../../tree/lesson-01)" });
    expect(checkLessons({ cwd: r.work, mode: "pr" }).problems[0]).toContain("README.md:2");
  });

  it("works in a shallow clone with no tags, which is what CI has", () => {
    const r = setup();
    const sha = r.commit({ "docs/lessons/01-a.md": lesson("lesson-01"), "src/a.ts": "a" });
    r.commit({ "src/a.ts": null });
    r.push();
    r.tagRemote("lesson-01", sha);
    const ci = r.shallowClone();
    expect(checkLessons({ cwd: ci, mode: "pr" })).toMatchObject({ problems: [], links: 2 });
  });
});

describe("checkLessons with the committed map", () => {
  const map = (commit: string) => JSON.stringify({ "lesson-01": { commit, why: "merged there" } });

  it("accepts a mapped tag in the PR that adds the map, checks it at that commit, and not after", () => {
    const r = setup();
    const right = r.commit({ "docs/lessons/01-a.md": lesson("lesson-01"), "src/a.ts": "a" });
    const wrong = r.commit({ "src/a.ts": null });
    r.push();
    r.branch();
    r.commit({ "docs/lessons/tags.json": map(right) });
    const pr = checkLessons({ cwd: r.work, mode: "pr" });
    expect(pr.problems).toEqual([]);
    expect(pr.waiting).toHaveLength(1);
    expect(checkLessons({ cwd: r.work, mode: "strict" }).problems).toHaveLength(1);

    r.commit({ "docs/lessons/tags.json": map(wrong) });
    expect(checkLessons({ cwd: r.work, mode: "pr" }).problems[0]).toContain("src/a.ts");

    r.commit({ "docs/lessons/tags.json": map(right) });
    r.push();
    expect(checkLessons({ cwd: r.work, mode: "after-merge" }).problems).toEqual([]);
    r.commit({ "src/b.ts": "b" });
    expect(checkLessons({ cwd: r.work, mode: "pr" }).problems).toHaveLength(1);
  });

  it("fails in the PR, from a shallow clone, when a mapped commit isn't on main", () => {
    const r = setup();
    const onMain = r.commit({ "docs/lessons/01-a.md": lesson("lesson-01"), "src/a.ts": "a" });
    r.commit({ "src/b.ts": "b" });
    r.push();
    // Has every linked file, and is on the remote, but only on a side branch.
    git(r.work, "checkout", "-q", "-b", "side");
    const side = r.commit({ "src/side.ts": "s" });
    git(r.work, "push", "-q", "origin", "side");
    git(r.work, "checkout", "-q", "-b", "pr", "main");
    const check = (commit: string, dir: string) => {
      r.commit({ "docs/lessons/tags.json": map(commit) });
      git(r.work, "push", "-q", "-f", "origin", "pr");
      git(r.root, "clone", "-q", "--depth=1", "--no-tags", "-b", "pr", `file://${r.remote}`, dir);
      return checkLessons({ cwd: path.join(r.root, dir), mode: "pr" }).problems;
    };
    git(r.remote, "config", "uploadpack.allowFilter", "true");
    expect(check(onMain, "ci-good")).toEqual([]);
    const problems = check(side, "ci-bad");
    expect(problems).toHaveLength(1);
    expect(problems[0]).toContain(side.slice(0, 7));
    expect(problems[0]).toContain("isn't on main");
  });

  it("fails when the tag on the remote isn't the commit the map agreed", () => {
    const r = setup();
    const agreed = r.commit({ "docs/lessons/01-a.md": lesson("lesson-01"), "src/a.ts": "a" });
    const other = r.commit({ "docs/lessons/tags.json": map(agreed) });
    r.push();
    r.tagRemote("lesson-01", other);
    const { problems } = checkLessons({ cwd: r.work, mode: "pr" });
    expect(problems).toHaveLength(1);
    expect(problems[0]).toContain(agreed.slice(0, 7));
    expect(problems[0]).toContain(other.slice(0, 7));
  });
});

describe("planTags and pushTags", () => {
  it("puts a lesson's tag on the commit that added it, whatever was merged since", () => {
    const r = setup();
    r.commit({ "README.md": "x" });
    const added = r.commit({ "docs/lessons/01-a.md": lesson("lesson-01"), "src/a.ts": "a" }, "PR 1");
    r.commit({ "src/b.ts": "b" });
    r.push();
    expect(planTags({ cwd: r.work }).tags).toMatchObject([{ tag: "lesson-01", state: "ready", commit: added }]);
  });

  it("skips the commit that started a lesson when the files it links came later", () => {
    const r = setup();
    r.commit({ "docs/lessons/01-a.md": `${lesson("lesson-01")}draft` });
    const completed = r.commit({ "docs/lessons/01-a.md": lesson("lesson-01"), "src/a.ts": "a" });
    r.push();
    expect(planTags({ cwd: r.work }).tags).toMatchObject([{ state: "ready", commit: completed }]);
  });

  it("doesn't guess between several commits that fit; the map decides", () => {
    const r = setup();
    const first = r.commit({ "docs/lessons/01-a.md": lesson("lesson-01"), "src/a.ts": "a" });
    const second = r.commit({ "docs/lessons/01-a.md": `${lesson("lesson-01")}\nMore.` });
    r.push();
    const [plan] = planTags({ cwd: r.work }).tags;
    expect(plan?.state).toBe("unclear");
    expect(plan?.why).toContain(first.slice(0, 7));
    expect(plan?.why).toContain(second.slice(0, 7));

    r.commit({ "docs/lessons/tags.json": JSON.stringify({ "lesson-01": { commit: first, why: "typo fix after" } }) });
    expect(planTags({ cwd: r.work }).tags).toMatchObject([{ state: "ready", commit: first, why: "typo fix after" }]);
  });

  it("refuses a mapped commit that isn't on main", () => {
    const r = setup();
    r.commit({ "docs/lessons/01-a.md": lesson("lesson-01"), "src/a.ts": "a" });
    r.push();
    r.branch();
    const side = r.commit({ "src/b.ts": "b" });
    r.commit({ "docs/lessons/tags.json": JSON.stringify({ "lesson-01": { commit: side, why: "x" } }) });
    const [plan] = planTags({ cwd: r.work }).tags;
    expect(plan).toMatchObject({ state: "unclear" });
    expect(plan?.why).toContain("isn't on main");
  });

  it("lists a lesson not merged yet, and a tag that is only mentioned, without tagging them", () => {
    const r = setup();
    r.commit({ "docs/lessons/07-m.md": "The `lesson-07` tag comes later." });
    r.push();
    r.branch();
    r.commit({ "docs/lessons/02-b.md": lesson("lesson-02"), "src/a.ts": "a" });
    expect(planTags({ cwd: r.work }).tags).toMatchObject([
      { tag: "lesson-02", state: "not merged" },
      { tag: "lesson-07", state: "not linked" },
    ]);
  });

  it("pushes only the missing tags, leaves local tags alone, and does nothing the second time", () => {
    const r = setup();
    const one = r.commit({ "docs/lessons/01-a.md": lesson("lesson-01"), "src/a.ts": "a" });
    const two = r.commit({ "docs/lessons/02-b.md": lesson("lesson-02") });
    r.push();
    r.tagRemote("lesson-01", one);
    git(r.work, "tag", "lesson-02", one); // stale, as in clones from before the history rewrite
    expect(pushTags({ cwd: r.work, plan: planTags({ cwd: r.work }) })).toEqual(["lesson-02"]);
    expect(git(r.remote, "rev-parse", "lesson-01", "lesson-02").split("\n")).toEqual([one, two]);
    expect(git(r.work, "rev-parse", "lesson-02")).toBe(one);
    expect(pushTags({ cwd: r.work, plan: planTags({ cwd: r.work }) })).toEqual([]);
    expect(checkLessons({ cwd: r.work, mode: "strict" }).problems).toEqual([]);
  });

  it("pushes the plan it was given, not a second reading of the remote", () => {
    const r = setup();
    r.commit({ "docs/lessons/01-a.md": lesson("lesson-01"), "src/a.ts": "a" });
    r.push();
    const plan = planTags({ cwd: r.work });
    // Another lesson is merged after the table was printed.
    r.commit({ "docs/lessons/02-b.md": lesson("lesson-02") });
    r.push();
    expect(pushTags({ cwd: r.work, plan })).toEqual(["lesson-01"]);
    expect(git(r.remote, "tag")).toBe("lesson-01");
  });

  it("refuses to push from a clone that is behind main", () => {
    const r = setup();
    const old = r.commit({ "README.md": "x" });
    r.commit({ "docs/lessons/01-a.md": lesson("lesson-01"), "src/a.ts": "a" });
    r.push();
    git(r.work, "checkout", "-q", "-B", "behind", old);
    expect(() => pushTags({ cwd: r.work, plan: planTags({ cwd: r.work }) })).toThrow(/git pull/);
  });
});

describe("the command", () => {
  const run = (cwd: string, ...args: string[]) =>
    spawnSync(path.resolve("node_modules/.bin/tsx"), [path.resolve("scripts/lesson-tags.ts"), ...args], {
      cwd,
      encoding: "utf8",
    });

  it("prints the push without doing it, does it with --push, and exits 1 on a broken link", () => {
    const r = setup();
    const sha = r.commit({ "docs/lessons/01-a.md": lesson("lesson-01"), "src/a.ts": "a" });
    r.push();

    const dry = run(r.work, "tags");
    expect(dry.status).toBe(0);
    expect(dry.stdout).toContain(`${sha}:refs/tags/lesson-01`);
    expect(git(r.remote, "tag")).toBe("");

    const forgotten = run(r.work, "check");
    expect(forgotten.status).toBe(1);
    expect(forgotten.stderr).toContain("docs/lessons/01-a.md:3");

    expect(run(r.work, "tags", "--push").status).toBe(0);
    expect(git(r.remote, "tag")).toBe("lesson-01");
    const ok = run(r.work, "check", "--strict");
    expect(ok.status).toBe(0);
    expect(ok.stdout).toContain("2 links");
  });

  it("refuses an option it doesn't know", () => {
    const r = setup();
    expect(run(r.work, "tags", "--pussh").status).not.toBe(0);
  });
});
