// PR 1j (#94): the workflow that builds and publishes the search service's image, and the two
// scripts that decide what may be in it (contents.mjs) and which tag moves (publish.sh). The smoke
// test (smoke.sh) needs Docker: the workflow's own run is its test.

import { execFileSync, spawnSync } from "node:child_process";
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { configProblems, inspectImage, pathProblem, type ImageConfig } from "../deploy/self-hosted/image/contents.mjs";

const ROOT = path.resolve(__dirname, "..");
const read = (file: string) => readFileSync(path.join(ROOT, file), "utf8");

const dirs: string[] = [];
function tempDir(): string {
  const dir = mkdtempSync(path.join(os.tmpdir(), "image-test-"));
  dirs.push(dir);
  return dir;
}
afterEach(() => {
  for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true });
});

function git(repo: string, ...args: string[]): string {
  const identity = ["-c", "user.name=t", "-c", "user.email=t@example.com", "-c", "commit.gpgsign=false"];
  return execFileSync("git", ["-C", repo, ...identity, ...args], { encoding: "utf8" }).trim();
}

describe("pathProblem", () => {
  it.each([
    ["app/.env", "an .env file"],
    ["app/src/.env.local", "an .env file"],
    ["app/node_modules/pkg/.env", "an .env file"],
    ["root/.env", "an .env file"],
    ["app/.git/config", "git data"],
    ["app/fixtures/cv/one.txt", "not something the Dockerfile copies"],
    ["app/docs/spec.md", "not something the Dockerfile copies"],
    ["app/src/lib/rag/test-fixtures/ads.ts", "a fixture"],
    ["app/src/test/pdf-fixtures.ts", "a fixture"],
    ["app/src/lib/docs/x.ts", "a doc"],
    ["app/scripts/notes.md", "a doc"],
    ["app/src/.npmrc", "a credentials file"],
    ["root/.npmrc", "a credentials file"],
    ["home/node/.netrc", "a credentials file"],
    ["root/.docker/config.json", "a credentials file"],
    ["root/.ssh/id_ed25519", "a credentials file"],
    ["etc/ssl/private/server.key", "a credentials file"],
  ])("%s fails: %s", (file, problem) => {
    expect(pathProblem(file)).toBe(problem);
  });

  it.each([
    "app/",
    "app/src/lib/rag/fixture-vectors.ts", // code `pnpm embed` imports
    "app/src/lib/env.ts",
    "app/node_modules/pkg/README.md",
    "app/node_modules/pkg/docs/index.html",
    "usr/share/doc/libc6/copyright",
    "usr/local/lib/node_modules/npm/.npmrc", // npm's own
    "root/.config/app/config.json",
  ])("%s passes", (file) => {
    expect(pathProblem(file)).toBeNull();
  });
});

describe("configProblems", () => {
  const clean: ImageConfig = {
    config: {
      Env: ["PATH=/usr/bin", "NODE_VERSION=22.11.0", "SEARCH_SERVICE_PORT=8080"],
      Labels: { "org.opencontainers.image.revision": "0123abc" },
      Cmd: ["node", "--import", "tsx", "scripts/service.ts"],
    },
    history: [{ created_by: "RUN /bin/sh -c corepack enable && pnpm install --frozen-lockfile --prod" }],
  };

  it("passes the settings the image really has", () => {
    expect(configProblems(clean)).toEqual([]);
  });

  it.each([
    ['ENV API_TOKEN="planted"', "sets API_TOKEN"],
    ["RUN export DB_PASSWORD='planted'", "sets DB_PASSWORD"],
    ["RUN cd /app;NPM_TOKEN=planted pnpm install", "sets NPM_TOKEN"],
    ["RUN echo //registry.npmjs.org/:_authToken=planted > /root/.npmrc", "sets _authToken"],
    ['RUN curl -H "Authorization: Bearer planted" https://example.com', "holds an authorization header"],
    ["RUN curl -H 'authorization: basic planted' https://example.com", "holds an authorization header"],
  ])("history: %s", (created_by, problem) => {
    expect(configProblems({ history: [{ created_by }] })).toEqual([`history[0]: ${problem}`]);
  });

  it("passes an empty value and a word that only looks like one", () => {
    expect(configProblems({ config: { Env: ['VOYAGE_API_KEY=""', "SEARCH_SERVICE_SECRET="] }, history: [{ created_by: "RUN --mount=type=secret,id=x true" }] })).toEqual([]);
  });

  it("names what holds a secret, and never prints it", () => {
    const value = "planted-value";
    const problems = configProblems({
      config: { Env: [`VOYAGE_API_KEY=${value}`], Labels: { build_token: value } },
      history: [{ created_by: `RUN |1 NPM_TOKEN=${value} /bin/sh -c true` }, { created_by: `RUN curl https://user:${value}@example.com` }],
    });
    expect(problems).toEqual([
      "Env[0]: sets VOYAGE_API_KEY",
      "a label: sets build_token",
      "history[0]: sets NPM_TOKEN",
      "history[1]: holds a URL with a password",
    ]);
    expect(problems.join()).not.toContain(value);
  });
});

// A `docker save` file made by hand: manifest.json, the config, and one tar per layer.
describe("inspectImage", () => {
  function savedImage(layers: Record<string, string>[]): { tar: string; repo: string } {
    const repo = tempDir();
    mkdirSync(path.join(repo, "src"));
    writeFileSync(path.join(repo, "src/a.ts"), "export {};\n");
    git(repo, "init", "-q");
    git(repo, "add", ".");
    git(repo, "commit", "-qm", "one");

    const image = tempDir();
    layers.forEach((files, i) => {
      const root = tempDir();
      for (const [file, content] of Object.entries(files)) {
        mkdirSync(path.dirname(path.join(root, file)), { recursive: true });
        writeFileSync(path.join(root, file), content);
      }
      execFileSync("tar", ["-cf", path.join(image, `layer${i}.tar`), "-C", root, "app"]);
    });
    writeFileSync(path.join(image, "config.json"), JSON.stringify({ history: layers.map((_, i) => ({ created_by: `step ${i}` })) }));
    writeFileSync(path.join(image, "manifest.json"), JSON.stringify([{ Config: "config.json", Layers: layers.map((_, i) => `layer${i}.tar`) }]));
    const tar = path.join(tempDir(), "image.tar");
    execFileSync("tar", ["-cf", tar, "-C", image, "."]);
    return { tar, repo };
  }

  it("passes the commit's own files and any package", async () => {
    const { tar, repo } = savedImage([{ "app/node_modules/pkg/README.md": "x" }, { "app/src/a.ts": "export {};\n" }]);
    const { problems, layers, top } = await inspectImage(tar, repo);
    expect(problems).toEqual([]);
    expect(layers.map((l) => [l.files, l.from])).toEqual([
      [1, "step 0"],
      [1, "step 1"],
    ]);
    expect(Object.fromEntries(top)).toEqual({ node_modules: 1, src: 1 });
  });

  it("fails on a file the commit lacks, a changed one, and one a later layer deletes", async () => {
    const { tar, repo } = savedImage([
      { "app/src/.env": "x" },
      { "app/src/.wh..env": "" }, // how a layer deletes it
      { "app/src/a.ts": "changed\n", "app/src/b.ts": "new\n" },
    ]);
    const { problems } = await inspectImage(tar, repo);
    expect(problems).toContain("layer 0: /app/src/.env: an .env file");
    expect(problems).toContain("layer 2: /app/src/a.ts: differs from the commit");
    expect(problems).toContain("layer 2: /app/src/b.ts: not in the commit");
  });
});

// publish.sh against a fake `docker` whose registry is a folder: one file per tag, holding the
// "digest" and the commit label. The answers copy buildx's (v0.2x): a missing tag exits 1 with
// "ERROR: <ref>: not found".
describe("publish.sh", () => {
  const FAKE_DOCKER = `#!/usr/bin/env bash
echo "$*" >> "$FAKE/calls"
file() { echo "$FAKE/registry/\${1##*:}"; }
case "$1 $2 $3" in
  "buildx imagetools inspect")
    [ -e "$FAKE/down" ] && { echo "ERROR: failed to do request: i/o timeout" >&2; exit 1; }
    if [ -e "$FAKE/miss-\${6##*:}" ]; then cat "$FAKE/miss-\${6##*:}" >&2; exit 1; fi
    f="$(file "$6")"
    [ -e "$f" ] || { echo "ERROR: $6: not found" >&2; exit 1; }
    read -r digest commit < "$f"
    if [ "$5" = '{{.Manifest.Digest}}' ]; then echo "$digest"
    else echo "{\\"config\\":{\\"Labels\\":{\\"org.opencontainers.image.revision\\":\\"$commit\\"}}}"; fi ;;
  "buildx imagetools create") cp "$(file "$7")" "$(file "$6")" ;;
  push*) echo "sha256:$FAKE_BUILD \${2##*:}" > "$(file "$2")" ;;
esac
`;

  function setup() {
    const repo = tempDir();
    git(repo, "init", "-q");
    const commits = ["one", "two"].map((message) => {
      git(repo, "commit", "-q", "--allow-empty", "-m", message);
      return git(repo, "rev-parse", "HEAD");
    }) as [string, string];
    const fake = tempDir();
    mkdirSync(path.join(fake, "bin"));
    mkdirSync(path.join(fake, "registry"));
    writeFileSync(path.join(fake, "bin/docker"), FAKE_DOCKER);
    chmodSync(path.join(fake, "bin/docker"), 0o755);
    const publish = (commit: string, build: string) =>
      spawnSync(path.join(ROOT, "deploy/self-hosted/image/publish.sh"), ["local:ci", "registry.example.com/x", commit], {
        cwd: repo,
        encoding: "utf8",
        env: { ...process.env, PATH: `${path.join(fake, "bin")}:${process.env.PATH}`, FAKE: fake, FAKE_BUILD: build },
      });
    const tag = (name: string) => {
      const file = path.join(fake, "registry", name);
      return existsSync(file) ? readFileSync(file, "utf8").trim() : null;
    };
    return { repo, commits, fake, publish, tag };
  }

  it("publishes the commit and points main at it", () => {
    const { commits, publish, tag } = setup();
    const run = publish(commits[0], "a");
    expect(run.status, run.stderr).toBe(0);
    expect(tag(commits[0])).toBe(`sha256:a ${commits[0]}`);
    expect(tag("main")).toBe(tag(commits[0]));
  });

  it("run again with another build, keeps the commit's first image", () => {
    const { commits, publish, tag } = setup();
    publish(commits[0], "a");
    const run = publish(commits[0], "b");
    expect(run.status, run.stderr).toBe(0);
    expect(run.stdout).toContain("already published");
    expect(tag(commits[0])).toBe(`sha256:a ${commits[0]}`);
    expect(tag("main")).toBe(`sha256:a ${commits[0]}`);
  });

  it("moves main forward, and an older commit that finishes later doesn't move it back", () => {
    const { commits, publish, tag } = setup();
    publish(commits[1], "new");
    const late = publish(commits[0], "old");
    expect(late.status, late.stderr).toBe(0);
    expect(tag(commits[0])).toBe(`sha256:old ${commits[0]}`);
    expect(tag("main")).toBe(`sha256:new ${commits[1]}`);

    const forward = setup();
    forward.publish(forward.commits[0], "old");
    forward.publish(forward.commits[1], "new");
    expect(forward.tag("main")).toBe(`sha256:new ${forward.commits[1]}`);
  });

  it("pushes nothing when the registry can't say whether the commit is published", () => {
    const { commits, fake, publish } = setup();
    writeFileSync(path.join(fake, "down"), "");
    const run = publish(commits[0], "a");
    expect(run.status).toBe(1);
    expect(run.stderr).toContain("could not read");
    expect(readFileSync(path.join(fake, "calls"), "utf8")).not.toMatch(/^push/m);
  });

  // A "not found" that isn't about the tag asked for: a blob of a published image, or another tag.
  it.each(["ERROR: registry.example.com/x@sha256:0123: not found", "ERROR: registry.example.com/x:other: not found", "ERROR: failed to copy: config: not found"])(
    "does not read %j as an unpublished tag",
    (line) => {
      const { commits, fake, publish, tag } = setup();
      writeFileSync(path.join(fake, `miss-${commits[0]}`), `${line}\n`);
      expect(publish(commits[0], "a").status).toBe(1);
      expect(tag(commits[0])).toBeNull();

      // The same about `main`: it stays on the newer commit.
      const other = setup();
      other.publish(other.commits[1], "new");
      writeFileSync(path.join(other.fake, "miss-main"), `${line}\n`);
      expect(other.publish(other.commits[0], "old").status).toBe(1);
      expect(other.tag("main")).toBe(`sha256:new ${other.commits[1]}`);
    },
  );

  it("refuses to move main off a commit that isn't in this history", () => {
    const { commits, fake, publish, tag } = setup();
    const unrelated = `sha256:z ${"f".repeat(40)}`;
    writeFileSync(path.join(fake, "registry/main"), `${unrelated}\n`);
    expect(publish(commits[0], "a").status).toBe(1);
    expect(tag("main")).toBe(unrelated);
  });
});

describe(".github/workflows/image.yml", () => {
  const workflow = read(".github/workflows/image.yml");
  const [beforePublish, publishJob] = workflow.split(/^ {2}publish:$/m) as [string, string];

  it("runs for every input of the image", () => {
    const paths = [...(/paths: &inputs\n((?: {6}- .*\n)+)/.exec(workflow)?.[1] ?? "").matchAll(/- (.*)/g)].map((m) => m[1]!);
    expect(workflow).toMatch(/branches: \[main\]\n {4}paths: \*inputs/);
    const copied = [...read("deploy/self-hosted/Dockerfile").matchAll(/^COPY (.+) \S+$/gm)].flatMap((m) => m[1]!.split(" "));
    expect(copied).toContain("src");
    for (const source of copied) expect(paths.includes(source) || paths.includes(`${source}/**`), source).toBe(true);
    for (const own of [".github/workflows/image.yml", "deploy/self-hosted/Dockerfile", "deploy/self-hosted/Dockerfile.dockerignore", "deploy/self-hosted/compose.yaml", "deploy/self-hosted/image/**"]) {
      expect(paths).toContain(own);
    }
  });

  it("can write packages in the publish job only, which no pull request runs", () => {
    expect(beforePublish.replace(/^\s*#.*$/gm, "")).not.toMatch(/packages:/);
    expect(publishJob.match(/packages: write/g)).toHaveLength(1);
    expect(publishJob).toMatch(/^ {4}if: github\.event_name != 'pull_request' && github\.ref == 'refs\/heads\/main' && /m);
    expect(publishJob).not.toMatch(/docker (?:buildx )?build\b/);
  });

  // The steps of a job, in order: the text from one `- ` to the next.
  const steps = (job: string) => job.split(/^ {6}- /m).slice(1);
  const at = (job: string, pattern: RegExp) => steps(job).findIndex((s) => pattern.test(s));

  it("checks and smoke-tests the saved image before handing it over", () => {
    const save = at(beforePublish, /docker save "\$LOCAL_IMAGE" -o "\$RUNNER_TEMP\/image\.tar"$/m);
    const check = at(beforePublish, /^ {8}run: node deploy\/self-hosted\/image\/contents\.mjs "\$RUNNER_TEMP\/image\.tar"$/m);
    const smoke = at(beforePublish, /^ {8}run: deploy\/self-hosted\/image\/smoke\.sh "\$LOCAL_IMAGE"$/m);
    const upload = at(beforePublish, /^ {8}uses: actions\/upload-artifact@/m);
    expect(save).toBeGreaterThan(-1);
    expect(check).toBeGreaterThan(save);
    expect(smoke).toBeGreaterThan(check);
    expect(upload).toBeGreaterThan(smoke);
    // Neither can be skipped or fail quietly.
    for (const i of [check, smoke]) expect(steps(beforePublish)[i]).not.toMatch(/^ {8}(if|continue-on-error):/m);
    expect(steps(beforePublish)[upload]).not.toMatch(/always\(\)|failure\(\)/);
  });

  it("compares the loaded image's id with the tested one before it pushes", () => {
    const load = at(publishJob, /docker load/);
    const push = at(publishJob, /image\/publish\.sh/);
    expect(load).toBeGreaterThan(-1);
    expect(push).toBeGreaterThan(load);
    const step = steps(publishJob)[load]!;
    expect(step).toContain("TESTED_ID: ${{ needs.build.outputs.image_id }}");
    expect(step).not.toMatch(/continue-on-error/);
    expect(beforePublish).toContain("image_id: ${{ steps.build.outputs.image_id }}");

    // Run the step itself, the way the runner does, on an image with the tested id and on another.
    const script = /run: \|\n((?: {10}.*\n)+)/.exec(step)![1]!;
    const bin = tempDir();
    writeFileSync(path.join(bin, "docker"), `#!/usr/bin/env bash\n[ "$1" = image ] && echo sha256:tested\nexit 0\n`);
    chmodSync(path.join(bin, "docker"), 0o755);
    const run = (tested: string) =>
      spawnSync("bash", ["-e", "-c", script], {
        env: { NODE_ENV: "test", PATH: `${bin}:${process.env.PATH}`, RUNNER_TEMP: bin, LOCAL_IMAGE: "x", TESTED_ID: tested },
      }).status;
    expect(run("sha256:tested")).toBe(0);
    expect(run("sha256:another")).not.toBe(0);
    expect(run("")).not.toBe(0);
  });

  it("puts no ${{ }} value inside a shell step", () => {
    const scripts = [...workflow.matchAll(/^( +)run: \|\n((?:\1 {2}.*\n|\n)+)|^ +run: (?!\|)(.*)$/gm)].map((m) => m[2] ?? m[3]!);
    expect(scripts.length).toBeGreaterThanOrEqual(6);
    for (const script of scripts) expect(script).not.toContain("${{");
  });
});

// `up` and `run` build when the image isn't on the disk, and a build on the server took Docker down.
describe("the deploy commands in the READMEs", () => {
  const lines = ["deploy/self-hosted/README.md", "deploy/README.md"].flatMap((file) => read(file).split("\n"));

  it("start the service and the crawler with --no-build", () => {
    const ups = lines.filter((l) => /docker compose .*\bup -d\b/.test(l) && !/up -d db\b/.test(l));
    expect(ups.length).toBeGreaterThan(5);
    expect(ups.filter((l) => !l.includes("up -d --no-build"))).toEqual([]);
  });

  it("migrate only after checking that the images are on the disk", () => {
    const migrations = lines.flatMap((l, i) => (/docker compose run .*db:migrate/.test(l) ? [`${lines[i - 1]}\n${l}`] : []));
    expect(migrations.length).toBeGreaterThanOrEqual(4);
    for (const m of migrations) expect(m).toMatch(/docker image inspect \$\(docker compose .*config --images\).*&& \\\n/);
  });
});
