// PR 13b (#199): scripts/check-public-hygiene.sh keeps details of the self-hosted server and
// personal addresses out of the tree that becomes the public repo. Each case builds a throwaway git
// repo with one tracked file and runs the real script in it, the way CI runs it on a checkout.

import { execFileSync, spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";

const SCRIPT = path.resolve(__dirname, "check-public-hygiene.sh");
const dirs: string[] = [];

afterEach(() => {
  for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true });
});

/** Runs the guard in a fresh repo whose only tracked files are `files`. */
function runGuard(files: Record<string, string>): { code: number; stderr: string } {
  const dir = mkdtempSync(path.join(os.tmpdir(), "hygiene-"));
  dirs.push(dir);
  execFileSync("git", ["init", "-q"], { cwd: dir });
  for (const [name, text] of Object.entries(files)) {
    mkdirSync(path.dirname(path.join(dir, name)), { recursive: true });
    writeFileSync(path.join(dir, name), text);
  }
  execFileSync("git", ["add", "-A"], { cwd: dir });
  const r = spawnSync("bash", [SCRIPT], { cwd: dir, encoding: "utf8" });
  return { code: r.status ?? -1, stderr: r.stderr };
}

describe("check-public-hygiene.sh", () => {
  it("passes on clean text, including example, test and noreply addresses", () => {
    const r = runGuard({
      "docs/a.md": [
        "The self-hosted server has 5.8 GB RAM.",
        "Contact takedown@jobs-rag.example or 123+bot@users.noreply.github.com.",
        "postgres://u:pass@db.invalid/x and pass@search.example.test, user@host.tld",
        "Version 10.2.3 and 127.0.0.1 are fine; so is the word nas in Portuguese.",
      ].join("\n"),
    });
    expect(r.stderr).toBe("");
    expect(r.code).toBe(0);
  });

  it.each([
    ["the word NAS", "Deployed to the NAS at noon."],
    ["a /volumeN path", "Code lives in /volume2/docker/app."],
    ["a 192.168/16 address", "ssh to 192.168.1.20 first"],
    ["a 10/8 address", "host=10.0.4.7"],
    ["a 172.16/12 address", "bind 172.20.0.3:5432"],
    ["a personal e-mail address", "Write to someone@gmail.com"],
    ["the owner reapplying", "I'm reapplying to Ashby in January."],
    ["applying to Ashby", "A live product to show when he applies to Ashby."],
  ])("fails on %s", (_label, line) => {
    const r = runGuard({ "notes/plan.md": `ok line\n${line}\n` });
    expect(r.code).toBe(1);
    expect(r.stderr).toContain("notes/plan.md:2:");
  });

  it("lets a marked line keep a synthetic IP or address, but never the word NAS", () => {
    const marked = "// public-hygiene: allow (synthetic private IP)";
    expect(runGuard({ "a.test.ts": `const ip = "10.0.0.1"; ${marked}\n` }).code).toBe(0);
    expect(runGuard({ "a.test.ts": `const to = "a@gmail.com"; ${marked}\n` }).code).toBe(0);
    expect(runGuard({ "a.test.ts": `// on the NAS ${marked}\n` }).code).toBe(1);
  });

  it("ignores untracked files", () => {
    const dir = mkdtempSync(path.join(os.tmpdir(), "hygiene-"));
    dirs.push(dir);
    execFileSync("git", ["init", "-q"], { cwd: dir });
    writeFileSync(path.join(dir, "scratch.md"), "on the NAS\n");
    const r = spawnSync("bash", [SCRIPT], { cwd: dir, encoding: "utf8" });
    expect(r.status).toBe(0);
  });
});
