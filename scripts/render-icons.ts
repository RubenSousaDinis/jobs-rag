// Draws the app's icons: `pnpm icons`. PR 7h. Run it after changing the mark or its colours, and
// commit what it writes.
//
// The mark is the start of the header's wordmark, "j" and the blue hyphen, in the wordmark's font
// (IBM Plex Mono 600). The whole word is unreadable at 16 px, and so is "j-r". The two glyphs are
// outlines copied from the font (SIL OFL 1.1), so drawing them needs no font installed.
// The tile takes the dark theme's tokens: it stays visible on a white home screen and a dark one.

import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";

// sharp is Next's own dependency, not ours; reached through Next so that package.json gains nothing.
const sharp = createRequire(createRequire(import.meta.url).resolve("next/package.json"))("sharp");

const ROOT = path.resolve(import.meta.dirname, "..");
const SIZE = 512;

// Font units, y up. The hyphen sits one advance (600) to the right, less the wordmark's -0.01em.
const J =
  "M95 -99H308V415H91V516H436V-60Q436 -122 401 -161Q366 -200 292 -200H95ZM373 596Q328 596 309.5 615Q291 634 291 661V685Q291 712 309.5 731Q328 750 373 750Q418 750 436.5 731Q455 712 455 685V661Q455 634 436.5 615Q418 596 373 596Z";
const HYPHEN = "M145 242V367H455V242Z";
const HYPHEN_X = 590;
const BOX = { left: 91, right: HYPHEN_X + 455, bottom: -200, top: 750 };

const css = readFileSync(path.join(ROOT, "src/app/tokens.css"), "utf8");
const dark = css.slice(css.indexOf("@media (prefers-color-scheme: dark)"));
function token(name: string): string {
  const value = new RegExp(`--${name}:\\s*(#[0-9A-Fa-f]{6})`).exec(dark)?.[1];
  if (!value) throw new Error(`No dark --${name} in tokens.css`);
  return value;
}

/** `mark`: the mark's larger side as a share of the tile. `radius`: the tile's corner, 0 for a full square. */
function svg({ mark, radius }: { mark: number; radius: number }): string {
  const width = BOX.right - BOX.left;
  const height = BOX.top - BOX.bottom;
  const s = (SIZE * mark) / Math.max(width, height);
  const x = SIZE / 2 - s * (BOX.left + width / 2);
  const y = SIZE / 2 + s * (BOX.bottom + height / 2);
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${SIZE} ${SIZE}">
  <rect width="${SIZE}" height="${SIZE}" rx="${radius}" fill="${token("c-bg")}"/>
  <g transform="translate(${x.toFixed(2)} ${y.toFixed(2)}) scale(${s.toFixed(4)} ${(-s).toFixed(4)})">
    <path fill="${token("c-ink")}" d="${J}"/>
    <path transform="translate(${HYPHEN_X} 0)" fill="${token("c-machine")}" d="${HYPHEN}"/>
  </g>
</svg>
`;
}

const png = (source: string, size: number): Promise<Buffer> =>
  sharp(Buffer.from(source), { density: 288 }).resize(size, size).png({ compressionLevel: 9 }).toBuffer();

/** An .ico holding PNGs: a 6-byte header, 16 bytes per image, then the images. */
function ico(images: { size: number; bytes: Buffer }[]): Buffer {
  const head = Buffer.alloc(6 + 16 * images.length);
  head.writeUInt16LE(1, 2);
  head.writeUInt16LE(images.length, 4);
  let offset = head.length;
  images.forEach(({ size, bytes }, i) => {
    const at = 6 + 16 * i;
    head[at] = size;
    head[at + 1] = size;
    head.writeUInt16LE(1, at + 4);
    head.writeUInt16LE(32, at + 6);
    head.writeUInt32LE(bytes.length, at + 8);
    head.writeUInt32LE(offset, at + 12);
    offset += bytes.length;
  });
  return Buffer.concat([head, ...images.map((i) => i.bytes)]);
}

async function main() {
  // A tab's icon is tiny, so its mark fills more of the tile.
  const tab = svg({ mark: 0.74, radius: 96 });
  const app = svg({ mark: 0.6, radius: 96 });
  const apple = svg({ mark: 0.56, radius: 0 });
  // Android may cut anything outside a centred circle of 80% of the width. At 0.54 even the
  // corners of the mark's box are inside it (0.54 x √2 = 0.76).
  const maskable = svg({ mark: 0.54, radius: 0 });

  mkdirSync(path.join(ROOT, "public/icons"), { recursive: true });
  const files: [string, string | Buffer][] = [
    ["src/app/icon.svg", tab],
    ["src/app/favicon.ico", ico([{ size: 16, bytes: await png(tab, 16) }, { size: 32, bytes: await png(tab, 32) }])],
    ["src/app/apple-icon.png", await png(apple, 180)],
    ["public/icons/icon-192.png", await png(app, 192)],
    ["public/icons/icon-512.png", await png(app, 512)],
    ["public/icons/icon-maskable-512.png", await png(maskable, 512)],
  ];
  for (const [file, content] of files) {
    writeFileSync(path.join(ROOT, file), content);
    console.log(`${file}  ${Buffer.byteLength(content)} bytes`);
  }
}

await main();
