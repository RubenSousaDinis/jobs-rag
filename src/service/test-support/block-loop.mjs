// Preloaded into a container command a test stops (`NODE_OPTIONS=--import=<this file>`), so the start
// command itself stays exactly what ships. PR 1i. On SIGUSR2 the process blocks its event loop until
// the file TEST_RELEASE_FILE exists: what a busy machine does to it, for as long as the test needs.
// shipped-process.ts is the other half of this.
//
// Plain JavaScript, because it loads before tsx does. NODE_OPTIONS reaches every node process of the
// command, a `tsx` wrapper too, so only the one running the script answers.

import { existsSync, writeSync } from "node:fs";

/** Past this the test is gone or stuck: exit, rather than leave a blocked process behind. */
const GIVE_UP_MS = 60_000;

if (/scripts\/(service|crawl-daily)\.ts$/.test(process.argv[1] ?? "")) {
  process.on("SIGUSR2", () => {
    // writeSync, not console.log: the line must be out before the loop stops.
    writeSync(1, "TEST: blocked\n");
    const cell = new Int32Array(new SharedArrayBuffer(4));
    const giveUp = Date.now() + GIVE_UP_MS;
    while (!existsSync(process.env.TEST_RELEASE_FILE ?? "")) {
      if (Date.now() > giveUp) {
        writeSync(1, "TEST: never released\n");
        process.exit(99);
      }
      Atomics.wait(cell, 0, 0, 10);
    }
    writeSync(1, "TEST: unblocked\n");
  });
  writeSync(1, `TEST: script pid ${process.pid}\n`);
}
