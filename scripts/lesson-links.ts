// Finds the links that lessons and the README make to code at a lesson tag (`blob/lesson-NN/path`,
// `tree/lesson-NN`), and reads the committed tag map. Pure: text in, data out. PR 13d (#37).

export const LESSONS_DIR = "docs/lessons";
export const MAP_FILE = `${LESSONS_DIR}/tags.json`;
export const TEMPLATE_FILE = `${LESSONS_DIR}/TEMPLATE.md`;
export const REPO_URL = "https://github.com/RubenSousaDinis/jobs-rag";

export interface LessonLink {
  file: string;
  line: number;
  /** The link as written. */
  target: string;
  tag: string;
  /** Path inside the repo at that tag; "" is the root. */
  path: string;
}

/**
 * A link that names a lesson tag in any form other than `blob/<tag>/path` or `tree/<tag>`: a `../`
 * too few, `raw/`, `Lesson-02`, a broken `%` escape. The check can't vouch for it, so it is a
 * problem, never a skip.
 */
export interface MalformedLink {
  file: string;
  line: number;
  target: string;
}

/** Link targets: `](x)`, `](<x>)`, `[ref]: x` (indented or quoted too), `href="x"`, and bare URLs. */
const TARGET = /(?:\]\(\s*<?|^[ \t>]*\[[^\]]+\]:\s*<?|(?:href|src)=["'])([^\s)>"']+)|((?:https?:\/\/|www\.)[^\s)>"'`]+)/gim;

export function findLessonLinks(file: string, text: string): { links: LessonLink[]; malformed: MalformedLink[] } {
  const links: LessonLink[] = [];
  const malformed: MalformedLink[] = [];
  for (const match of text.matchAll(TARGET)) {
    const target = match[1] ?? match[2] ?? "";
    const found = readTarget(file, target);
    if (!found) continue;
    const line = text.slice(0, match.index).split("\n").length;
    if (found === "malformed") malformed.push({ file, line, target });
    else links.push({ file, line, target, ...found });
  }
  return { links, malformed };
}

const REF_THEN_TAG = /(?:blob|tree|raw|blame|commits?|tags?)\/lesson-/i;
const TAG_ANYWHERE = /(?:^|[^a-z0-9])lesson-(?:\d+[a-z]*|nn)(?![a-z0-9-])/i;

/** The tag and path a link leads to, "malformed", or undefined when it isn't about a lesson tag. */
function readTarget(file: string, target: string): Pick<LessonLink, "tag" | "path"> | "malformed" | undefined {
  const written = decode(target) ?? target;
  if (!REF_THEN_TAG.test(written) && !TAG_ANYWHERE.test(written)) return undefined;

  // Resolve it as GitHub does for a file shown on main, so a wrong number of `../` is caught.
  const base = `${REPO_URL}/blob/main/${file}`;
  const absolute = /^www\./i.test(target) ? `https://${target}` : target;
  if (!URL.canParse(absolute, base)) return "malformed";
  const url = new URL(absolute, base);
  if (!isOurs(url)) return undefined;

  const inRepo = url.href.startsWith(`${REPO_URL}/`) ? url.pathname.slice(new URL(REPO_URL).pathname.length) : "";
  const [, tag, rawPath = ""] = /^\/(?:blob|tree)\/(lesson-[^/]+)(?:\/(.*))?$/.exec(inRepo) ?? [];
  if (tag) {
    const path = decode(rawPath);
    return path === undefined ? "malformed" : { tag, path: path.replace(/\/+$/, "") };
  }
  // A file on main may have a tag-like name, such as an image.
  if (/^\/(?:blob|tree)\/main\//.test(inRepo) && !REF_THEN_TAG.test(written)) return undefined;
  return "malformed";
}

/** GitHub under any of its host names, and this repo's owner. Other sites may have a "lesson-01" too. */
function isOurs(url: URL): boolean {
  const owner = new URL(REPO_URL).pathname.split("/")[1]?.toLowerCase();
  const onGitHub = /(?:^|\.)github(?:usercontent)?\.com$/.test(url.hostname);
  return onGitHub && url.pathname.toLowerCase().split("/").includes(owner ?? "");
}

function decode(text: string): string | undefined {
  try {
    return decodeURIComponent(text);
  } catch {
    return undefined;
  }
}

/** Lesson tags the text names, linked or not. */
export function findMentions(text: string): string[] {
  return [...new Set(text.match(/\blesson-[0-9]+[a-z]*\b/g) ?? [])];
}

/** The lesson a tag belongs to: `lesson-05g` is `docs/lessons/05g-*.md`. */
export function ownLesson(tag: string, files: readonly string[]): string | undefined {
  const prefix = `${LESSONS_DIR}/${tag.slice("lesson-".length)}-`;
  return files.find((f) => f.startsWith(prefix));
}

export interface MapEntry {
  commit: string;
  why: string;
}
export type TagMap = Record<string, MapEntry>;

export function parseTagMap(json: string): TagMap {
  const map = JSON.parse(json) as TagMap;
  for (const [tag, entry] of Object.entries(map)) {
    if (!/^lesson-[0-9a-z]+$/.test(tag)) throw new Error(`${MAP_FILE}: "${tag}" is not a lesson tag`);
    if (!/^[0-9a-f]{40}$/.test(entry?.commit)) throw new Error(`${MAP_FILE}: ${tag} needs a full 40-character commit`);
    if (!entry.why) throw new Error(`${MAP_FILE}: ${tag} needs a "why"`);
  }
  return map;
}
