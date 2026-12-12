import { describe, expect, it } from "vitest";
import { chunkMarkdown } from "./chunk";

// Small limits keep the fixtures readable; the real defaults live in chunk.ts.
const small = { maxChars: 120, overlapChars: 40 };

describe("chunkMarkdown: headings", () => {
  it("starts a new chunk at every heading and records the heading path", () => {
    const md = [
      "# Backend Engineer",
      "Intro paragraph.",
      "## The role",
      "### What you'll do",
      "Build the API.",
      "### What you bring",
      "Five years of Go.",
      "## Benefits",
      "Thirty days off.",
    ].join("\n");

    expect(chunkMarkdown(md)).toEqual([
      { position: 0, heading: "Backend Engineer", text: "Intro paragraph." },
      { position: 1, heading: "Backend Engineer › The role › What you'll do", text: "Build the API." },
      { position: 2, heading: "Backend Engineer › The role › What you bring", text: "Five years of Go." },
      // Going back up to ## drops the ### from the path.
      { position: 3, heading: "Backend Engineer › Benefits", text: "Thirty days off." },
    ]);
  });

  it("skips headings with no body of their own", () => {
    // "## The role" only introduces the ### below it: an empty chunk would
    // still get an embedding, and it would match every question a little.
    const md = "## The role\n\n### Scope\nBody.";
    expect(chunkMarkdown(md).map((c) => c.heading)).toEqual(["The role › Scope"]);
  });

  it("keeps text before the first heading, with an empty heading", () => {
    expect(chunkMarkdown("Loose text.\n# Title\nBody.")).toEqual([
      { position: 0, heading: "", text: "Loose text." },
      { position: 1, heading: "Title", text: "Body." },
    ]);
  });

  it("does not treat # inside a code fence as a heading", () => {
    const md = "# Setup\n```sh\n# install deps\npnpm i\n```";
    const chunks = chunkMarkdown(md);
    expect(chunks).toHaveLength(1);
    expect(chunks[0]!.heading).toBe("Setup");
    expect(chunks[0]!.text).toContain("# install deps");
  });

  it("drops horizontal rules, which carry no meaning", () => {
    const md = "# Role — Acme\n- **URL:** https://acme.io/1\n\n---\n\nAbout the team.";
    expect(chunkMarkdown(md)[0]!.text).toBe("- **URL:** https://acme.io/1\n\nAbout the team.");
  });
});

describe("chunkMarkdown: size", () => {
  const para = (n: number) => `Paragraph ${n} ${"x".repeat(41)}.`; // 54 chars

  it("packs whole paragraphs up to maxChars", () => {
    const md = "# JD\n" + [1, 2, 3, 4].map(para).join("\n\n");
    const chunks = chunkMarkdown(md, { maxChars: 120, overlapChars: 0 });
    // 54 + 2 + 54 = 110 fits; adding a third (166) does not.
    expect(chunks.map((c) => c.text)).toEqual([
      `${para(1)}\n\n${para(2)}`,
      `${para(3)}\n\n${para(4)}`,
    ]);
  });

  it("repeats the last paragraph at the start of the next chunk when it is short enough", () => {
    const short = "Short one."; // 10 chars, under overlapChars
    const md = `# JD\n${para(1)}\n\n${short}\n\n${para(2)}\n\n${para(3)}`;
    const texts = chunkMarkdown(md, small).map((c) => c.text);
    expect(texts[0]).toBe(`${para(1)}\n\n${short}`);
    expect(texts[1]!.startsWith(`${short}\n\n${para(2)}`)).toBe(true);
  });

  it("does not repeat a paragraph longer than overlapChars", () => {
    const md = "# JD\n" + [1, 2, 3, 4].map(para).join("\n\n");
    const texts = chunkMarkdown(md, small).map((c) => c.text);
    expect(texts[1]!.startsWith(para(3))).toBe(true);
  });

  it("splits a paragraph longer than maxChars at sentence ends", () => {
    const sentence = (n: number) => `Sentence ${n} ${"y".repeat(30)}.`; // 43 chars
    const long = [1, 2, 3, 4, 5].map(sentence).join(" ");
    const texts = chunkMarkdown(`# S\n${long}`, { maxChars: 100, overlapChars: 0 }).map((c) => c.text);
    expect(texts).toEqual([
      `${sentence(1)} ${sentence(2)}`,
      `${sentence(3)} ${sentence(4)}`,
      sentence(5),
    ]);
  });

  it("falls back to words when a single sentence is longer than maxChars", () => {
    const words = Array.from({ length: 40 }, (_, i) => `word${i}`).join(" ");
    const texts = chunkMarkdown(`# S\n${words}`, { maxChars: 50, overlapChars: 0 }).map((c) => c.text);
    expect(texts.length).toBeGreaterThan(1);
    expect(texts.join(" ")).toBe(words);
  });

  it("splits a long table by rows and repeats the header in every piece", () => {
    // Found on a real table in the earlier project: it had no blank lines, so the
    // sentence fallback cut rows in half and left the second half of a row with
    // no first cell and no header.
    const header = "| Gap | Say |\n|---|---|";
    const rows = [1, 2, 3, 4].map((n) => `| Gap ${n} | Answer ${n} ${"z".repeat(20)}. Second sentence. |`);
    const texts = chunkMarkdown(`# Gaps\n${header}\n${rows.join("\n")}`, { maxChars: 120, overlapChars: 0 }).map(
      (c) => c.text,
    );
    expect(texts.length).toBeGreaterThan(1);
    for (const t of texts) expect(t.startsWith(`${header}\n| Gap `)).toBe(true);
    // Every row survives whole, exactly once.
    expect(texts.flatMap((t) => t.split("\n").slice(2))).toEqual(rows);
  });

  it("never returns a chunk longer than maxChars", () => {
    const md = [
      "# Big",
      "a ".repeat(400),
      "Short.",
      `${"b".repeat(30)}. `.repeat(20),
      "## Nested",
      "c".repeat(90),
    ].join("\n\n");
    for (const c of chunkMarkdown(md, small)) expect(c.text.length).toBeLessThanOrEqual(small.maxChars);
  });

  it("numbers positions 0..n-1 across sections", () => {
    const md = "# A\n" + [1, 2, 3].map(para).join("\n\n") + "\n# B\nTail.";
    const chunks = chunkMarkdown(md, { maxChars: 60, overlapChars: 0 });
    expect(chunks.map((c) => c.position)).toEqual(chunks.map((_, i) => i));
    expect(chunks.at(-1)).toMatchObject({ heading: "B", text: "Tail." });
  });
});
