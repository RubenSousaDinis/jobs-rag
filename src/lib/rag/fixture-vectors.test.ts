// The committed-vector format: float16 against Postgres' own halfvec, byte-determinism, and the
// export → load round trip through a real database. PR 4b. Fake vectors only: no file is committed.

import { createHash } from "node:crypto";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { runCrawl } from "../crawl/crawl";
import { board, FakeAshby, instantClock, job, uuid } from "../crawl/test-support/boards";
import { createTestDatabase, type TestDatabase } from "../db/test-support/db";
import { EMBEDDING_DIMENSIONS, EMBEDDING_MODEL_LABEL } from "../embedding-config";
import {
  decodeFixtureVectors,
  encodeFixtureVectors,
  exportFixtureVectors,
  fixtureVectorPaths,
  loadFixtureVectors,
  parseVector,
  type VectorEntry,
} from "./fixture-vectors";
import { fromFloat16Bits, toFloat16Bits } from "./float16";

/** Deterministic pseudo-random numbers (no Math.random: failures must reproduce). */
function rng(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 2 ** 32;
  };
}

/** A unit-length fake vector, like Voyage's (values roughly ±0.1 at 512 dimensions). */
function fakeVector(seed: number, dims = EMBEDDING_DIMENSIONS): number[] {
  const r = rng(seed);
  const v = Array.from({ length: dims }, () => r() * 2 - 1);
  const norm = Math.hypot(...v);
  return v.map((x) => x / norm);
}

const hashOf = (n: number) => createHash("sha256").update(`chunk ${n}`).digest("hex");

describe("float16", () => {
  it("every finite float16 bit pattern round-trips exactly", () => {
    for (let h = 0; h < 0x10000; h++) {
      const exp = (h >>> 10) & 0x1f;
      if (exp === 0x1f) continue; // Inf and NaN
      expect(toFloat16Bits(fromFloat16Bits(h))).toBe(h);
    }
  });

  it("rounds to nearest, ties to even", () => {
    expect(fromFloat16Bits(toFloat16Bits(1 + 2 ** -11))).toBe(1); // tie → even (1.0)
    expect(fromFloat16Bits(toFloat16Bits(1 + 3 * 2 ** -11))).toBe(1 + 2 ** -9); // tie → even (up)
    expect(fromFloat16Bits(toFloat16Bits(70_000))).toBe(Number.POSITIVE_INFINITY);
    expect(fromFloat16Bits(toFloat16Bits(2 ** -24))).toBe(2 ** -24); // smallest subnormal
    expect(fromFloat16Bits(toFloat16Bits(2 ** -26))).toBe(0);
  });
});

describe("encode / decode", () => {
  const entries: VectorEntry[] = Array.from({ length: 50 }, (_, i) => ({ hash: hashOf(i), vector: fakeVector(i) }));

  it("is byte-deterministic and independent of input order", () => {
    const a = encodeFixtureVectors(entries);
    const b = encodeFixtureVectors([...entries].reverse());
    expect(Buffer.compare(a.vectors, b.vectors)).toBe(0);
    expect(a.manifest).toBe(b.manifest);
    expect(a.vectors.length).toBe(50 * EMBEDDING_DIMENSIONS * 2);
    expect(a.manifest.endsWith("}\n")).toBe(true);
  });

  it("decodes to the float16 value of every input (no loss beyond halfvec's own)", () => {
    const { vectors, manifest } = encodeFixtureVectors(entries);
    const decoded = decodeFixtureVectors(vectors, manifest);
    const byHash = new Map(entries.map((e) => [e.hash, e.vector]));
    for (const d of decoded) {
      const original = byHash.get(d.hash)!;
      d.vector.forEach((x, i) => expect(x).toBe(fromFloat16Bits(toFloat16Bits(original[i]!))));
    }
    // Re-encoding the decoded vectors gives the same bytes.
    expect(Buffer.compare(encodeFixtureVectors(decoded).vectors, vectors)).toBe(0);
  });

  it("refuses a corrupted file, another model, another dimension, a wrong length or duplicate hashes", () => {
    const { vectors, manifest } = encodeFixtureVectors(entries);
    const flipped = Buffer.from(vectors);
    flipped[10] = flipped[10]! ^ 1;
    expect(() => decodeFixtureVectors(flipped, manifest)).toThrow(/sha256/);
    expect(() => decodeFixtureVectors(vectors, manifest, "voyage-4@1024")).toThrow(/voyage-4@512 vectors, this build uses voyage-4@1024/);
    expect(() => decodeFixtureVectors(vectors, manifest, EMBEDDING_MODEL_LABEL, 512)).toThrow(/256 dimensions, expected 512/);
    expect(() => decodeFixtureVectors(vectors.subarray(2), manifest)).toThrow(/bytes, expected/);
    expect(() => encodeFixtureVectors([entries[0]!, entries[0]!])).toThrow(/duplicate/);
    expect(() => encodeFixtureVectors([{ hash: "a", vector: [1, 2] }])).toThrow(/2 dimensions/);
  });

  it("sizes: 1,402 vectors at the stored 256 dimensions fit the 2 MB target (PR 1g: the files hold what chunks store)", () => {
    const many = Array.from({ length: 1_402 }, (_, i) => ({ hash: hashOf(i), vector: fakeVector(i) }));
    const { vectors, manifest } = encodeFixtureVectors(many);
    expect(vectors.length).toBe(717_824);
    expect(vectors.length + Buffer.byteLength(manifest)).toBeLessThan(2_000_000);
  });
});

describe("against Postgres", () => {
  let db: TestDatabase;
  let other: TestDatabase;
  let dir: string;

  beforeAll(async () => {
    [db, other] = await Promise.all([createTestDatabase("fixvec"), createTestDatabase("fixvec_load")]);
    dir = await mkdtemp(path.join(tmpdir(), "jobsrag-fixvec-"));
  }, 60_000);

  afterAll(async () => {
    await Promise.all([db?.drop(), other?.drop()]);
    if (dir) await rm(dir, { recursive: true, force: true });
  });

  it("our float32 → float16 rounding is pgvector's: same bits for 2 × 10,000 random values", async () => {
    for (const seed of [7, 8]) {
      const r = rng(seed);
      // Mixed magnitudes, subnormals included, as float32 (the way Postgres parses them). halfvec
      // allows at most 16,000 dimensions per value.
      const values = Array.from({ length: 10_000 }, () => Math.fround((r() * 2 - 1) * 2 ** Math.floor(r() * 40 - 30)));
      const [row] = await db.sql<{ v: string }[]>`select ${`[${values.join(",")}]`}::halfvec::text as v`;
      const fromDb = parseVector(row!.v);
      values.forEach((x, i) => expect(toFloat16Bits(fromDb[i]!), `value ${x}`).toBe(toFloat16Bits(x)));
    }
  });

  async function crawlTwoBoards(target: TestDatabase): Promise<void> {
    const ashby = new FakeAshby();
    ashby.boards.set("acme", board([job({ id: uuid(1) }), job({ id: uuid(2), location: "Porto, Portugal" })]));
    ashby.boards.set("brio", board([job({ id: uuid(3), company: "brio", title: "Designer" })]));
    const summary = await runCrawl(
      { sql: target.sql, fetch: ashby.fetch, clock: instantClock() },
      { slugs: ["acme", "brio"], minGapMs: 0, termStats: false },
    );
    expect(summary.status).toBe("ok");
  }

  it("export → load into a fresh database gives bit-identical halfvecs, and export again the same bytes", async () => {
    await crawlTwoBoards(db);
    // Fake vectors on every chunk, one per hash (identical text shares its vector).
    const hashes = (await db.sql<{ hash: string }[]>`select distinct hash from chunks order by hash`).map((r) => r.hash);
    for (const [i, hash] of hashes.entries()) {
      await db.sql`update chunks set embedding = ${`[${fakeVector(100 + i).join(",")}]`}::halfvec where hash = ${hash}`;
    }

    const exported = await exportFixtureVectors(db.sql, dir, ["acme", "brio"]);
    expect(exported.count).toBe(hashes.length);
    const firstBytes = await readFile(exported.paths.vectors);
    const firstManifest = await readFile(exported.paths.manifest, "utf8");

    await crawlTwoBoards(other);
    const loaded = await loadFixtureVectors(other.sql, dir);
    expect(loaded).toEqual({ found: true, hashes: hashes.length, rows: 12, unmatched: 0 });

    const want = await db.sql<{ hash: string; v: string }[]>`select distinct hash, embedding::text as v from chunks order by hash`;
    const got = await other.sql<{ hash: string; v: string }[]>`select distinct hash, embedding::text as v from chunks order by hash`;
    expect(got).toEqual(want);

    // Loading again changes nothing: it never overwrites a vector.
    expect(await loadFixtureVectors(other.sql, dir)).toMatchObject({ rows: 0, unmatched: hashes.length });

    const again = await mkdtemp(path.join(tmpdir(), "jobsrag-fixvec2-"));
    try {
      const second = await exportFixtureVectors(other.sql, again, ["acme", "brio"]);
      expect(Buffer.compare(await readFile(second.paths.vectors), firstBytes)).toBe(0);
      expect(await readFile(second.paths.manifest, "utf8")).toBe(firstManifest);
    } finally {
      await rm(again, { recursive: true, force: true });
    }
  });

  it("export refuses when any chunk of those boards has no vector", async () => {
    await db.sql`update chunks set embedding = null where id = (select min(id) from chunks)`;
    await expect(exportFixtureVectors(db.sql, dir, ["acme", "brio"])).rejects.toThrow(/1 of \d+ fixture hashes have no vector/);
  });

  it("load reports a missing file without failing", async () => {
    const empty = await mkdtemp(path.join(tmpdir(), "jobsrag-fixvec-empty-"));
    try {
      expect(await loadFixtureVectors(other.sql, empty)).toEqual({ found: false, hashes: 0, rows: 0, unmatched: 0 });
      // And a corrupted one loudly.
      const p = fixtureVectorPaths(dir);
      const bad = path.join(empty, path.basename(p.vectors));
      await writeFile(bad, Buffer.alloc(4));
      await writeFile(path.join(empty, path.basename(p.manifest)), await readFile(p.manifest, "utf8"));
      await expect(loadFixtureVectors(other.sql, empty)).rejects.toThrow(/bytes, expected/);
    } finally {
      await rm(empty, { recursive: true, force: true });
    }
  });
});
