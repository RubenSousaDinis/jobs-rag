// The CV upload in a real browser (PR 10k): synthetic PDFs picked on /match of a running
// `next build && next start`, read by the real PDF.js in its worker, checked in the box.
//
//   pnpm build && SEARCH_UI_TEST_STATES=1 pnpm start -p 3123   # the flag: the form without a model client
//   NODE_PATH="$(npm root -g)" pnpm tsx scripts/cv-pdf-browser.ts [base] [--shots dir]
//
// Playwright is not a dependency of this repo (as design/10-match/upload/screenshot.cjs): it comes
// from the global install through NODE_PATH. Exits 1 on the first failed check. Never sends a match:
// it stops at the box.

import { mkdtempSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import path from "node:path";
import { cvPdfs, fixtureCv } from "../src/test/pdf-fixtures";

// The few parts of Playwright's API this script uses: the package (and its types) are not installed here.
type Files = string | { name: string; mimeType: string; buffer: Buffer };
interface Locator {
  waitFor(o?: { timeout?: number }): Promise<void>;
  inputValue(): Promise<string>;
  textContent(): Promise<string | null>;
  getAttribute(name: string): Promise<string | null>;
  count(): Promise<number>;
  setInputFiles(f: Files): Promise<void>;
  fill(text: string): Promise<void>;
  click(): Promise<void>;
  focus(): Promise<void>;
  first(): Locator;
  boundingBox(): Promise<{ x: number; y: number; width: number; height: number } | null>;
}
interface Request {
  url(): string;
  method(): string;
  postDataBuffer(): Buffer | null;
}
interface Route {
  fetch(): Promise<{ text(): Promise<string> }>;
  fulfill(o: { response: unknown; body: string }): Promise<void>;
}
interface Page {
  on(e: "request", f: (r: Request) => void): void;
  on(e: "console", f: (m: { type(): string; text(): string }) => void): void;
  goto(url: string, o?: { waitUntil: "networkidle" }): Promise<unknown>;
  locator(sel: string, o?: { hasText: string }): Locator;
  getByRole(role: string, o: { name: string }): Locator;
  evaluate<T>(f: () => T): Promise<T>;
  waitForTimeout(ms: number): Promise<void>;
  route(url: RegExp, f: (r: Route) => Promise<void>): Promise<void>;
  screenshot(o: { path: string; clip?: { x: number; y: number; width: number; height: number }; fullPage?: boolean }): Promise<unknown>;
  keyboard: { press(key: string): Promise<void> };
  mouse: { move(x: number, y: number): Promise<void> };
}
interface Context {
  on(e: "request", f: (r: Request) => void): void;
  on(e: "response", f: (r: { url(): string; text(): Promise<string> }) => void): void;
  newPage(): Promise<Page>;
  setOffline(off: boolean): Promise<void>;
  close(): Promise<void>;
}
interface Browser {
  newContext(o?: { viewport?: { width: number; height: number }; colorScheme?: "light" | "dark"; deviceScaleFactor?: number }): Promise<Context>;
  close(): Promise<void>;
}
const { chromium } = createRequire(import.meta.url)("playwright") as { chromium: { launch(): Promise<Browser> } };

const args = process.argv.slice(2);
const BASE = args.find((a) => a.startsWith("http")) ?? "http://localhost:3123";
const shotsAt = args.indexOf("--shots");
const SHOTS = shotsAt >= 0 ? args[shotsAt + 1]! : null;

const dir = mkdtempSync(path.join(tmpdir(), "cv-pdf-"));
const files = Object.entries(cvPdfs()).map(([name, bytes]) => {
  const p = path.join(dir, name);
  writeFileSync(p, bytes);
  return [name, p] as const;
});
const file = (name: string) => files.find(([n]) => n === name)![1];

const PDFJS_MARK = "AnnotationEditorLayer";
let failed = 0;
const check = (ok: boolean, what: string) => {
  console.log(`${ok ? "ok  " : "FAIL"} ${what}`);
  if (!ok) failed++;
};

async function main() {
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  const page = await ctx.newPage();
  const requests: { url: string; method: string; post: number }[] = [];
  ctx.on("request", (r) => requests.push({ url: r.url(), method: r.method(), post: r.postDataBuffer()?.length ?? 0 }));
  // PDF.js's own code, by a class name only it has (this repo's code never names it).
  const pdfjsSeen: string[] = [];
  ctx.on("response", async (res) => {
    try {
      if ((await res.text()).includes(PDFJS_MARK)) pdfjsSeen.push(res.url());
    } catch {
      // a redirect or an aborted body: not a script
    }
  });
  const errors: string[] = [];
  page.on("console", (m) => {
    if (m.type() === "error") errors.push(m.text());
  });

  await page.goto(`${BASE}/match`, { waitUntil: "networkidle" });
  const loadCount = requests.length;
  await page.waitForTimeout(300);
  check(pdfjsSeen.length === 0, `no PDF.js before the first pick (${requests.filter((r) => /\.js$/.test(r.url)).length} scripts on load)`);
  const box = page.locator("#cv");
  await box.focus();
  const order: string[] = [];
  for (let i = 0; i < 2; i++) {
    await page.keyboard.press("Tab");
    order.push(await page.evaluate(() => (document.activeElement?.textContent ?? "").trim()));
  }
  check(order[0] === "Choose a PDF" && order[1] === "Filter", `Tab from the box: ${order.join(" → ")}`);
  const err = page.locator("#cv-file-error");
  const input = page.locator("#cv-file");

  // One column: the text, in order, within 3 s.
  const t0 = Date.now();
  await input.setInputFiles(file("backend-payments.pdf"));
  await page.locator("#cv-source").waitFor();
  const ms = Date.now() - t0;
  const text = await box.inputValue();
  const want = fixtureCv("backend-payments.txt").trim();
  // Blank lines are not drawn, and PDF.js drops a line's leading spaces: the rest is the file's text.
  const lines = want.split("\n").filter((l) => l).map((l) => l.trimStart());
  if (text !== lines.join("\n")) console.log(JSON.stringify(text.split("\n").slice(0, 14)));
  check(text === lines.join("\n"), `one column: the box holds the CV's lines in order (${text.length} chars, ${ms} ms, first pick incl. loading PDF.js)`);
  check(ms < 3_000, `one column: filled within 3 s (${ms} ms)`);
  check((await page.locator("#cv-file-btn").textContent())?.trim() === "Choose another PDF", "the button reads Choose another PDF");
  check((await page.locator("[role=status]").textContent()) === `Text from backend-payments.pdf is in the box: ${text.length.toLocaleString("en")} characters. Check it before you match.`, "the status region says the text is in the box");
  check((await page.evaluate(() => document.activeElement?.id)) !== "cv", "the focus did not move to the box");
  const pdfjsLoaded = requests.slice(loadCount).map((r) => r.url.replace(BASE, ""));
  check(pdfjsSeen.length > 0, `PDF.js arrived on the pick: ${pdfjsSeen.map((u) => u.replace(BASE, "")).join(", ")}`);
  check(pdfjsLoaded.length > 0 && pdfjsLoaded.every((u) => u.startsWith("/_next/static/")), `PDF.js and its worker came from this site, on the pick: ${pdfjsLoaded.join(", ")}`);

  // Two columns: filled, with the order note; the visitor can fix it by hand.
  await input.setInputFiles(file("cv-designer-2026.pdf"));
  await page.locator("#cv-source b", { hasText: "cv-designer-2026.pdf" }).waitFor();
  const two = await box.inputValue();
  check(two.includes("Competências") && two.includes("Figma"), `two columns: filled (${two.length} chars), the note shown`);
  console.log(`     first lines: ${JSON.stringify(two.split("\n").slice(2, 5))}`);

  // Ligatures drawn as their own items (#140): plain letters, no spaces inserted, real gaps kept.
  await input.setInputFiles(file("cv-ligatures.pdf"));
  await page.locator("#cv-source b", { hasText: "cv-ligatures.pdf" }).waitFor();
  const lig = await box.inputValue();
  check(lig.startsWith("Profile\nSenior fintech engineer, payments certification.\nEnglish (fluent),") && lig.includes("Staff engineer: efficient offline sync"), `ligatures: ${JSON.stringify(lig.split("\n").slice(0, 4))}`);
  await box.fill(two + "\nFixed by hand.");
  check((await page.locator("#cv-source").count()) === 0, "editing the filled text removes the source line");

  // Edited text, then a new pick: asked first; Keep my text keeps it.
  await input.setInputFiles(file("backend-payments.pdf"));
  await page.locator("#cv-replace").waitFor();
  check((await page.evaluate(() => document.activeElement?.id)) === "cv-replace", "replace: the focus is on the question");
  await page.keyboard.press("Escape");
  check((await page.locator("#cv-replace").count()) === 0 && (await box.inputValue()).endsWith("Fixed by hand."), "replace, Escape: kept the visitor's text");
  check((await page.evaluate(() => document.activeElement?.id)) === "cv-file-btn", "replace, Escape: the focus is back on the button");

  // Each refusal and failure: its own words, the box unchanged.
  const kept = await box.inputValue();
  const cases: [string, string][] = [
    ["scanned-cv.pdf", "No text found in this PDF. Paste the text instead."],
    ["locked-cv.pdf", "This PDF is locked with a password. Paste the text instead."],
    ["broken-cv.pdf", "This PDF could not be read. Paste the text instead."],
    ["cv-2026.docx.pdf", "cv-2026.docx.pdf is not a PDF. Save it as a PDF, or paste the text."],
  ];
  for (const [name, words] of cases) {
    await input.setInputFiles(file(name));
    // Kept text counts as edited: say "Replace" to get to the reading (refusals come before the question).
    await page.locator("#cv-replace, #cv-file-error:not([hidden])").first().waitFor();
    if (await page.locator("#cv-replace").count()) await page.getByRole("button", { name: "Replace the text" }).click();
    await page.locator("#cv-file-error:not([hidden])").waitFor();
    check((await err.textContent()) === words && (await box.inputValue()) === kept, `${name}: "${words}", box unchanged`);
  }
  const big = Buffer.alloc(10 * 1024 * 1024 + 1);
  big.write("%PDF-1.7\n");
  await input.setInputFiles({ name: "portfolio-and-cv.pdf", mimeType: "application/pdf", buffer: big });
  await page.locator("#cv-file-error:not([hidden])").waitFor();
  check((await err.textContent()) === "portfolio-and-cv.pdf is 10.0 MB, over the limit of 10 MB. Paste the text instead.", `over 10 MB: "${await err.textContent()}"`);

  // Over 15,000 characters: the whole text, the box's error at once.
  await box.fill("");
  await input.setInputFiles(file("backend-payments-long.pdf"));
  await page.locator("#cv-error:not([hidden])").waitFor();
  const long = await box.inputValue();
  check(long.length > 15_000 && (await page.locator("#cv").getAttribute("aria-invalid")) === "true", `over 15,000: ${long.length} chars in the box, whole, and the box's error: "${await page.locator("#cv-error").textContent()}"`);

  // Nothing carried the file: no request with a body at all (a match is never sent here).
  check(!requests.some((r) => r.method !== "GET" || r.post > 0), `no request with a body (${requests.length} requests in all)`);
  check(!requests.some((r) => !r.url.startsWith(BASE)), "no request to another origin");
  check(errors.length === 0, `no console error${errors.length ? `: ${errors.join(" | ")}` : ""}`);
  await ctx.close();

  // The reader failing to load: offline before the first pick, then online again.
  const off = await browser.newContext();
  const p2 = await off.newPage();
  await p2.goto(`${BASE}/match`, { waitUntil: "networkidle" });
  await off.setOffline(true);
  await p2.locator("#cv-file").setInputFiles(file("backend-payments.pdf"));
  await p2.locator("#cv-file-error:not([hidden])").waitFor();
  check((await p2.locator("#cv-file-error").textContent()) === "The PDF reader did not load. Check your connection and choose the file again, or paste the text.", "offline: the reader did not load");
  await off.setOffline(false);
  await p2.locator("#cv-file").setInputFiles(file("backend-payments.pdf"));
  const again = await p2.locator("#cv-source").waitFor({ timeout: 5_000 }).then(
    () => true,
    () => false,
  );
  check(again, "online again: choosing the file again reads it");
  await off.close();

  if (SHOTS) await screenshots(browser, SHOTS);
  await browser.close();
  console.log(failed ? `${failed} check(s) failed` : "all checks passed");
  process.exit(failed ? 1 : 0);
}

/** idle, reading, filled, no text and too large; 360 and 1280 px; light and dark. */
async function screenshots(browser: Browser, out: string) {
  for (const width of [360, 1280]) {
    for (const scheme of ["light", "dark"] as const) {
      const ctx = await browser.newContext({ viewport: { width, height: 900 }, colorScheme: scheme, deviceScaleFactor: 1 });
      const page = await ctx.newPage();
      // Hold PDF.js on its way, so the reading panel stays long enough to be seen.
      let release: () => void = () => undefined;
      const held = new Promise<void>((r) => (release = r));
      await page.route(/\/_next\/static\/chunks\/.*\.js$/, async (route) => {
        const res = await route.fetch();
        const body = await res.text();
        if (body.includes(PDFJS_MARK)) await held;
        await route.fulfill({ response: res, body });
      });
      await page.goto(`${BASE}/match`, { waitUntil: "networkidle" });
      const form = page.locator("form");
      const shot = async (name: string) => {
        await page.mouse.move(0, 0);
        const b = (await form.boundingBox())!;
        const top = Math.max(0, b.y - 190);
        const over = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
        const small = await page.evaluate(() =>
          [...document.querySelectorAll("form button:not([hidden]), form .cv-file button")].filter((b) => {
            const r = b.getBoundingClientRect();
            return r.height > 0 && r.height < 44;
          }).length,
        );
        check(over <= 0 && small === 0, `${name} at ${width} px, ${scheme}: no horizontal scroll, no button under 44 px tall`);
        await page.screenshot({ path: path.join(out, `${name}-${width}-${scheme}.png`), clip: { x: 0, y: top, width, height: Math.min(980, b.y + 760 - top) }, fullPage: true });
      };
      await shot("idle");
      await page.locator("#cv-file").setInputFiles(file("backend-payments.pdf"));
      await page.locator("#cv-reading").waitFor();
      await shot("reading");
      release();
      await page.locator("#cv-source").waitFor();
      await shot("filled");
      await page.locator("#cv").fill("");
      await page.locator("#cv-file").setInputFiles(file("scanned-cv.pdf"));
      await page.locator("#cv-file-error:not([hidden])").waitFor();
      await shot("no-text");
      const big = Buffer.alloc(14_890_000);
      big.write("%PDF-1.7\n");
      await page.locator("#cv-file").setInputFiles({ name: "portfolio-and-cv.pdf", mimeType: "application/pdf", buffer: big });
      await page.locator("#cv-file-error", { hasText: "MB" }).waitFor();
      await shot("too-large");
      await ctx.close();
    }
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
