// The app can be installed: its manifest and icons, read from the built app's public URLs. PR 7h, #75.
//
// Over HTTP and not from the source files, because what a phone gets is the build's answer: a file
// in the wrong folder, a route that swallows the URL or a stale export all look right in the source.
// Run it with `pnpm build && pnpm test:built`; it reads whatever build is in .next.

import { spawn, type ChildProcess } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

const ROOT = path.resolve(__dirname, "../../..");
// The page's background, from the stylesheet itself: the light value comes first, then the dark one.
const [light, dark] = [...readFileSync(path.join(ROOT, "src/app/tokens.css"), "utf8").matchAll(/--c-bg:\s*(#[0-9A-Fa-f]{6})/g)].map((m) => m[1]);
const PAGE = { light, dark };

let server: ChildProcess;
let base = "";

beforeAll(async () => {
  if (!existsSync(path.join(ROOT, ".next/BUILD_ID"))) throw new Error("No build in .next: run `pnpm build` first.");
  // Next's file run by node, not `pnpm start`: killing pnpm could leave the server behind.
  // Port 0: the system picks a free one, and Next prints it.
  server = spawn(process.execPath, [path.join(ROOT, "node_modules/next/dist/bin/next"), "start", "-p", "0"], { cwd: ROOT });
  base = await new Promise<string>((resolve, reject) => {
    let out = "";
    const read = (d: Buffer) => {
      out += d;
      const url = /http:\/\/localhost:\d+/.exec(out);
      if (url && /Ready/.test(out)) resolve(url[0]);
    };
    server.stdout!.on("data", read);
    server.stderr!.on("data", read);
    server.on("exit", (code) => reject(new Error(`next start exited with ${code}:\n${out}`)));
  });
});
afterAll(() => {
  server?.kill();
});

/** The pixel size written inside the image itself. A PNG's is in its first chunk; an ICO lists its images'. */
function realSizes(bytes: Buffer): string[] {
  if (bytes.subarray(1, 4).toString("latin1") === "PNG") return [`${bytes.readUInt32BE(16)}x${bytes.readUInt32BE(20)}`];
  if (bytes.readUInt32LE(0) === 0x00010000) {
    return Array.from({ length: bytes.readUInt16LE(4) }, (_, i) => {
      const at = 6 + 16 * i;
      return `${bytes[at] || 256}x${bytes[at + 1] || 256}`;
    });
  }
  throw new Error("Neither a PNG nor an ICO");
}

async function image(url: string) {
  const res = await fetch(new URL(url, base));
  return { status: res.status, type: res.headers.get("content-type"), bytes: Buffer.from(await res.arrayBuffer()) };
}

interface Icon {
  src: string;
  sizes: string;
  type: string;
  purpose?: string;
}

describe("the manifest", () => {
  let manifest: Record<string, unknown> & { icons: Icon[] };
  beforeAll(async () => {
    const res = await fetch(`${base}/manifest.webmanifest`);
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toContain("application/manifest+json");
    manifest = await res.json();
  });

  it("names the app and opens it at the home page, in its own window", () => {
    expect(manifest).toMatchObject({ name: "jobs-rag", short_name: "jobs-rag", id: "/", start_url: "/", display: "standalone" });
    expect(manifest.description).toMatch(/\w/);
    expect(manifest).toMatchObject({ theme_color: PAGE.light, background_color: PAGE.light });
  });

  it("has a 192, a 512 and a maskable 512", () => {
    expect(manifest.icons.map((i) => `${i.sizes} ${i.purpose ?? "any"}`).sort()).toEqual(["192x192 any", "512x512 any", "512x512 maskable"]);
  });

  it("names only icons that exist, at the pixel size and type it declares", async () => {
    for (const icon of manifest.icons) {
      const got = await image(icon.src);
      expect(got.status, icon.src).toBe(200);
      expect(got.type, icon.src).toBe(icon.type);
      expect(realSizes(got.bytes), icon.src).toEqual([icon.sizes]);
    }
  });
});

describe("every page's <head>", () => {
  // /about needs no database, so it renders the same here, in CI and on Vercel. The layout is shared.
  let tags: Record<string, string>[];
  beforeAll(async () => {
    const html = await (await fetch(`${base}/about`)).text();
    tags = [...html.slice(0, html.indexOf("</head>")).matchAll(/<(?:link|meta) [^>]*>/g)].map(([tag]) =>
      Object.fromEntries([...tag.matchAll(/([\w-]+)="([^"]*)"/g)].map(([, name, value]) => [name, (value ?? "").replaceAll("&amp;", "&")])),
    );
  });

  it("links the manifest", () => {
    expect(tags.filter((t) => t.rel === "manifest").map((t) => t.href)).toEqual(["/manifest.webmanifest"]);
  });

  it("links a tab icon and an Apple touch icon, each at the size it declares", async () => {
    const icons = tags.filter((t) => t.rel === "icon" || t.rel === "apple-touch-icon");
    expect(icons.map((t) => t.rel).sort()).toEqual(["apple-touch-icon", "icon", "icon"]);
    for (const icon of icons) {
      const got = await image(icon.href ?? "no href");
      expect(got.status, icon.href).toBe(200);
      expect(got.type, icon.href).toBe(icon.type);
      if (icon.type === "image/svg+xml") expect(icon.sizes).toBe("any");
      else expect(realSizes(got.bytes), icon.href).toContain(icon.sizes);
    }
    // A browser also asks for this address by itself, whatever the page links.
    expect(realSizes((await image("/favicon.ico")).bytes)).toEqual(["16x16", "32x32"]);
  });

  it("colours the window like the page's background, light and dark", () => {
    expect(tags.filter((t) => t.name === "theme-color").map((t) => [t.media, t.content])).toEqual([
      ["(prefers-color-scheme: light)", PAGE.light],
      ["(prefers-color-scheme: dark)", PAGE.dark],
    ]);
  });
});
