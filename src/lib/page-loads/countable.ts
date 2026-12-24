// Which requests are a person loading a page, and what is kept of one. PR 13e, #10; spec §11.
//
// Pure: headers in, a path and a referrer out. The address, the browser and the query string are
// never in what comes out, so nothing after this file can store them.

export const COUNTED_PATHS = ["/", "/search", "/match", "/match/example", "/about", "/eval"];

export interface PageLoad {
  path: string;
  /** A site's hostname, an Android app's package name, or one of REFERRER. */
  referrer: string;
}

/** What `referrer` says when it isn't an outside host or app. Nothing passes HOSTNAME with a bracket. */
export const REFERRER = {
  none: "(none)",
  own: "(own)",
  /** Neither a public website nor an Android app: not a URL, another scheme, an IP address, `intranet`. */
  unreadable: "(unreadable)",
  /** An outside host or app past the day's cap (store.ts). */
  other: "(other)",
} as const;

type Headers = { get(name: string): string | null };

/** Null when the request isn't a page load to count. */
export function countable(method: string, path: string, headers: Headers): PageLoad | null {
  if (method !== "GET" || !COUNTED_PATHS.includes(path) || !isDocument(headers) || isCrawler(headers.get("user-agent"))) return null;
  return { path, referrer: referrerOf(headers.get("referer"), headers.get("host")) };
}

/**
 * A page being opened, not data for one that is already open. Next removes its own `rsc` and
 * `next-router-prefetch` headers before the proxy sees them, so the rule reads the browser's:
 * a click on a link inside the app is a fetch, and its Sec-Fetch-Dest is `empty`. A browser that
 * doesn't send that header asks for `text/html` when it opens a page, and Next's fetch doesn't.
 */
function isDocument(headers: Headers): boolean {
  if (/prefetch/i.test(`${headers.get("sec-purpose")} ${headers.get("purpose")} ${headers.get("x-moz")}`)) return false;
  const dest = headers.get("sec-fetch-dest");
  return dest ? dest === "document" : (headers.get("accept") ?? "").includes("text/html");
}

/**
 * Obvious programs only. Every browser's name starts with "Mozilla/" (Opera Mini's with "Opera/"),
 * which already drops scripts and most link previews, LinkedIn's, Slack's, X's, Facebook's and
 * WhatsApp's among them. The list is for the programs that start like a browser. CUBOT makes phones.
 */
function isCrawler(userAgent: string | null): boolean {
  if (!userAgent || !/^(Mozilla|Opera)\//.test(userAgent)) return true;
  return /(?<!cu)bot|crawl|spider|slurp|facebookexternalhit|headless|lighthouse|preview|inspectiontool/i.test(userAgent);
}

/** How an Android app names itself: android-app://com.linkedin.android/. Its host is the package name. */
const ANDROID_APP = "android-app:";

/** At least two labels of letters, digits, "-" and "_", the last not a number: no IP address. */
const HOSTNAME = /^([a-z0-9_-]+\.)+(?!\d+$)[a-z0-9_-]+$/;
const MAX_HOSTNAME = 253; // DNS' own limit.

function referrerOf(referer: string | null, host: string | null): string {
  if (!referer) return REFERRER.none;
  const from = hostnameOf(referer);
  if (!from) return REFERRER.unreadable;
  if (host && /^https?:/i.test(referer.trim()) && from === hostnameOf(`http://${host}`)) return REFERRER.own;
  return from.length <= MAX_HOSTNAME && HOSTNAME.test(from) ? from : REFERRER.unreadable;
}

/** Lower case, with no port, path, query or credentials: URL parses them all away. */
function hostnameOf(url: string): string | null {
  const parsed = URL.parse(url);
  if (!parsed || !["http:", "https:", ANDROID_APP].includes(parsed.protocol)) return null;
  // URL lowers a website's host by itself, and leaves another scheme's as it was sent.
  return parsed.hostname.toLowerCase().replace(/\.$/, "");
}
