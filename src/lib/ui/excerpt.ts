// The quoted passage on a card, and the words underlined in it. PR 7; handoff 5.7, M6 and M13.
//
// The search returns a whole passage (up to 1,500 characters of plain text with line breaks, list
// dashes and heading marks) and no character ranges for the words it matched. Both gaps are closed
// here by rules, in the browser's code, as the handoff decided:
//
//   M13  split into lines; drop empty lines and table rows ("|"); strip a leading list or heading
//        mark; take the first line with an underlined word, else the first line; past 280
//        characters cut at the last sentence end, else at the last space, and add "…".
//   M6   underline a word (a run of letters or digits) when, lower-cased, it starts with one of the
//        search's stems of three letters or more.
//
// Output is plain strings and `{ mark }` pieces, rendered as React text nodes and <mark> elements:
// the passage is the employer's text and is never turned into markup (handoff section 1).

export const EXCERPT_CHARS = 280;
export const PASSAGE_CHARS = 600;

export type Segment = string | { mark: string };

const WORD = /[\p{L}\p{N}]+/gu;
// "- ", "* ", "• ", "1. ", "12) " or "#", "##" …, with the spaces after them.
export const LEADING_MARK = /^(?:[-*•]\s+|\d{1,3}[.)]\s+|#+\s*)/u;

/** Stems a passage is underlined with: three letters or more, lower-cased, longest first. */
export function underlineStems(stems: readonly string[]): string[] {
  return [...new Set(stems.map((s) => s.toLowerCase()).filter((s) => [...s].length >= 3))].sort((a, b) => b.length - a.length);
}

export function isMarked(word: string, stems: readonly string[]): boolean {
  const lower = word.toLowerCase();
  return stems.some((s) => lower.startsWith(s));
}

/** The text split into plain strings and marked words, in order; joined, they are the text. */
export function markSegments(text: string, stems: readonly string[]): Segment[] {
  if (stems.length === 0 || text === "") return text === "" ? [] : [text];
  const out: Segment[] = [];
  let last = 0;
  for (const m of text.matchAll(WORD)) {
    if (!isMarked(m[0], stems)) continue;
    if (m.index > last) out.push(text.slice(last, m.index));
    out.push({ mark: m[0] });
    last = m.index + m[0].length;
  }
  if (last < text.length) out.push(text.slice(last));
  return out;
}

export function hasMark(text: string, stems: readonly string[]): boolean {
  if (stems.length === 0) return false;
  for (const m of text.matchAll(WORD)) if (isMarked(m[0], stems)) return true;
  return false;
}

/** The passage's lines, without empty lines, table rows and leading list or heading marks. */
export function cleanLines(text: string): string[] {
  return text
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line !== "" && !line.startsWith("|"))
    .map((line) => line.replace(LEADING_MARK, "").trim())
    .filter((line) => line !== "");
}

/**
 * `text` cut to at most `max` characters (plus the ellipsis): at the last sentence end before the
 * limit, else at the last space, else hard at the limit (a run with no space, such as a URL).
 */
export function cutAt(text: string, max: number): { text: string; cut: boolean } {
  if (text.length <= max) return { text, cut: false };
  const head = text.slice(0, max + 1);
  const sentence = Math.max(head.lastIndexOf(". "), head.lastIndexOf("? "), head.lastIndexOf("! "));
  // A sentence end keeps its full stop; the ellipsis after a space says more of the ad follows.
  if (sentence > 0) return { text: `${text.slice(0, sentence + 1)} …`, cut: true };
  const space = head.lastIndexOf(" ");
  if (space > 0) return { text: `${text.slice(0, space).replace(/[\s,;:–-]+$/u, "")}…`, cut: true };
  return { text: `${text.slice(0, max)}…`, cut: true };
}

function firstMarkIndex(text: string, stems: readonly string[]): number {
  for (const m of text.matchAll(WORD)) if (isMarked(m[0], stems)) return m.index;
  return -1;
}

/**
 * M13: the card's quote. One change against the handoff's rule, after measuring it on the pilot's
 * passages (PR 7): when the chosen line's first underlined word falls past the cut, the excerpt
 * starts at that word's sentence (after "… "), so the quote shows why it was picked. Without it,
 * 42 of 975 cards of the 50 bench queries showed a quote with no underlined word.
 */
export function excerpt(passage: string, stems: readonly string[], max = EXCERPT_CHARS): { text: string; cut: boolean } {
  const lines = cleanLines(passage);
  if (lines.length === 0) return { text: "", cut: false };
  const line = lines.find((l) => hasMark(l, stems)) ?? lines[0]!;
  const plain = cutAt(line, max);
  const at = firstMarkIndex(line, stems);
  if (!plain.cut || at < 0 || hasMark(plain.text, stems)) return plain;
  const before = line.slice(0, at);
  let start = Math.max(before.lastIndexOf(". "), before.lastIndexOf("? "), before.lastIndexOf("! ")) + 2;
  // A sentence that is itself longer than the excerpt: start a few words before the marked word.
  if (start < 2 || at - start > max / 2) start = Math.max(0, before.lastIndexOf(" ", Math.max(0, at - 60)) + 1);
  const rest = cutAt(line.slice(start), max - 2);
  return { text: `… ${rest.text}`, cut: true };
}

/** "Every passage that matched": the cleaned lines, one per line, cut at 600 characters. */
export function passageText(passage: string, max = PASSAGE_CHARS): string {
  return cutAt(cleanLines(passage).join("\n"), max).text;
}
