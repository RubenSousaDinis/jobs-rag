> **Draft.** Not yet edited by Rúben. Remove this line when the edit pass is done.

# 02. Chunking: size, overlap, headings

> Code at tag [`lesson-02`](../../../../tree/lesson-02). Later fixes don't reach this tag; see `main`
> for the current code.

## The concept

An embedding model turns a piece of text into one vector. A whole job ad is too long for one
vector to say much: "Go", "Lisbon" and "thirty days off" get averaged into a blur. So each ad is
cut into **chunks**, short pieces that are each about one thing, and each chunk gets its own vector.

Three choices decide what a chunk means. **Size**: how many characters at most. **Overlap**: whether
text near a cut is repeated in the next chunk, so a fact on the boundary is whole somewhere.
**Headings**: whether a chunk may run from one section of the ad into the next. Here the answers
are 1,500 characters, repeat a short last paragraph, and never cross a heading. One more rule
matters as much: a chunk is embedded together with its **heading path**, `Company — Title › Section`,
because "- TDD or BDD" alone means nothing in particular.

## What was built

- [`src/lib/rag/html-to-markdown.ts`](../../../../blob/lesson-02/src/lib/rag/html-to-markdown.ts):
  job-ad HTML to markdown. Keeps headings and lists, turns a line that is only bold text into a
  heading, drops scripts and every other tag.
- [`src/lib/rag/chunk.ts`](../../../../blob/lesson-02/src/lib/rag/chunk.ts): the chunker, ported
  from the earlier project with its logic unchanged.
- [`src/lib/rag/facts.ts`](../../../../blob/lesson-02/src/lib/rag/facts.ts): one extra chunk per job
  that states title, company, location, workplace, salary and employment type as sentences.
- [`src/lib/rag/plan.ts`](../../../../blob/lesson-02/src/lib/rag/plan.ts): heading paths, the chunk
  hash (sha256 of heading + text), and the diff that says which chunks need a new vector.
- [`src/lib/rag/test-fixtures/ads.ts`](../../../../blob/lesson-02/src/lib/rag/test-fixtures/ads.ts):
  five synthetic ads, one per shape: bold-only headings, nested lists, no headings, very long,
  Portuguese.
- PR: #4

## What was measured

On the five synthetic ads, **measured** with
`pnpm tsx src/lib/rag/test-fixtures/report.ts` (chunk counts include the facts chunk):

| Ad | Markdown chars | Chunks | Min / median / max chars | Repeated by overlap |
|---|---|---|---|---|
| Bold-only headings | 1,039 | 7 | 73 / 177 / 230 | 0% |
| Nested lists | 786 | 5 | 69 / 161 / 367 | 0% |
| No headings | 651 | 2 | 132 / 392 / 651 | 0% |
| Very long (59k plain text) | 62,091 | 60 | 176 / 1,048 / 1,494 | 1.2% |
| Portuguese | 525 | 5 | 85 / 124 / 179 | 0% |
| All five | 65,092 | 79 | 69 / 1,008 / 1,494 | 1.2% (760 chars) |

Short ads give small chunks: their sections are short, and a chunk never crosses a heading. Only
the long ad fills chunks close to the 1,500 limit. These are synthetic ads, so they say how the code
behaves, not what the real corpus looks like. Real sizes come with the pilot in PR 4b.

From the earlier project, **measured there** (20 questions, 583 chunks): with these same settings,
recall@5 was 88% for vector search and 92% for hybrid search. Embedding the heading path with the
text was a design rule there from the start, not a measured result: no run compared it with
embedding the text alone. Contextual
retrieval (a model writes a sentence of context for each chunk) **tied**: hybrid recall@5 went from
92% to 88%, vector MRR from 0.90 to 0.94. It was not ported; the heading path does a similar job
for free.

What was not measured: 1,500 and 300 were never tuned, there or here. They are starting points
until the eval of PR 6 can compare them.

## Pitfalls

- **The overlap is not a 300-character window.** It repeats the previous chunk's last paragraph
  only if that paragraph is at most 300 characters. On the first version of the five ads it never
  fired: every paragraph that ended a chunk was longer. It fires on lists, whose items are short.
  The long ad was then given some long lists, as real ads have, and the overlap repeated 1.2% of
  the text. That number depends on the fixture; do not read it as a property of the corpus.
- **Editing one paragraph re-embedded two chunks.** A test expected one. Three paragraphs of 498
  characters filled a chunk to 1,498, so making one of them longer pushed the third into a new
  chunk: one old chunk deleted, two new ones embedded. The planner was right; the test was wrong.
- **A new heading can rename the sections below it.** A bold-only line becomes a heading one level
  below the last real heading. Add an `<h2>` above it and its path changes, so its hash changes, so
  it is embedded again. Correct, but more re-embedding than the edit suggests.
- **A change to a fact re-embeds the facts chunk.** A salary update costs one embedding. A change
  to fields that are not in the facts chunk (department, dates, URLs) costs none.
- **Porting changed four lines of code.** This repo's TypeScript settings
  (`noUncheckedIndexedAccess`) needed four `!` assertions in the chunker. Comments and test strings
  that quoted the earlier project's private files were rewritten.

## Try it

Change the overlap and watch what it costs. No keys, no network.

```sh
pnpm tsx src/lib/rag/test-fixtures/report.ts
# in src/lib/rag/chunk.ts, set OVERLAP_CHARS = 600, then:
pnpm tsx src/lib/rag/test-fixtures/report.ts
pnpm tsx src/lib/rag/test-fixtures/report.ts --chunks | less
```

Look at the "overlap share" column and the chunk count. More overlap repeats more text, and every
repeated character is stored twice and embedded twice. Then read the chunks the long ad produces:
find one that starts with a paragraph the previous chunk ended with, and decide whether that
paragraph would be lost without it.
