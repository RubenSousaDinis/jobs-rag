// The suite's setup file lets the event loop turn between tests (PR 5ab, #61). Both tests are
// synchronous on purpose: without the setup file, vitest runs them back to back and the immediate
// set by the first has not fired when the second starts.

import { expect, it } from "vitest";

let turned = false;

it("a synchronous test leaves work for the event loop", () => {
  setImmediate(() => (turned = true));
  expect(turned).toBe(false);
});

it("the event loop has turned before the next synchronous test", () => {
  expect(turned).toBe(true);
});
