// The CV guard: size, emptiness, and the contact details removed before anything leaves the
// process. PR 10a, lesson 11. Spec §9.1 and §11: "strip e-mail addresses, phone numbers and URLs
// with regexes before any external call".
//
// Regexes, not a model: this step runs before the first external call, so it can't be one. Its
// limits are the price of that, and they are stated next to each pattern and in the PR. The aim is
// the details a CV writes in its header and footer (an address, a phone, a profile link), written
// the usual ways. A determined writer can always spell a detail so no pattern sees it; the privacy
// promise rests on not storing the CV (spec §11), and this step only narrows what leaves.
//
// Each detail becomes a placeholder, not nothing, so the model can see that something stood there
// ("Contact: [email removed]") and doesn't stitch the words around it together.
//
// Order matters: e-mail addresses first (their domain would otherwise match the link pattern), then
// links (a path can hold digits), then phone numbers.

/** Spec §3.2 and §9.1. Counted in UTF-16 code units, as the form's `maxlength` counts them. */
export const MAX_CV_CHARS = 15_000;
/**
 * The largest PDF the match page reads (PRD 002, #91). Never sent anywhere: the browser takes the
 * text out (src/lib/ui/cv-pdf.ts). Beside MAX_CV_CHARS because the form's words take both.
 */
export const MAX_PDF_BYTES = 10 * 1024 * 1024;

export const PLACEHOLDERS = {
  email: "[email removed]",
  phone: "[phone removed]",
  link: "[link removed]",
} as const;

/**
 * user@host.tld: the local part allows the characters people actually use (dots, plus tags,
 * hyphens, underscores, percent, letters with accents), the host any number of labels
 * (subdomains, internationalised names). Misses: quoted local parts, and addresses spelled out
 * ("ana at example dot com").
 *
 * Two ways to start, for speed. Where a run of local-part characters starts (the lookbehind), the
 * local part may be any length. Anywhere else it may be at most 64 characters (RFC 5321's limit).
 * Without this the engine retried from every position of a long run and scanned to its end each
 * time: 350 ms on 15,000 "a" characters, before the rate limit; now about 1 ms. Results stay the
 * same: a match inside a run only happens right after an earlier match, as in
 * "ana@x.pt-joe@y.pt", whose second address starts with the "-" after "pt" (a lookbehind alone
 * would have missed it). Such a second address now needs a local part of 64 characters or fewer.
 */
const EMAIL = /(?:(?<![\p{L}\p{N}._%+-])[\p{L}\p{N}._%+-]+|[\p{L}\p{N}._%+-]{1,64})@(?:[\p{L}\p{N}](?:[\p{L}\p{N}-]*[\p{L}\p{N}])?\.)+\p{L}{2,24}(?![\p{L}\p{N}])/gu;

/**
 * Top-level domains a link without a scheme must end in. A closed list, because "Node.js",
 * "ASP.NET" or "e.g." look like host names to a pattern: `.js` and `.g` are not here, and a bare
 * domain must also be all lower case (below), which keeps "ASP.NET". Misses: a scheme-less link to
 * a TLD not on this list ("ana.photography").
 */
const TLDS = [
  "com", "org", "net", "io", "dev", "me", "app", "co", "ai", "info", "biz", "xyz", "tech", "site",
  "online", "page", "so", "sh", "gg", "tv", "ly", "eu", "uk", "pt", "br", "es", "fr", "de", "it", "nl",
  "be", "ch", "at", "se", "no", "dk", "fi", "ie", "pl", "cz", "ro", "gr", "us", "ca", "mx", "ar", "au",
  "nz", "in", "jp", "sg", "hk", "za",
].join("|");

/** A link with a scheme, or starting with www.: everything up to the next space or closing mark. */
const LINK_WITH_SCHEME = /\b(?:(?:https?|ftp):\/\/|www\.)[^\s<>"'`)\]}]+/gi;

/**
 * A scheme-less link with a path: "linkedin.com/in/ana", "github.com/ana". Any case, because a
 * path makes it a link and not a word.
 *
 * Where a match may start: on a letter or digit that doesn't follow a letter or digit, a dot that
 * follows one, or hyphens that follow one. In each case a match from there would also match from
 * the start of the label before it (a label may hold "--"; it may not end in "-", so "x-.a" still
 * starts at "a"), and the leftmost wins, so no result changes. It may now start after "_", where
 * `\b` refused: "ana_x.github.com/a" loses "x.github.com/a" too, which only removes more. Without
 * this the engine retried from every label of a long "a.a.a…" or "a-a-a…" run: 230 ms on 15,000
 * characters. The lookahead comes first so the lookbehind, which can walk back over hyphens, runs
 * only on letters and digits.
 */
const LINK_WITH_PATH = new RegExp(String.raw`(?=[A-Za-z0-9])(?<![A-Za-z0-9](?:\.|-+))(?<![A-Za-z0-9])(?:[A-Za-z0-9](?:[A-Za-z0-9-]*[A-Za-z0-9])?\.)+(?:${TLDS})\/[^\s<>"'\`)\]}]*`, "gi");

/**
 * A bare lower-case domain: "ana-silva.dev", "portfolio.example.pt". Lower case only, so "ASP.NET"
 * and "Monzo.COM" stay. Misses: a bare domain written with a capital ("AnaSilva.dev").
 */
const BARE_DOMAIN = new RegExp(String.raw`(?<![@\w.-])(?:[a-z0-9](?:[a-z0-9-]*[a-z0-9])?\.)+(?:${TLDS})\b(?![.\w-]*\w)`, "g");

/**
 * A phone number: an optional international prefix (+351, 0049), an optional area code in
 * parentheses, then groups of digits joined by at most one space, dot or hyphen each. Whether a
 * candidate is a phone is decided in `isPhone` by counting digits: E.164 numbers have at most 15,
 * and national numbers almost never fewer than 9 with their area code.
 *
 * Lookarounds keep it off the inside of other tokens: not after a letter, digit, currency sign or
 * "/" (dates, salaries), not before a letter or digit ("120k", "2019a").
 */
const PHONE = /(?<![\p{L}\p{N}€$£¥/.,:+-])(?:\+|00)?(?:\(\d{1,5}\)[ .-]?)?\d{1,15}(?:(?:[ .-]|[ .-]?\(\d{1,5}\)[ .-]?)\d{1,15}){0,7}(?![\p{L}\p{N}]|[.,]\d)/gu;

const MIN_PHONE_DIGITS = 9;
const MAX_PHONE_DIGITS = 15;

/**
 * Digits alone don't make a phone. Without an international prefix or an area code in parentheses
 * (which nothing else in a CV is written with), two shapes are left alone:
 *   - a run of 4-digit years ("2019 2020 2021"), and
 *   - two numbers joined by one hyphen, a range ("85000-95000", "94107-1234").
 * Over-redacts: a number of 9 to 15 digits in groups that is not a phone (a long ID, an IP
 * address in dotted quads, "1 500 000 000" written with spaces). Losing one of those costs the
 * match little; sending a phone costs the visitor more.
 */
export function isPhone(candidate: string): boolean {
  const digits = candidate.replace(/\D/g, "");
  if (digits.length < MIN_PHONE_DIGITS || digits.length > MAX_PHONE_DIGITS) return false;
  if (/^(?:\+|00)/.test(candidate) || candidate.includes("(")) return true;
  const groups = candidate.split(/[ .-]/);
  if (groups.every((g) => /^(?:19|20)\d\d$/.test(g))) return false;
  if (groups.length === 2 && candidate.includes("-")) return false;
  return true;
}

export interface Redaction {
  text: string;
  /** How many of each were removed: shown to the visitor, and nothing else about them is kept. */
  removed: { emails: number; phones: number; links: number };
}

/** Removes e-mail addresses, links and phone numbers. Pure; never throws. */
export function redactContacts(input: string): Redaction {
  const removed = { emails: 0, phones: 0, links: 0 };
  let text = input.replace(EMAIL, () => {
    removed.emails += 1;
    return PLACEHOLDERS.email;
  });
  for (const pattern of [LINK_WITH_SCHEME, LINK_WITH_PATH, BARE_DOMAIN]) {
    text = text.replace(pattern, (m) => {
      // A sentence's full stop or comma right after a link is the sentence's, not the link's.
      const trail = /[.,;:!?]+$/.exec(m)?.[0] ?? "";
      removed.links += 1;
      return PLACEHOLDERS.link + trail;
    });
  }
  text = text.replace(PHONE, (m) => {
    // The pattern can take a trailing separator; keep it with the text around the number.
    const core = m.replace(/[ .-]+$/, "");
    if (!isPhone(core)) return m;
    removed.phones += 1;
    return PLACEHOLDERS.phone + m.slice(core.length);
  });
  return { text, removed };
}

// C0 and C1 control characters except tab and newline: a CV pasted from a PDF often carries some,
// and Postgres or JSON tooling down the line chokes on NUL. Tab and newline carry the CV's layout.
const CONTROL_CHARS = /[\u0000-\u0008\u000B-\u001F\u007F-\u009F]/g;

// Half of a surrogate pair on its own (with the u flag, a whole pair is one character and doesn't
// match). JSON can carry one, it is not valid Unicode, and an API that rejects it would let a CV
// fail the profile call on purpose, which gives the day's match back (match.ts, issue #43).
const LONE_SURROGATES = /\p{Surrogate}/gu;

export type CvRefusal = { reason: "cv_empty" } | { reason: "cv_too_long"; length: number; maxChars: number };

export type GuardedCv = { ok: true; cv: string; removed: Redaction["removed"] } | ({ ok: false } & CvRefusal);

/**
 * The guard, before any call: the length is checked on the text as sent (the limit the form shows),
 * then control characters become spaces (carriage returns become newlines), lone surrogates become
 * U+FFFD, and the contact details go.
 */
export function guardCv(raw: string): GuardedCv {
  if (raw.length > MAX_CV_CHARS) return { ok: false, reason: "cv_too_long", length: raw.length, maxChars: MAX_CV_CHARS };
  const cleaned = raw.replace(/\r\n?/g, "\n").replace(CONTROL_CHARS, " ").replace(LONE_SURROGATES, "\ufffd");
  if (!cleaned.trim()) return { ok: false, reason: "cv_empty" };
  const { text, removed } = redactContacts(cleaned);
  return { ok: true, cv: text.trim(), removed };
}
