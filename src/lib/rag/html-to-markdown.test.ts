import { describe, expect, it } from "vitest";
import { htmlToMarkdown, MAX_BOLD_HEADING_CHARS } from "./html-to-markdown";

describe("htmlToMarkdown", () => {
  const cases: { name: string; html: string; md: string }[] = [
    { name: "paragraphs", html: "<p>One.</p><p>Two.</p>", md: "One.\n\nTwo." },
    { name: "real headings keep their level", html: "<h2>About</h2><p>Text.</p><h3>Team</h3>", md: "## About\n\nText.\n\n### Team" },
    { name: "a bold-only paragraph becomes a heading", html: "<p><strong>What you'll do</strong></p><p>Build.</p>", md: "# What you'll do\n\nBuild." },
    { name: "<b> counts as bold, and a trailing colon is dropped", html: "<p><b>Requirements:</b></p>", md: "# Requirements" },
    { name: "a colon outside the bold is dropped too", html: "<p><strong>Benefits</strong>:</p>", md: "# Benefits" },
    { name: "two bold runs on one line still make one heading", html: "<p><strong>About</strong> <strong>us</strong></p>", md: "# About us" },
    {
      name: "a bold line nests under the last real heading",
      html: "<h2>The role</h2><p><strong>Scope</strong></p><p>Own it.</p>",
      md: "## The role\n\n### Scope\n\nOwn it.",
    },
    {
      name: "a bold first line before <br> becomes a heading; the rest stays body",
      html: "<p><strong>Perks</strong><br>Thirty days off.</p>",
      md: "# Perks\n\nThirty days off.",
    },
    { name: "bold inside a sentence stays inline", html: "<p>We use <strong>Go</strong> daily.</p>", md: "We use **Go** daily." },
    { name: "a bold list item is not a heading", html: "<ul><li><strong>Go</strong></li></ul>", md: "- **Go**" },
    {
      name: "a long bold paragraph is emphasis, not a heading",
      html: `<p><strong>${"x".repeat(MAX_BOLD_HEADING_CHARS + 1)}</strong></p>`,
      md: `**${"x".repeat(MAX_BOLD_HEADING_CHARS + 1)}**`,
    },
    { name: "list items are separate blocks", html: "<ul><li>A</li><li>B</li></ul>", md: "- A\n\n- B" },
    { name: "ordered lists are numbered", html: "<ol><li>First</li><li>Second</li></ol>", md: "1. First\n\n2. Second" },
    { name: "<p> inside <li> is flattened", html: "<ul><li><p>Ship code.</p></li></ul>", md: "- Ship code." },
    {
      name: "nested lists stay with their parent item, indented",
      html: "<ul><li>Languages<ul><li>Go</li><li>Rust<ul><li>async</li></ul></li></ul></li><li>Tools</li></ul>",
      md: "- Languages\n  - Go\n  - Rust\n    - async\n\n- Tools",
    },
    { name: "links keep their text, drop the URL", html: '<p>See <a href="https://x.test">our blog</a>.</p>', md: "See our blog." },
    { name: "entities are decoded", html: "<p>R&amp;D &lt;team&gt; caf&eacute;&nbsp;bar</p>", md: "R&D <team> café bar" },
    { name: "whitespace collapses", html: "<p>  a \n\n  b\t c </p>", md: "a b c" },
    { name: "empty paragraphs vanish", html: "<p></p><p> </p><p>&nbsp;</p><p>x</p>", md: "x" },
    { name: "a body line starting with # is escaped", html: "<p># of users grew</p>", md: "\\# of users grew" },
    { name: "hr becomes a rule", html: "<p>a</p><hr><p>b</p>", md: "a\n\n---\n\nb" },
    { name: "tables keep a header row", html: "<table><tr><th>City</th><th>Days</th></tr><tr><td>Lisbon</td><td>2</td></tr></table>", md: "| City | Days |\n| --- | --- |\n| Lisbon | 2 |" },
    { name: "unclosed tags are tolerated", html: "<p>One<p>Two<ul><li>A<li>B</ul>", md: "One\n\nTwo\n\n- A\n\n- B" },
    { name: "plain text with no tags", html: "Just text.", md: "Just text." },
  ];

  it.each(cases)("$name", ({ html, md }) => {
    expect(htmlToMarkdown(html)).toBe(md);
  });

  const hostile: { name: string; html: string }[] = [
    { name: "script", html: "<p>ok</p><script>alert('x')</script>" },
    { name: "script inside a paragraph", html: "<p>ok<script>alert('x')</script></p>" },
    { name: "style", html: "<style>p{color:red}</style><p>ok</p>" },
    { name: "iframe and noscript", html: "<iframe src='x'>alert('x')</iframe><noscript>alert('x')</noscript><p>ok</p>" },
    { name: "event handler attributes", html: "<p onclick=\"alert('x')\">ok</p><img src=x onerror=\"alert('x')\">" },
    { name: "svg", html: "<svg><script>alert('x')</script></svg><p>ok</p>" },
    { name: "comments", html: "<!-- alert('x') --><p>ok</p>" },
    { name: "unknown tags", html: "<custom-el data-x='1'><span style='x'>ok</span></custom-el>" },
  ];

  it.each(hostile)("no raw HTML or script survives: $name", ({ html }) => {
    const md = htmlToMarkdown(html);
    expect(md).toBe("ok");
    expect(md).not.toMatch(/[<>]|alert/);
  });
});
