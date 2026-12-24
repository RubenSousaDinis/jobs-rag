// Checks the search service's image before it becomes public. PR 1j (#94).
//
//   node deploy/self-hosted/image/contents.mjs <image.tar from `docker save`>
//
// Reads the saved file, not a running container: that file is what gets pushed, and it has every
// layer. A file added in one layer and deleted in a later one is gone from the container, but
// anyone who pulls a public image can still read it.
//
// What it checks, in every layer:
//   /app, outside node_modules   only files of this commit, byte for byte; no fixtures, no docs
//   the whole image              no `.env*`, no `.git`
//   the same, not node_modules   no file with the name of a credential or a private key
//   settings, labels, history    no secret by its name (`X_TOKEN=...`) or by a known format
//
// What it can't see: a secret inside a file outside /app or in a package (those are checked by name
// only), and one in the settings with an ordinary name and no known format. The Dockerfile takes no
// secret and the workflow gives the build none.
//
// Imports only node: built-ins, so the workflow runs it with no install. Needs `tar` and `git`.

import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { closeSync, createReadStream, lstatSync, mkdirSync, mkdtempSync, openSync, readFileSync, readSync, rmSync, statSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { createGzip } from "node:zlib";

/** What the Dockerfile puts in /app. Anything else at the top level fails. */
export const APP_TOP_LEVEL = ["drizzle", "node_modules", "package.json", "pnpm-lock.yaml", "scripts", "seeds", "src", "tsconfig.json"];

// "pdf-fixtures.ts" and "test-fixtures/" are fixtures; "fixture-vectors.ts" is the code `pnpm embed`
// imports to read them.
const FIXTURE = /(^|[-_.])fixtures?(\.|$)/i;
const DOC = /^docs?$|\.mdx?$/i;

// By name, not content. ".pem" and ".key" may be public halves, so a file the base image really needs
// goes in ALLOWED by its exact path, with the reason.
const CREDENTIAL = /^(\.npmrc|\.yarnrc\.yml|[._]netrc|\.pgpass|\.pypirc|\.git-credentials|id_(rsa|dsa|ecdsa|ed25519)|.*\.(pem|key|p12|pfx|ppk))$/i;
const CREDENTIAL_PATH = /(^|\/)(\.docker\/config\.json|\.aws\/credentials|\.config\/gh\/hosts\.yml)$/;
const ALLOWED = new Set([]);

/**
 * What is wrong with one path of a layer (no leading slash), or null.
 *
 * `.env*` and `.git` fail anywhere. The other rules leave node_modules out: a package there comes
 * from npm, already public (ours at the hash in pnpm-lock.yaml), and ships its own README and docs.
 */
export function pathProblem(file) {
  const parts = file.split("/").filter((p) => p && p !== ".");
  if (parts.some((p) => /^\.env/i.test(p))) return "an .env file";
  if (parts.includes(".git")) return "git data";
  const inPackage = parts.includes("node_modules");
  const isCredential = CREDENTIAL.test(parts.at(-1) ?? "") || CREDENTIAL_PATH.test(parts.join("/"));
  if (isCredential && !inPackage && !ALLOWED.has(parts.join("/"))) return "a credentials file";
  if (parts[0] !== "app" || parts.length === 1) return null;
  if (!APP_TOP_LEVEL.includes(parts[1])) return "not something the Dockerfile copies";
  if (inPackage) return null;
  if (parts.some((p) => FIXTURE.test(p))) return "a fixture";
  if (parts.some((p) => DOC.test(p))) return "a doc";
  return null;
}

const SECRET_NAME = String.raw`[\w.-]*(?:secret|token|passw(?:or)?d|api[_-]?key|private[_-]?key|credential|database_url)[\w.-]*`;
// Any character may come before the name (`;`, `:`, a quote) and a quote before the value. Empty
// values pass.
const SECRET_ASSIGNMENT = new RegExp(String.raw`(?<![\w.-])(${SECRET_NAME})=["']?(?=[^\s"'])`, "gi");
const SECRET_VALUES = [
  ["a GitHub token", /\bgh[pousr]_\w{20,}|\bgithub_pat_\w{20,}/],
  ["an Anthropic key", /\bsk-ant-[\w-]{8,}/],
  ["a Voyage key", /\bpa-[\w-]{30,}/],
  ["an AWS key", /\bAKIA[0-9A-Z]{16}\b/],
  ["a private key", /-----BEGIN [A-Z ]*PRIVATE KEY/],
  ["an authorization header", /\bauthorization["']?\s*[:=]\s*["']?(?:bearer|basic|token)\s+[^\s"']/i],
  ["a URL with a password", /\b[a-z][a-z0-9+]*:\/\/[^\s/:@]*:[^\s/@]+@/i],
];

/**
 * Secrets in the image's settings, labels and build history: whoever pulls the image can read them.
 * Names where each one is and never prints its value, because the workflow's log is public too.
 */
export function configProblems(config) {
  const texts = [
    ...(config.config?.Env ?? []).map((text, i) => [`Env[${i}]`, text]),
    ...Object.entries(config.config?.Labels ?? {}).map(([k, v]) => ["a label", `${k}=${v}`]),
    ...["Cmd", "Entrypoint"].map((k) => [k, (config.config?.[k] ?? []).join(" ")]),
    ...(config.history ?? []).map((h, i) => [`history[${i}]`, `${h.created_by ?? ""} ${h.comment ?? ""}`]),
  ];
  const problems = [];
  for (const [where, text] of texts) {
    for (const m of text.matchAll(SECRET_ASSIGNMENT)) problems.push(`${where}: sets ${m[1]}`);
    for (const [what, pattern] of SECRET_VALUES) if (pattern.test(text)) problems.push(`${where}: holds ${what}`);
  }
  return problems;
}

/** The hash git gives a file with this content. */
export function gitBlobHash(content) {
  return createHash("sha1").update(`blob ${content.length}\0`).update(content).digest("hex");
}

const run = (cmd, args, opts = {}) => execFileSync(cmd, args, { encoding: "utf8", maxBuffer: 1 << 28, ...opts });

/** Path -> blob hash of every file in the commit that is checked out. */
function committedFiles(repo) {
  const files = new Map();
  for (const entry of run("git", ["-C", repo, "ls-tree", "-r", "-z", "HEAD"]).split("\0")) {
    const m = /^\d+ blob (\w+)\t(.+)$/s.exec(entry);
    if (m) files.set(m[2], m[1]);
  }
  return files;
}

/** A layer's size as the registry stores it: gzipped here, or as it is when already gzipped. */
async function compressedSize(file) {
  const magic = Buffer.alloc(2);
  const fd = openSync(file, "r");
  readSync(fd, magic, 0, 2, 0);
  closeSync(fd);
  if (magic[0] === 0x1f && magic[1] === 0x8b) return statSync(file).size;
  let bytes = 0;
  for await (const chunk of createReadStream(file).pipe(createGzip())) bytes += chunk.length;
  return bytes;
}

/** Reads a `docker save` file and returns its problems, its layers and what is at /app's top level. */
export async function inspectImage(tarFile, repo) {
  const dir = mkdtempSync(path.join(os.tmpdir(), "image-contents-"));
  try {
    const image = path.join(dir, "image");
    mkdirSync(image);
    run("tar", ["-xf", tarFile, "-C", image]);
    const [manifest, ...others] = JSON.parse(readFileSync(path.join(image, "manifest.json"), "utf8"));
    if (others.length > 0) throw new Error("the file holds more than one image");
    const config = JSON.parse(readFileSync(path.join(image, manifest.Config), "utf8"));
    const committed = committedFiles(repo);
    const built = (config.history ?? []).filter((h) => !h.empty_layer);

    const problems = configProblems(config);
    const layers = [];
    const top = new Map();
    for (const [i, name] of manifest.Layers.entries()) {
      const layer = path.join(image, name);
      const entries = run("tar", ["-tf", layer]).split("\n").filter(Boolean).map((p) => p.replace(/^\.?\//, ""));
      const files = entries.filter((p) => !p.endsWith("/"));
      for (const p of entries) {
        const problem = pathProblem(p);
        if (problem) problems.push(`layer ${i}: /${p}: ${problem}`);
      }
      for (const p of files) {
        const under = /^app\/([^/]+)/.exec(p)?.[1];
        if (under) top.set(under, (top.get(under) ?? 0) + 1);
      }

      // Outside node_modules, only the commit's own files, byte for byte: the repo already publishes those.
      const ours = files.filter((p) => p.startsWith("app/") && !p.split("/").includes("node_modules"));
      if (ours.length > 0) {
        const out = path.join(dir, `layer-${i}`);
        mkdirSync(out);
        run("tar", ["-xf", layer, "-C", out, "--exclude", "app/node_modules", "app"]);
        for (const p of ours) {
          const file = path.join(out, p);
          const hash = committed.get(p.slice("app/".length));
          if (!hash) problems.push(`layer ${i}: /${p}: not in the commit`);
          else if (!lstatSync(file).isFile() || gitBlobHash(readFileSync(file)) !== hash) problems.push(`layer ${i}: /${p}: differs from the commit`);
        }
      }
      layers.push({ files: files.length, compressed: await compressedSize(layer), from: built[i]?.created_by ?? "?" });
    }
    return { problems, layers, top };
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

const mb = (bytes) => `${(bytes / 1e6).toFixed(1)} MB`.padStart(9);

async function main() {
  const tarFile = process.argv[2];
  if (!tarFile) throw new Error("usage: node contents.mjs <image.tar>");
  const { problems, layers, top } = await inspectImage(tarFile, process.cwd());
  console.log("top level of /app (files in all layers):");
  for (const [name, count] of [...top].sort()) console.log(`  ${name}  ${count}`);
  console.log("layers, gzipped:");
  for (const l of layers) console.log(`  ${mb(l.compressed)}  ${String(l.files).padStart(6)} files  ${l.from.replace(/\s+/g, " ").slice(0, 90)}`);
  console.log(`  ${mb(layers.reduce((sum, l) => sum + l.compressed, 0))}  total`);
  if (problems.length > 0) {
    console.error(`error: ${problems.length} thing(s) that must not be in a public image:`);
    for (const p of problems) console.error(`  ${p}`);
    process.exit(1);
  }
  console.log("ok: /app outside node_modules is this commit's own files, no fixtures or docs; no .env or .git in any layer;");
  console.log("    no credential file by name outside node_modules; no secret recognised in the settings, labels or history");
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) await main();
