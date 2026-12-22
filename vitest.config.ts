// vitest settings. PR 1; PR 7 adds the components' .tsx tests (jsdom per file, by a comment).

import path from "node:path";
import { defineConfig } from "vitest/config";

export default defineConfig({
  resolve: {
    // Next resolves `server-only` itself; under vitest it is an empty module (src/test/server-only.ts).
    alias: {
      "server-only": path.resolve(__dirname, "src/test/server-only.ts"),
      // tsconfig's "@/*" path, which the components use.
      "@": path.resolve(__dirname, "src"),
    },
  },
  test: {
    environment: "node",
    include: ["src/**/*.test.ts", "src/**/*.test.tsx", "scripts/**/*.test.ts", "eval/**/*.test.ts"],
    // Without it, a file of synchronous tests can fail a green run (#61); the file says how.
    setupFiles: ["src/test/yield-between-tests.ts"],
    // postgres.js closes a connection after 1 s idle (it reads this variable; its default is never).
    env: { PGIDLE_TIMEOUT: "1" },
    // Database tests share one Postgres; running files in parallel is fine (each makes its own
    // database), but keep the timeout generous for the first migration on a cold container.
    testTimeout: 20_000,
  },
});
