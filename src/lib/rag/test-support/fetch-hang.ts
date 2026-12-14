// Preloaded (`--import`) into a script a test spawns: every network request hangs for ever, after
// one line on stdout. A crawl that reaches its first embed call stays there, holding the crawl lock,
// until the test stops it. Nothing leaves the machine.

globalThis.fetch = (() => {
  console.log("FENCE: a network request was attempted and is held for ever");
  return new Promise<Response>(() => {});
}) as typeof globalThis.fetch;
