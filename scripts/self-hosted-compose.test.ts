// Guard for #162: the self-hosted server runs cgroup v1, where each container's memcg gets its own
// memory.swappiness at creation (60) and ignores the host's vm.swappiness. Without
// `mem_swappiness: 1` in compose, the kernel swaps Postgres's shared buffers to the spinning disks
// and live searches miss the service's 4 s deadline (#158). No YAML parser is a dependency, so this
// reads the compose file's own shape: two-space service names under `services:`, four-space keys.

import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const COMPOSE = path.resolve(__dirname, "../deploy/self-hosted/compose.yaml");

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

describe("serviceKeys", () => {
  const sample = [
    "services:",
    "  db:",
    "    # mem_swappiness: 1 in a comment is not a key",
    "    image: postgres",
    "    healthcheck:",
    "      mem_swappiness: 1",
    "  service:",
    "    mem_swappiness: 1",
    "volumes:",
    "  db:",
    "    mem_swappiness: 1",
  ].join("\n");

  it("reads only the direct keys of the named service", () => {
    expect(serviceKeys(sample, "service").get("mem_swappiness")).toBe("1");
    const db = serviceKeys(sample, "db");
    expect(db.get("image")).toBe("postgres");
    expect(db.has("mem_swappiness")).toBe(false);
  });
});

describe("deploy/self-hosted/compose.yaml", () => {
  const text = readFileSync(COMPOSE, "utf8");

  it.each(["db", "service"])("pins mem_swappiness to 1 on %s (cgroup v1 ignores the host's)", (svc) => {
    const keys = serviceKeys(text, svc);
    expect(keys.has("image"), `service ${svc} not found`).toBe(true);
    expect(keys.get("mem_swappiness")).toBe("1");
  });
});
