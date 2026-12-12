import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { boardUrl, fetchBoard, systemClock } from "../ashby/client";
import { createFileFetch, fileEtag, fixtureSlugs, slugFromBoardUrl } from "./file-fetch";

let dir: string;

beforeAll(async () => {
  dir = await mkdtemp(path.join(tmpdir(), "file-fetch-"));
  await writeFile(path.join(dir, "acme.json"), JSON.stringify({ apiVersion: "1", jobs: [] }));
  await writeFile(path.join(dir, "notes.txt"), "not a board");
});

afterAll(async () => {
  await rm(dir, { recursive: true, force: true });
});

describe("slugFromBoardUrl", () => {
  it.each<[string, string | null]>([
    [boardUrl("acme"), "acme"],
    [boardUrl("Vale de Lumen"), "Vale de Lumen"],
    ["https://api.ashbyhq.com/posting-api/job-board/", null],
    ["not a url", null],
  ])("%s → %s", (url, expected) => {
    expect(slugFromBoardUrl(url)).toBe(expected);
  });
});

describe("createFileFetch", () => {
  it("answers 200 with the file and an ETag, then 304 when the ETag matches", async () => {
    const fetchFn = createFileFetch(dir);
    const first = await fetchBoard("acme", null, { fetch: fetchFn, clock: systemClock });
    expect(first.status).toBe("ok");
    expect(first.etag).toBe(fileEtag(JSON.stringify({ apiVersion: "1", jobs: [] })));

    const second = await fetchBoard("acme", first.etag, { fetch: fetchFn, clock: systemClock });
    expect(second.status).toBe("not_modified");
  });

  it("answers 200 again once the file changes", async () => {
    const fetchFn = createFileFetch(dir);
    const first = await fetchBoard("acme", null, { fetch: fetchFn, clock: systemClock });
    await writeFile(path.join(dir, "acme.json"), JSON.stringify({ apiVersion: "1", jobs: [], extra: 1 }));
    const second = await fetchBoard("acme", first.etag, { fetch: fetchFn, clock: systemClock });
    expect(second.status).toBe("ok");
    expect(second.etag).not.toBe(first.etag);
  });

  it("answers 404 for a missing file and for a slug that tries to leave the directory", async () => {
    const fetchFn = createFileFetch(dir);
    expect((await fetchBoard("missing", null, { fetch: fetchFn, clock: systemClock })).status).toBe("not_found");
    expect((await fetchFn(boardUrl("../acme"))).status).toBe(404);
  });

  it("fixtureSlugs lists only .json files", async () => {
    expect(await fixtureSlugs(dir)).toEqual(["acme"]);
  });
});
