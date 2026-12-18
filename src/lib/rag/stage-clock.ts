// A search's stages as they happen (PR 5i, issue #68). `search()` returns its timings only when it
// finishes; a search that hits the service's deadline is discarded, and with it the one fact the
// log needs: which stage was still running. The clock records each stage's start and end the
// moment they happen, so the service can read it at any time, finished or not.

import type { Stage } from "./search-schema";

/** A stage as the clock saw it. `ms` is its duration, or, while it runs, the time it has run so far. */
export interface StageReading {
  stage: Stage;
  ms: number;
  running: boolean;
}

export class StageClock {
  private readonly started: number;
  private readonly stages = new Map<Stage, { start: number; end: number | null }>();

  constructor(private readonly now: () => number = () => performance.now()) {
    this.started = now();
  }

  start(stage: Stage): void {
    this.stages.set(stage, { start: this.now(), end: null });
  }

  /** Ends `stage` and returns its duration, rounded to 0.1 ms (the result's `timings` precision). */
  end(stage: Stage): number {
    const s = this.stages.get(stage);
    if (!s) throw new Error(`stage ${stage} ended without starting`);
    s.end = this.now();
    return round1(s.end - s.start);
  }

  /** Milliseconds since the clock was made: the search's age. */
  elapsed(): number {
    return round1(this.now() - this.started);
  }

  /** Every stage started so far, in the order it started. */
  read(): StageReading[] {
    const at = this.now();
    return [...this.stages.entries()]
      .sort((a, b) => a[1].start - b[1].start)
      .map(([stage, s]) => ({ stage, ms: round1((s.end ?? at) - s.start), running: s.end === null }));
  }
}

const round1 = (ms: number) => Math.round(ms * 10) / 10;

/**
 * The service's one line per search, e.g. `search 2385ms: embed 310 · terms 40 · details 1100`, or
 * at the deadline `search deadline 4000ms: embed 310 · text 3600+ (running)`. Stage names and
 * numbers only: nothing a visitor sent can reach it.
 */
export function formatStageLine(outcome: "ok" | "deadline" | "error", totalMs: number, stages: readonly StageReading[]): string {
  const head = outcome === "ok" ? "search" : `search ${outcome}`;
  const parts = stages.map((s) => `${s.stage} ${Math.round(s.ms)}${s.running ? "+ (running)" : ""}`);
  return `${head} ${Math.round(totalMs)}ms${parts.length ? `: ${parts.join(" · ")}` : ""}`;
}
