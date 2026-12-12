// drizzle-kit settings: where the schema is and where generated migrations go. PR 1.

import { defineConfig } from "drizzle-kit";
import { resolveDatabaseUrl } from "./src/lib/db/config";

export default defineConfig({
  dialect: "postgresql",
  schema: "./src/lib/db/schema.ts",
  out: "./drizzle",
  schemaFilter: ["public", "eval"],
  // Only used by drizzle-kit commands that connect (studio, introspect). Migrations run through
  // `pnpm db:migrate` so they share the app's driver.
  dbCredentials: { url: resolveDatabaseUrl(process.env) },
  strict: true,
});
