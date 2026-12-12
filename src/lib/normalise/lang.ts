// Cheap language detection: count common short words. PR 2a; lesson 01.
//
// The search embeds and keyword-matches in English (`english` text search config, spec §4), so the
// app only needs to know which ads are probably not English. A stop-word count over the first few
// thousand characters is enough for that and costs no dependency. It is a crude heuristic, and
// spec §4 measured ~6% non-English with one like it.

/** Characters read per ad. Job ads state their language from the first paragraph. */
export const LANG_SAMPLE_CHARS = 3_000;

/** A text with fewer stop-word hits than this is too short to call. */
export const MIN_STOPWORD_HITS = 5;

// Words that are frequent in one language and rare in the others listed. Kept short on purpose:
// shared words ("a", "in", "de") would blur the counts.
const STOPWORDS: Readonly<Record<string, readonly string[]>> = {
  en: ["the", "and", "you", "with", "our", "for", "will", "are", "your", "this", "that", "we", "of", "to"],
  de: ["und", "der", "die", "das", "mit", "wir", "sie", "ist", "für", "auf", "eine", "nicht", "bei", "du"],
  fr: ["et", "les", "des", "vous", "nous", "est", "pour", "une", "avec", "dans", "sur", "le", "la", "du"],
  es: ["y", "los", "las", "con", "para", "una", "el", "es", "en", "del", "nuestro", "tu", "como", "que"],
  pt: ["e", "os", "as", "com", "para", "uma", "você", "não", "nosso", "nossa", "em", "do", "da", "que"],
  it: ["e", "il", "di", "che", "per", "una", "con", "sono", "nel", "della", "gli", "le", "noi", "tu"],
  nl: ["en", "het", "een", "van", "wij", "je", "met", "voor", "zijn", "jij", "naar", "ons", "bij", "niet"],
};

/** ISO 639-1 code of the most likely language, or null when the text is too short to tell. */
export function detectLang(text: string | null | undefined): string | null {
  if (!text) return null;
  const words = text.slice(0, LANG_SAMPLE_CHARS).toLowerCase().match(/\p{L}+/gu) ?? [];
  const counts = new Map<string, number>();
  for (const w of words) counts.set(w, (counts.get(w) ?? 0) + 1);

  let best: string | null = null;
  let bestHits = 0;
  for (const [lang, list] of Object.entries(STOPWORDS)) {
    const hits = list.reduce((sum, w) => sum + (counts.get(w) ?? 0), 0);
    if (hits > bestHits) {
      best = lang;
      bestHits = hits;
    }
  }
  return bestHits >= MIN_STOPWORD_HITS ? best : null;
}
