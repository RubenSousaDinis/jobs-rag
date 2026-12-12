// `pnpm measure:chunks`: two measurements on the stored chunks, read-only. PR 4b.
//
//   1. MAX_BOLD_HEADING_CHARS (html-to-markdown.ts, a guess of 100 from PR 4a): how long are the
//      section headings, and the bold-only lines that were *not* promoted for being longer?
//   2. Merging small sibling sections: what would chunks per job, chunk count, chunk size and
//      embedded characters be under a few rules, without changing the chunker?
//
// Prints counts only, never chunk text: the database may hold real ads (spec §20.6).
// Works from `chunks` alone, because descriptions are not stored elsewhere (spec §4). A section is
// recovered as a run of chunks with the same heading, in position order.

import { createHash } from "node:crypto";
import { connect } from "../src/lib/db/client";
import { resolveDatabaseUrl } from "../src/lib/db/config";
import { MAX_CHARS } from "../src/lib/rag/chunk";
import { FACTS_SECTION } from "../src/lib/rag/facts";

const SEP = " › ";
const BOLD_LINE = /^(\*\*[^*]+\*\*\s*)+:?$/; // as html-to-markdown.ts
const plain = (s: string) => s.replace(/\*\*/g, "").replace(/\s+/g, " ").replace(/:$/, "").trim();
const words = (s: string) => s.split(/\s+/).filter(Boolean).length;
/** Reads like a sentence rather than a title: ends in a full stop or runs to 12+ words. ("Why join
 * us?" is a title, so a question mark doesn't count.) */
const sentenceLike = (s: string) => /\.$/.test(s) || words(s) >= 12;

interface Row {
  job_id: string;
  position: number;
  heading: string;
  text: string;
}

interface Section {
  /** Segments after `Company — Title`. */
  path: string[];
  prefix: string;
  texts: string[];
}

function median(xs: number[]): number {
  const s = [...xs].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m]! : (s[m - 1]! + s[m]!) / 2;
}

const pct = (n: number, d: number) => `${((100 * n) / d).toFixed(1)}%`;

function band(n: number, edges: number[]): string {
  for (let i = 0; i < edges.length; i++) if (n <= edges[i]!) return `${i === 0 ? 1 : edges[i - 1]! + 1}–${edges[i]}`;
  return `>${edges[edges.length - 1]}`;
}

function boldReport(rows: Row[]): void {
  // Each distinct (job, heading path) once; each distinct (job, bold line) once (overlap repeats lines).
  const segs = new Map<string, string>();
  const bold = new Map<string, string>();
  for (const r of rows) {
    const parts = r.heading.split(SEP).slice(1);
    if (parts[0] === FACTS_SECTION) continue;
    parts.forEach((seg, i) => segs.set(`${r.job_id}|${parts.slice(0, i + 1).join(SEP)}`, seg));
    for (const line of r.text.split("\n")) {
      if (BOLD_LINE.test(line.trim())) bold.set(`${r.job_id}|${line}`, plain(line));
    }
  }
  const tally = (values: Iterable<string>, edges: number[]) => {
    const out = new Map<string, { n: number; sentence: number }>();
    for (const k of [...edges.map((e) => band(e, edges)), band(Number.MAX_SAFE_INTEGER, edges)]) out.set(k, { n: 0, sentence: 0 });
    for (const v of values) {
      const t = out.get(band(v.length, edges))!;
      t.n++;
      if (sentenceLike(v)) t.sentence++;
    }
    return out;
  };
  console.log("## 1. MAX_BOLD_HEADING_CHARS = 100");
  console.log(`heading segments (h1–h6 and promoted bold lines; distinct per job): ${segs.size}`);
  for (const [k, t] of tally(segs.values(), [40, 60, 80, 90, 100, 150])) {
    console.log(`  ${k.padEnd(8)} chars: ${String(t.n).padStart(6)}  sentence-like ${t.sentence}`);
  }
  console.log(`bold-only lines left in the text (longer than 100, so not promoted; distinct per job): ${bold.size}`);
  for (const [k, t] of tally(bold.values(), [100, 120, 150, 200, 300])) {
    console.log(`  ${k.padEnd(8)} chars: ${String(t.n).padStart(6)}  sentence-like ${t.sentence}`);
  }
}

/** Jobs as ordered section lists (facts chunk excluded, counted separately). */
function sectionsByJob(rows: Row[]): Map<string, { facts: number[]; sections: Section[] }> {
  const jobs = new Map<string, { facts: number[]; sections: Section[] }>();
  let lastKey = "";
  for (const r of rows) {
    const job = jobs.get(r.job_id) ?? { facts: [], sections: [] };
    jobs.set(r.job_id, job);
    const [prefix = "", ...path] = r.heading.split(SEP);
    if (path.length === 1 && path[0] === FACTS_SECTION) {
      job.facts.push(r.text.length);
      continue;
    }
    const key = `${r.job_id}|${r.heading}`;
    const last = job.sections[job.sections.length - 1];
    if (last && key === lastKey) last.texts.push(r.text);
    else job.sections.push({ path, prefix, texts: [r.text] });
    lastKey = key;
  }
  return jobs;
}

interface Chunk {
  heading: string;
  text: string;
}

const asIs = (s: Section): Chunk[] => s.texts.map((text) => ({ heading: [s.prefix, ...s.path].join(SEP), text }));
const parentOf = (s: Section) => s.path.slice(0, -1).join(SEP);
const single = (s: Section) => s.texts.length === 1;

/**
 * Merges runs of single-chunk sections that `canJoin` allows. A merged chunk's heading is the
 * shared parent path; each merged section's own title goes into the text as a line, so nothing is
 * lost: "Benefits\n\n- Thirty days off".
 */
function merge(sections: Section[], canJoin: (group: Section[], next: Section, size: number) => boolean): Chunk[] {
  const out: Chunk[] = [];
  let group: Section[] = [];
  const titled = (s: Section) => `${s.path[s.path.length - 1] ?? ""}\n\n${s.texts[0]}`;
  const sizeOf = (g: Section[]) => (g.length === 1 ? g[0]!.texts[0]!.length : g.map(titled).join("\n\n").length);
  const flush = () => {
    if (group.length === 1) out.push(...asIs(group[0]!));
    else if (group.length > 1) {
      const first = group[0]!;
      out.push({ heading: [first.prefix, ...first.path.slice(0, -1)].join(SEP), text: group.map(titled).join("\n\n") });
    }
    group = [];
  };
  for (const s of sections) {
    if (!single(s)) {
      flush();
      out.push(...asIs(s));
      continue;
    }
    if (group.length > 0 && canJoin(group, s, sizeOf([...group, s]))) group.push(s);
    else {
      flush();
      group = [s];
    }
  }
  flush();
  return out;
}

const SMALL = 200;
const RULES: { name: string; join: (group: Section[], next: Section, size: number) => boolean }[] = [
  { name: "today (no merge)", join: () => false },
  {
    // A section under 200 characters is folded into its next sibling (same parent heading), while
    // the result fits MAX_CHARS. A run of small siblings chains.
    name: "A: small (<200) section + next sibling",
    join: (g, next, size) =>
      parentOf(g[0]!) === parentOf(next) && size <= MAX_CHARS && sizeOf1(g[g.length - 1]!) < SMALL,
  },
  {
    // Consecutive siblings are packed greedily up to MAX_CHARS, like paragraphs inside a section.
    name: "B: pack siblings up to 1,500",
    join: (g, next, size) => parentOf(g[0]!) === parentOf(next) && size <= MAX_CHARS,
  },
  {
    // Upper bound: pack any consecutive single-chunk sections of a job, parents ignored.
    name: "C: pack any adjacent sections up to 1,500 (bound)",
    join: (_g, _next, size) => size <= MAX_CHARS,
  },
];
function sizeOf1(s: Section) {
  return s.texts[0]!.length;
}

function mergeReport(rows: Row[]): void {
  const jobs = sectionsByJob(rows);
  console.log("\n## 2. Merging small sibling sections (simulated on stored chunks)");
  console.log(`jobs ${jobs.size}; facts chunks ${[...jobs.values()].reduce((n, j) => n + j.facts.length, 0)} (unchanged by every rule, included below)`);
  console.log("rule | chunks | per job mean / median / p90 | median chars | <200 chars | description input chars | distinct description inputs");
  for (const rule of RULES) {
    const perJob: number[] = [];
    const sizes: number[] = [];
    const hashes = new Set<string>();
    let inputChars = 0;
    for (const job of jobs.values()) {
      const chunks = merge(job.sections, rule.join);
      perJob.push(chunks.length + job.facts.length);
      sizes.push(...job.facts);
      for (const c of chunks) {
        sizes.push(c.text.length);
        const input = `${c.heading}\n\n${c.text}`;
        inputChars += input.length;
        hashes.add(createHash("sha256").update(input).digest("hex"));
      }
    }
    const total = perJob.reduce((a, b) => a + b, 0);
    const sorted = [...perJob].sort((a, b) => a - b);
    console.log(
      `${rule.name} | ${total} | ${(total / jobs.size).toFixed(2)} / ${median(perJob)} / ${sorted[Math.floor(sorted.length * 0.9)]} | ` +
        `${median(sizes)} | ${pct(sizes.filter((s) => s < SMALL).length, sizes.length)} | ` +
        `${inputChars} | ${hashes.size}`,
    );
  }
}

async function main(): Promise<void> {
  const handle = connect(resolveDatabaseUrl(process.env), { max: 1 });
  try {
    const rows = await handle.sql<Row[]>`select job_id, position, heading, text from chunks order by job_id, position`;
    console.log(`${rows.length} chunks read`);
    boldReport(rows);
    mergeReport(rows);
  } finally {
    await handle.close();
  }
}

main().catch((err: unknown) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
