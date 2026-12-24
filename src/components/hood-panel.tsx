// "How this search ran" (handoff 3.8; spec §20.5). PR 7; PR 9c adds the model's part (design 10
// handoff 3.6): the reading section, the model's answer as JSON, and the `parse` timing row.
// Everything comes from the result the page already has: no extra request. JSON is printed with
// JSON.stringify inside <pre>, as a text node, never as markup.

import "server-only";
import { hasFilters } from "@/lib/rag/filters";
import type { SearchResult } from "@/lib/rag/search-schema";
import type { SortOrder } from "@/lib/ui/order";
import { fusionText, PANEL_WORDS, timingRows, wordTable } from "@/lib/ui/copy";
import { count, ms, share } from "@/lib/ui/format";
import { READING_WORDS } from "@/lib/ui/reading-words";
import { FiltersColumn, ReadingSection } from "./reading-parts";

/** This render's parse timing; `read`: the sentence was read (the closing sentence says so). */
export interface ParseTimingProp {
  ms: number;
  note: string;
  read: boolean;
}

export function HoodPanel({ r, sort, parse = null }: { r: SearchResult; sort: SortOrder; parse?: ParseTimingProp | null }) {
  const words = wordTable(r);
  const rows = timingRows(r, parse);
  const total = r.timings.total !== undefined ? r.timings.total + (parse?.ms ?? 0) : undefined;
  return (
    <section className="hood" id="hood" aria-label="How this search ran">
      <div>
        <ReadingSection />
        <h3>{PANEL_WORDS.words}</h3>
        {words.empty ? (
          <p className="muted">{words.text}</p>
        ) : (
          <>
            <table className="kw">
              <thead>
                <tr>
                  <th scope="col">{words.heading}</th>
                  {words.showPassages ? (
                    <th scope="col" className="num">
                      passages
                    </th>
                  ) : null}
                  <th scope="col" className="num">
                    share
                  </th>
                  <th scope="col">
                    <span className="vh">kept or dropped</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {words.rows.map((w, i) => (
                  <tr key={i} className={w.fate === "kept" ? undefined : "dropped"}>
                    <td>{w.word}</td>
                    {words.showPassages ? <td className="num">{w.passages === null ? "" : count(w.passages)}</td> : null}
                    <td className="num">{share(w.share)}</td>
                    <td>{w.fate}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <p className="muted">{words.text}</p>
          </>
        )}
      </div>
      <div>
        <FiltersColumn heading={PANEL_WORDS.filters} filtersJson={JSON.stringify(r.filters, null, 2)} filtersNote={PANEL_WORDS.filtersNote} filtersOn={hasFilters(r.filters)} />
      </div>
      <div>
        <h3>{PANEL_WORDS.fusion}</h3>
        <p>{fusionText(r, sort)}</p>
        <h3>{PANEL_WORDS.time}</h3>
        <div className="times">
          {rows.map((t) => (
            <TimingRow key={t.stage} stage={t.stage} value={t.ms} width={t.width} note={t.note} />
          ))}
          {total !== undefined ? (
            <>
              <span className="total">total</span>
              <span className="total" />
              <span className="total ms">{ms(total)}</span>
            </>
          ) : null}
        </div>
        <p className="muted">
          {parse?.read ? READING_WORDS.closingPrefix : ""}
          {PANEL_WORDS.timeNote}
        </p>
      </div>
    </section>
  );
}

function TimingRow({ stage, value, width, note }: { stage: string; value: number; width: number; note: string | null }) {
  return (
    <>
      <span>{stage}</span>
      <span>
        <i className="bar" style={{ width: `${Math.max(1, width * 100).toFixed(1)}%` }} />
      </span>
      <span className="ms">{ms(value)}</span>
      {note ? <span className="why">{note}</span> : null}
    </>
  );
}
