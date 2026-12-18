// Committed vectors for the fixture corpus (spec §20.3, level 0: no keys). PR 4b; lesson 03.
//
// A learner with no Voyage key still gets vector search on the fixture corpus, because its chunk
// vectors are in the repository. Two files per model, in `fixtures/embeddings/`:
//
//   chunks.<model>.f16    the vectors: count × dimensions float16 values, little-endian, in the
//                         order of the manifest's hashes. Nothing else: no header, no padding.
//   chunks.<model>.json   the manifest: format, model, dimensions, count, the sha256 of the .f16
//                         file, and the chunk hashes, sorted.
//
// Why this shape:
//   - float16 is what the database stores (`halfvec`), so the file loses nothing the database
//     keeps: export, load and export again gives the same bytes. 1,402 × 256 × 2 B = 0.68 MiB
//     (PR 1g: the stored, cut dimension, under the label of the vector's source, voyage-4@512).
//   - Rejected: JSON numbers (~5× bigger, and decimal round-trips need care); int8 or binary
//     quantisation (Voyage offers both; 4× or 32× smaller, but loses precision the database keeps,
//     so fixture search would rank differently from the same search on a real run); gzip (random
//     float mantissas barely compress, git compresses anyway, and gzip headers carry timestamps
//     that break byte-determinism unless handled).
//   - Hashes as sorted hex in JSON, not binary in the vector file: +~90 KB, but a diff of the
//     manifest says which chunks changed, and the file is reviewable without a tool.
//   - Keyed by chunk hash (sha256 of the exact embedded input) and model label, never by row id:
//     a vector is valid for any row whose input hashes the same, in any database.
// Byte-determinism: rows sorted by hash, little-endian written explicitly, JSON with a fixed key
// order and a trailing newline. The same vectors always give the same two files.

import { createHash } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import type { Sql } from "postgres";
import { EMBEDDING_DIMENSIONS, EMBEDDING_MODEL_LABEL } from "../embedding-config";
import { fromFloat16Bits, toFloat16Bits } from "./float16";

export const FIXTURE_VECTORS_FORMAT = "jobs-rag-vectors/1";

export interface FixtureVectorManifest {
  format: typeof FIXTURE_VECTORS_FORMAT;
  model: string;
  dimensions: number;
  dtype: "float16-le";
  count: number;
  /** sha256 of the .f16 file, hex. */
  sha256: string;
  hashes: string[];
}

export interface VectorEntry {
  hash: string;
  vector: number[];
}

/** File names for a model label: `voyage-4@512` → `chunks.voyage-4@512.{f16,json}`. */
export function fixtureVectorPaths(dir: string, model = EMBEDDING_MODEL_LABEL) {
  return {
    vectors: path.join(dir, `chunks.${model}.f16`),
    manifest: path.join(dir, `chunks.${model}.json`),
  };
}

/** The two files' contents for `entries`, sorted by hash. Pure. */
export function encodeFixtureVectors(
  entries: readonly VectorEntry[],
  model = EMBEDDING_MODEL_LABEL,
  dimensions = EMBEDDING_DIMENSIONS,
): { vectors: Buffer; manifest: string } {
  const sorted = [...entries].sort((a, b) => (a.hash < b.hash ? -1 : a.hash > b.hash ? 1 : 0));
  for (let i = 1; i < sorted.length; i++) {
    if (sorted[i]!.hash === sorted[i - 1]!.hash) throw new Error(`duplicate hash ${sorted[i]!.hash}`);
  }
  const vectors = Buffer.alloc(sorted.length * dimensions * 2);
  sorted.forEach((e, i) => {
    if (e.vector.length !== dimensions) {
      throw new Error(`vector for ${e.hash} has ${e.vector.length} dimensions, expected ${dimensions}`);
    }
    e.vector.forEach((x, d) => vectors.writeUInt16LE(toFloat16Bits(x), (i * dimensions + d) * 2));
  });
  const manifest: FixtureVectorManifest = {
    format: FIXTURE_VECTORS_FORMAT,
    model,
    dimensions,
    dtype: "float16-le",
    count: sorted.length,
    sha256: createHash("sha256").update(vectors).digest("hex"),
    hashes: sorted.map((e) => e.hash),
  };
  return { vectors, manifest: `${JSON.stringify(manifest, null, 1)}\n` };
}

/** Parses and checks the two files against each other and against the expected model. Pure. */
export function decodeFixtureVectors(
  vectors: Buffer,
  manifestText: string,
  model = EMBEDDING_MODEL_LABEL,
  dimensions = EMBEDDING_DIMENSIONS,
): VectorEntry[] {
  const m = JSON.parse(manifestText) as FixtureVectorManifest;
  if (m.format !== FIXTURE_VECTORS_FORMAT) throw new Error(`unknown format ${String(m.format)}`);
  // A vector from another model or dimension lives in another space: refuse, don't mix.
  if (m.model !== model) throw new Error(`file holds ${m.model} vectors, this build uses ${model}`);
  if (m.dimensions !== dimensions) throw new Error(`file holds ${m.dimensions} dimensions, expected ${dimensions}`);
  if (m.dtype !== "float16-le") throw new Error(`unknown dtype ${String(m.dtype)}`);
  if (m.hashes.length !== m.count) throw new Error(`manifest lists ${m.hashes.length} hashes for count ${m.count}`);
  if (vectors.length !== m.count * dimensions * 2) {
    throw new Error(`vector file is ${vectors.length} bytes, expected ${m.count * dimensions * 2}`);
  }
  const sha = createHash("sha256").update(vectors).digest("hex");
  if (sha !== m.sha256) throw new Error("vector file does not match the manifest's sha256");
  return m.hashes.map((hash, i) => ({
    hash,
    vector: Array.from({ length: dimensions }, (_, d) => fromFloat16Bits(vectors.readUInt16LE((i * dimensions + d) * 2))),
  }));
}

/** pgvector's text form parses into float32 then rounds to half: a float16 value survives exactly. */
const vectorLiteral = (v: number[]) => `[${v.join(",")}]`;

/** `[1,2.5,…]` (pgvector's text output) → numbers. */
export const parseVector = (text: string): number[] => text.slice(1, -1).split(",").map(Number);

export interface ExportResult {
  count: number;
  bytes: number;
  paths: { vectors: string; manifest: string };
}

/**
 * Writes the vectors of every chunk of the given boards (the fixture corpus' slugs) for `model`.
 * All or nothing: a chunk of those boards with no vector fails the export, so a committed file
 * always covers the whole corpus.
 */
export async function exportFixtureVectors(
  sql: Sql,
  dir: string,
  slugs: readonly string[],
  model = EMBEDDING_MODEL_LABEL,
): Promise<ExportResult> {
  const rows = await sql<{ hash: string; embedding: string | null }[]>`
    select distinct on (c.hash) c.hash, c.embedding::text as embedding
    from chunks c join jobs j on j.id = c.job_id
    where j.company_slug = any(${slugs}::text[]) and c.model = ${model}
    order by c.hash, c.embedding is null`;
  if (rows.length === 0) throw new Error("no chunks for those boards: crawl the fixture corpus first");
  const missing = rows.filter((r) => r.embedding === null).length;
  if (missing > 0) throw new Error(`${missing} of ${rows.length} fixture hashes have no vector: run pnpm embed first`);
  const { vectors, manifest } = encodeFixtureVectors(rows.map((r) => ({ hash: r.hash, vector: parseVector(r.embedding!) })), model);
  const paths = fixtureVectorPaths(dir, model);
  await mkdir(dir, { recursive: true });
  await writeFile(paths.vectors, vectors);
  await writeFile(paths.manifest, manifest);
  return { count: rows.length, bytes: vectors.length + Buffer.byteLength(manifest), paths };
}

export interface LoadResult {
  /** No file for this model: nothing loaded. */
  found: boolean;
  /** Hashes in the file. */
  hashes: number;
  /** Chunk rows given a vector. */
  rows: number;
  /** Hashes in the file that matched no pending row (already filled, or not in this database). */
  unmatched: number;
}

/** Fills null vectors of `model` from the committed files, by hash. Never overwrites a vector. */
export async function loadFixtureVectors(sql: Sql, dir: string, model = EMBEDDING_MODEL_LABEL): Promise<LoadResult> {
  const paths = fixtureVectorPaths(dir, model);
  let vectors: Buffer;
  let manifest: string;
  try {
    [vectors, manifest] = await Promise.all([readFile(paths.vectors), readFile(paths.manifest, "utf8")]);
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code === "ENOENT") return { found: false, hashes: 0, rows: 0, unmatched: 0 };
    throw err;
  }
  const entries = decodeFixtureVectors(vectors, manifest, model);
  let rows = 0;
  let matched = 0;
  // One transaction: a half-loaded corpus would make fixture search silently partial.
  await sql.begin(async (tx) => {
    const t = tx as unknown as Sql;
    for (let i = 0; i < entries.length; i += 500) {
      const slice = entries.slice(i, i + 500);
      const updated = await t<{ hash: string }[]>`
        update chunks c set embedding = v.e::halfvec
        from unnest(${slice.map((e) => e.hash)}::text[], ${slice.map((e) => vectorLiteral(e.vector))}::text[]) as v(hash, e)
        where c.hash = v.hash and c.model = ${model} and c.embedding is null
        returning c.hash`;
      rows += updated.length;
      matched += new Set(updated.map((u) => u.hash)).size;
    }
  });
  return { found: true, hashes: entries.length, rows, unmatched: entries.length - matched };
}
