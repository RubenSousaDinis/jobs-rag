// Markdown dialect → the `descriptionHtml` and `descriptionPlain` of one synthetic ad. PR 2b.
//
// The dialect, all a company file may use:
//   ## Section           a section title, rendered by the company's `headings` style
//   ### Subsection       rendered by `subheadings`
//   - item               a list item; two more spaces of indent per nesting level
//   1. item              an ordered list item
//   anything else        a paragraph; consecutive lines join with a space; blank line between blocks
//   **bold**, *em*, [text](https://example.com/...) inline
//
// The plain text is derived from the HTML, never written separately, so the two can't disagree.
// Its layout imitates Ashby's: blocks separated by a blank line, list items as " - item".
// Pure and deterministic.

import { parseDocument } from "htmlparser2";
import type { ChildNode, Element } from "domhandler";
import type { HeadingStyle, Style } from "./types";

type Block =
  | { kind: "heading"; level: 2 | 3; text: string }
  | { kind: "para"; text: string }
  | { kind: "list"; ordered: boolean; items: ListItem[] };

interface ListItem {
  text: string;
  children: ListItem[];
  ordered: boolean;
}

const LIST_LINE = /^(\s*)(-|\d+\.)\s+(.*)$/;

export function parseMarkdown(md: string): Block[] {
  const blocks: Block[] = [];
  const chunks = md.replace(/\r\n/g, "\n").split(/\n\s*\n/);
  for (const raw of chunks) {
    const lines = raw.split("\n").filter((l) => l.trim() !== "");
    if (!lines.length) continue;
    const heading = /^(#{2,3})\s+(.*)$/.exec(lines[0]!.trim());
    if (heading && lines.length === 1) {
      blocks.push({ kind: "heading", level: heading[1]!.length as 2 | 3, text: heading[2]!.trim() });
      continue;
    }
    if (heading) {
      // A heading followed directly by text on the next line: split it off.
      blocks.push({ kind: "heading", level: heading[1]!.length as 2 | 3, text: heading[2]!.trim() });
      lines.shift();
    }
    if (lines.every((l) => LIST_LINE.test(l))) {
      blocks.push(parseList(lines));
      continue;
    }
    if (lines.some((l) => LIST_LINE.test(l))) {
      // A paragraph that runs into a list without a blank line: split at the first item.
      const first = lines.findIndex((l) => LIST_LINE.test(l));
      if (first > 0) blocks.push({ kind: "para", text: lines.slice(0, first).map((l) => l.trim()).join(" ") });
      const rest = lines.slice(first);
      if (rest.every((l) => LIST_LINE.test(l))) {
        blocks.push(parseList(rest));
        continue;
      }
      throw new Error(`mixed list and text without a blank line: ${JSON.stringify(raw.slice(0, 80))}`);
    }
    blocks.push({ kind: "para", text: lines.map((l) => l.trim()).join(" ") });
  }
  return blocks;
}

function parseList(lines: string[]): Block {
  const root: ListItem = { text: "", children: [], ordered: false };
  const stack: { indent: number; item: ListItem }[] = [{ indent: -1, item: root }];
  for (const line of lines) {
    const m = LIST_LINE.exec(line)!;
    const indent = m[1]!.length;
    const item: ListItem = { text: m[3]!.trim(), children: [], ordered: m[2] !== "-" };
    while (stack.length > 1 && stack.at(-1)!.indent >= indent) stack.pop();
    stack.at(-1)!.item.children.push(item);
    stack.push({ indent, item });
  }
  return { kind: "list", ordered: root.children[0]?.ordered ?? false, items: root.children };
}

const ESCAPES: Record<string, string> = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" };
const escapeHtml = (s: string) => s.replace(/[&<>"]/g, (c) => ESCAPES[c]!);

export function renderInline(text: string): string {
  let out = escapeHtml(text);
  out = out.replace(
    /\[([^\]]+)\]\((https?:\/\/[^)\s]+)\)/g,
    (_m, label: string, url: string) =>
      `<a target="_blank" rel="noopener noreferrer nofollow" href="${url}"><u>${label}</u></a>`,
  );
  out = out.replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>");
  out = out.replace(/(^|[^*\w])\*([^*\s][^*]*?)\*(?!\w)/g, "$1<em>$2</em>");
  return out;
}

const DEEPER: Record<HeadingStyle, HeadingStyle> = { h1: "h2", h2: "h3", h3: "h4", h4: "h4", bold: "bold", plain: "plain" };

export function renderHtml(md: string, style: Style): string {
  const pAttr = style.paragraphAttr ? ' style="min-height:1.5em"' : "";
  const p = (inner: string) => `<p${pAttr}>${inner}</p>`;
  const out: string[] = [];
  let first = true;

  const heading = (text: string, as: HeadingStyle) => {
    const inner = renderInline(text);
    if (as === "plain") return p(inner);
    if (as === "bold") return p(`<strong>${inner}</strong>`);
    return `<${as}>${style.boldInHeadings ? `<strong>${inner}</strong>` : inner}</${as}>`;
  };

  const list = (items: ListItem[], ordered: boolean): string => {
    const tag = ordered ? "ol" : "ul";
    const lis = items.map((it) => {
      const body = style.lists === "li-p" ? p(renderInline(it.text)) : renderInline(it.text);
      const nested = it.children.length ? list(it.children, it.children[0]!.ordered) : "";
      return `<li>${body}${nested}</li>`;
    });
    return `<${tag}${pAttr}>${lis.join("")}</${tag}>`;
  };

  const typed = (items: ListItem[], depth: number): string[] =>
    items.flatMap((it, i) => [
      `${"&nbsp;&nbsp;&nbsp;".repeat(depth)}${it.ordered ? `${i + 1}.` : depth ? "◦" : "•"} ${renderInline(it.text)}`,
      ...typed(it.children, depth + 1),
    ]);

  for (const block of parseMarkdown(md)) {
    if (block.kind === "heading") {
      if (style.spacer && !first) out.push(p(""));
      out.push(heading(block.text, block.level === 2 ? style.headings : (style.subheadings ?? DEEPER[style.headings])));
    } else if (block.kind === "para") {
      out.push(p(renderInline(block.text)));
    } else if (style.lists === "typed") {
      out.push(p(typed(block.items, 0).join("<br>")));
    } else {
      out.push(list(block.items, block.ordered));
    }
    first = false;
  }
  return out.join("");
}

// ---- HTML → plain text, Ashby-like ----

const BLOCK_TAGS = new Set(["p", "div", "h1", "h2", "h3", "h4", "h5", "h6"]);

function isElement(n: ChildNode): n is Element {
  return n.type === "tag";
}

function inlineText(nodes: ChildNode[]): string {
  let s = "";
  for (const n of nodes) {
    if (n.type === "text") s += n.data;
    else if (isElement(n)) s += n.name === "br" ? "\n" : inlineText(n.children);
  }
  return s;
}

export function htmlToPlain(html: string): string {
  const doc = parseDocument(html, { decodeEntities: true });
  const blocks: string[] = [];
  const walk = (nodes: ChildNode[], depth: number) => {
    for (const n of nodes) {
      if (!isElement(n)) {
        if (n.type === "text" && n.data.trim()) blocks.push(n.data.trim());
        continue;
      }
      if (n.name === "ul" || n.name === "ol") {
        for (const li of n.children.filter(isElement)) {
          const own = li.children.filter((c) => !(isElement(c) && (c.name === "ul" || c.name === "ol")));
          blocks.push(`${"  ".repeat(depth)} - ${inlineText(own).replace(/\s+/g, " ").trim()}`);
          walk(li.children.filter((c) => isElement(c) && (c.name === "ul" || c.name === "ol")), depth + 1);
        }
      } else if (BLOCK_TAGS.has(n.name)) {
        blocks.push(inlineText(n.children).replace(/ /g, " ").trim());
      } else {
        walk(n.children, depth);
      }
    }
  };
  walk(doc.children, 0);
  return blocks.join("\n\n").trim();
}
