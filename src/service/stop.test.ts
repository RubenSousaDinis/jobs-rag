// `docker stop` with a search in flight, on a busy machine: the caller still gets an answer. PR 1i.
// The command is the one the image ships, read from the Dockerfile and compose.yaml. It must be the
// service's own process: a wrapper in between (the `tsx` command) sends SIGKILL about 60 ms after
// the signal if the service, busy, hasn't reacted by then (issue #60).

import { afterAll, beforeAll, expect, it } from "vitest";
import { createTestDatabase, type TestDatabase } from "../lib/db/test-support/db";
import { shippedCommand } from "./test-support/shipped-command";
import { stopWithSearchInFlight } from "./test-support/stop-in-flight";

let db: TestDatabase;

beforeAll(async () => {
  db = await createTestDatabase("svcstop");
}, 60_000);

afterAll(async () => {
  await db?.drop();
});

it("SIGTERM to the container's command: the search in flight is answered, then exit 0", async () => {
  // Busy for a second: many times the wrapper's 60 ms, so a wrapper loses the answer on a slow
  // machine too. The correct command has nothing to race, however long the block.
  const { status, code, out } = await stopWithSearchInFlight(shippedCommand("service"), db, 1_000);
  // 503 is the service's own answer when a search passes its 4 s limit, which a machine under heavy
  // load can cause. A cut connection is null.
  expect([200, 503], out).toContain(status);
  expect(code, out).toBe(0);
}, 120_000);
