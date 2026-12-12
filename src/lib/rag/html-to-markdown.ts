// Job-ad HTML → markdown, so the chunker (chunk.ts) can see the ad's sections. PR 4a, lesson 02.
//
// The chunker splits on markdown headings and nothing else, so this module's one job that matters
// is to turn every visual section title into a heading:
//   - <h1>…<h6> keep their level.
//   - A line that is only bold text ("<p><strong>What you'll do</strong></p>") becomes a heading
//     too. Many ad editors have no heading button, so writers bold a line instead.
// Everything else is kept as plain text: lists stay lists, tables stay tables, links keep their
// text and drop the URL, and scripts, styles and any other tag never reach the output.
//
// Parsing is htmlparser2 (a forgiving tokenizer, the same one cheerio uses), not regexes: ads are
// pasted from word processors and arrive with unclosed tags and odd nesting. Rejected: turndown,
// which emulates a DOM in Node and would still need custom rules for bold-only headings and for
// dropping scripts. Pure: no I/O.

import { parseDocument } from "htmlparser2";
import type { ChildNode, Element } from "domhandler";

// A bold line longer than this is emphasis inside the body, not a section title. A guess, to be
// checked on the pilot's real ads in PR 4b: every bold-only heading in the five synthetic ads is
// under 60 characters.
export const MAX_BOLD_HEADING_CHARS = 100;

// Never rendered, content included.
const DROPPED = new Set([
  "script", "style", "noscript", "template", "iframe", "object", "embed", "svg", "canvas", "head",
  "title", "button", "select", "textarea", "input", "form",
]);
const HEADINGS: Record<string, number> = { h1: 1, h2: 2, h3: 3, h4: 4, h5: 5, h6: 6 };
const BOLD = new Set(["strong", "b"]);

export function htmlToMarkdown(html: string): string {
  const doc = parseDocument(html, { decodeEntities: true, lowerCaseTags: true });
  const blocks = renderBlocks(doc.children, 0);
  return promoteBoldLines(blocks).join("\n\n").trim();
}

// Renders a list of nodes into blocks (paragraphs, headings, list items, tables). Inline runs
// between blocks are gathered into one paragraph, split at <br> into lines.
function renderBlocks(nodes: ChildNode[], depth: number): string[] {
  const out: string[] = [];
  let inline: ChildNode[] = [];
  const flush = () => {
    const text = renderInlineLines(inline);
    if (text) out.push(text);
    inline = [];
  };

  for (const node of nodes) {
    if (node.type === "text" || !isElement(node) || !isBlock(node)) {
      inline.push(node);
      continue;
    }
    flush();
    out.push(...renderBlock(node, depth));
  }
  flush();
  return out;
}

function renderBlock(el: Element, depth: number): string[] {
  const name = el.name;
  if (DROPPED.has(name)) return [];

  const level = HEADINGS[name];
  if (level) {
    const text = plain(renderInline(el.children));
    return text ? [`${"#".repeat(level)} ${text}`] : [];
  }
  if (name === "ul" || name === "ol") return renderList(el, depth);
  if (name === "table") return renderTable(el);
  if (name === "hr") return ["---"];
  if (name === "pre") {
    const code = textOf(el).replace(/\n+$/, "");
    return code.trim() ? ["```\n" + code + "\n```"] : [];
  }
  if (name === "blockquote") {
    return renderBlocks(el.children, depth).map((b) => b.split("\n").map((l) => `> ${l}`).join("\n"));
  }
  // p, div, section, li outside a list, and the rest: their children may hold more blocks.
  return renderBlocks(el.children, depth);
}

// Each top-level item is its own block (separated by a blank line), so the chunker packs whole
// items and its overlap can repeat the last one. Nested items stay inside their parent's block
// with a newline, because the chunker trims every block and would lose their indentation.
function renderList(list: Element, depth: number): string[] {
  const ordered = list.name === "ol";
  const items: string[] = [];
  let n = 0;
  for (const child of list.children) {
    if (!isElement(child)) {
      // Text directly inside <ul> is invalid HTML but happens; keep it as an item.
      const stray = plain(renderInline([child]));
      if (stray) items.push(`${"  ".repeat(depth)}- ${stray}`);
      continue;
    }
    if (DROPPED.has(child.name)) continue;
    if (child.name === "ul" || child.name === "ol") {
      // A list nested directly in a list (no <li> around it): attach to the previous item.
      const nested = renderList(child, depth + 1).join("\n");
      if (items.length) items[items.length - 1] += `\n${nested}`;
      else if (nested) items.push(nested);
      continue;
    }
    n++;
    const marker = ordered ? `${n}.` : "-";
    const indent = "  ".repeat(depth);
    const lines: string[] = [];
    for (const block of renderBlocks(child.children, depth + 1)) {
      // A nested list's lines are already indented; anything else continues the item's text.
      lines.push(...block.split("\n").map((l) => (/^\s*(-|\d+\.) /.test(l) ? l : `${indent}  ${l.trim()}`)));
    }
    const [first, ...rest] = lines;
    if (!first) continue;
    items.push([`${indent}${marker} ${first.trim()}`, ...rest].join("\n"));
  }
  return depth === 0 ? items : [items.join("\n")];
}

function renderTable(table: Element): string[] {
  const rows: string[][] = [];
  const walk = (nodes: ChildNode[]) => {
    for (const node of nodes) {
      if (!isElement(node) || DROPPED.has(node.name)) continue;
      if (node.name === "tr") {
        const cells = node.children
          .filter((c): c is Element => isElement(c) && (c.name === "td" || c.name === "th"))
          .map((c) => plain(renderInline(c.children)).replace(/\|/g, "\\|"));
        if (cells.some(Boolean)) rows.push(cells);
      } else walk(node.children);
    }
  };
  walk(table.children);
  const [header, ...body] = rows;
  if (!header) return [];
  const line = (cells: string[]) => `| ${cells.join(" | ")} |`;
  return [[line(header), line(header.map(() => "---")), ...body.map(line)].join("\n")];
}

// Inline content → text, with bold kept as **…** (promoteBoldLines needs it) and <br> as "\n".
function renderInline(nodes: ChildNode[]): string {
  let out = "";
  for (const node of nodes) {
    if (node.type === "text") {
      out += node.data.replace(/\s+/g, " ");
      continue;
    }
    if (!isElement(node) || DROPPED.has(node.name)) continue;
    if (node.name === "br") {
      out += "\n";
      continue;
    }
    const inner = renderInline(node.children);
    if (BOLD.has(node.name)) {
      // Keep the spaces outside the markers: "**word **" is not bold in markdown.
      const m = /^(\s*)([\s\S]*?)(\s*)$/.exec(inner)!;
      out += m[2] ? `${m[1]}**${m[2]}**${m[3]}` : inner;
    } else out += inner;
  }
  return out;
}

function renderInlineLines(nodes: ChildNode[]): string {
  return renderInline(nodes)
    .split("\n")
    .map((l) => escapeLine(l.replace(/ /g, " ").replace(/ {2,}/g, " ").trim()))
    .filter(Boolean)
    .join("\n");
}

// A body line that starts with "# " would become a heading in the chunker; "#1 priority" would not,
// but escape every leading # to be safe.
function escapeLine(line: string): string {
  return line.replace(/^(#+)/, "\\$1");
}

// For headings and table cells: bold markers mean nothing there.
function plain(text: string): string {
  return text.replace(/\*\*/g, "").replace(/ /g, " ").replace(/\s+/g, " ").trim();
}

const BOLD_LINE = /^(\*\*[^*]+\*\*\s*)+:?$/;

// A line that is only bold text becomes a heading one level below the last real heading (or #
// when there is none), so a bold "Benefits" under "## About the role" nests as
// "About the role › Benefits". Applies to whole lines of a paragraph, so
// "<p><strong>Benefits</strong><br>Thirty days off.</p>" works too. List items never count: a bold
// list item is a list item.
function promoteBoldLines(blocks: string[]): string[] {
  const out: string[] = [];
  let lastLevel = 0;
  for (const block of blocks) {
    const heading = /^(#{1,6}) /.exec(block);
    if (heading) {
      lastLevel = heading[1]!.length;
      out.push(block);
      continue;
    }
    if (/^\s*(-|\d+\.) |^\||^```|^> /.test(block)) {
      out.push(block);
      continue;
    }
    let body: string[] = [];
    const flushBody = () => {
      if (body.length) out.push(body.join("\n"));
      body = [];
    };
    for (const line of block.split("\n")) {
      const title = plain(line).replace(/:$/, "").trim();
      if (BOLD_LINE.test(line.trim()) && title && title.length <= MAX_BOLD_HEADING_CHARS) {
        flushBody();
        out.push(`${"#".repeat(Math.min(lastLevel + 1, 6))} ${title}`);
      } else body.push(line);
    }
    flushBody();
  }
  return out;
}

function textOf(el: Element): string {
  let out = "";
  for (const c of el.children) {
    if (c.type === "text") out += c.data;
    else if (isElement(c) && !DROPPED.has(c.name)) out += c.name === "br" ? "\n" : textOf(c);
  }
  return out;
}

function isElement(node: ChildNode): node is Element {
  return "name" in node && "children" in node;
}

const BLOCKS = new Set([
  "p", "div", "section", "article", "header", "footer", "main", "aside", "nav", "blockquote", "pre",
  "ul", "ol", "li", "table", "hr", "figure", "figcaption", "dl", "dt", "dd", "address", "details",
  "summary", "center", "html", "body", ...Object.keys(HEADINGS), ...DROPPED,
]);

function isBlock(el: Element): boolean {
  return BLOCKS.has(el.name);
}
