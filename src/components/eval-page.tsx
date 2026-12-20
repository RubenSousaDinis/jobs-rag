// The body of /eval (design 12 handoff 3.2 to 3.13, 6.2, 7, 8). PR 12c.
//
// A server component with no state: the saved rows, the tried entries and the gold sets come in as
// props, so a test renders any file (empty, fifty runs, an unknown mode) without touching the real
// one. Every number is read from them or from the constants in eval-page.ts. Text from a row or the
// gold file is rendered as text, never as HTML.

import type { ReactNode } from "react";
import { pooledMetrics, questionCount, type SavedRow } from "../../eval/results";
import { DEPTH, K } from "../../eval/score";
import type { TriedEntry } from "../../eval/tried";
import type { GoldQuery } from "../../eval/gold-fixture";
import {
  corpusKnown,
  corpusWhat,
  countOf,
  cutAtWord,
  dec3,
  dec4,
  filterLabels,
  GROUP_KEYS,
  GROUP_NAMES,
  GROUP_WHAT,
  goldFor,
  inWords,
  isNum,
  MISSED_CUT,
  MODE_NAMES,
  modeInWords,
  modesWithRun,
  MOVED_SHOWN,
  movedSince,
  movesBy,
  mrrChange,
  missWords,
  n,
  NONE_FOUND_SHOWN,
  ordinal,
  pct,
  plural,
  pointsChange,
  QUESTION_CUT,
  rankLine,
  ranksWords,
  scoreQuestion,
  seriesName,
  seriesOf,
  SHOWN_RUNS,
  stripCells,
  tableModes,
  takeaway,
  type Change,
  type GoldSet,
  type QuestionScore,
  type Run,
  type Series,
} from "@/lib/ui/eval-page";

export interface EvalPageProps {
  rows: readonly SavedRow[];
  tried: readonly TriedEntry[];
  golds: readonly GoldSet[];
  repoUrl: string | null;
}

const SECTIONS = [
  ["standing", "Where it stands"],
  ["numbers", "What the three numbers mean"],
  ["runs", "Every saved run"],
  ["tried", "What didn’t work, and what did"],
  ["questions", "Each question of the latest run"],
  ["gold", "Who wrote the questions, and what the numbers do not say"],
  ["again", "Run it yourself"],
] as const;
type SectionId = (typeof SECTIONS)[number][0];
/** With no saved row, only these four, numbered 1 to 4 (handoff 6.2, "The file holds no row"). */
const EMPTY_SECTIONS: readonly SectionId[] = ["standing", "numbers", "tried", "again"];

// ---- small pieces ----

/** A missing value: a dash, and its reason for a screen reader (handoff 3.13). */
function None({ why }: { why: string }) {
  return (
    <>
      <span className="none" aria-hidden="true">
        —
      </span>
      <span className="vh">{why}</span>
    </>
  );
}

function ModeLabel({ mode }: { mode: string }) {
  const known = MODE_NAMES[mode];
  if (!known) return <code>{mode}</code>;
  return (
    <span className="mode">
      {known.marks.map((m, i) => (
        <i key={i} className={m === "dia" ? "mk mk-dia" : "mk"} aria-hidden="true"></i>
      ))}
      {known.name}
    </span>
  );
}

/** A commit as saved. A link only once the repository is public; never said to be on a branch. */
function Commit({ commit, repoUrl }: { commit: string; repoUrl: string | null }) {
  if (!repoUrl) return <>{commit}</>;
  return <a href={`${repoUrl}/commit/${encodeURIComponent(commit.replace(/\+dirty$/, ""))}`}>{commit}</a>;
}

/** A file of the repository: a link when its address is known, the path as text when not. */
function FilePath({ path, repoUrl }: { path: string; repoUrl: string | null }) {
  return repoUrl ? (
    <a className="path" href={`${repoUrl}/blob/HEAD/${path}`}>
      {path}
    </a>
  ) : (
    <span className="path">{path}</span>
  );
}

function ChangeFigure({ change }: { change: Change }) {
  return (
    <>
      <span aria-hidden="true">{change.text}</span>
      <span className="vh">{change.says}</span>
    </>
  );
}

function Strip({ sc, k, depth }: { sc: Pick<QuestionScore, "ranks" | "returned">; k: number; depth: number }) {
  const cells = stripCells(sc, k, depth);
  return (
    <span className="strip" aria-hidden="true">
      {cells.flatMap((c, i) => {
        const cell = <i key={i} className={c === "off" ? undefined : c}></i>;
        // The line where the top k ends sits after cell k.
        return i === k - 1 ? [cell, <i key="end"></i>] : [cell];
      })}
    </span>
  );
}

function StripKey({ k }: { k: number }) {
  return (
    <p className="strip-key">
      <span>
        <i className="k-on"></i>a right answer in the top {k}
      </span>
      <span>
        <i className="k-late"></i>a right answer below the top {k}: it counts for MRR only
      </span>
      <span>
        <i className="k-off"></i>another job
      </span>
      <span>
        <i className="k-end"></i>where the top {k} ends
      </span>
    </p>
  );
}

function Toc({ items }: { items: readonly (readonly [string, string])[] }) {
  return (
    <nav className="index toc" aria-label="On this page">
      <ol>
        {items.map(([id, title], i) => (
          <li key={id}>
            <a href={`#${id}`}>
              <span className="ix-n">{i + 1}</span>
              <span className="ix-t">{title}</span>
            </a>
          </li>
        ))}
      </ol>
    </nav>
  );
}

function Section({ id, n: num, title, children }: { id: string; n: number; title: string; children: ReactNode }) {
  return (
    <section className="sec" id={id} aria-labelledby={`${id}-h`}>
      <h2 className="sec-h" id={`${id}-h`}>
        <span className="sec-n" aria-hidden="true">
          {num}
        </span>
        {title}
      </h2>
      {children}
    </section>
  );
}

const metric = (s: { k: number }, which: "recall" | "hit") => `${which}@${s.k}`;

// ---- 1 Where it stands ----

function Stat({ name, value, questions, sentence, machine }: { name: string; value: string | null; questions: number | null; sentence: string; machine: ReactNode }) {
  return (
    <div className="stat">
      <dt>{name}</dt>
      <dd className={value === null ? "stat-n none" : "stat-n"}>{value === null ? <None why="not recorded for this run" /> : value}</dd>
      {/* A number with no sample size reads as more certain than it is (CEO decision 2026-12-17). */}
      {value !== null && questions !== null ? <dd className="stat-q machine">on {n(questions)} {questions === 1 ? "question" : "questions"}</dd> : null}
      <dd className="stat-s">{sentence}</dd>
      <dd className="stat-m machine">{machine}</dd>
    </div>
  );
}

function Stats({ s, row }: { s: Series; row: Run }) {
  const a = s.gold.answers;
  const q = s.gold.queries;
  const found = countOf(row.recallAtK, a);
  const hits = countOf(row.hitAtK, q);
  const missing = "Not recorded for this run.";
  const noValue = "no value in the saved row";
  const questions = questionCount(row);
  return (
    <dl className="stats">
      <Stat
        name={metric(s, "recall")}
        value={isNum(row.recallAtK) ? pct(row.recallAtK) : null}
        questions={questions}
        sentence={
          !isNum(row.recallAtK)
            ? missing
            : found !== null
              ? `${n(found)} of the ${n(a)} right answers came back in the top ${s.k} results.`
              : `Of the ${n(a)} right answers, this share came back in the top ${s.k} results.`
        }
        machine={
          !isNum(row.recallAtK) ? (
            noValue
          ) : (
            <>
              {found !== null ? `${found} ÷ ${a} = ${dec4(row.recallAtK)}` : dec4(row.recallAtK)}
              <br />
              one answer more or less moves it {movesBy(a)} points
            </>
          )
        }
      />
      <Stat
        name={metric(s, "hit")}
        value={isNum(row.hitAtK) ? pct(row.hitAtK) : null}
        questions={questions}
        sentence={
          !isNum(row.hitAtK)
            ? missing
            : hits !== null
              ? `${n(hits)} of the ${n(q)} questions got at least one right answer in the top ${s.k}.`
              : `Of the ${n(q)} questions, this share got at least one right answer in the top ${s.k}.`
        }
        machine={
          !isNum(row.hitAtK) ? (
            noValue
          ) : (
            <>
              {hits !== null ? `${hits} ÷ ${q} = ${dec4(row.hitAtK)}` : dec4(row.hitAtK)}
              <br />
              one question more or less moves it {movesBy(q)} points
            </>
          )
        }
      />
      <Stat
        name="MRR"
        value={isNum(row.mrr) ? dec3(row.mrr) : null}
        questions={questions}
        sentence={!isNum(row.mrr) ? missing : "1.000 would mean the first result is always a right answer. 0.500 is the score when the first right answer is always second."}
        machine={
          !isNum(row.mrr) ? (
            noValue
          ) : (
            <>
              the mean of {q} values of 1 ÷ rank
              <br />
              looks at all {s.depth} results returned, not only {s.k}
            </>
          )
        }
      />
    </dl>
  );
}

function WhichNumbers({ s }: { s: Series }) {
  if (s.headMode === "hybrid") {
    return (
      <p className="shown">
        These three numbers are for <b>both searches fused</b>, which is what the site runs.
      </p>
    );
  }
  const words = modeInWords(s.headMode);
  if (!words) {
    return (
      <p className="shown">
        These three numbers are for the mode saved as <code>{s.headMode}</code>, which this page does not know.
      </p>
    );
  }
  return (
    <p className="shown">
      These three numbers are for <b>{words}</b>
      {s.modes.length === 1 ? ", the one way of searching with a run" : ""}. The site itself runs both searches fused, and that has no run yet.
    </p>
  );
}

function Caution({ s, all }: { s: Series; all: readonly Series[] }) {
  if (s.corpus === "fixture") {
    const real = all.some((x) => x.corpus === "snapshot");
    return real ? (
      <div className="notice" role="note">
        <strong>Higher than the numbers on real ads, as expected.</strong>This project wrote these ads itself, so they are cleaner than real ones, and there are
        few of them. This series is the check anyone can run again with no keys. The series on real ads is the result.
      </div>
    ) : (
      <div className="notice" role="note">
        <strong>These numbers are higher than real ads will give.</strong>This project wrote these ads itself, so they are cleaner than real ones, and there are
        few of them. This series is the check anyone can run again with no keys. The series on real ads has no run yet.
      </div>
    );
  }
  if (s.corpus === "snapshot") {
    return (
      <div className="notice" role="note">
        <strong>You cannot fully reproduce this series.</strong>The real ads are not published: they belong to the employers who wrote them. The repository
        lists which ads were used (board, job id, address, content hash, capture date) and can fetch those that are still open, but jobs close, so the set
        shrinks with time.
      </div>
    );
  }
  return (
    <div className="notice" role="note">
      <strong>This page does not know this corpus.</strong>Its rows are shown as saved, with no description.
    </div>
  );
}

const pctCell = (v: unknown, why = "not recorded") => (isNum(v) ? pct(v) : <None why={why} />);
const mrrCell = (v: unknown, why = "not recorded") => (isNum(v) ? dec3(v) : <None why={why} />);

function ModesTable({ s }: { s: Series }) {
  const hid = `${s.id}-modes-h`;
  return (
    <>
      <h4 className="mini" id={hid}>
        The latest run of each way of searching
      </h4>
      <table className="tbl modes" aria-labelledby={hid}>
        <thead>
          <tr>
            <th scope="col">Search</th>
            <th scope="col" className="num">
              {metric(s, "recall")}
            </th>
            <th scope="col" className="num">
              {metric(s, "hit")}
            </th>
            <th scope="col" className="num">
              MRR
            </th>
          </tr>
        </thead>
        <tbody>
          {tableModes(s).map((m) => {
            const r = s.latest[m];
            const site = m === "hybrid" ? " · what the site runs" : "";
            if (!r) {
              return (
                <tr key={m}>
                  <th scope="row">
                    <span className="muted">
                      <ModeLabel mode={m} />
                    </span>
                    <span className="sub-line machine">
                      {m}
                      {site} · no run yet
                    </span>
                  </th>
                  {[0, 1, 2].map((i) => (
                    <td key={i} className="num">
                      <None why="no run yet" />
                    </td>
                  ))}
                </tr>
              );
            }
            return (
              <tr key={m}>
                <th scope="row">
                  {m === s.headMode ? (
                    <b>
                      <ModeLabel mode={m} />
                    </b>
                  ) : (
                    <ModeLabel mode={m} />
                  )}
                  <span className="sub-line machine">
                    {m}
                    {site} · {r.date}
                  </span>
                </th>
                <td className="num">{pctCell(r.recallAtK)}</td>
                <td className="num">{pctCell(r.hitAtK)}</td>
                <td className="num">{mrrCell(r.mrr)}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </>
  );
}

function ShareWithCount({ v, total }: { v: unknown; total: number | null }) {
  if (!isNum(v)) return <None why="not recorded" />;
  const c = total === null ? null : countOf(v, total);
  return (
    <>
      {pct(v)}
      {c !== null ? (
        <span className="of">
          {c} of {total}
        </span>
      ) : null}
    </>
  );
}

function groupCounts(gold: readonly GoldQuery[] | null) {
  if (!gold) return null;
  return Object.fromEntries(
    GROUP_KEYS.map((g) => {
      const xs = gold.filter((x) => x.group === g);
      return [g, { q: xs.length, a: xs.reduce((sum, x) => sum + x.answers.length, 0) }];
    }),
  ) as Record<(typeof GROUP_KEYS)[number], { q: number; a: number }>;
}

function KindsTable({ s, gold }: { s: Series; gold: readonly GoldQuery[] | null }) {
  const hid = `${s.id}-kinds-h`;
  const modes = modesWithRun(s);
  const counts = groupCounts(gold);
  return (
    <>
      <h4 className="mini" id={hid}>
        {metric(s, "recall")} by kind of question
      </h4>
      <table className="tbl kinds" aria-labelledby={hid}>
        <thead>
          <tr>
            <th scope="col">Kind of question</th>
            {modes.map((m) => (
              <th key={m} scope="col" className="num">
                <ModeLabel mode={m} />
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {GROUP_KEYS.map((g) => (
            <tr key={g}>
              <th scope="row">
                {GROUP_NAMES[g]}
                {counts ? (
                  <span className="sub-line">
                    {counts[g].q} {plural(counts[g].q, "question", "questions")} · {counts[g].a} right {plural(counts[g].a, "answer", "answers")}
                  </span>
                ) : null}
              </th>
              {modes.map((m) => (
                <td key={m} className="num">
                  <ShareWithCount v={(s.latest[m]!.perGroupRecall as Partial<Record<string, number>> | undefined)?.[g]} total={counts ? counts[g].a : null} />
                </td>
              ))}
            </tr>
          ))}
          <tr className="total">
            <th scope="row">
              All
              <span className="sub-line">
                {n(s.gold.queries)} questions · {n(s.gold.answers)} right answers
              </span>
            </th>
            {modes.map((m) => (
              <td key={m} className="num">
                <ShareWithCount v={s.latest[m]!.recallAtK} total={s.gold.answers} />
              </td>
            ))}
          </tr>
        </tbody>
      </table>
    </>
  );
}

function SeriesStanding({ s, all, golds, repoUrl }: { s: Series; all: readonly Series[]; golds: readonly GoldSet[]; repoUrl: string | null }) {
  const row = s.head;
  const heading = corpusKnown(s.corpus) ? `On ${seriesName(s.corpus).toLowerCase()}` : `On the corpus “${s.corpus}”`;
  return (
    <>
      <h3 className="sub" id={s.id}>
        {heading}
      </h3>
      <p className="series-what">
        {corpusWhat(s.corpus, s.stats)} · {n(s.gold.queries)} questions · {n(s.gold.answers)} right answers
      </p>
      <WhichNumbers s={s} />
      <Stats s={s} row={row} />
      <p className="run-line machine">
        latest run {row.date} · commit <Commit commit={row.commit} repoUrl={repoUrl} /> · {row.mode} · corpus {s.corpus} · gold {s.gold.version} · top {s.k} of{" "}
        {s.depth} returned · vectors {row.vectors ? row.vectors : "not recorded"}
      </p>
      <Caution s={s} all={all} />
      <ModesTable s={s} />
      <KindsTable s={s} gold={goldFor(s, golds)} />
    </>
  );
}

// ---- 1, for a pooled series (PR 6d, #72) ----
// Only the top `pooled.top` jobs of one search were graded, so every job graded right is in that
// search's top 5 by construction and its recall reads ~100% whatever it did. The series leads with
// what such grades can measure (pooledMetrics), and is kept out of every recall-shaped table.

const isPooled = (s: Series): boolean => s.head.pooled !== undefined && s.head.perQuery !== undefined;

function pooledOf(r: Run) {
  return r.perQuery && r.pooled ? pooledMetrics(r.perQuery, r.pooled.top) : null;
}

function gradedBy(p: NonNullable<Run["pooled"]>): string {
  return p.mode === "hybrid" ? `the top ${p.top} jobs of the site’s search` : `the top ${p.top} jobs of ${modeInWords(p.mode) ?? p.mode}`;
}

function PooledStanding({ s, all, repoUrl }: { s: Series; all: readonly Series[]; repoUrl: string | null }) {
  const row = s.head;
  const p = row.pooled!;
  const m = pooledOf(row)!;
  const q = m.questions;
  const hits = Math.round(m.hitAtTop * q);
  const top = `top ${p.top}`;
  return (
    <div className="pooled">
      <h3 className="sub" id={s.id}>
        On real ads
      </h3>
      <p className="series-what">
        {corpusWhat(s.corpus, s.stats)} · {n(q)} questions · {gradedBy(p)} graded by hand
      </p>
      <WhichNumbers s={s} />
      <dl className="stats">
        <Stat
          name={`Right in the ${top}`}
          value={pct(m.rightInTop)}
          questions={q}
          sentence={`Of the ${n(m.shown)} jobs shown in the ${top} of the ${n(q)} questions, ${n(m.right)} were graded right.`}
          machine={
            <>
              the mean of {q} shares, each right ÷ shown
              <br />
              one more right job in a full {top} moves it {movesBy(q * p.top)} points
            </>
          }
        />
        <Stat
          name="MRR"
          value={dec3(m.mrr)}
          questions={q}
          sentence="1.000 would mean the first result is always a right answer. 0.500 is the score when the first right answer is always second."
          machine={
            <>
              the mean of {q} values of 1 ÷ rank
              <br />
              looks at all {s.depth} results returned
            </>
          }
        />
        <Stat
          name={`hit@${p.top}`}
          value={pct(m.hitAtTop)}
          questions={q}
          sentence={`${n(hits)} of the ${n(q)} questions had at least one job graded right in the ${top}.`}
          machine={
            <>
              {hits} ÷ {q} = {dec4(m.hitAtTop)}
              <br />
              one question more or less moves it {movesBy(q)} points
            </>
          }
        />
      </dl>
      <Denominators row={row} />
      <FloorNotice row={row} />
      <p className="run-line machine">
        latest run {row.date} · commit <Commit commit={row.commit} repoUrl={repoUrl} /> · {row.mode} · corpus {s.corpus} · gold {s.gold.version} · {p.round} round,{" "}
        {p.mode} {top} graded · {p.dimensions} dims · vectors {row.vectors ? row.vectors : "not recorded"}
      </p>
      <Caution s={s} all={all} />
      <p className="sec-lead sm one-row">Three questions or so of each kind are too few for a number per kind, so this series has one overall row.</p>
    </div>
  );
}

/** The headline's denominators in one line (CTO review, PR 191): questions, the unanswered, the short lists. */
function Denominators({ row }: { row: Run }) {
  const p = row.pooled!;
  const m = pooledOf(row)!;
  const q = m.questions;
  const none = row.perQuery!.filter((x) => x.ranks.length === 0);
  const fewer = row.perQuery!.filter((x) => x.returned < p.top);
  const hits = Math.round(m.hitAtTop * q);
  return (
    <p className="sec-lead sm denominators">
      {n(q)} {plural(q, "question", "questions")}.
      {none.length
        ? ` ${n(none.length)} ${plural(none.length, "has", "have")} no right answer and ${plural(none.length, "counts", "count")} as 0 (hit@${p.top}: ${n(hits)} of ${n(q)}).`
        : ""}
      {fewer.length
        ? ` ${n(fewer.length)} ${plural(fewer.length, "shows", "show")} fewer than ${p.top} jobs (${fewer.map((x) => `${x.id}: ${x.returned}`).join(", ")}), hence ${n(m.shown)} cards, not ${n(q * p.top)}.`
        : ""}
    </p>
  );
}

/**
 * Beside the headline (CTO review, PR 191): the grades come from one search's top cards, and a card
 * this row shows that nobody graded counts as not right, so its number is a floor. The ungraded count
 * and the ceiling are read from the row; a row saved without them gets no figure.
 */
function FloorNotice({ row }: { row: Run }) {
  const p = row.pooled!;
  const m = pooledOf(row)!;
  const recall = "Recall is not shown: only graded jobs can be right, so for the graded search it would read near 100% whatever the search did.";
  if (m.unjudged === null || m.ceiling === null) {
    return (
      <div className="notice floor" role="note">
        <strong>Why recall is not shown here.</strong>Only {gradedBy(p)} were graded. {recall} A job the search shows that nobody graded counts as not right.
      </div>
    );
  }
  const other = p.gradedDimensions !== undefined && p.gradedDimensions !== p.dimensions;
  return (
    <div className="notice floor" role="note">
      <strong>This number is a floor.</strong>
      {other
        ? `The grades were made on ${gradedBy(p)} at ${p.gradedDimensions} dimensions. This row is ${p.mode === "hybrid" ? "the search the site runs" : "that search"}, at ${p.dimensions}. `
        : `The grades were made on ${gradedBy(p)}. `}
      {`${n(m.unjudged)} of its ${n(m.shown)} shown cards were never graded and count as not right, so ${pct(m.rightInTop)} is a floor: between ${pct(m.rightInTop)} and ${pct(m.ceiling)} if every ungraded card were right. `}
      {recall}
    </div>
  );
}

function PooledWorked({ all, golds }: { all: readonly Series[]; golds: readonly GoldSet[] }) {
  const s = all.find(isPooled);
  if (!s) return null;
  const row = s.head;
  const p = row.pooled!;
  const m = pooledOf(row)!;
  const shownOf = (x: { returned: number }) => Math.min(p.top, x.returned);
  const rightOf = (x: { ranks: (number | null)[] }) => x.ranks.filter((r): r is number => r !== null && r <= p.top);
  // A question with right and not-right jobs among those shown shows both halves of the share.
  const pick = row.perQuery!.find((x) => rightOf(x).length > 0 && rightOf(x).length < shownOf(x)) ?? row.perQuery!.find((x) => rightOf(x).length > 0);
  if (!pick) return null;
  const q = goldFor(s, golds)?.find((g) => g.id === pick.id);
  const shown = shownOf(pick);
  const right = new Set(rightOf(pick));
  const ranks = pick.ranks.filter((r): r is number => r !== null);
  const first = Math.min(...ranks);
  const fewer = row.perQuery!.find((x) => x.returned < p.top);
  const fewerRight = fewer ? rightOf(fewer).length : 0;
  const fewerShown = fewer ? shownOf(fewer) : 0;
  const fewerWords =
    fewerRight === fewerShown ? (fewerShown === 1 ? "graded right" : "all graded right") : fewerRight === 0 ? "none graded right" : `${fewerRight} of them graded right`;
  const top = `top ${p.top}`;
  return (
    <div className="pooled-worked">
      <h3 className="sub" id="worked-real">
        On real ads: right in the {top}, worked through
      </h3>
      <dl className="defs">
        <div>
          <dt>Right in the {top}</dt>
          <dd>
            For each question, the share of the jobs shown in the {top} that a person graded right: worth a look, or one they would apply to. Then the mean over the
            questions, so each question weighs the same.
          </dd>
        </div>
        <div>
          <dt>hit@{p.top}</dt>
          <dd>The share of questions with at least one job graded right in the {top}.</dd>
        </div>
      </dl>
      <p className="sec-lead">
        The real ads cannot be shown: they belong to the employers who wrote them. What was saved is where the jobs graded right sat. Run of {row.date}.
      </p>
      <p className="asked">
        <span className="q-id">{pick.id}</span>
        {q ? `“${q.query}”` : null}
      </p>
      <ol className="worked">
        {Array.from({ length: shown }, (_, i) => i + 1).map((rank) => (
          <li key={rank} className={right.has(rank) ? "right" : undefined}>
            <span className="pos">{rank}</span>
            <span className="w-job">{right.has(rank) ? <b>A job graded right</b> : "A job not graded right"}</span>
            {right.has(rank) ? <span className="verdict verdict-strong">Right</span> : null}
          </li>
        ))}
      </ol>
      <dl className="calc">
        <div>
          <dt>Right in the {top}</dt>
          <dd>
            {right.size} of the {shown} jobs shown were graded right: {right.size} ÷ {shown} = {pct(right.size / shown)}. The mean of the {m.questions} such shares is{" "}
            {pct(m.rightInTop)}.
            {fewer
              ? ` When the search shows fewer than ${p.top} jobs, the share is out of what it showed: ${fewer.id} showed ${fewerShown}, ${fewerWords}, so ${fewerRight} ÷ ${fewerShown}.`
              : ""}
          </dd>
        </div>
        <div>
          <dt>MRR</dt>
          <dd>
            Its first right job is {ordinal(first)}: 1 ÷ {first} = {dec3(1 / first)}.
          </dd>
        </div>
        <div>
          <dt>hit@{p.top}</dt>
          <dd>At least one job in its {top} was graded right, so it counts as a hit.</dd>
        </div>
      </dl>
    </div>
  );
}

function PooledRuns({ s, repoUrl }: { s: Series; repoUrl: string | null }) {
  const runs = [...s.runs].reverse();
  const name = seriesName(s.corpus);
  const p = s.head.pooled!;
  const top = `top ${p.top}`;
  return (
    <>
      <h3 className="sub" id={`${s.id}-runs`}>
        {name}: {n(runs.length)} {plural(runs.length, "run", "runs")}
      </h3>
      <p className="run-line machine">
        corpus {s.corpus} · gold {s.gold.version} · <FilePath path={s.gold.file} repoUrl={repoUrl} /> · {n(s.gold.queries)} questions · {gradedBy(p)} graded
      </p>
      <table className="tbl pooled-runs" aria-label={`${name}: the saved runs, newest first`}>
        <thead>
          <tr>
            <th scope="col">Run</th>
            <th scope="col" className="num">
              Questions
            </th>
            <th scope="col" className="num">
              Right in the {top}
            </th>
            <th scope="col" className="num">
              MRR
            </th>
            <th scope="col" className="num">
              hit@{p.top}
            </th>
          </tr>
        </thead>
        <tbody>
          {runs.map((r) => {
            const m = pooledOf(r);
            return (
              <tr key={r.at}>
                <th scope="row">
                  {r.date}
                  <span className="sub-line machine">
                    commit <Commit commit={r.commit} repoUrl={repoUrl} /> · {r.mode}
                    {r.pooled ? ` · ${r.pooled.dimensions} dims` : ""}
                  </span>
                </th>
                <td className="num">{m ? n(m.questions) : <None why="not a graded-top run" />}</td>
                <td className="num">{m ? pct(m.rightInTop) : <None why="not a graded-top run" />}</td>
                <td className="num">{m ? dec3(m.mrr) : <None why="not a graded-top run" />}</td>
                <td className="num">{m ? pct(m.hitAtTop) : <None why="not a graded-top run" />}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </>
  );
}

function PooledQuestionsNote({ s }: { s: Series }) {
  const p = s.head.pooled!;
  return (
    <p className="sec-lead muted pooled-note">
      {seriesName(s.corpus)}: each question’s ranks are saved in eval/results.json. Only the top {p.top} jobs were graded, so a strip of {s.depth} would mostly
      show jobs nobody graded; it is not drawn here.
    </p>
  );
}

// ---- 2 What the three numbers mean ----

function Definitions({ k, depth }: { k: number; depth: number }) {
  return (
    <dl className="defs">
      <div>
        <dt>recall@{k}</dt>
        <dd>
          Of all the right answers, the share that came back in the top {k} results. It is counted per answer, so a question with seven right jobs weighs seven
          times a question with one.
        </dd>
      </div>
      <div>
        <dt>hit@{k}</dt>
        <dd>The share of questions with at least one right answer in the top {k}. It is forgiving: one right job found out of seven counts the same as seven.</dd>
      </div>
      <div>
        <dt>
          MRR<span>mean reciprocal rank</span>
        </dt>
        <dd>
          For each question, 1 divided by the rank of the first right answer: 1 if it is first, 0.5 if second, 0.25 if fourth, 0 if none is among the {depth}{" "}
          returned. Then the mean over the questions. It sees what recall cannot: a right answer at rank 1 beats one at rank 9.
        </dd>
      </div>
    </dl>
  );
}

function Worked({ all, golds }: { all: readonly Series[]; golds: readonly GoldSet[] }) {
  const k = all[0]?.k ?? K;
  const depth = all[0]?.depth ?? DEPTH;
  const intro = (
    <>
      <p className="sec-lead">
        For each question the search returns {depth} jobs, best first. The three numbers ask where the right answers landed in that list.
      </p>
      <Definitions k={k} depth={depth} />
    </>
  );
  // Always the synthetic series: its ads are invented, so their titles may be shown (handoff 3.9).
  const s = all.find((x) => x.corpus === "fixture" && x.head.perQuery && x.head.example && goldFor(x, golds));
  if (!s) {
    if (!all.length) return intro;
    return (
      <>
        {intro}
        <h3 className="sub">One question, worked through</h3>
        <p className="sec-lead muted">No saved run carries a worked example yet. It appears with the next saved run of the synthetic series.</p>
      </>
    );
  }
  const row = s.head;
  const ex = row.example!;
  const gold = goldFor(s, golds)!;
  const q = gold.find((g) => g.id === ex.id);
  const p = row.perQuery!.find((x) => x.id === ex.id);
  if (!q || !p) {
    return (
      <>
        {intro}
        <h3 className="sub">One question, worked through</h3>
        <p className="sec-lead muted">No saved run carries a worked example yet. It appears with the next saved run of the synthetic series.</p>
      </>
    );
  }
  const sc = scoreQuestion(p, s.k);
  const found = countOf(row.recallAtK, s.gold.answers);
  const hits = countOf(row.hitAtK, s.gold.queries);
  const words = modeInWords(row.mode) ?? row.mode;
  const scores = row.perQuery!.map((x) => scoreQuestion(x, s.k));
  const missed = scores.find((x) => !x.hit && x.id !== ex.id);
  const missedQ = missed ? gold.find((g) => g.id === missed.id) : undefined;
  return (
    <>
      {intro}
      <h3 className="sub" id="worked">
        One question, worked through
      </h3>
      <p className="sec-lead">
        From the synthetic series, where every ad is invented and can be shown. Run of {row.date}, {words}.
      </p>
      <p className="asked">
        <span className="q-id">{q.id}</span>“{q.query}”
      </p>
      <div className="wide-row">
        <div>
          <p className="sec-lead">
            It has {sc.answers} right {plural(sc.answers, "answer", "answers")}. These are the first {ex.cards.length} of the {p.returned} jobs the search
            returned.
          </p>
          <ol className="worked">
            {ex.cards.map((c) => (
              <li key={c.rank} className={c.right ? "right" : undefined}>
                <span className="pos">{c.rank}</span>
                <span className="w-job">
                  {c.right ? <b>{c.title}</b> : c.title}
                  <span className="w-co">{c.company}</span>
                </span>
                {c.right ? <span className="verdict verdict-strong">Right answer</span> : null}
              </li>
            ))}
            {ex.missing.length ? (
              <li className="w-rest">
                {ex.missing.map((m, i) => (
                  <span key={i}>
                    {i > 0 ? <br /> : null}
                    {m.title} · {m.company}: {m.rank === null ? `not among the ${p.returned} returned` : `rank ${m.rank}, below the top ${s.k}`}
                  </span>
                ))}
              </li>
            ) : p.returned > s.k ? (
              <li className="w-rest">
                Ranks {s.k + 1} to {p.returned}: no right answer among them.
              </li>
            ) : null}
          </ol>
        </div>
        <div className="in-margin machine w-side">
          <Strip sc={sc} k={s.k} depth={s.depth} />
          <p>{rankLine(sc, s.k)}</p>
          <p>
            saved as: {"{"} id: &quot;{p.id}&quot;, ranks: [{p.ranks.map((r) => (r === null ? "null" : String(r))).join(", ")}], returned: {p.returned} {"}"}
          </p>
        </div>
      </div>
      <dl className="calc">
        <div>
          <dt>recall@{s.k}</dt>
          <dd>
            {sc.found} of its {sc.answers} right {plural(sc.answers, "answer is", "answers are")} in the top {s.k}
            {found !== null && isNum(row.recallAtK) ? `, so this question gives ${sc.found} of the ${found} found, out of ${s.gold.answers}: ${pct(row.recallAtK)}` : ""}.
          </dd>
        </div>
        <div>
          <dt>hit@{s.k}</dt>
          <dd>
            {sc.hit
              ? `At least one is in the top ${s.k}, so it is ${hits !== null && isNum(row.hitAtK) ? `one of the ${hits} questions that count, out of ${s.gold.queries}: ${pct(row.hitAtK)}` : "a question that counts"}.`
              : `None is in the top ${s.k}, so it does not count.`}
          </dd>
        </div>
        <div>
          <dt>MRR</dt>
          <dd>
            {sc.first === null
              ? `No right answer is among the ${p.returned} returned, so this question adds 0.`
              : `The first right answer is ${ordinal(sc.first)}, so this question scores 1 ÷ ${sc.first} = ${dec3(sc.rr)}.`}
            {isNum(row.mrr) ? ` The mean of the ${s.gold.queries} such scores is ${dec3(row.mrr)}.` : ""}
          </dd>
        </div>
      </dl>
      <p className="takeaway">{takeaway(sc, s.k)}</p>
      {missed && missedQ ? (
        <>
          <h3 className="sub">And one the search missed</h3>
          <p className="asked">
            <span className="q-id">{missedQ.id}</span>“{missedQ.query.length > MISSED_CUT ? `${missedQ.query.slice(0, MISSED_CUT)}…` : missedQ.query}”
          </p>
          <div className="wide-row">
            <p className="sec-lead">
              {missWords(missed, s.k)} recall@{s.k}: 0 of {missed.answers}. hit@{s.k}: no. MRR:{" "}
              {missed.first === null ? "0" : `1 ÷ ${missed.first} = ${dec3(missed.rr)}, because MRR looks at all ${s.depth} returned`}.
            </p>
            <div className="in-margin machine w-side">
              <Strip sc={missed} k={s.k} depth={s.depth} />
              <p>{rankLine(missed, s.k)}</p>
            </div>
          </div>
        </>
      ) : null}
    </>
  );
}

// ---- 3 Every saved run ----

function RunsTable({ s, runs, label, boldFirst, repoUrl }: { s: Series; runs: readonly Run[]; label: string; boldFirst: boolean; repoUrl: string | null }) {
  return (
    <table className="tbl runs" aria-label={label}>
      <colgroup>
        <col className="c-run" />
        <col className="c-rec" />
        <col className="c-num" />
        <col className="c-num" />
        <col className="g g1" />
        <col className="g" />
        <col className="g" />
        <col className="g" />
      </colgroup>
      <thead>
        <tr>
          <th scope="col">
            <span className="narrow">Run</span>
            <span className="run-h wide">
              <span>Date</span>
              <span>Search</span>
              <span>Commit</span>
            </span>
          </th>
          <th scope="col" className="num">
            {metric(s, "recall")}
          </th>
          <th scope="col" className="num">
            {metric(s, "hit")}
          </th>
          <th scope="col" className="num">
            MRR
          </th>
          {GROUP_KEYS.map((g, i) => (
            <th key={g} scope="col" className={i === 0 ? "num g g1" : "num g"}>
              {g}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {runs.map((r, i) => {
          // A change is shown only when both this run and the run before it have the figure.
          const ch = r.prev && isNum(r.recallAtK) && isNum(r.prev.recallAtK) ? pointsChange(r.recallAtK, r.prev.recallAtK) : null;
          const g = (r.perGroupRecall ?? {}) as Partial<Record<string, number>>;
          return (
            <tr key={r.at}>
              <th scope="row">
                <span className="run">
                  <span className="run-d">{r.date}</span>
                  <span className="run-m">
                    <ModeLabel mode={r.mode} />
                  </span>
                  <span className="run-c">
                    <Commit commit={r.commit} repoUrl={repoUrl} />
                  </span>
                </span>
              </th>
              <td className="num">
                {isNum(r.recallAtK) ? boldFirst && i === 0 ? <b>{pct(r.recallAtK)}</b> : pct(r.recallAtK) : <None why="not recorded" />}
                {ch ? (
                  <span className="chg">
                    <ChangeFigure change={ch} />
                  </span>
                ) : (
                  <span className="chg wide"></span>
                )}
              </td>
              <td className="num">{pctCell(r.hitAtK)}</td>
              <td className="num">{mrrCell(r.mrr)}</td>
              {GROUP_KEYS.map((key, j) => (
                <td key={key} className={j === 0 ? "num g g1" : "num g"}>
                  {pctCell(g[key])}
                </td>
              ))}
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}

function SeriesRuns({ s, repoUrl }: { s: Series; repoUrl: string | null }) {
  const runs = [...s.runs].reverse();
  const shown = runs.slice(0, SHOWN_RUNS);
  const rest = runs.slice(SHOWN_RUNS);
  const name = seriesName(s.corpus);
  const total = runs.length;
  const earlier = `${n(rest.length)} earlier ${plural(rest.length, "run", "runs")}`;
  return (
    <>
      <h3 className="sub" id={`${s.id}-runs`}>
        {name}: {n(total)} {plural(total, "run", "runs")}
      </h3>
      <p className="run-line machine">
        corpus {s.corpus} · gold {s.gold.version} · <FilePath path={s.gold.file} repoUrl={repoUrl} /> · {n(s.gold.queries)} questions · {n(s.gold.answers)}{" "}
        right answers · top {s.k} of {s.depth}
      </p>
      <RunsTable
        s={s}
        runs={shown}
        label={rest.length ? `${name}: the latest ${shown.length} of ${n(total)} saved runs, newest first` : `${name}: the ${n(total)} saved ${plural(total, "run", "runs")}, newest first`}
        boldFirst
        repoUrl={repoUrl}
      />
      {rest.length ? (
        <details className="rows-more">
          <summary>
            <span className="when-closed">Show the {earlier}</span>
            <span className="when-open">Hide the {earlier}</span>
            <i className="chev" aria-hidden="true"></i>
          </summary>
          <RunsTable s={s} runs={rest} label={`${name}: the ${earlier}, newest first`} boldFirst={false} repoUrl={repoUrl} />
        </details>
      ) : null}
    </>
  );
}

// ---- 4 What didn't work, and what did ----

const DECISION = {
  kept: { tag: "Kept", cls: "verdict verdict-strong", lead: "Kept." },
  not_kept: { tag: "Not kept", cls: "verdict", lead: "Not kept." },
  unmeasured: { tag: "Not measured yet", cls: "verdict verdict-none", lead: "Not measured yet." },
} as const;

function Tried({ entries, rows, all, repoUrl }: { entries: readonly TriedEntry[]; rows: readonly SavedRow[]; all: readonly Series[]; repoUrl: string | null }) {
  const find = (commit: string | undefined, mode: string | undefined) =>
    commit === undefined ? null : (rows.filter((r) => r.commit === commit && (!mode || r.mode === mode)).at(-1) ?? null);
  return (
    <ul className="tried">
      {entries.map((e) => {
        const b = find(e.before, e.mode);
        const a = find(e.after, e.mode);
        const s = a ? all.find((x) => x.runs.some((r) => r.at === rows.indexOf(a))) : undefined;
        const k = s?.k ?? K;
        const d = DECISION[e.decision];
        const num = (r: SavedRow | null, key: "recallAtK" | "hitAtK" | "mrr", total: number | null) => {
          if (!r) return <None why="this run is not in the saved rows" />;
          if (key === "mrr") return mrrCell(r.mrr);
          return <ShareWithCount v={r[key]} total={total} />;
        };
        const change = (key: "recallAtK" | "hitAtK" | "mrr") => {
          if (!a || !b || !isNum(a[key]) || !isNum(b[key])) return <None why="cannot be computed" />;
          return <ChangeFigure change={key === "mrr" ? mrrChange(a[key], b[key]) : pointsChange(a[key], b[key])} />;
        };
        const label = `${e.title}: the numbers before and after`;
        return (
          <li className="entry" key={e.title}>
            <div className="entry-body">
              <span className={d.cls}>{d.tag}</span>
              <h3 className="entry-h">{e.title}</h3>
              <p>
                <b>What was tried.</b> {e.tried}
              </p>
              {e.before || e.after ? (
                <table className="tbl delta" aria-label={label}>
                  <thead>
                    <tr>
                      <th scope="col">{s && a ? `${seriesName(s.corpus)}, ${modeInWords(a.mode) ?? a.mode}` : "Metric"}</th>
                      <th scope="col" className="num">
                        Before
                      </th>
                      <th scope="col" className="num">
                        After
                      </th>
                      <th scope="col" className="num">
                        Change
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    <tr>
                      <th scope="row">
                        <span className="machine">recall@{k}</span>
                      </th>
                      <td className="num">{num(b, "recallAtK", b ? b.gold.answers : null)}</td>
                      <td className="num">{num(a, "recallAtK", a ? a.gold.answers : null)}</td>
                      <td className="num">{change("recallAtK")}</td>
                    </tr>
                    <tr>
                      <th scope="row">
                        <span className="machine">hit@{k}</span>
                      </th>
                      <td className="num">{num(b, "hitAtK", b ? b.gold.queries : null)}</td>
                      <td className="num">{num(a, "hitAtK", a ? a.gold.queries : null)}</td>
                      <td className="num">{change("hitAtK")}</td>
                    </tr>
                    <tr>
                      <th scope="row">
                        <span className="machine">MRR</span>
                      </th>
                      <td className="num">{num(b, "mrr", null)}</td>
                      <td className="num">{num(a, "mrr", null)}</td>
                      <td className="num">{change("mrr")}</td>
                    </tr>
                  </tbody>
                </table>
              ) : null}
              <p>
                <b>{d.lead}</b> {e.decided}
              </p>
              {e.also ? (
                <p>
                  <b>Also tried.</b> {e.also}
                  {e.alsoRef ? (
                    <>
                      {" "}
                      The account is in <FilePath path={e.alsoRef} repoUrl={repoUrl} />.
                    </>
                  ) : null}
                </p>
              ) : null}
            </div>
            <div className="entry-note machine">
              {e.where ? (
                <p>
                  {e.where}
                  {e.before && e.after ? (
                    <>
                      {" "}
                      · runs <Commit commit={e.before} repoUrl={repoUrl} /> → <Commit commit={e.after} repoUrl={repoUrl} />
                    </>
                  ) : null}
                </p>
              ) : (
                <p>no run to point at</p>
              )}
              {a && b ? (
                <p>
                  {a.date} · corpus {a.corpus} · {a.mode} · gold {a.gold.version}
                </p>
              ) : e.before || e.after ? (
                <p>one of the two runs is not in the saved rows</p>
              ) : null}
              {e.moved ? <p>{e.moved}</p> : null}
            </div>
          </li>
        );
      })}
    </ul>
  );
}

// ---- 5 Each question of the latest run ----

function QuestionText({ q }: { q: GoldQuery | undefined }) {
  if (!q) return <p className="q-text muted">The text of this question is not in the current gold file.</p>;
  if (q.query.length <= QUESTION_CUT) return <p className="q-text">{q.query}</p>;
  return (
    <details className="q-long">
      <summary>
        <span className="q-cut">{cutAtWord(q.query, QUESTION_CUT)}… </span>
        <span className="q-more">
          <span className="when-closed">show all {n(q.query.length)} characters</span>
          <span className="when-open">show less</span>
          <i className="chev" aria-hidden="true"></i>
        </span>
      </summary>
      <p className="q-text q-full">{q.query}</p>
    </details>
  );
}

function QuestionRow({ s, q, sc, others }: { s: Series; q: GoldQuery | undefined; sc: QuestionScore; others: readonly [string, Map<string, QuestionScore>][] }) {
  const labels = q ? filterLabels(q) : [];
  const diff = others
    .map(([m, list]) => {
      const o = list.get(sc.id);
      return o && o.found !== sc.found ? `${(MODE_NAMES[m]?.name ?? m).toLowerCase()}: ${o.found} of ${o.answers}` : null;
    })
    .filter((x): x is string => x !== null);
  const rightAnswers = `right ${plural(sc.answers, "answer", "answers")} in the top ${s.k}`;
  return (
    <li className="q" id={`${s.id}-q-${sc.id}`}>
      <span className="q-id">{sc.id}</span>
      <div className="q-body">
        <QuestionText q={q} />
        {labels.length ? <p className="q-filters">with the filters {labels.join(" · ")}</p> : null}
        <p className="q-found">
          {sc.found === 0 ? <span className="tag tag-none">None found</span> : null}
          <b>
            {sc.found} of {sc.answers}
          </b>{" "}
          {rightAnswers}
        </p>
      </div>
      <div className="q-note machine">
        <Strip sc={sc} k={s.k} depth={s.depth} />
        <p>{rankLine(sc, s.k)}</p>
        {diff.length ? <p className="others">{diff.join(" · ")}</p> : null}
      </div>
    </li>
  );
}

function MovedLine({ s, run }: { s: Series; run: Run }) {
  const m = movedSince(run);
  if (m.kind === "first") return <p className="missed">This is the first run of this way of searching in this series, so there is no run to compare it with.</p>;
  const prev = (
    <>
      {m.prev.date}, commit <code>{m.prev.commit}</code>
    </>
  );
  if (m.kind === "no-ranks") {
    return <p className="missed">The run before it ({prev}) was saved before ranks were kept, so the questions that moved cannot be listed.</p>;
  }
  if (m.kind === "none") return <p className="missed">Against the run before it ({prev}): no right answer changed rank.</p>;
  const shown = m.questions.slice(0, MOVED_SHOWN);
  const more = m.questions.length - shown.length;
  return (
    <p className="missed">
      Against the run before it ({prev}),{" "}
      <b>
        {m.questions.length} {plural(m.questions.length, "question", "questions")} moved
      </b>
      :{" "}
      {shown.map((x, i) => (
        <span key={x.id}>
          {i > 0 ? "; " : null}
          <a href={`#${s.id}-q-${x.id}`}>{x.id}</a> from {ranksWords(x.from)} to {ranksWords(x.to)}
        </span>
      ))}
      {more > 0 ? `; and ${more} more` : ""}.
    </p>
  );
}

function SeriesQuestions({ s, golds }: { s: Series; golds: readonly GoldSet[] }) {
  const row = s.head;
  const name = seriesName(s.corpus);
  const head = (
    <h3 className="sub" id={`${s.id}-questions`}>
      {name}: {modeInWords(s.headMode) ?? s.headMode}, run of {row.date}
    </h3>
  );
  if (!row.perQuery) {
    return (
      <>
        {head}
        <div className="notice" role="note">
          <strong>The ranks of this run were not saved.</strong>It was saved before this page kept the rank of each right answer, and a saved run is never
          edited. Its totals are in the table above. The next saved run of this series will list every question here.
        </div>
      </>
    );
  }
  const gold = goldFor(s, golds);
  const byId = new Map((gold ?? []).map((q) => [q.id, q]));
  const list = row.perQuery.map((p) => scoreQuestion(p, s.k));
  const others = s.modes
    .filter((m) => m !== s.headMode && s.latest[m]?.perQuery)
    .map((m) => [m, new Map(s.latest[m]!.perQuery!.map((p) => [p.id, scoreQuestion(p, s.k)]))] as [string, Map<string, QuestionScore>]);
  const hits = list.filter((x) => x.hit).length;
  const miss = list.filter((x) => !x.hit);
  const missShown = miss.slice(0, NONE_FOUND_SHOWN);
  const groups: (GoldQuery["group"] | null)[] = [...GROUP_KEYS, null];
  return (
    <>
      {head}
      <p className="missed">
        <b>
          {hits} of the {list.length} questions
        </b>{" "}
        found at least one right answer in the top {s.k}.{" "}
        {miss.length === 0 ? (
          "None found nothing."
        ) : (
          <>
            {miss.length === 1 ? "One found none" : `${miss.length} found none`}:{" "}
            {missShown.map((x, i) => (
              <span key={x.id}>
                {i > 0 ? ", " : null}
                <a href={`#${s.id}-q-${x.id}`}>{x.id}</a>
              </span>
            ))}
            {miss.length > missShown.length ? `, and ${miss.length - missShown.length} more` : ""}.
          </>
        )}
      </p>
      <MovedLine s={s} run={row} />
      {others.length ? <p className="missed sm muted">Under a question, a grey line names another way of searching only where it found a different number of right answers.</p> : null}
      {groups.map((g) => {
        const xs = list.filter((x) => (byId.get(x.id)?.group ?? null) === g);
        if (!xs.length) return null;
        const a = xs.reduce((sum, x) => sum + x.answers, 0);
        const f = xs.reduce((sum, x) => sum + x.found, 0);
        const hid = `${s.id}-g-${g ?? "unknown"}`;
        return (
          <section className="qgroup" aria-labelledby={hid} key={hid}>
            <h4 className="qgroup-h" id={hid}>
              {g ? GROUP_NAMES[g] : "Questions not in the current gold file"}
              <span>
                {f} of {a} right {plural(a, "answer", "answers")} in the top {s.k} · {a ? pct(f / a) : <None why="cannot be computed" />}
              </span>
            </h4>
            <ul className="queries">
              {xs.map((sc) => (
                <QuestionRow key={sc.id} s={s} q={byId.get(sc.id)} sc={sc} others={others} />
              ))}
            </ul>
          </section>
        );
      })}
    </>
  );
}

// ---- 6 Who wrote the questions ----

function KindExample({ g, gold }: { g: GoldQuery["group"]; gold: readonly GoldQuery[] }) {
  if (g === "cv") {
    const first = gold.find((x) => x.group === "cv");
    if (!first) return null;
    return (
      <span className="sub-line">
        e.g. {first.id} “{cutAtWord(first.query, 64)}…”
      </span>
    );
  }
  const q = gold.find((x) => x.group === g && x.query.length < 70);
  if (!q) return null;
  const labels = filterLabels(q);
  return (
    <span className="sub-line">
      e.g. {q.id} “{q.query}”{labels.length ? ` with ${labels.slice(0, 3).join(" · ")}${labels.length > 3 ? " …" : ""}` : ""}
    </span>
  );
}

function Gold({ all, golds, repoUrl }: { all: readonly Series[]; golds: readonly GoldSet[]; repoUrl: string | null }) {
  const onlyText = all.every((s) => s.modes.every((m) => m === "text"));
  const fixture = all.find((s) => s.corpus === "fixture");
  const first = all.find((s) => !isPooled(s));
  const pooled = all.find(isPooled);
  return (
    <>
      {all.map((s) => {
        const gold = goldFor(s, golds);
        const name = seriesName(s.corpus);
        return (
          <div key={s.id}>
            <h3 className="sub">
              {name}: {n(s.gold.queries)} questions, {n(s.gold.answers)} right answers
            </h3>
            <p className="run-line machine">
              <FilePath path={s.gold.file} repoUrl={repoUrl} /> · version {s.gold.version}
            </p>
            {gold ? (
              <table className="tbl gold" aria-label={`${name}: the questions by kind`}>
                <thead>
                  <tr>
                    <th scope="col">Kind of question</th>
                    <th scope="col" className="num">
                      Questions
                    </th>
                    <th scope="col" className="num">
                      Right answers
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {GROUP_KEYS.map((g) => {
                    const xs = gold.filter((x) => x.group === g);
                    return (
                      <tr key={g}>
                        <th scope="row">
                          <b>{GROUP_NAMES[g]}</b>
                          <span className="sub-line">{GROUP_WHAT[g]}</span>
                          <KindExample g={g} gold={gold} />
                        </th>
                        <td className="num">{xs.length}</td>
                        <td className="num">{xs.reduce((sum, x) => sum + x.answers.length, 0)}</td>
                      </tr>
                    );
                  })}
                  <tr className="total">
                    <th scope="row">All</th>
                    <td className="num">{n(s.gold.queries)}</td>
                    <td className="num">{n(s.gold.answers)}</td>
                  </tr>
                </tbody>
              </table>
            ) : (
              <p className="sec-lead muted">The gold file of this series is not the current one, so its questions cannot be listed.</p>
            )}
            {s.corpus === "fixture" ? (
              <div className="prose">
                <p>
                  <b>Who decided the right answers.</b> One person, by reading every ad of the corpus, not by running the search. An ad is a right answer only if
                  someone typing the question would want to apply to it. The ads that came close, and why each was left out, are written beside the question in
                  the file.
                </p>
              </div>
            ) : isPooled(s) ? (
              <div className="prose">
                <p>
                  <b>Who decided the right answers.</b> One person graded the top {s.head.pooled!.top} jobs the site’s search returned for each question: 2 for a job
                  they would apply to or exactly what was asked, 1 for one worth a look, 0 for the rest. A job graded 1 or 2 is a right answer. Jobs the search did not
                  show in its top {s.head.pooled!.top} were never graded, so this series cannot say what the search missed.
                </p>
              </div>
            ) : s.corpus === "snapshot" ? (
              <div className="prose">
                <p>
                  <b>Who decided the right answers.</b> One person, from a pool: word search, search by meaning and the two fused each returned their top 20,
                  and the right ones were marked among those. A right job that none of the three returned could not be marked, so recall on this series can be
                  too kind to the search.
                </p>
              </div>
            ) : null}
          </div>
        );
      })}
      <div className="prose">
        <p>
          <b>The rule.</b> The questions and their right answers do not change once a result has been seen. A changed set gets a new version and starts a new
          series, so a number is only ever compared with numbers from the same questions.
        </p>
      </div>
      <h3 className="sub" id="limits">
        What these numbers do not say
      </h3>
      <ul className="limits">
        {onlyText ? <li>Only word search has a run. What search by meaning adds, and what the two fused add, is not measured yet.</li> : null}
        {fixture ? (
          <li>
            {fixture.stats && fixture.stats.boards > 0
              ? `The synthetic corpus is small: ${n(fixture.stats.jobs)} ads, about ${inWords(Math.round(fixture.stats.jobs / fixture.stats.boards))} for each company.`
              : "The synthetic corpus is small."}{" "}
            Word search often finds the right company before the right role, and with so few ads per company the right role lands in the top {fixture.k} anyway.
            On real boards with hundreds of ads it will not.
          </li>
        ) : null}
        <li>One person decided what a right answer is. Another person would draw some of the lines elsewhere.</li>
        {first ? (
          <li>
            The sample is small. With {n(first.gold.answers)} right answers, one answer more or less moves recall@{first.k} by {movesBy(first.gold.answers)} points,
            so a change of a point or two between two runs is one or two answers, not a trend.
          </li>
        ) : null}
        {pooled ? (
          <li>
            On real ads the sample is smaller still: {n(pooled.gold.queries)} questions, so one question more or less with a right job in the top{" "}
            {pooled.head.pooled!.top} moves hit@{pooled.head.pooled!.top} by {movesBy(pooled.gold.queries)} points.
          </li>
        ) : null}
        <li>They measure the search, not the reasons a CV match writes. Those are not measured yet.</li>
      </ul>
    </>
  );
}

// ---- 7 Run it yourself ----

const FILES = [
  ["eval/results.json", "every saved run, at full precision"],
  ["eval/gold-fixture.ts", "the questions, their right answers, and the near misses"],
  ["eval/score.ts", "how the three numbers are computed"],
  ["docs/lessons/07-measuring-retrieval.md", "the lesson: why it is measured this way"],
] as const;

function Again({ repoUrl }: { repoUrl: string | null }) {
  return (
    <>
      <p className="sec-lead">
        The synthetic series needs no key and no account: Docker, Node 22 and pnpm 9. The run is the same every time for the same commit.
      </p>
      <pre className="cmd">{["pnpm install", "docker compose up -d db", "pnpm eval --corpus fixture"].join("\n")}</pre>
      <p className="sec-lead">
        It loads the synthetic ads into a database of its own, asks every question, prints the rank of every right answer, and removes the database. It writes
        nothing unless <code>--save</code> is added. This page is rendered from the first file below, and nothing else.
      </p>
      <ul className={repoUrl ? "files linked" : "files"}>
        {FILES.map(([path, what]) => (
          <li key={path}>
            <FilePath path={path} repoUrl={repoUrl} />
            <span>{what}</span>
          </li>
        ))}
      </ul>
    </>
  );
}

// ---- the page ----

export function EvalPage({ rows, tried, golds, repoUrl }: EvalPageProps) {
  const all = seriesOf(rows);
  const ids: readonly SectionId[] = all.length ? SECTIONS.map(([id]) => id) : EMPTY_SECTIONS;
  const items = ids.map((id) => SECTIONS.find(([x]) => x === id)!);
  const number = (id: SectionId) => ids.indexOf(id) + 1;
  const title = (id: SectionId) => SECTIONS.find(([x]) => x === id)![1];
  const sec = (id: SectionId, children: ReactNode) => (
    <Section id={id} n={number(id)} title={title(id)}>
      {children}
    </Section>
  );
  const head = (
    <div className="split">
      <div>
        <h1 className="page-h">How the search is measured</h1>
        <p className="lead">
          A fixed list of questions, each with the jobs that are right answers, written down before any result was seen. After a change to the search, the same
          questions are asked again. Every saved run is on this page, and a run is never edited or removed.
        </p>
        <details className="toc-fold">
          <summary>
            On this page<i className="chev" aria-hidden="true"></i>
          </summary>
          <Toc items={items} />
        </details>
      </div>
      <div className="side">
        <Toc items={items} />
      </div>
    </div>
  );

  if (!all.length) {
    return (
      <main className="frame doc" id="main">
        {head}
        {sec(
          "standing",
          <div className="notice" role="note">
            <strong>No run has been saved yet.</strong>This page lists every saved run of the eval, and the file it reads holds none. The questions exist; the
            first saved run will appear here.
          </div>,
        )}
        {sec("numbers", <Worked all={all} golds={golds} />)}
        {sec("tried", <p className="sec-lead">Nothing has been measured yet, so there is nothing to list.</p>)}
        {sec("again", <Again repoUrl={repoUrl} />)}
      </main>
    );
  }

  const k = all[0]!.k;
  return (
    <main className="frame doc" id="main">
      {head}
      {sec(
        "standing",
        <>
          <p className="sec-lead">
            {all.length > 1
              ? "The latest run of each series. A series is one set of questions over one set of ads: numbers from different series are never compared."
              : "The latest saved run. One series so far: one set of questions over one set of ads."}
          </p>
          {all.map((s) => (
            isPooled(s) ? <PooledStanding key={s.id} s={s} all={all} repoUrl={repoUrl} /> : <SeriesStanding key={s.id} s={s} all={all} golds={golds} repoUrl={repoUrl} />
          ))}
        </>,
      )}
      {sec(
        "numbers",
        <>
          <Worked all={all} golds={golds} />
          <PooledWorked all={all} golds={golds} />
        </>,
      )}
      {sec(
        "runs",
        <>
          <p className="sec-lead">
            One row for each saved run, newest first. Under a recall figure, the small number is its change, in points, from the run before it in the same series
            with the same way of searching.<span className="wide-only"> On a wide screen the margin adds recall for each kind of question.</span>
          </p>
          {all.map((s) => (
            isPooled(s) ? <PooledRuns key={s.id} s={s} repoUrl={repoUrl} /> : <SeriesRuns key={s.id} s={s} repoUrl={repoUrl} />
          ))}
          <p className="sec-lead sm muted">
            A run saved at a commit marked <code>+dirty</code> had changes that were not committed.
          </p>
        </>,
      )}
      {sec(
        "tried",
        <>
          <p className="sec-lead">
            Each change to the search that was measured: what was tried, the numbers before and after, and what was decided. An entry stays here whichever way it
            went.
          </p>
          <Tried entries={tried} rows={rows} all={all} repoUrl={repoUrl} />
        </>,
      )}
      {sec(
        "questions",
        <>
          <p className="sec-lead">
            Every question, with where each of its right answers ranked. A strip is the {all[0]!.depth} jobs the search returned for the question, best first.
          </p>
          <StripKey k={k} />
          {all.map((s) => (
            isPooled(s) ? <PooledQuestionsNote key={s.id} s={s} /> : <SeriesQuestions key={s.id} s={s} golds={golds} />
          ))}
        </>,
      )}
      {sec("gold", <Gold all={all} golds={golds} repoUrl={repoUrl} />)}
      {sec("again", <Again repoUrl={repoUrl} />)}
    </main>
  );
}
