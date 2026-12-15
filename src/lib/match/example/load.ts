// Reads the example /match/example shows (example.ts says which one). PR 10j.
//
// The fallback is a static import, so the build bundles it and a missing or broken one fails the
// build. Today's file is read from disk if present: the daily run (PRD 006 option b, a later PR)
// writes it there, or replaces `readToday` with its own store.

import "server-only";
import { readFileSync } from "node:fs";
import path from "node:path";
import { pickExample, type ExampleFile } from "./example";
import fallback from "./fallback.json";

/** The JSON `read` returns, or null when it throws (a missing file) or is not JSON. */
export function jsonOrNull(read: () => string): unknown {
  try {
    return JSON.parse(read()) as unknown;
  } catch {
    return null;
  }
}

/**
 * Today's example, where the daily run will put it (data/match-example/today.json), or null.
 * One static path expression, so the build traces this file only, not the whole project.
 */
export function readTodayFile(): unknown {
  return jsonOrNull(() => readFileSync(path.join(process.cwd(), "data", "match-example", "today.json"), "utf8"));
}

export function loadExample(now: Date, readToday: () => unknown = readTodayFile): ExampleFile {
  return pickExample(readToday(), fallback, now);
}
