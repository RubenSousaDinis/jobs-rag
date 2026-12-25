// Words of /about kept as data (design 12 handoff 6.3): the rows of "What happens to what you type",
// who else receives it, the links that leave the site, the crawler's paragraph, and the list of
// sections. PR 12b; PR 7i removed the words for a repository or takedown address not yet set. The rest of the page's sentences are fixed and live in its JSX.
//
// Three sentences differ from the handoff, corrected against the code and decided by the CTO in
// PR 12b: `llm_usage.at` is written from `toISOString()` (src/lib/llm/budget.ts), so the time of a
// model call is kept to the millisecond, not to the second; and the per-address limits are hourly
// for searching and reading a search, daily only for the CV match (src/lib/limits/rules.ts), so the
// page says "limits" and "rate limits", not "daily limits".
//
// These rows must say no less than the code stores, and must agree with the match page's "Before you
// send it" (src/lib/llm/match/words.ts, FORM_WORDS.privacy). If one changes, change both.

export interface KeptRow {
  /** The thing, in the visitor's words (an h3). */
  what: string;
  /** Filled tag when something is stored. */
  kept: boolean;
  tag: "Not kept" | "Kept" | "Kept, as text";
  why: string;
  /** The mechanism in the spec's words, in the machine's mono. */
  how: string;
}

export const KEPT_ROWS: readonly KeptRow[] = [
  {
    what: "Your CV",
    kept: false,
    tag: "Not kept",
    why: "It is held in memory for the one request that matches it. It is not written to the database, to the logs or to the cache.",
    how: "in memory for one request · not in the database, not in logs, not in the cache",
  },
  {
    what: "What is drafted from your CV: a short profile, search phrases and their embeddings",
    kept: false,
    tag: "Not kept",
    why: "The same: in memory for that one request. The cache that speeds up repeated searches is skipped for them.",
    how: "the query cache is bypassed for CV-derived queries",
  },
  {
    what: "The result of a CV match",
    kept: false,
    tag: "Not kept",
    why: "It is sent to your browser and nowhere else. It lives in that tab: a reload loses it.",
    how: "returned to the browser only",
  },
  {
    what: "What you type in the search box",
    kept: true,
    tag: "Kept, as text",
    // The last sentence: added in review (CTO, PR 12b brief), so the row and "Usage counters" agree.
    why: "The text is stored with no network address, no session and no time finer than the day. It is used to answer repeated searches faster, and to grow the list of questions the search is measured with. The usage counters below record that a search was read, and when, but not its text. If the search server does not answer, the site may also store a scramble, made with a secret key, of the search together with that day’s scramble of your network address, and the time to the minute. It lets the page try again without counting twice against your limit. It works for one to two minutes. Storing a new one deletes up to 100 that have run out, and the first search of a new day (UTC) deletes those of earlier days.",
    how: "table query_cache: the text and a date · no IP, no session, no timestamp finer than a day · table rate_limits, search_retry keys: an HMAC of the search and the daily hash, the minute",
  },
  {
    what: "Your network (IP) address",
    kept: false,
    tag: "Not kept",
    why: "The address itself is never stored. What is stored is a scramble of it that changes daily, in two places: with the counts for the rate limits, and with the usage counters below, next to each call to a model. It is also one of the two things scrambled together when the search server does not answer, as described above. Because it changes every day, one day’s scramble cannot be matched with another’s.",
    how: "a salted HMAC of the address, in rate_limits and in llm_usage.ip_hash, and an input of the search_retry keys in rate_limits · the salt rotates daily, so hashes cannot be joined across days",
  },
  {
    what: "Usage counters",
    kept: true,
    tag: "Kept",
    why: "For each call to a model: when it was made, to the millisecond, what it was for (reading a search or matching a CV), tokens, cost, time taken, which model, how it ended, and that day’s scramble of the network address it came from. Nothing of what was typed or pasted.",
    how: "table llm_usage: at (to the millisecond), kind, model, tokens, cost, ms, outcome, ip_hash (the daily hash)",
  },
  {
    what: "The pages that are opened",
    kept: true,
    tag: "Kept",
    why: "About how many times each page was opened that day, and from which site or app: its name only, such as www.linkedin.com or com.linkedin.android. It is kept with no network address, no browser, nothing of what was typed, and no time finer than the day.",
    how: "table page_loads: day, path, referring site or app, loads · no IP or hash of it, no cookie, no query string, no timestamp finer than a day",
  },
];

/** "Who else receives it": where a visitor's words go besides this site (handoff 6.3; CTO, round 1
 *  of PR 12, decision 2: the search sentence goes to both providers). Agrees with the match page's
 *  "Where it goes." (words.ts). The retention slot of each provider is rendered after its `gets`. */
export const RECEIVERS = [
  { name: "Anthropic", gets: "Your CV, when you ask for a match: its models read it twice. With it goes the place the match uses: the country read from your CV, the one you picked, your country and region filters, or that you would work anywhere. Your search sentence, when a model reads it into filters." },
  { name: "Voyage AI", gets: "The three search phrases drafted from your CV, and your search sentence, to search by meaning." },
  {
    name: "This site’s own search server",
    gets: "Your search sentence, and the three search phrases drafted from a CV. With a match go also the filters you set, their countries and regions included. With no country or region filter, the country the match looks in goes instead: the one read from your CV, or the one you picked. When a match uses a place, also the ids of the jobs it found, to ask what each ad says about where you must live. It never receives the CV, the rest of the profile or a network address, and it does not log what requests contain.",
  },
] as const;

/** The words of the links that leave the site (handoff 6.3). */
export const ABOUT_LINKS = {
  repo: "The repository",
  newIssue: "Open an issue on GitHub",
  retentionLink: (provider: "Anthropic" | "Voyage AI") => `${provider}’s terms on what it keeps`,
} as const;

/** Section 4's last paragraph: its lead-in and first sentence follow what the crawler sends (handoff 5.5). */
export function crawlerParagraph(crawlerNamesAbout: boolean): { lead: string; text: string } {
  const rest =
    "It reads only what a board publishes to everyone, once a day, at most two requests at a time, and it asks whether a board has changed before reading it again.";
  return crawlerNamesAbout
    ? { lead: "If you found this page in your server’s logs.", text: `The crawler that reads the boards names itself and this page in its User-Agent. ${rest}` }
    : { lead: "How the boards are read.", text: `The crawler names itself in its User-Agent. ${rest}` };
}

/** The list of sections: fragment ids are public addresses (handoff 4: /about#takedown). Never rename. */
export const ABOUT_SECTIONS = [
  ["what", "What it is"],
  ["source", "Where the jobs come from"],
  ["data", "What happens to what you type"],
  ["takedown", "Employers: taking your jobs off this site"],
  ["code", "The code"],
] as const;
