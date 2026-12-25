// The bounds of the residence read, on a real Postgres. PR 5ag (#106), lesson
// docs/lessons/5ag-the-sentence-that-says-where.md. The answers themselves: src/service/server.test.ts.

import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createTestDatabase, type TestDatabase } from "../db/test-support/db";
import { MAX_CHARS } from "./chunk";
import { MAX_CHUNKS_PER_JOB, readResidencePassages } from "./residence-passages";
import { addResidenceAds, addResidenceChunk, RESIDENCE_JOBS as ADS } from "./test-support/residence-ads";

let db: TestDatabase;
beforeAll(async () => {
  db = await createTestDatabase("residence");
  await addResidenceAds(db.sql);
}, 60_000);
afterAll(async () => db?.drop());

const LINE = "You must live in Malta. ";
const read = async (jobId: string, signal?: AbortSignal) => readResidencePassages(db.sql, { jobIds: [jobId] }, signal);

describe("what one request can make it do", () => {
  it("a passage as long as the chunker makes them is read; one character more is skipped, never cut", async () => {
    await addResidenceChunk(db.sql, ADS.silent, 2, LINE.padEnd(MAX_CHARS + 1, "x"));
    expect(await read(ADS.silent)).toEqual([]);
    await addResidenceChunk(db.sql, ADS.silent, 3, LINE.padEnd(MAX_CHARS, "x"));
    expect((await read(ADS.silent)).map((p) => p.text.length)).toEqual([MAX_CHARS]);
  });

  it("reads a job's first passages up to the cap, and no further", async () => {
    // `long` has one passage already. The restriction is the last one inside the cap, then just past it.
    for (let i = 2; i < MAX_CHUNKS_PER_JOB; i++) await addResidenceChunk(db.sql, ADS.long, i, "We build ships.");
    await addResidenceChunk(db.sql, ADS.long, MAX_CHUNKS_PER_JOB + 1, LINE);
    expect(await read(ADS.long)).toHaveLength(1);
    await addResidenceChunk(db.sql, ADS.long, MAX_CHUNKS_PER_JOB, "We build boats.");
    expect(await read(ADS.long)).toEqual([]);
  });

  it("an aborted request gets no passages: the rules stop", async () => {
    expect(await read(ADS.strict)).toHaveLength(1);
    expect(await read(ADS.strict, AbortSignal.abort())).toEqual([]);
  });

  it("lets other work in between passages, and stops there when the deadline comes", async () => {
    const controller = new AbortController();
    // The deadline falls right after the rows arrive, while the rules run: a timer can only fire if
    // they give the event loop a turn. Without one, the passage below would come back.
    const sql = (async (...query: Parameters<typeof db.sql>) => {
      const rows = await db.sql(...query);
      setImmediate(() => controller.abort());
      return rows;
    }) as unknown as typeof db.sql;
    expect(await readResidencePassages(sql, { jobIds: [ADS.strict] }, controller.signal)).toEqual([]);
  });
});
