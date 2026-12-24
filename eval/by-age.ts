// The fixture eval split by the age of the ads (PR 5q, PRD 008). Pure.
//
// The gold set was labelled without regard to age, so "right answers in the top 5" mixes two things
// once search() ranks old ads lower: answers the rule moves on purpose, and answers it must not
// touch. PRD 008's criterion is about the second kind, so the run prints them apart. `pnpm eval
// --corpus fixture` prints the split; add `--stale-factor 1` for the same run without the rule.
//
// An answer's age is its own posting date, as the criterion says. The ranking rule looks at every
// retrieved copy of an ad (group.ts, demoteStale), so the two can disagree about one ad.

import { STALE_AFTER_DAYS } from "../src/lib/rag/group";

/** The rank PRD 008 counts to. */
export const AGE_TOP = 5;

export interface AgedQuery {
  answers: readonly string[];
  /** Per answer: its rank, or null when it was not returned. */
  ranks: readonly (number | null)[];
  /** The posting dates of the first K cards, as the card carries them. */
  posted: readonly (string | null)[];
}

export interface AgeSplit {
  /** Right answers posted at most STALE_AFTER_DAYS ago, or with no date (the rule leaves those alone). */
  recent: { answers: number; inTop: number };
  old: { answers: number; inTop: number };
  cards: { shown: number; old: number };
}

export function isOld(at: Date | null, now: Date): boolean {
  return at !== null && now.getTime() - at.getTime() > STALE_AFTER_DAYS * 86_400_000;
}

export function byAge(queries: readonly AgedQuery[], postedAt: ReadonlyMap<string, Date | null>, now: Date): AgeSplit {
  const split: AgeSplit = { recent: { answers: 0, inTop: 0 }, old: { answers: 0, inTop: 0 }, cards: { shown: 0, old: 0 } };
  for (const q of queries) {
    q.answers.forEach((id, i) => {
      const at = postedAt.get(id);
      if (at === undefined) throw new Error(`gold answer ${id} is not in the corpus`);
      const side = isOld(at, now) ? split.old : split.recent;
      const rank = q.ranks[i] ?? null;
      side.answers++;
      if (rank !== null && rank <= AGE_TOP) side.inTop++;
    });
    for (const p of q.posted) {
      split.cards.shown++;
      if (isOld(p === null ? null : new Date(p), now)) split.cards.old++;
    }
  }
  return split;
}

/** The two lines the eval prints. `k`: how many cards of each query `posted` holds. */
export function formatByAge({ recent, old, cards }: AgeSplit, k: number): string[] {
  const answers = recent.answers + old.answers;
  const inTop = recent.inTop + old.inTop;
  const share = answers === 0 ? "0.0" : ((inTop / answers) * 100).toFixed(1);
  return [
    `right answers in the top ${AGE_TOP}: ${inTop} of ${answers} (${share}%) · posted ≤ ${STALE_AFTER_DAYS} days ago ${recent.inTop} of ${recent.answers} · posted > ${STALE_AFTER_DAYS} days ago ${old.inTop} of ${old.answers}`,
    `cards posted > ${STALE_AFTER_DAYS} days ago in the top ${k}s: ${cards.old} of ${cards.shown}`,
  ];
}
