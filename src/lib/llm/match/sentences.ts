// A passage of the ad, cut into sentences with their offsets. PR 10h, lesson 10h.
//
// The answer request sends each sentence as its own text block, because the API cites whole blocks
// (search-results docs: "The text block is the minimal citable unit"): one block per sentence means
// a citation points at a sentence, not at a 750-character passage. The parser cuts the same passage
// the same way to turn a block index back into a place in the passage, so this function must be
// deterministic and must only ever return substrings of its input: `text.slice(start, end)` is the
// sentence, character for character. Nothing here normalises whitespace or rewrites text.
//
// The rules, in order:
//   - a line break always ends a sentence (the ads' bullets are lines), and blank lines are skipped;
//   - a list marker at the start of a line ("- ", "* ", "• ", "1. ", "2) ") is not part of the
//     sentence, so "1." is never read as a sentence end and a mark never starts on a dash;
//   - inside a line, a sentence ends after . ! ? or … (and any closing quote or bracket) when
//     whitespace and then a character that is not a lowercase letter follow;
//   - a period after a known abbreviation ("e.g.", "Dr.", "U.S.") or a single letter (an initial)
//     does not end a sentence.
// A wrong split costs a slightly shorter or longer mark, never a wrong one: the mark is always the
// text the model was given and cited.

export interface SentenceRange {
  /** Offset of the sentence's first character in the passage. */
  start: number;
  /** Offset just after its last character: `text.slice(start, end)` is the sentence. */
  end: number;
}

/** Lowercase, without the final period. Words whose period rarely ends a sentence. */
const ABBREVIATIONS = new Set([
  "e.g",
  "i.e",
  "vs",
  "cf",
  "approx",
  "incl",
  "dept",
  "est",
  "no",
  "nr",
  "dr",
  "dra",
  "mr",
  "mrs",
  "ms",
  "prof",
  "sr",
  "sra",
  "jr",
  "st",
  "inc",
  "ltd",
  "co",
  "corp",
  "ph.d",
  "u.s",
  "u.k",
  "e.u",
  "a.m",
  "p.m",
]);

const LIST_MARKER = /^(?:[-*•–]|\d{1,3}[.)])(?:\s+|$)/;
/** A run of terminators, closing quotes or brackets after them, then the whitespace that follows. */
const TERMINATOR = /[.!?…]+["'”’)\]]*(\s+)/g;
const LOWERCASE = /\p{Ll}/u;

function isAbbreviation(segment: string, dotAt: number): boolean {
  // The word before the period: back to the previous whitespace or opening bracket.
  let i = dotAt;
  while (i > 0 && !/[\s(["“‘]/.test(segment[i - 1]!)) i--;
  const word = segment.slice(i, dotAt).toLowerCase();
  if (/^\p{L}$/u.test(word)) return true; // an initial: "J. Smith"
  return ABBREVIATIONS.has(word);
}

/** The sentences of one line's content, as ranges relative to the passage. */
function splitLine(text: string, from: number, to: number, out: SentenceRange[]): void {
  const segment = text.slice(from, to);
  let start = 0;
  TERMINATOR.lastIndex = 0;
  for (let m = TERMINATOR.exec(segment); m; m = TERMINATOR.exec(segment)) {
    const end = m.index + m[0].length - m[1]!.length;
    const next = m.index + m[0].length;
    if (next >= segment.length) break;
    if (LOWERCASE.test(segment[next]!)) continue;
    const onlyDot = /^\.+["'”’)\]]*$/.test(segment.slice(m.index, end));
    if (onlyDot && isAbbreviation(segment, m.index)) continue;
    out.push({ start: from + start, end: from + end });
    start = next;
  }
  out.push({ start: from + start, end: to });
}

/**
 * The sentences of a passage, in order, as non-empty, non-overlapping ranges with no leading or
 * trailing whitespace. A passage with no sentence in it (only whitespace or list markers) gives one
 * range over the whole text, so every passage still becomes at least one block.
 */
export function splitSentences(text: string): SentenceRange[] {
  const out: SentenceRange[] = [];
  const line = /[^\n]+/g;
  for (let m = line.exec(text); m; m = line.exec(text)) {
    let from = m.index;
    let to = m.index + m[0].length;
    while (from < to && /\s/.test(text[from]!)) from++;
    while (to > from && /\s/.test(text[to - 1]!)) to--;
    const marker = LIST_MARKER.exec(text.slice(from, to));
    if (marker) from += marker[0].length;
    if (from < to) splitLine(text, from, to, out);
  }
  return out.length ? out : [{ start: 0, end: text.length }];
}
