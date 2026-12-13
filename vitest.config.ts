// vitest settings. PR 1.

import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    environment: "node",
    include: ["src/**/*.test.ts", "scripts/**/*.test.ts", "eval/**/*.test.ts"],
    // Database tests share one Postgres; running files in parallel is fine (each makes its own
    // database), but keep the timeout generous for the first migration on a cold container.
    testTimeout: 20_000,
  },
});
