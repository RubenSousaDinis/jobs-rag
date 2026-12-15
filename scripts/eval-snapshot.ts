// `pnpm eval:snapshot`: freeze the corpus in DATABASE_URL into schema `eval` and write the
// committed manifest. PR 6b; spec §10, §20.4; eval/snapshot.ts has the why.
//
//   pnpm eval:snapshot                  freeze every job and chunk (vectors included) once; refuses
//                                       when schema eval already holds a snapshot, or when the
//                                       manifest already exists (rebuild from it instead)
//   pnpm eval:snapshot --from-manifest  rebuild from eval/snapshot-manifest.json: copies the
//                                       manifest's jobs whose ad is still the same in the source,
//                                       and says how many changed or are gone. Never rewrites the
//                                       manifest.
//
// No keys, no network, $0. Writes only to schema `eval`; reads the live tables.

import { writeFile } from "node:fs/promises";
import { resolveDatabaseUrl } from "../src/lib/db/config";
import { connect } from "../src/lib/db/client";
import { encodeManifest, evalCounts, freezeSnapshot, MANIFEST_FILE, readManifest, SnapshotExistsError } from "../eval/snapshot";

const USAGE = "usage: pnpm eval:snapshot [--from-manifest]";

async function main() {
  const args = process.argv.slice(2);
  for (const a of args) if (a !== "--from-manifest") throw new Error(`unknown argument ${a}\n${USAGE}`);
  const fromManifest = args.includes("--from-manifest");

  const manifest = await readManifest();
  if (fromManifest && !manifest) throw new Error(`no ${MANIFEST_FILE} to rebuild from`);
  if (!fromManifest && manifest) {
    throw new Error(`${MANIFEST_FILE} already exists (captured on ${manifest.capturedOn}): refusing to freeze a new snapshot under its labels. Use --from-manifest to rebuild it.`);
  }

  const handle = connect(resolveDatabaseUrl(process.env), { max: 1, applicationName: "jobs-rag eval:snapshot" });
  try {
    const [db] = await handle.sql<{ name: string }[]>`select current_database() as name`;
    const before = await evalCounts(handle.sql);
    console.log(`database ${db!.name}: schema eval holds ${before.jobs} jobs, ${before.chunks} chunks`);
    const capturedOn = fromManifest ? manifest!.capturedOn : new Date().toISOString().slice(0, 10);
    const started = Date.now();
    const r = await freezeSnapshot(handle.sql, { capturedOn, ...(fromManifest ? { only: manifest! } : {}) });
    const secs = ((Date.now() - started) / 1000).toFixed(1);
    console.log(`frozen in ${secs} s: ${r.jobs} jobs at ${r.boards} boards, ${r.chunks} chunks (${r.chunksWithVector} with a vector), ${r.terms} terms`);
    if (r.chunksWithVector < r.chunks) console.log(`warning: ${r.chunks - r.chunksWithVector} chunks have no vector; vector and hybrid will not see them`);
    if (fromManifest) {
      console.log(`from the manifest's ${manifest!.counts.jobs} jobs: ${r.jobs} rebuilt, ${r.changed} changed since capture (left out), ${r.gone} gone from the source`);
    } else {
      const text = encodeManifest(r.manifest);
      await writeFile(MANIFEST_FILE, text);
      console.log(`wrote ${MANIFEST_FILE} (${(Buffer.byteLength(text) / 1024).toFixed(0)} KB, captured on ${capturedOn})`);
    }
  } finally {
    await handle.close();
  }
}

main().catch((err: unknown) => {
  if (err instanceof SnapshotExistsError) console.error(`refused: ${err.message}`);
  else console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
