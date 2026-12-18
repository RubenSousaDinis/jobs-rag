// Measured checks and screenshots for the Design 14 mocks (the home page's first screen).
//
// Playwright is not a dependency of this repo. With a global install:
//   NODE_PATH="$(npm root -g)" node design/14-home-why/screenshot.cjs            checks only, writes measurements.txt
//   NODE_PATH="$(npm root -g)" node design/14-home-why/screenshot.cjs --shots    + the committed set (recommended direction, 4 PNGs)
//   NODE_PATH="$(npm root -g)" node design/14-home-why/screenshot.cjs --all      + every direction × state × width × theme into screenshots/all/ (git-ignored)
//
// What it measures, per direction, state, width (360×740, 1280×800) and theme:
//   - "fold": whether the search box, the CV-match way in, the edge line and the example reason end
//     above the bottom of the viewport with no scrolling;
//   - horizontal overflow; tap targets under 44 px (links and buttons, mock bar excluded);
//   - the contrast of every visible text node against its effective background (WCAG 2.x ratio),
//     reporting the lowest and anything under 4.5:1.
// CommonJS so NODE_PATH can find Playwright.
/* eslint-disable @typescript-eslint/no-require-imports */
const { chromium } = require('playwright');
const fs = require('node:fs');
const path = require('node:path');
const { pathToFileURL } = require('node:url');

const DIR = __dirname;
const DIRECTIONS = ['direction-a', 'direction-b', 'direction-c'];
const RECOMMENDED = 'direction-a';
const STATES = ['today', 'fallback', 'paused', 'nocorpus'];
const SIZES = [{ w: 360, h: 740 }, { w: 1280, h: 800 }];
const THEMES = ['light', 'dark'];
const args = new Set(process.argv.slice(2));

function measure() {
  const lum = (c) => {
    const m = c.match(/[\d.]+/g).map(Number);
    const [r, g, b] = m.slice(0, 3).map((v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; });
    return { L: 0.2126 * r + 0.7152 * g + 0.0722 * b, a: m.length > 3 ? m[3] : 1 };
  };
  const bgOf = (el) => {
    for (let e = el; e; e = e.parentElement) {
      const s = getComputedStyle(e);
      if (s.backgroundColor && lum(s.backgroundColor).a > 0.5) return s.backgroundColor;
    }
    return getComputedStyle(document.body).backgroundColor;
  };
  const vis = (el) => { const r = el.getBoundingClientRect(); const s = getComputedStyle(el); return r.width > 0 && r.height > 0 && s.visibility !== 'hidden' && !el.closest('.mockbar, .mocknote, [hidden]'); };
  const out = { fold: {}, low: [], minRatio: 99, smallTaps: [], overflow: document.documentElement.scrollWidth > innerWidth };
  for (const [k, sel] of Object.entries({ search: '[data-fold~="search"]', cv: '[data-fold~="cv"]', edge: '[data-fold~="edge"]', example: '[data-fold~="example"]', ashby: '[data-fold~="ashby"]' })) {
    const els = [...document.querySelectorAll(sel)].filter(vis);
    out.fold[k] = els.length ? Math.round(Math.max(...els.map((e) => e.getBoundingClientRect().bottom + scrollY))) : null;
  }
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  for (let n; (n = walker.nextNode());) {
    if (!n.textContent.trim()) continue;
    const el = n.parentElement;
    if (!vis(el)) continue;
    const fg = getComputedStyle(el).color;
    const a = lum(fg).L, b = lum(bgOf(el)).L;
    const ratio = (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
    if (ratio < out.minRatio) out.minRatio = ratio;
    if (ratio < 4.5) out.low.push(`${n.textContent.trim().slice(0, 30)} ${ratio.toFixed(2)}`);
  }
  for (const el of document.querySelectorAll('a, button, summary, .search-field')) {
    if (!vis(el) || el.closest('.cited cite, .claims')) continue; // inline links in a sentence: WCAG 2.5.8 exception
    const r = el.getBoundingClientRect();
    if (r.height < 43.5) out.smallTaps.push(`${(el.textContent || el.tagName).trim().slice(0, 24)} ${Math.round(r.height)}`);
  }
  out.minRatio = Number(out.minRatio.toFixed(2));
  return out;
}

(async () => {
  const browser = await chromium.launch();
  const lines = [`Design 14 measurements, ${new Date().toISOString()}`, 'fold = bottom edge in px of each required element (viewport height: 740 at 360 px, 800 at 1280 px); null = not shown in that state', ''];
  fs.mkdirSync(path.join(DIR, 'screenshots', 'all'), { recursive: true });
  for (const d of DIRECTIONS) {
    const file = path.join(DIR, `${d}.html`);
    if (!fs.existsSync(file)) continue;
    lines.push(`## ${d} (${fs.statSync(file).size} bytes, plus fonts.css)`);
    for (const size of SIZES) for (const theme of THEMES) for (const state of STATES) {
      const page = await browser.newPage({ viewport: { width: size.w, height: size.h }, deviceScaleFactor: 1 });
      await page.goto(`${pathToFileURL(file).href}#state=${state}&theme=${theme}&shot`);
      await page.evaluate(() => document.fonts.ready);
      const m = await page.evaluate(measure);
      const above = Object.entries(m.fold).filter(([, v]) => v !== null).every(([, v]) => v <= size.h);
      lines.push(`${size.w} ${theme.padEnd(5)} ${state.padEnd(8)} fold ${JSON.stringify(m.fold)} all-above=${above} · overflow=${m.overflow} · min contrast ${m.minRatio}${m.low.length ? ` LOW: ${m.low.join('; ')}` : ''}${m.smallTaps.length ? ` · taps<44: ${m.smallTaps.join('; ')}` : ''}`);
      const name = `${d}-${state}-${size.w}-${theme}.png`;
      if (args.has('--all')) await page.screenshot({ path: path.join(DIR, 'screenshots', 'all', name) });
      if (args.has('--shots') && d === RECOMMENDED && state === 'today') await page.screenshot({ path: path.join(DIR, 'screenshots', `${d}-${size.w}-${theme}.png`) });
      if (args.has('--self')) for (const s of (process.env.SELF || '').split(',')) if (s === `${d}-${state}-${size.w}-${theme}`) await page.screenshot({ path: path.join(process.env.SELF_DIR, `${s}.png`) });
      await page.close();
    }
    lines.push('');
  }
  await browser.close();
  fs.writeFileSync(path.join(DIR, 'measurements.txt'), lines.join('\n') + '\n');
  console.log(lines.join('\n'));
})();
