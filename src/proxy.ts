// Runs before each of the six pages, to count that it was loaded. PR 13e, #10.
//
// Here and not in the pages, because some are built ahead and served with no page code run. It
// changes nothing about the answer: it returns nothing, and the count is left to `waitUntil`.

import type { NextFetchEvent, NextRequest } from "next/server";
import { countPageLoad } from "./lib/page-loads/counter";

export function proxy(request: NextRequest, event: NextFetchEvent): void {
  event.waitUntil(countPageLoad(request));
}

export const config = {
  // Written out because Next reads it at build time. countable.ts has the same six pages, and the test compares both.
  matcher: ["/", "/search", "/match", "/match/example", "/about", "/eval"],
};
