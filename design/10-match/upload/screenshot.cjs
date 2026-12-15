// Screenshots and measured checks for the amendment 91 mock (a PDF read in the browser).
// Run with a Playwright that has Chromium (not a dependency of this repo):
//   NODE_PATH="$(npm root -g)" node design/10-match/upload/screenshot.cjs [--all] [--checks-only]
//
// Always writes measurements.txt beside this file: text contrast in every view and theme, tap
// targets at 320 and 360 px, horizontal overflow at 320, 360, 640 and 1280 px, the reading panel's
// height against the box's, where the picker's button sits on a phone, the focus order, requests
// made, console errors, the file size.
// PNGs, <view>-<width>-<theme>.png at deviceScaleFactor 1:
//   (no flag)      the committed set (COMMITTED) into screenshots/
//   --all          also every view at 360 and 1280 px in both themes into screenshots/all/ (git-ignored)
//   --checks-only  no PNGs
/* eslint-disable @typescript-eslint/no-require-imports */
const { chromium } = require('playwright');
const fs = require('node:fs');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { execFileSync } = require('node:child_process');

let magick = false;
try { execFileSync('magick', ['-version'], { stdio: 'ignore' }); magick = true; } catch { /* optional */ }

const HERE = __dirname;
const URL0 = pathToFileURL(path.join(HERE, 'index.html')).href;
const SHOTS = path.join(HERE, 'screenshots');
const ALL = process.argv.includes('--all');
const CHECKS_ONLY = process.argv.includes('--checks-only');
const THEMES = ['light', 'dark'];
const COMMITTED = [
  ['idle', 360, 'light'], ['reading', 360, 'dark'], ['filled', 360, 'light'], ['filled-two-column', 1280, 'light'],
  ['no-text', 360, 'dark'], ['not-pdf', 1280, 'dark'], ['over-limit', 360, 'light'], ['replace', 1280, 'light'],
];

const out = [];
const log = (s) => { out.push(s); console.log(s); };

// Contrast of every visible text node's element against the first opaque background behind it.
const CONTRAST = () => {
  const parse = (c) => { const m = c.match(/[\d.]+/g); return m ? m.map(Number) : null; };
  const lum = ([r, g, b]) => { const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }; return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b); };
  const bgOf = (el) => { for (let e = el; e; e = e.parentElement) { const c = parse(getComputedStyle(e).backgroundColor); if (c && (c.length < 4 || c[3] > 0.5)) return c; } return [255, 255, 255]; };
  const rows = [];
  const walker = document.createTreeWalker(document.querySelector('main'), NodeFilter.SHOW_TEXT);
  const seen = new Set();
  for (let t = walker.nextNode(); t; t = walker.nextNode()) {
    const el = t.parentElement;
    if (!t.textContent.trim() || seen.has(el)) continue;
    seen.add(el);
    const r = el.getBoundingClientRect();
    if (!r.width || el.closest('[hidden]') || el.closest('.vh')) continue;
    const fg = parse(getComputedStyle(el).color), bg = bgOf(el);
    const [a, b] = [lum(fg), lum(bg)].sort((x, y) => y - x);
    rows.push({ sel: el.tagName.toLowerCase() + (el.className ? '.' + String(el.className).split(' ')[0] : '') + (el.id ? '#' + el.id : ''), ratio: (a + 0.05) / (b + 0.05) });
  }
  // The textarea's own text and placeholder.
  const cv = document.getElementById('cv');
  if (cv && !cv.hidden) { const fg = parse(getComputedStyle(cv).color), bg = bgOf(cv); const [a, b] = [lum(fg), lum(bg)].sort((x, y) => y - x); rows.push({ sel: 'textarea#cv', ratio: (a + 0.05) / (b + 0.05) }); }
  return rows;
};

(async () => {
  const browser = await chromium.launch();
  const requests = [];
  const errors = [];
  const VIEWS = await (async () => {
    const p = await browser.newPage();
    await p.goto(URL0);
    const v = await p.$$eval('#mock-view option', (o) => o.map((x) => x.value));
    await p.close();
    return v;
  })();
  log(`amendment 91 mock: ${VIEWS.length} views; file ${(fs.statSync(path.join(HERE, 'index.html')).size / 1024).toFixed(0)} KB (fonts embedded)`);

  const page = async (w, theme) => {
    const ctx = await browser.newContext({ viewport: { width: w, height: w < 700 ? 760 : 900 }, deviceScaleFactor: 1, colorScheme: theme });
    const p = await ctx.newPage();
    p.on('request', (r) => { if (!r.url().startsWith('file:') && !r.url().startsWith('data:')) requests.push(r.url()); });
    p.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
    p.on('pageerror', (e) => errors.push(String(e)));
    await p.goto(URL0);
    await p.evaluate(() => document.fonts.ready);
    return { ctx, p };
  };
  const go = async (p, v) => { await p.evaluate((id) => { location.hash = id; }, v); await p.waitForTimeout(30); };

  // Contrast.
  log('\n## Text contrast (lowest per theme, all views; minimum 4.5)');
  for (const theme of THEMES) {
    const { ctx, p } = await page(360, theme);
    let low = { ratio: 99 }; const fails = [];
    for (const v of VIEWS) {
      await go(p, v);
      for (const r of await p.evaluate(CONTRAST)) { if (r.ratio < low.ratio) low = { ...r, v }; if (r.ratio < 4.5) fails.push(`${v} ${r.sel} ${r.ratio.toFixed(2)}`); }
    }
    log(`${theme}: lowest ${low.ratio.toFixed(2)}:1 (${low.sel}, ${low.v}); under 4.5: ${fails.length ? fails.join('; ') : 'none'}`);
    await ctx.close();
  }

  // Targets and overflow.
  log('\n## Tap targets under 44 px in <main> (320 and 360 px), and horizontal overflow');
  for (const w of [320, 360, 640, 1280]) {
    const { ctx, p } = await page(w, 'light');
    const small = new Set(); const over = [];
    for (const v of VIEWS) {
      await go(p, v);
      if (w <= 360) for (const s of await p.$$eval('main button, main a, main textarea', (els) => els.filter((e) => { const r = e.getBoundingClientRect(); return r.width && !e.closest('[hidden]') && r.height < 44 && !e.closest('p.cv-hint'); }).map((e) => `${e.textContent.trim().slice(0, 30)} ${Math.round(e.getBoundingClientRect().height)}px`))) small.add(s);
      const sw = await p.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
      if (sw > 0) over.push(`${v} +${sw}px`);
    }
    log(`${w} px: overflow ${over.length ? over.join(', ') : 'none'}${w <= 360 ? `; small targets ${small.size ? [...small].join(', ') : 'none'}` : ''}`);
    await ctx.close();
  }

  // Geometry: nothing moves while reading; where the picker sits on a phone.
  log('\n## Geometry');
  for (const w of [360, 1280]) {
    const { ctx, p } = await page(w, 'light');
    await go(p, 'idle');
    const idle = await p.evaluate(() => ({ box: document.getElementById('cv').getBoundingClientRect().height, btn: document.getElementById('cv-file-btn').getBoundingClientRect(), go: document.querySelector('.go .btn').getBoundingClientRect().top }));
    await go(p, 'reading');
    const rd = await p.evaluate(() => ({ box: document.getElementById('cv-reading').getBoundingClientRect().height, btn: document.getElementById('cv-file-btn').getBoundingClientRect().top, go: document.querySelector('.go .btn').getBoundingClientRect().top }));
    log(`${w} px: box ${idle.box}px, reading panel ${rd.box}px; picker button top ${Math.round(idle.btn.top)}px idle / ${Math.round(rd.btn)}px reading (bottom ${Math.round(idle.btn.bottom)}px); Match button top ${Math.round(idle.go)} / ${Math.round(rd.go)}`);
    await ctx.close();
  }

  // Keyboard.
  log('\n## Keyboard');
  {
    const { ctx, p } = await page(360, 'light');
    const order = async () => {
      const seq = [];
      await p.focus('#cv');
      for (let i = 0; i < 4; i++) { await p.keyboard.press('Tab'); seq.push(await p.evaluate(() => { const a = document.activeElement; return a.id || a.textContent.trim().slice(0, 24); })); }
      return seq.join(' → ');
    };
    await go(p, 'idle'); log(`idle, from the box: ${await order()}`);
    await go(p, 'filled'); log(`filled, from the box: ${await order()}`);
    await go(p, 'replace');
    log(`replace: focus on #${await p.evaluate(() => document.activeElement.id)}; name "${await p.evaluate(() => document.getElementById('cv-replace-h').textContent)}"`);
    await p.keyboard.press('Tab');
    log(`replace, Tab: "${await p.evaluate(() => document.activeElement.textContent.trim())}"`);
    await p.keyboard.press('Escape');
    await p.waitForTimeout(60);
    log(`replace, Escape: focus on #${await p.evaluate(() => document.activeElement.id)}, live "${await p.evaluate(() => document.getElementById('live').textContent)}"`);
    const name = await p.evaluate(() => { const b = document.getElementById('cv-file-btn'); return `${b.textContent.trim()} | described by: ${b.getAttribute('aria-describedby').split(' ').map((i) => document.getElementById(i)?.textContent.trim()).join(' / ')}`; });
    log(`picker button: ${name}`);
    const file = await p.evaluate(() => { const f = document.getElementById('cv-file'); return `input accept="${f.accept}" tabindex=${f.tabIndex} hidden=${f.hidden}`; });
    log(`file input: ${file}`);
    await go(p, 'over-limit');
    log(`over-limit: box aria-invalid=${await p.getAttribute('#cv', 'aria-invalid')}, describedby "${await p.getAttribute('#cv', 'aria-describedby')}"`);
    await ctx.close();
  }

  // Screenshots.
  if (!CHECKS_ONLY) {
    fs.mkdirSync(SHOTS, { recursive: true });
    const jobs = COMMITTED.map(([v, w, t]) => [v, w, t, SHOTS]);
    if (ALL) { fs.mkdirSync(path.join(SHOTS, 'all'), { recursive: true }); for (const v of VIEWS) for (const w of [360, 1280]) for (const t of THEMES) jobs.push([v, w, t, path.join(SHOTS, 'all')]); }
    for (const [v, w, t, dir] of jobs) {
      const { ctx, p } = await page(w, t);
      await go(p, v);
      await p.evaluate(() => { document.querySelector('.mockbar').style.display = 'none'; document.body.style.paddingBottom = '0'; document.activeElement?.blur(); });
      const f = path.join(dir, `${v}-${w}-${t}.png`);
      await p.screenshot({ path: f, fullPage: true });
      if (magick) execFileSync('magick', [f, '-colors', '64', '-strip', `PNG8:${f}`]);
      await ctx.close();
    }
    const committed = fs.readdirSync(SHOTS).filter((f) => f.endsWith('.png'));
    const total = committed.reduce((s, f) => s + fs.statSync(path.join(SHOTS, f)).size, 0);
    log(`\n## Committed screenshots: ${committed.length}, ${(total / 1024).toFixed(0)} KB in all`);
  }

  log(`\n## Requests to the network: ${requests.length ? requests.join(', ') : 'none'}`);
  log(`## Console errors: ${errors.length ? errors.join(' | ') : 'none'}`);
  fs.writeFileSync(path.join(HERE, 'measurements.txt'), `# Measured by screenshot.cjs, Chromium ${browser.version()}\n\n${out.join('\n')}\n`);
  await browser.close();
})();
