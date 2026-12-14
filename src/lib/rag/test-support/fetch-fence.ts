// Preloaded (`node --import`) into scripts that tests spawn: every network request is refused and
// announced on stdout, so a test can prove a run made no Voyage call, and a bug can't make one.

globalThis.fetch = (async () => {
  console.log("FENCE: a network request was attempted and blocked");
  throw new Error("fetch fence: no network in tests");
}) as typeof globalThis.fetch;
