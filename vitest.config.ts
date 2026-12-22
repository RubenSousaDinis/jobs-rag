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
    // postgres.js reads this: close a connection after 1 s idle (its default is never). One suite's
    // idle pools peaked at 62 to 77 of Postgres' 100 connections, so a second suite on the same
    // server was refused some and real tests failed. With this, 38 to 48 (PR 5ab).
    env: { PGIDLE_TIMEOUT: "1" },
    // Database tests share one Postgres; running files in parallel is fine (each makes its own
    // database), but keep the timeout generous for the first migration on a cold container.
    // These two only catch a hang. 60 s because beside another suite a healthy test passed 20 s
    // (PR 5ab); a test about a time limit sets its own.
    testTimeout: 60_000,
    hookTimeout: 60_000,
  },
});
