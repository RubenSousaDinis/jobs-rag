// splitSentences on synthetic passages shaped like the corpus's (bullets, blank lines between them,
// several sentences in one bullet). Pure. PR 10h.

import { readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { chunkMarkdown } from "../../rag/chunk";
import { htmlToMarkdown } from "../../rag/html-to-markdown";
import { splitSentences } from "./sentences";

const cut = (text: string) => splitSentences(text).map(({ start, end }) => text.slice(start, end));

describe("splitSentences", () => {
  it("cuts after . ! ? when a new sentence follows", () => {
    expect(cut("We build ledgers. You will own one! Ready? Apply.")).toEqual(["We build ledgers.", "You will own one!", "Ready?", "Apply."]);
  });

  it("keeps abbreviations, initials and decimals inside their sentence", () => {
    expect(cut("Use a typed language, e.g. Go or Rust. Report to Dr. Silva, J. Costa and the U.S. team at 9 a.m. Daily. Pay is 4.5 times the median.")).toEqual([
      "Use a typed language, e.g. Go or Rust.",
      "Report to Dr. Silva, J. Costa and the U.S. team at 9 a.m. Daily.",
      "Pay is 4.5 times the median.",
    ]);
  });

  it("does not cut before a lowercase word (an abbreviation it doesn't know)", () => {
    expect(cut("Experience with approx. ten services. Then more.")).toEqual(["Experience with approx. ten services.", "Then more."]);
    expect(cut("Go, Rust, etc. and some SQL.")).toEqual(["Go, Rust, etc. and some SQL."]);
  });

  it("ends a sentence at every line break, and leaves the list marker out of it", () => {
    const text = "- Six years of Python\n\n- Built a ledger. Tell us what broke\n* Kafka\n• Spark\n1. First item\n2) Second item";
    expect(cut(text)).toEqual(["Six years of Python", "Built a ledger.", "Tell us what broke", "Kafka", "Spark", "First item", "Second item"]);
  });

  it("skips empty lines, whitespace-only lines and bare list markers", () => {
    expect(cut("\n\n  \nOne.\n-\n\t\n  Two.  \n\n")).toEqual(["One.", "Two."]);
  });

  it("keeps closing quotes and brackets with the sentence they close", () => {
    expect(cut('We say "ship it." Then we do (mostly.) Next.')).toEqual(['We say "ship it."', "Then we do (mostly.)", "Next."]);
  });

  it("gives one range over the whole text when there is no sentence in it", () => {
    expect(splitSentences("")).toEqual([{ start: 0, end: 0 }]);
    expect(splitSentences("  \n ")).toEqual([{ start: 0, end: 4 }]);
  });

  it("returns ordered, disjoint, trimmed ranges that are exact substrings, on every passage of the synthetic corpus", () => {
    // Every chunk of every ad in the fixture corpus, cut by the chunker: the passages the match sends.
    const dir = path.join(process.cwd(), "fixtures", "corpus");
    const texts = readdirSync(dir)
      .filter((f) => f.endsWith(".json"))
      .flatMap((f) => (JSON.parse(readFileSync(path.join(dir, f), "utf8")) as { jobs: { descriptionHtml: string }[] }).jobs)
      .flatMap((j) => chunkMarkdown(htmlToMarkdown(j.descriptionHtml)).map((c) => c.text));
    expect(texts.length).toBeGreaterThan(50);
    for (const text of texts) {
      const ranges = splitSentences(text);
      let last = 0;
      for (const r of ranges) {
        expect(r.start).toBeGreaterThanOrEqual(last);
        expect(r.end).toBeGreaterThan(r.start);
        const s = text.slice(r.start, r.end);
        expect(s).toBe(s.trim());
        last = r.end;
      }
      // Nothing but whitespace and list markers is left out.
      let rest = text;
      for (const r of [...ranges].reverse()) rest = rest.slice(0, r.start) + rest.slice(r.end);
      expect(rest.replace(/(^|\n)\s*(?:[-*•–]|\d{1,3}[.)])(?=\s|$)/g, "$1").trim()).toBe("");
    }
  });
});
