// What deploy/self-hosted ships, read from the files themselves so a test can't drift from them. No
// YAML parser is a dependency, so this reads the compose file's own shape: two-space service names
// under `services:`, four-space keys. The start commands: PR 1i.

import { readFileSync } from "node:fs";
import path from "node:path";

const DEPLOY = path.resolve(__dirname, "../../../deploy/self-hosted");

/** The direct keys of one service (4-space indent under `  <name>:`), as `key: value` strings. */
export function serviceKeys(text: string, service: string): Map<string, string> {
  const keys = new Map<string, string>();
  let inServices = false;
  let inService = false;
  for (const line of text.split("\n")) {
    if (/^\S/.test(line)) {
      inServices = line.startsWith("services:");
      inService = false;
      continue;
    }
    if (!inServices) continue;
    const name = line.match(/^ {2}([\w-]+):\s*$/);
    if (name) {
      inService = name[1] === service;
      continue;
    }
    const key = line.match(/^ {4}([\w-]+):\s*(.*?)\s*$/);
    if (inService && key) keys.set(key[1]!, key[2]!);
  }
  return keys;
}

/** One service's lines (everything indented under `  <name>:`), comments dropped. */
export function serviceBlock(text: string, service: string): string[] {
  const out: string[] = [];
  let inServices = false;
  let inService = false;
  for (const line of text.split("\n")) {
    if (/^\S/.test(line)) {
      inServices = line.startsWith("services:");
      inService = false;
      continue;
    }
    if (!inServices) continue;
    const name = line.match(/^ {2}([\w-]+):\s*$/);
    if (name) {
      inService = name[1] === service;
      continue;
    }
    if (inService && line.trim() && !line.trim().startsWith("#")) out.push(line);
  }
  return out;
}

/** An exec-form command (`["node", "x.ts"]`). The shell form throws: a shell would sit between Docker's signal and the process. */
function execForm(value: string | undefined, where: string): string[] {
  if (!value?.startsWith("[")) throw new Error(`${where} is not an exec-form command: ${value}`);
  return JSON.parse(value) as string[];
}

/**
 * The command a container of compose.yaml's `service` runs: its own `command:`, or else the image's
 * CMD. Throws on an entrypoint, which would change what runs and which this doesn't read.
 */
export function shippedCommand(service: "service" | "crawler"): string[] {
  const keys = serviceKeys(readFileSync(path.join(DEPLOY, "compose.yaml"), "utf8"), service);
  const dockerfile = readFileSync(path.join(DEPLOY, "Dockerfile"), "utf8");
  if (!keys.has("image")) throw new Error(`service ${service} not found in compose.yaml`);
  if (keys.has("entrypoint") || /^ENTRYPOINT/m.test(dockerfile)) throw new Error("an entrypoint is set: teach shippedCommand to read it");
  if (keys.has("command")) return execForm(keys.get("command"), `compose.yaml ${service}.command`);
  return execForm([...dockerfile.matchAll(/^CMD\s+(.*)$/gm)].at(-1)?.[1], "the Dockerfile's CMD");
}
