# fixtures/embeddings

Voyage vectors for the fixture corpus' chunks (`fixtures/corpus/`), so `pnpm dev:setup` gives
vector search with no API key (spec §20.3, level 0). **None are committed yet**, so a fresh clone
searches by text only. Nothing here was ever filled with fake vectors.

Two files per model label (`voyage-4@512` today), written by `pnpm embed --export-fixtures`:

| File | Content |
|---|---|
| `chunks.<model>.f16` | `count × dimensions` float16 values, little-endian, rows in the manifest's hash order. No header. |
| `chunks.<model>.json` | `format`, `model`, `dimensions`, `dtype`, `count`, `sha256` of the `.f16` file, and the chunk `hashes`, sorted |

The fixture eval (`pnpm eval --corpus fixture`, PR 6a) also needs the gold queries' vectors, in the
same format next to these: `gold-fixture-queries.<model>.{f16,json}`, keyed by `queryHash(query)`
instead of a chunk hash, written with `encodeQueryVectors` in `eval/run.ts` by whoever runs the
embedding with a key. Until both pairs exist, the eval runs text mode only and says so.

A vector is keyed by chunk hash (sha256 of the exact embedded input) and model label, never by a
row id, so it fits any database that crawled the same corpus. float16 is what the database stores
(`halfvec`), so export → load → export gives the same bytes. Since PR 1g the files hold the stored
256-d cut (`toStoredVector`) under the label of its source, `voyage-4@512`. Sizes at 1,402 vectors × 256
dimensions: 717,824 bytes of vectors plus a ~98 KB manifest. The loader refuses a file of
another model, another dimension, or one whose bytes don't match the manifest's sha256. Code:
`src/lib/rag/fixture-vectors.ts`.
