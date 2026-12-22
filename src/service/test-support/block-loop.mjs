// Preloaded into a container command a test stops (`NODE_OPTIONS=--import=<this file>`), so the start command
// itself stays exactly what ships. PR 1i. On SIGUSR2 the process blocks its event loop once, for
// TEST_BLOCK_LOOP_MS: what a busy machine does to it, at a moment the test picks.
//
// Plain JavaScript: it loads before tsx does, and in the image, which has no test files (it is
// mounted there). NODE_OPTIONS reaches every node process of the command, the tsx wrapper too, so
// only the one running the script answers.

import { writeSync } from "node:fs";

if (/scripts\/(service|crawl-daily)\.ts$/.test(process.argv[1] ?? "")) {
  process.on("SIGUSR2", () => {
    // writeSync, not console.log: a pipe is written asynchronously on some platforms, and the
    // loop is about to stop.
    writeSync(1, "TEST: blocked\n");
    Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, Number(process.env.TEST_BLOCK_LOOP_MS));
    writeSync(1, "TEST: unblocked\n");
  });
  writeSync(1, `TEST: script pid ${process.pid}\n`);
}
