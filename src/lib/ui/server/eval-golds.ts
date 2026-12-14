// The gold files /eval can join a series to, with their version as built (design 12 handoff 5.3).
// PR 12c. A series' questions are shown only when its saved gold version is the file's version now.

import path from "node:path";
import { GOLD_FIXTURE } from "../../../../eval/gold-fixture";
import { goldVersion } from "../../../../eval/score";
import type { GoldSet } from "../eval-page";

/** `snapshot` joins when PR 6b adds its gold file. Reads the file from the working directory. */
export function currentGolds(): GoldSet[] {
  return [{ corpus: "fixture", version: goldVersion(path.join("eval", "gold-fixture.ts")), queries: GOLD_FIXTURE }];
}
