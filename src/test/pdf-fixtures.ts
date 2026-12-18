// Synthetic PDFs for the CV upload's tests (PR 10k). Spec §20: never a real CV, so every file is
// written here, byte by byte, from the synthetic CVs in fixtures/cv/. Nothing is committed: the
// unit tests build them in memory, and the browser run (scripts/cv-pdf-browser.ts) writes them to a
// temporary folder.
//
// A hand-written PDF writer, not a library: the repo has no PDF dependency to make files with, and
// these need only what a CV export has (Helvetica text at fixed positions, an image, RC4 encryption).

import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const CV_DIR = fileURLToPath(new URL("../../fixtures/cv", import.meta.url));
export const fixtureCv = (name: string) => readFileSync(path.join(CV_DIR, name), "utf8");

/** One run of text on a page, in PDF points from the bottom left. */
export interface Run {
  x: number;
  y: number;
  text: string;
  size?: number;
  /**
   * How U+FB00–FB04 in `text` are drawn: as a ligature glyph from a second font, switched to and
   * back mid-word inside one text object, which is what a word processor does when the glyph is
   * not in the first font's 8-bit encoding. The font's ToUnicode maps the glyph to the ligature code
   * point (`unicode`) or to its plain letters (`plain`). Default: `unicode`.
   */
  ligatures?: "unicode" | "plain";
}

/** A page: text runs in the order the content stream draws them, and an optional full-page image. */
export interface Page {
  runs: Run[];
  image?: boolean;
}

const latin1 = (s: string) => Buffer.from(s, "latin1");

/** The Latin ligatures, their glyph names in the Adobe Glyph List, and Helvetica's advance widths. */
const LIGATURES = [
  { ch: "\uFB00", glyph: "ff", plain: "ff", width: 556 },
  { ch: "\uFB01", glyph: "fi", plain: "fi", width: 500 },
  { ch: "\uFB02", glyph: "fl", plain: "fl", width: 500 },
  { ch: "\uFB03", glyph: "ffi", plain: "ffi", width: 778 },
  { ch: "\uFB04", glyph: "ffl", plain: "ffl", width: 778 },
] as const;

/** A ToUnicode CMap for the ligature font: codes 1–5 to the ligature code points or to plain letters. */
function ligatureCmap(to: "unicode" | "plain"): string {
  const hex = (s: string) => [...s].map((c) => c.codePointAt(0)!.toString(16).padStart(4, "0").toUpperCase()).join("");
  const lines = LIGATURES.map((l, i) => `<${(i + 1).toString(16).padStart(2, "0")}> <${hex(to === "unicode" ? l.ch : l.plain)}>`);
  return [
    "/CIDInit /ProcSet findresource begin 12 dict begin begincmap",
    "/CIDSystemInfo << /Registry (Adobe) /Ordering (UCS) /Supplement 0 >> def",
    "/CMapName /Adobe-Identity-UCS def /CMapType 2 def",
    "1 begincodespacerange <00> <FF> endcodespacerange",
    `${lines.length} beginbfchar`,
    ...lines,
    "endbfchar endcmap CMapName currentdict /CMap defineresource pop end end",
  ].join("\n");
}

/** A run's text as show operators: plain text in /F1, each ligature glyph in its own font, back to /F1. */
function showRun(r: Run): string {
  const size = r.size ?? 10;
  const font = r.ligatures === "plain" ? "/F3" : "/F2";
  let ops = "";
  let plain = "";
  for (const ch of r.text) {
    const lig = LIGATURES.findIndex((l) => l.ch === ch);
    if (lig < 0) {
      plain += ch;
      continue;
    }
    if (plain) ops += `${pdfString(plain)} Tj `;
    plain = "";
    ops += `${font} ${size} Tf <${(lig + 1).toString(16).padStart(2, "0")}> Tj /F1 ${size} Tf `;
  }
  if (plain) ops += `${pdfString(plain)} Tj `;
  return ops;
}

/** A PDF literal string in WinAnsi: parens and backslashes escaped, anything past ASCII as octal. */
function pdfString(s: string): string {
  let out = "";
  for (const ch of s) {
    const c = ch.codePointAt(0)!;
    if (ch === "(" || ch === ")" || ch === "\\") out += `\\${ch}`;
    else if (c < 128) out += ch;
    else if (c < 256) out += `\\${c.toString(8).padStart(3, "0")}`;
    else out += "?";
  }
  return `(${out})`;
}

function rc4(key: Buffer, data: Buffer): Buffer {
  const s = Array.from({ length: 256 }, (_, i) => i);
  let j = 0;
  for (let i = 0; i < 256; i++) {
    j = (j + s[i]! + key[i % key.length]!) & 255;
    [s[i], s[j]] = [s[j]!, s[i]!];
  }
  const out = Buffer.alloc(data.length);
  let i = 0;
  j = 0;
  for (let k = 0; k < data.length; k++) {
    i = (i + 1) & 255;
    j = (j + s[i]!) & 255;
    [s[i], s[j]] = [s[j]!, s[i]!];
    out[k] = data[k]! ^ s[(s[i]! + s[j]!) & 255]!;
  }
  return out;
}

const md5 = (...parts: Buffer[]) => createHash("md5").update(Buffer.concat(parts)).digest();
const PAD = Buffer.from("28bf4e5e4e758a4164004e56fffa01082e2e00b6d0683e802f0ca9fe6453697a", "hex");
const padPw = (pw: string) => Buffer.concat([latin1(pw), PAD]).subarray(0, 32);

/** The standard security handler, revision 2 (40-bit RC4): enough for a reader to ask for a password. */
function encryption(userPw: string, ownerPw: string, id: Buffer) {
  const o = rc4(md5(padPw(ownerPw)).subarray(0, 5), padPw(userPw));
  const p = -4; // every permission
  const pBytes = Buffer.alloc(4);
  pBytes.writeInt32LE(p);
  const key = md5(padPw(userPw), o, pBytes, id).subarray(0, 5);
  const u = rc4(key, PAD);
  const objKey = (num: number) => md5(key, Buffer.from([num & 255, (num >> 8) & 255, (num >> 16) & 255, 0, 0])).subarray(0, 10);
  return { dict: `<< /Filter /Standard /V 1 /R 2 /O <${o.toString("hex")}> /U <${u.toString("hex")}> /P ${p} >>`, encrypt: (num: number, data: Buffer) => rc4(objKey(num), data) };
}

export function makePdf(pages: Page[], opts: { password?: string } = {}): Uint8Array {
  const id = md5(latin1(JSON.stringify(pages).slice(0, 64)));
  const enc = opts.password ? encryption(opts.password, "owner", id) : null;
  const objects: Buffer[] = [];
  const add = (body: Buffer | string) => {
    objects.push(typeof body === "string" ? latin1(body) : body);
    return objects.length;
  };
  const stream = (dict: string, data: Buffer) => {
    const num = objects.length + 1;
    const bytes = enc ? enc.encrypt(num, data) : data;
    return add(Buffer.concat([latin1(`${dict.replace(/>>$/, "")} /Length ${bytes.length} >>\nstream\n`), bytes, latin1("\nendstream")]));
  };

  add("<< /Type /Catalog /Pages 2 0 R >>");
  add("PAGES");
  const font = add("<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>");
  const ligFont = (to: "unicode" | "plain") => {
    const cmap = stream("<< >>", latin1(ligatureCmap(to)));
    const names = LIGATURES.map((l) => `/${l.glyph}`).join(" ");
    const widths = LIGATURES.map((l) => l.width).join(" ");
    return add(`<< /Type /Font /Subtype /Type1 /BaseFont /BCDFEE+Helvetica /Encoding << /Type /Encoding /Differences [1 ${names}] >> /FirstChar 1 /LastChar ${LIGATURES.length} /Widths [${widths}] /ToUnicode ${cmap} 0 R >>`);
  };
  const ligUnicode = ligFont("unicode");
  const ligPlain = ligFont("plain");
  // A 2 × 2 grey image: what a scanner's page is to a text reader, pixels and no text layer.
  const image = stream("<< /Type /XObject /Subtype /Image /Width 2 /Height 2 /ColorSpace /DeviceGray /BitsPerComponent 8 >>", Buffer.from([40, 200, 200, 40]));
  const kids: number[] = [];
  for (const page of pages) {
    let ops = page.image ? "q 595 0 0 842 0 0 cm /Im1 Do Q\n" : "";
    for (const r of page.runs) ops += `BT /F1 ${r.size ?? 10} Tf 1 0 0 1 ${r.x} ${r.y} Tm ${showRun(r)}ET\n`;
    const contents = stream("<< >>", latin1(ops));
    kids.push(add(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 ${font} 0 R /F2 ${ligUnicode} 0 R /F3 ${ligPlain} 0 R >> /XObject << /Im1 ${image} 0 R >> >> /Contents ${contents} 0 R >>`));
  }
  objects[1] = latin1(`<< /Type /Pages /Kids [${kids.map((k) => `${k} 0 R`).join(" ")}] /Count ${kids.length} >>`);
  const encNum = enc ? add(enc.dict) : null;

  const chunks: Buffer[] = [latin1("%PDF-1.4\n%\xe2\xe3\xcf\xd3\n")];
  let offset = chunks[0]!.length;
  const offsets: number[] = [];
  objects.forEach((body, i) => {
    offsets.push(offset);
    const b = Buffer.concat([latin1(`${i + 1} 0 obj\n`), body, latin1("\nendobj\n")]);
    chunks.push(b);
    offset += b.length;
  });
  const xref = [`xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`, ...offsets.map((o) => `${String(o).padStart(10, "0")} 00000 n \n`)].join("");
  const trailer = `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R /ID [<${id.toString("hex")}> <${id.toString("hex")}>]${encNum ? ` /Encrypt ${encNum} 0 R` : ""} >>\nstartxref\n${offset}\n%%EOF\n`;
  chunks.push(latin1(xref + trailer));
  return new Uint8Array(Buffer.concat(chunks));
}

const TOP = 800;
const LEAD = 14;

/** Lines of text down pages, one column, starting a new page when one is full. */
export function columnPages(lines: string[], x = 50): Page[] {
  const perPage = Math.floor((TOP - 40) / LEAD);
  const pages: Page[] = [];
  for (let i = 0; i < lines.length; i += perPage) {
    pages.push({ runs: lines.slice(i, i + perPage).flatMap((text, k) => (text ? [{ x, y: TOP - k * LEAD, text }] : [])) });
  }
  return pages.length ? pages : [{ runs: [] }];
}

/** Narrow lines for a column: words carried over, blank lines kept. */
function wrap(lines: string[], width: number): string[] {
  const out: string[] = [];
  for (const line of lines) {
    let cur = "";
    for (const word of line.split(" ")) {
      if (cur && (cur + " " + word).length > width) {
        out.push(cur);
        cur = word;
      } else cur = cur ? `${cur} ${word}` : word;
    }
    out.push(cur);
  }
  return out;
}

const cvLines = (name: string) => fixtureCv(name).trimEnd().split("\n");

/** The ligature CV's lines (synthetic), with U+FB00–FB04 where the word processor drew a ligature. */
export const LIGATURE_LINES: { text: string; to: "unicode" | "plain" }[] = [
  { text: "Pro\uFB01le", to: "unicode" },
  { text: "Senior \uFB01ntech engineer, payments certi\uFB01cation.", to: "unicode" },
  { text: "English (\uFB02uent), Portuguese (native)", to: "unicode" },
  { text: "Sta\uFB00 engineer: e\uFB03cient o\uFB04ine sync", to: "unicode" },
  { text: "Pro\uFB01le", to: "plain" },
  { text: "English (\uFB02uent)", to: "plain" },
];

/** Every PDF the tests use, by the name the visitor would see. */
export function cvPdfs() {
  const one = cvLines("backend-payments.txt");
  // Two columns drawn row by row, as many CV templates do: the reader meets both columns on each line.
  const designer = cvLines("designer-pt.txt");
  const split = designer.findIndex((l) => l.startsWith("Compet"));
  const left = wrap(designer.slice(0, split), 60);
  const right = wrap(designer.slice(split), 48);
  const rows: Run[] = [];
  for (let k = 0; k < Math.max(left.length, right.length); k++) {
    if (left[k]) rows.push({ x: 40, y: TOP - k * LEAD, text: left[k]!, size: 8 });
    if (right[k]) rows.push({ x: 330, y: TOP - k * LEAD, text: right[k]!, size: 8 });
  }
  const long: string[] = [];
  while (long.join("\n").length < 16_000) long.push(...one, "");
  return {
    "backend-payments.pdf": makePdf(columnPages(one)),
    "cv-designer-2026.pdf": makePdf([{ runs: rows }]),
    // A scan: a picture of each page, and nothing but a page number as text.
    "scanned-cv.pdf": makePdf([{ image: true, runs: [{ x: 290, y: 30, text: "1" }] }, { image: true, runs: [{ x: 290, y: 30, text: "2" }] }]),
    "locked-cv.pdf": makePdf(columnPages(one), { password: "secret" }),
    "backend-payments-long.pdf": makePdf(columnPages(long)),
    // A .docx is a zip: "PK", whatever its name says.
    "cv-2026.docx.pdf": new Uint8Array(Buffer.concat([latin1("PK\x03\x04\x14\x00\x06\x00"), Buffer.alloc(200)])),
    // A word processor's ligatures (bug #140): each fi/fl/ff/ffi/ffl glyph drawn from a second font in
    // mid-word, so PDF.js hands it over as an item of its own. The last two lines' font maps the glyph
    // to plain "fi"/"fl" rather than to U+FB01/U+FB02.
    "cv-ligatures.pdf": makePdf([{ runs: LIGATURE_LINES.map((l, k) => ({ x: 50, y: TOP - k * LEAD, text: l.text, ligatures: l.to })) }]),
    "broken-cv.pdf": new Uint8Array(latin1("%PDF-1.7\nthis is not the rest of a PDF\n")),
  } as const;
}
