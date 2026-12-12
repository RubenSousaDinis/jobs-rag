import { describe, expect, it } from "vitest";
import { EMBEDDING_MODEL_LABEL } from "../embedding-config";
import type { JobFacts } from "./facts";
import { chunkHash, diff, embeddingInput, headingPrefix, planJob, type ExistingChunk, type JobSource, type PlannedChunk } from "./plan";

const MODEL = EMBEDDING_MODEL_LABEL;

const FACTS: JobFacts = { company: "Acme", title: "Senior Engineer", location: "Lisbon", workplace: "remote", employmentType: "FullTime" };

// Long enough paragraphs that the description spans several chunks, so "edit one paragraph" means
// something.
const para = (n: number, extra = "") => `<p>Paragraph ${n}${extra}. ${"Plain words about the job. ".repeat(18)}</p>`;
const HTML = `<p><strong>About</strong></p>${para(1)}${para(2)}${para(3)}<p><strong>Requirements</strong></p><ul><li>TDD or BDD</li><li>Go</li></ul>`;

const source = (over: Partial<JobSource> = {}): JobSource => ({ jobId: "job-1", facts: FACTS, descriptionHtml: HTML, ...over });

function existing(chunks: PlannedChunk[], model = MODEL): ExistingChunk[] {
  return chunks.map((c, i) => ({ id: i + 1, hash: c.hash, model, position: c.position }));
}

describe("planJob", () => {
  it("starts every heading with `Company — Title`, facts chunk first", () => {
    const chunks = planJob(source());
    expect(chunks[0]).toMatchObject({ position: 0, heading: "Acme — Senior Engineer › Facts" });
    for (const c of chunks) expect(c.heading.startsWith("Acme — Senior Engineer")).toBe(true);
    expect(chunks.map((c) => c.heading)).toContain("Acme — Senior Engineer › Requirements");
    expect(chunks.map((c) => c.position)).toEqual(chunks.map((_, i) => i));
  });

  it("embeds the heading path with the text", () => {
    const req = planJob(source()).find((c) => c.heading.endsWith("› Requirements"))!;
    expect(req.input).toBe("Acme — Senior Engineer › Requirements\n\n- TDD or BDD\n\n- Go");
    expect(embeddingInput("", "no heading")).toBe("no heading");
  });

  it("hashes sha256(heading + text), as embedded", () => {
    const [facts] = planJob(source());
    expect(facts!.hash).toBe(chunkHash(facts!.heading, facts!.text));
    expect(facts!.hash).toMatch(/^[0-9a-f]{64}$/);
  });

  it("text before any heading gets the bare prefix", () => {
    const chunks = planJob(source({ descriptionHtml: "<p>Loose intro.</p>" }));
    expect(chunks[1]).toMatchObject({ heading: "Acme — Senior Engineer", text: "Loose intro." });
  });

  it("a job with an empty description still has its facts chunk", () => {
    expect(planJob(source({ descriptionHtml: "" }))).toHaveLength(1);
  });

  it("renaming the job changes every hash", () => {
    const before = planJob(source());
    const after = planJob(source({ facts: { ...FACTS, title: "Staff Engineer" } }));
    expect(after.map((c) => c.hash).filter((h) => before.some((b) => b.hash === h))).toEqual([]);
  });

  it("keeps one of two identical chunks in the same job", () => {
    const chunks = planJob(source({ descriptionHtml: "<h2>A</h2><p>same</p><h2>A</h2><p>same</p><h2>B</h2><p>other</p>" }));
    expect(chunks.slice(1).map((c) => c.text)).toEqual(["same", "other"]);
  });

  it("collapses whitespace in the prefix", () => {
    expect(headingPrefix({ company: " Acme\n", title: "Senior   Engineer " })).toBe("Acme — Senior Engineer");
  });
});

describe("diff: the three cases of the brief", () => {
  const v1 = planJob(source());

  it("an unchanged job plans 0 embeddings", () => {
    const plan = diff(planJob(source()), existing(v1), MODEL);
    expect(plan).toEqual({ toInsert: [], toEmbed: [], toMove: [], toDelete: [], unchanged: v1.length });
  });

  it("editing one paragraph plans 1 embedding when no chunk boundary moves", () => {
    // Same length, so the chunk holding paragraph 2 changes and nothing else does.
    const edited = HTML.replace(para(2), para(9));
    const plan = diff(planJob(source({ descriptionHtml: edited })), existing(v1), MODEL);
    expect(plan.toEmbed).toHaveLength(1);
    expect(plan.toDelete).toHaveLength(1);
  });

  it("editing one paragraph plans 2 embeddings when the edit moves a boundary", () => {
    // Three ~500-character paragraphs fill one 1,500-character chunk; making one longer pushes the
    // third into a chunk of its own. Old chunk: 1 deleted. New chunks: 2 embedded.
    const edited = HTML.replace(para(2), para(2, ", now with an edit"));
    const plan = diff(planJob(source({ descriptionHtml: edited })), existing(v1), MODEL);
    expect(plan.toEmbed).toHaveLength(2);
    expect(plan.toDelete).toHaveLength(1);
  });

  it("a metadata-only change plans 0 embeddings", () => {
    // Department, team, function, dates and URLs are not in the facts chunk or the description:
    // the job's content hash changes (spec §4), its chunks don't. JobFacts can't even carry them,
    // so this test builds the source from a fuller record, as PR 4b will.
    type Row = JobFacts & { department: string; publishedAt: string; applyUrl: string; descriptionHtml: string };
    const toSource = (r: Row): JobSource => ({
      jobId: "job-1",
      facts: { company: r.company, title: r.title, location: r.location, workplace: r.workplace, employmentType: r.employmentType },
      descriptionHtml: r.descriptionHtml,
    });
    const row: Row = { ...FACTS, department: "Platform", publishedAt: "2026-12-01", applyUrl: "https://x.test/1", descriptionHtml: HTML };
    const before = planJob(toSource(row));
    const after = planJob(toSource({ ...row, department: "Infrastructure", publishedAt: "2026-12-10", applyUrl: "https://x.test/2" }));
    expect(diff(after, existing(before), MODEL)).toMatchObject({ toEmbed: [], toDelete: [], unchanged: before.length });
  });

  it("a change to a fact (salary) re-embeds only the facts chunk", () => {
    const plan = diff(planJob(source({ facts: { ...FACTS, salaryMinEur: 80000 } })), existing(v1), MODEL);
    expect(plan.toEmbed.map((c) => c.heading)).toEqual(["Acme — Senior Engineer › Facts"]);
    expect(plan.toDelete).toEqual([1]);
  });
});

describe("diff", () => {
  const v1 = planJob(source());

  it("embeds everything for a new job", () => {
    expect(diff(v1, [], MODEL)).toMatchObject({ toInsert: v1, toEmbed: v1, toMove: [], toDelete: [], unchanged: 0 });
  });

  it("moves, without re-embedding, the chunks after an insertion", () => {
    // A plain paragraph. A new *heading* here would also re-embed everything below it: bold-only
    // headings nest under the last real heading (html-to-markdown.ts), so their paths change.
    const v2 = planJob(source({ descriptionHtml: `<p>zero</p>${HTML}` }));
    const plan = diff(v2, existing(v1), MODEL);
    expect(plan.toEmbed.map((c) => c.text)).toEqual(["zero"]);
    expect(plan.toMove.length).toBe(v1.length - 1);
    expect(plan.toDelete).toEqual([]);
    expect(plan.unchanged).toBe(1); // the facts chunk stays at position 0
  });

  it("re-embeds chunks embedded with another model", () => {
    const plan = diff(v1, existing(v1, "voyage-4@1024"), MODEL);
    expect(plan.toEmbed).toHaveLength(v1.length);
    expect(plan.toDelete).toEqual(v1.map((_, i) => i + 1));
  });

  it("deletes every chunk of a description that was emptied, keeping facts", () => {
    const plan = diff(planJob(source({ descriptionHtml: "" })), existing(v1), MODEL);
    expect(plan.toDelete).toEqual(v1.slice(1).map((_, i) => i + 2));
    expect(plan.unchanged).toBe(1);
  });

  it("inserts but does not embed a chunk whose vector exists elsewhere", () => {
    // A multi-location copy: same company, title and text under another job id.
    const copy = planJob(source({ jobId: "job-2" }));
    const plan = diff(copy, [], MODEL, new Set(v1.map((c) => c.hash)));
    expect(plan.toInsert).toHaveLength(copy.length);
    expect(plan.toEmbed).toEqual([]);
  });
});
