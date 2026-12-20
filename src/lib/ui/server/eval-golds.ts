// The gold files /eval can join a series to, with their version as built (design 12 handoff 5.3).
// PR 12c. A series' questions are shown only when its saved gold version is the file's version now.

import { readFileSync } from "node:fs";
import path from "node:path";
import { GOLD_FIXTURE } from "../../../../eval/gold-fixture";
import { GOLD_REAL } from "../../../../eval/gold-real";
import { goldAndLabelsVersion, LABELS_FILE, parseLabels } from "../../../../eval/labels";
import { labelledRound } from "../../../../eval/real";
import { goldVersion } from "../../../../eval/score";
import type { GoldSet } from "../eval-page";

/**
 * The fixture's gold file, and since PR 6d the snapshot's: the labelled round's questions (the slim
 * 15 while only they are labelled), each with the job ids graded 1 or 2 as its answers. Job ids and
 * the questions' own words only, no ad text. Reads the files from the working directory.
 */
export function currentGolds(): GoldSet[] {
  const fixture: GoldSet = { corpus: "fixture", version: goldVersion(path.join("eval", "gold-fixture.ts")), queries: GOLD_FIXTURE };
  const labels = parseLabels(readFileSync(LABELS_FILE, "utf8"), GOLD_REAL);
  if (labels.labels.length === 0) return [fixture];
  const round = labelledRound(labels);
  const queries = round.gold.map((q) => ({
    id: q.id,
    group: q.group,
    query: q.query,
    ...(q.filters ? { filters: q.filters } : {}),
    answers: labels.labels.filter((l) => l.q === q.id && l.grade >= 1).map((l) => l.job),
  }));
  return [fixture, { corpus: "snapshot", version: goldAndLabelsVersion(), queries }];
}
