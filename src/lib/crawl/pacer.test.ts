import { describe, expect, it } from "vitest";
import { createPacer, MIN_GAP_MS, pacedFetch } from "./pacer";
import { VirtualClock } from "./test-support/virtual-clock";

describe("createPacer", () => {
  it("spaces starts by at least MIN_GAP_MS, even when callers ask at the same moment", async () => {
    const clock = new VirtualClock(0);
    const pacer = createPacer(clock);
    const starts: number[] = [];
    const task = async () => {
      await pacer.acquire();
      starts.push(clock.now());
    };
    await clock.run(Promise.all([task(), task(), task(), task()]));
    expect(starts).toEqual([0, MIN_GAP_MS, 2 * MIN_GAP_MS, 3 * MIN_GAP_MS]);
  });

  it("does not wait when the last start is long past", async () => {
    const clock = new VirtualClock(0);
    const pacer = createPacer(clock);
    await clock.run(pacer.acquire());
    await clock.run(clock.sleep(10_000));
    const before = clock.now();
    await clock.run(pacer.acquire());
    expect(clock.now()).toBe(before);
  });

  it("pacedFetch waits for the pacer before each request", async () => {
    const clock = new VirtualClock(0);
    const starts: number[] = [];
    const fake: typeof fetch = async () => {
      starts.push(clock.now());
      return new Response("");
    };
    const paced = pacedFetch(fake, createPacer(clock, 100));
    await clock.run(Promise.all([paced("a"), paced("b"), paced("c")]));
    expect(starts).toEqual([0, 100, 200]);
  });
});
