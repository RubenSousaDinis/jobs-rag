// Lets the event loop turn once after every test (PR 5ab, #61).
//
// A file whose tests are all synchronous (spawnSync, execFileSync) never returns to the event loop:
// vitest awaits only promises between them. Its worker then can't read the main process's replies,
// and vitest gives each reply 60 s. scripts/lesson-tags.test.ts blocked for 63 s on a busy machine,
// and `pnpm test` failed with `Timeout calling "onTaskUpdate"` and every test green. With this, only
// a single test that blocks for 60 s can do that.

import { afterEach } from "vitest";

// Kept from before any test installs fake timers, which would never fire it.
const nextTurn = setImmediate;

afterEach(() => new Promise<void>((resolve) => void nextTurn(resolve)));
