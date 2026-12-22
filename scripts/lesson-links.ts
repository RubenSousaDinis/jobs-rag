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

/** A link that names a lesson tag but doesn't lead to it on GitHub, e.g. one `../` too few. */
export interface MalformedLink {
  file: string;
  line: number;
  target: string;
}

/** Link targets: `](x)`, `](<x>)`, `[ref]: x`, `href="x"`, and bare URLs. */
const TARGET = /(?:\]\(\s*<?|^\[[^\]]+\]:\s*<?|href=["'])([^\s)>"']+)|(https:\/\/github\.com\/[^\s)>"'`]+)/gm;

export function findLessonLinks(file: string, text: string): { links: LessonLink[]; malformed: MalformedLink[] } {
  const links: LessonLink[] = [];
  const malformed: MalformedLink[] = [];
  const repoPath = new URL(REPO_URL).pathname;
  for (const match of text.matchAll(TARGET)) {
    const target = match[1] ?? match[2] ?? "";
    if (!/(?:blob|tree)\/lesson-/.test(target)) continue;
    const line = text.slice(0, match.index).split("\n").length;
    // Resolve it as GitHub does for a file shown on main, so a wrong number of `../` is caught.
    const url = new URL(target, `${REPO_URL}/blob/main/${file}`);
    const inRepo = url.href.startsWith(`${REPO_URL}/`) ? url.pathname.slice(repoPath.length) : "";
    const parts = /^\/(?:blob|tree)\/(lesson-[^/]+)(?:\/(.*))?$/.exec(inRepo);
    const tag = parts?.[1];
    if (!parts || !tag) {
      malformed.push({ file, line, target });
      continue;
    }
    links.push({ file, line, target, tag, path: decodeURIComponent(parts[2] ?? "").replace(/\/+$/, "") });
  }
  return { links, malformed };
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
