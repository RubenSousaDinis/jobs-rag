// Guard for #162: the self-hosted server runs cgroup v1, where each container's memcg gets its own
// memory.swappiness at creation (60) and ignores the host's vm.swappiness. Without
// `mem_swappiness: 1` in compose, the kernel swaps Postgres's shared buffers to the spinning disks
// and live searches miss the service's 4 s deadline (#158).

import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { DEFAULT_PREWARM_INTERVAL_SECONDS } from "../src/service/keep-warm";
import { serviceBlock, serviceKeys } from "../src/service/test-support/shipped-command";

const COMPOSE = path.resolve(__dirname, "../deploy/self-hosted/compose.yaml");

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

// A container gets only the variables its `environment:` lists, so one missing here can't be set
// from .env at all (PR 1h).
it("passes the warm-up interval to the service, with the service's own default", () => {
  const block = serviceBlock(readFileSync(COMPOSE, "utf8"), "service").join("\n");
  expect(block).toContain(
    `SEARCH_SERVICE_PREWARM_INTERVAL_SECONDS: \${SEARCH_SERVICE_PREWARM_INTERVAL_SECONDS:-${DEFAULT_PREWARM_INTERVAL_SECONDS}}`,
  );
});

// #184: a failed search has to be diagnosable after the fact. Docker's json-file driver with no
// options keeps everything forever (or whatever the host's daemon.json says); the services that
// answer searches and crawl get a known, rotated budget instead: 3 files of 10 MB.
describe("log retention", () => {
  const text = readFileSync(COMPOSE, "utf8");

  it.each(["service", "crawler"])("%s keeps its log in rotated json-file files, 10m x 3", (svc) => {
    const block = serviceBlock(text, svc).join("\n");
    expect(block, `service ${svc} not found`).toContain("image:");
    expect(block).toMatch(/^ {4}logging:\n {6}driver: json-file\n {6}options:\n {8}max-size: "10m"\n {8}max-file: "3"$/m);
  });
});
