// A clock for tests where time only moves when every pending task is waiting on a timer. PR 3.
//
// `sleep(ms)` parks the caller until virtual time reaches now + ms. `run(promise)` drives the
// clock: it lets real I/O (database queries) settle, then jumps to the earliest timer. Waits that
// take seconds in production take microseconds here, and their order is exact.

import type { Clock } from "../../ashby/client";

export class VirtualClock implements Clock {
  private current: number;
  private timers: { at: number; seq: number; resolve: () => void }[] = [];
  private seq = 0;

  constructor(start = Date.UTC(2026, 11, 12)) {
    this.current = start;
  }

  now(): number {
    return this.current;
  }

  sleep(ms: number): Promise<void> {
    return new Promise((resolve) => {
      this.timers.push({ at: this.current + Math.max(0, ms), seq: this.seq++, resolve });
    });
  }

  async run<T>(promise: Promise<T>): Promise<T> {
    let settled = false;
    promise.then(
      () => (settled = true),
      () => (settled = true),
    );
    while (!settled) {
      // Let microtasks and real I/O progress before deciding nothing else can run.
      await new Promise((r) => setTimeout(r, 1));
      if (settled) break;
      if (this.timers.length === 0) continue;
      this.timers.sort((a, b) => a.at - b.at || a.seq - b.seq);
      const next = this.timers.shift();
      if (!next) continue;
      this.current = Math.max(this.current, next.at);
      next.resolve();
    }
    return promise;
  }
}
