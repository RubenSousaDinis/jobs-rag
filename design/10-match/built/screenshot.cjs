// Screenshots and measured checks of the BUILT search page with parsed filters (PR 9c), against a
// running `next start`, compared with the Design 10 mock's numbers (../measurements.txt).
//
// The server must run on the synthetic fixture corpus (never the shared `jobsrag` database), with
// the test-states flag on, so the readings can be reached without a model client:
//   SEARCH_UI_TEST_STATES=1 DATABASE_URL=…/<a test database> IP_HASH_SECRET=<random> next start -p 3129
// Then, with Playwright installed globally:
//   NODE_PATH="$(npm root -g)" node design/10-match/built/screenshot.cjs [--base http://localhost:3129] [--checks-only]
//
// Search by meaning needs a query vector. PR 9c's run gave the fixture chunks stand-in vectors and
// cached one for the sentence below, so the page is hybrid without any embedding call; ranks by
// meaning mean nothing (as PR 7's screenshots).
//
// Writes measurements.txt beside this file and <view>-<width>-<theme>.png into screenshots/.
//
// CommonJS on purpose: NODE_PATH lets require() find Playwright outside the repo.
/* eslint-disable @typescript-eslint/no-require-imports */
const { chromium } = require('playwright');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const { execFileSync } = require('node:child_process');

let magick = false;
try { execFileSync('magick', ['-version'], { stdio: 'ignore' }); magick = true; } catch { /* optional */ }

const HERE = __dirname;
const SHOTS = path.join(HERE, 'screenshots');
const argv = process.argv.slice(2);
const BASE = argv.includes('--base') ? argv[argv.indexOf('--base') + 1] : 'http://localhost:3129';
const CHECKS_ONLY = argv.includes('--checks-only');
const WIDTHS = [360, 1280];
const REFLOW_WIDTHS = [320, 640];
const THEMES = ['light', 'dark'];
const MIN_TEXT = 4.5;
const MIN_TAP = 44;
// The mock's numbers (../measurements.txt): first job title y at 360 / 1280 px, light.
const MOCK = {
  parsed: [418, 340], 'parsed-explain': [2411, 1089], 'parsed-cached': [2414, 1114], 'parsed-edited': [418, 340], 'parsed-stress': [531, 435],
  'parse-failed': [508, 412], 'parse-paused': [483, 387], 'parse-budget': [483, 387], 'parse-both': [635, 501],
};

const Q = 'backend engineer, Python, remote in the EU, over €100k, with visa sponsorship';
const S = `/search?q=${encodeURIComponent(Q)}`;
const VIEWS = {
  parsed: { path: `${S}&state=parse-model` },
  'parsed-explain': { path: `${S}&state=parse-model`, act: 'explain' },
  'parsed-cached': { path: `${S}&state=parse-cache`, act: 'explain' },
  'parsed-edited': { path: `${S}&state=parse-model`, act: 'edit' },
  'parsed-stress': { path: `${S}&state=parse-stress` },
  // Not a mock view: the stress strings in the open panel (rows and JSON), for the markup check.
  'parsed-stress-explain': { path: `${S}&state=parse-stress`, act: 'explain' },
  'parse-loading': { path: `${S}&state=parse-model`, act: 'loading' },
  // `top`: the picture stops after the first card. Below it is PR 7's list, unchanged by this PR.
  'parse-failed': { path: `${S}&state=parse-timeout`, top: true },
  'parse-paused': { path: `${S}&state=parse-paused-ip`, top: true },
  'parse-budget': { path: `${S}&state=parse-budget-day`, top: true },
  'parse-both': { path: `${S}&state=parse-paused-ip,paused-ip`, top: true },
};

// What is kept in git (CTO review of PR 9c: under 2.5 MB): light for every mock view, dark only for
// the open panel, whose colours differ the most. Every view and theme is still measured.
const KEEP = (view, theme) => view !== 'parsed-stress-explain' && (theme === 'light' || view === 'parsed-explain');

let ipSeq = 1;
const nextIp = () => `198.51.100.${(ipSeq++ % 250) + 1}`;

/** Runs in the page: contrast of every text run, tap targets, overflow, the first title, markup made from the model's strings. */
function measure(minTap) {
  const root = document.body;
  const parse = (s) => { const m = s.match(/rgba?\(([^)]+)\)/); if (!m) return null; const p = m[1].split(/[\s,/]+/).filter(Boolean).map(Number); return { r: p[0], g: p[1], b: p[2], a: p.length > 3 ? p[3] : 1 }; };
  const over = (t, u) => ({ r: t.r * t.a + u.r * (1 - t.a), g: t.g * t.a + u.g * (1 - t.a), b: t.b * t.a + u.b * (1 - t.a), a: 1 });
  const bgOf = (el) => { const layers = []; for (let e = el; e; e = e.parentElement) { const c = parse(getComputedStyle(e).backgroundColor); if (c && c.a > 0) { layers.push(c); if (c.a === 1) break; } } let base = { r: 255, g: 255, b: 255, a: 1 }; for (const c of layers.reverse()) base = over(c, base); return base; };
  const lin = (v) => { v /= 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; };
  const lum = (c) => 0.2126 * lin(c.r) + 0.7152 * lin(c.g) + 0.0722 * lin(c.b);
  const ratio = (a, b) => { const x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
  const shown = (el) => { if (!el.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true })) return false; const r = el.getBoundingClientRect(); return r.width > 1 && r.height > 1; };
  let lowest = Infinity, lowestSample = '';
  let smallestText = Infinity;
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  for (let n = walker.nextNode(); n; n = walker.nextNode()) {
    if (!n.nodeValue.trim()) continue;
    const el = n.parentElement;
    if (!shown(el) || el.closest('style,script,textarea,next-route-announcer')) continue;
    const bg = bgOf(el); const f = parse(getComputedStyle(el).color); if (!f) continue;
    const r = ratio(over(f, bg), bg);
    if (r < lowest) { lowest = r; lowestSample = n.nodeValue.trim().slice(0, 30); }
    smallestText = Math.min(smallestText, parseFloat(getComputedStyle(el).fontSize));
  }
  const small = [];
  let minTapSeen = Infinity;
  for (const el of root.querySelectorAll('a[href],button,select,textarea,input:not([type=hidden]),[tabindex="0"]')) {
    if (!shown(el) || el.matches('li.card,.skip') || el.disabled) continue;
    const box = (el.closest('label.search-field') || el).getBoundingClientRect();
    minTapSeen = Math.min(minTapSeen, box.width, box.height);
    if (box.width < minTap - 0.5 || box.height < minTap - 0.5) small.push(`${el.tagName.toLowerCase()} "${(el.textContent || el.getAttribute('aria-label') || '').trim().slice(0, 24)}" ${Math.round(box.width)}x${Math.round(box.height)}`);
  }
  const title = document.querySelector('li.card h2.title');
  const hostile = document.querySelectorAll('script:not([src]):not([id]):not([type])').length;
  const madeFromModel = document.querySelectorAll('img, [onerror]').length + [...document.querySelectorAll('b')].filter((b) => b.textContent === 'bold').length
    + [...document.querySelectorAll('script')].filter((s) => s.textContent.includes('alert(1)') && !s.textContent.includes('self.__next')).length;
  void hostile;
  return {
    lowest, lowestSample, smallestText, small, minTapSeen, madeFromModel,
    scrollWidth: document.documentElement.scrollWidth, innerWidth: window.innerWidth,
    titleY: title ? Math.round(title.getBoundingClientRect().top + window.scrollY) : null,
    height: document.documentElement.scrollHeight,
    chips: [...document.querySelectorAll('.chips .chip:not(.chip-add)')].map((c) => `${c.getAttribute('data-by') || '-'}:${c.getAttribute('aria-pressed')}`).join(' '),
    busy: document.querySelector('main')?.getAttribute('aria-busy') ?? null,
    stages: document.querySelector('p.stages')?.textContent ?? null,
  };
}

function compress(buffer) {
  if (!magick) return buffer;
  const tmp = path.join(os.tmpdir(), `built10-${process.pid}-${Date.now()}`);
  try {
    fs.writeFileSync(`${tmp}-in.png`, buffer);
    execFileSync('magick', [`${tmp}-in.png`, '-dither', 'None', '-colors', '255', '-define', 'png:compression-level=9', '-strip', `png8:${tmp}-out.png`], { stdio: 'ignore', timeout: 60000 });
    return fs.readFileSync(`${tmp}-out.png`);
  } catch { return buffer; } finally { fs.rmSync(`${tmp}-in.png`, { force: true }); fs.rmSync(`${tmp}-out.png`, { force: true }); }
}

(async () => {
  if (!CHECKS_ONLY) fs.mkdirSync(SHOTS, { recursive: true });
  const browser = await chromium.launch();
  const host = new URL(BASE).host;
  const problems = [];
  const rows = [];
  const lowest = {};
  let shots = 0, bytes = 0;
  const newContext = (opts) => browser.newContext({ deviceScaleFactor: 1, ...opts, extraHTTPHeaders: { 'x-real-ip': nextIp() } });
  const watch = (page) => {
    page.on('request', (r) => { const u = new URL(r.url()); if (u.host !== host && !['data:', 'about:', 'blob:'].includes(u.protocol)) problems.push(`REMOTE: ${r.url().slice(0, 100)}`); });
    page.on('pageerror', (e) => problems.push(`ERROR: ${String(e.message).slice(0, 120)}`));
    page.on('console', (m) => { if (m.type() === 'error') problems.push(`CONSOLE: ${m.text().slice(0, 120)}`); });
  };
  const open = async (page, view) => {
    const v = VIEWS[view];
    await page.goto(BASE + v.path, { waitUntil: 'networkidle' });
    await page.evaluate(() => document.fonts.ready);
    if (v.act === 'explain') {
      await page.locator('.hood-btn:visible').first().click();
    } else if (v.act === 'edit') {
      // #parsed-edited: one value changed in the editor (salary to €90k), one model chip switched off.
      await page.locator('.chip-add').click();
      await page.fill('.editor input[inputmode="numeric"]', '90');
      await page.locator('.editor button[type="submit"]').click();
      await page.waitForURL(/f=/);
      await page.waitForLoadState('networkidle');
      await page.locator('.editor .btn-line', { hasText: 'Done' }).click();
      await page.locator('.chip[aria-label="Function: Engineering, read from your sentence"]').click();
      await page.waitForFunction(() => !location.search.includes('fn:engineering'));
      await page.waitForLoadState('networkidle');
      await page.waitForFunction(() => document.querySelector('main')?.getAttribute('aria-busy') !== 'true');
    } else if (v.act === 'loading') {
      // A new sentence submitted from the box, its RSC response held: the reading words (3.7).
      await page.route('**/search?**', async (route) => { if (route.request().resourceType() !== 'document') await new Promise((r) => setTimeout(r, 4000)); await route.continue().catch(() => {}); });
      await page.fill('#q', 'data engineer');
      await page.keyboard.press('Enter');
      await page.locator('p.stages').waitFor({ timeout: 3000 });
    }
    await page.waitForTimeout(150);
  };
  const save = async (page, name, view, theme) => {
    if (CHECKS_ONLY || !KEEP(view, theme)) return;
    let shot = { fullPage: true, animations: 'disabled' };
    if (VIEWS[view].top) {
      const bottom = await page.evaluate(() => { const c = document.querySelector('li.card'); return c ? Math.ceil(c.getBoundingClientRect().bottom + window.scrollY) + 16 : null; });
      if (bottom) shot = { ...shot, clip: { x: 0, y: 0, width: page.viewportSize().width, height: bottom } };
    }
    const out = compress(await page.screenshot(shot));
    fs.writeFileSync(path.join(SHOTS, `${name}.png`), out);
    bytes += out.length; shots += 1;
  };

  for (const theme of THEMES) {
    for (const width of WIDTHS) {
      const context = await newContext({ viewport: { width, height: 800 }, colorScheme: theme });
      const page = await context.newPage();
      watch(page);
      for (const view of Object.keys(VIEWS)) {
        await open(page, view);
        const name = `${view}-${width}-${theme}`;
        const m = await page.evaluate(measure, MIN_TAP);
        if (m.scrollWidth > m.innerWidth) problems.push(`OVERFLOW ${name}: ${m.scrollWidth} > ${m.innerWidth}`);
        if (width === 360) for (const s of m.small) problems.push(`TAP ${name}: ${s}`);
        if (m.lowest < MIN_TEXT) problems.push(`CONTRAST ${name}: ${m.lowest.toFixed(2)} "${m.lowestSample}"`);
        if (m.madeFromModel) problems.push(`MARKUP ${name}: ${m.madeFromModel} elements made from the model's strings`);
        lowest[theme] = Math.min(lowest[theme] ?? Infinity, m.lowest);
        rows.push({ name, view, width, theme, ...m });
        await save(page, name, view, theme);
        await page.unrouteAll({ behavior: 'ignoreErrors' });
      }
      await context.close();
    }
  }

  const reflow = [];
  for (const width of REFLOW_WIDTHS) {
    const context = await newContext({ viewport: { width, height: 800 }, colorScheme: 'light' });
    const page = await context.newPage();
    watch(page);
    let over = 0;
    for (const view of Object.keys(VIEWS)) {
      if (view === 'parse-loading') continue; // a held request, not a page
      await open(page, view);
      const m = await page.evaluate(measure, MIN_TAP);
      if (m.scrollWidth > m.innerWidth) { over += 1; problems.push(`OVERFLOW ${view}-${width}`); }
      if (m.small.length) for (const s of m.small) problems.push(`TAP ${view}-${width}: ${s}`);
    }
    reflow.push(`${width} px  ${Object.keys(VIEWS).length - 1} views, ${over} with horizontal scrolling`);
    await context.close();
  }
  await browser.close();

  const pad = (s, n) => String(s).padEnd(n);
  const out = [];
  out.push('Design 10, part B, the BUILT search page with parsed filters (PR 9c): measured checks');
  out.push('Generated by built/screenshot.cjs against next start on the synthetic fixture corpus, readings from the test-states flag.');
  out.push('');
  out.push(`Problems (overflow, tap targets under 44 px, text contrast under 4.5:1, markup made from the model's strings, requests off the app's host, script errors): ${problems.length}`);
  for (const p of problems) out.push(`  ${p}`);
  out.push('');
  out.push('First job title y and page height, light (mock: ../measurements.txt; the mock adds 92 px of bottom padding for its bar)');
  out.push(`${pad('view', 16)}${pad('360 built', 11)}${pad('360 mock', 10)}${pad('1280 built', 12)}${pad('1280 mock', 11)}${pad('height 360', 12)}height 1280`);
  for (const view of Object.keys(VIEWS)) {
    const a = rows.find((r) => r.view === view && r.width === 360 && r.theme === 'light');
    const b = rows.find((r) => r.view === view && r.width === 1280 && r.theme === 'light');
    const mk = MOCK[view] || ['-', '-'];
    out.push(`${pad(view, 16)}${pad(a.titleY ?? '-', 11)}${pad(mk[0], 10)}${pad(b.titleY ?? '-', 12)}${pad(mk[1], 11)}${pad(a.height, 12)}${b.height}`);
  }
  out.push('');
  out.push('Chips (data-by:aria-pressed), light 360');
  for (const view of Object.keys(VIEWS)) { const a = rows.find((r) => r.view === view && r.width === 360 && r.theme === 'light'); out.push(`${pad(view, 16)}${a.chips || '(none)'}${a.stages ? `   stages: "${a.stages}", aria-busy ${a.busy}` : ''}`); }
  out.push('');
  out.push(`Lowest text contrast: light ${lowest.light.toFixed(2)}, dark ${lowest.dark.toFixed(2)} (mock 6.11 / 7.08)`);
  out.push(`Smallest text: ${Math.min(...rows.map((r) => r.smallestText))} px`);
  out.push(`Smallest tap target at 360 px: ${Math.round(Math.min(...rows.filter((r) => r.width === 360).map((r) => r.minTapSeen)))} px`);
  out.push(`Elements made from the model's strings (<script>, <img onerror>, <b> in parse-stress), all views: ${rows.reduce((n, r) => n + r.madeFromModel, 0)}`);
  out.push('Reflow:');
  for (const r of reflow) out.push(`  ${r}`);
  if (!CHECKS_ONLY) out.push(`\n${shots} screenshots, ${(bytes / 1e6).toFixed(1)} MB`);
  fs.writeFileSync(path.join(HERE, 'measurements.txt'), `${out.join('\n')}\n`);
  console.log(out.join('\n'));
})();
