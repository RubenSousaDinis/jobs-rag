// Screenshots and measured checks of the BUILT search pages (PR 7), against a running `next start`.
// Adapted from ../final/screenshot.cjs, so the numbers compare with the mock's like for like.
//
// The server must run on the synthetic fixture corpus (never the shared `jobsrag` database), with
// the test-states flag on, so the degraded views can be reached:
//   SEARCH_UI_TEST_STATES=1 DATABASE_URL=…/<a test database> IP_HASH_SECRET=<random> next start -p 3107
// Then, with Playwright installed globally:
//   NODE_PATH="$(npm root -g)" node design/07-search/built/screenshot.cjs [--base http://localhost:3107] [--checks-only]
//
// Each browser context sends its own `x-real-ip` (documentation addresses, 198.51.100.0/24), so the
// page's search limit (120 searches by meaning per address per hour) does not pause the run halfway.
//
// Writes measurements.txt beside this file, and the committed PNGs into screenshots/ as
// <view>-<width>-<theme>.png at deviceScaleFactor 1 (72 full-page shots; at 2 they were 19 MB),
// palette-compressed with `magick` when present.
//
// CommonJS on purpose: NODE_PATH lets require() find Playwright outside the repo.
/* eslint-disable @typescript-eslint/no-require-imports */
const { chromium } = require('playwright');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const { execFileSync } = require('node:child_process');
const zlib = require('node:zlib');

let magick = false;
try { execFileSync('magick', ['-version'], { stdio: 'ignore' }); magick = true; } catch { /* optional */ }

const HERE = __dirname;
const SHOTS = path.join(HERE, 'screenshots');
const argv = process.argv.slice(2);
const BASE = argv.includes('--base') ? argv[argv.indexOf('--base') + 1] : 'http://localhost:3107';
const CHECKS_ONLY = argv.includes('--checks-only');
// --only a,b: write only these views' PNGs (the checks still run on every view). A UI change commits
// only the views it changed, not all 72 again.
const ONLY = argv.includes('--only') ? new Set(argv[argv.indexOf('--only') + 1].split(',')) : null;
const WIDTHS = [360, 1280];
const WIDE = [1440, 1920];
const REFLOW_WIDTHS = [320, 640];
const WRAP_WIDTHS = [360, 390, 768];
const THEMES = ['light', 'dark'];
const MIN_TEXT = 4.5;
const MIN_NON_TEXT = 3;
const MIN_TAP = 44;
// The mock's numbers, from ../final/measurements.txt.
const MOCK = { title360: 304, title1280: 268, minTap: 44, longest: 140, textMin: { light: 6.11, dark: 7.08 }, nonTextMin: { light: 3.5, dark: 4.16 } };

const F4 = 'wp:remote;reg:EU;pay:100000;fn:engineering';
const R = `/search?q=backend+engineer%2C+Python&f=${F4}`;
const STRESS_Q = 'senior backend engineer who has run PostgreSQL in production, Python or Go, remote in the European Union, at one fintech';
const PARSED_Q = 'a backend job in Python, remote from Portugal, 100k+';
const VIEWS = {
  home: { path: '/' },
  'home-loading': { path: '/', act: 'home-loading' },
  results: { path: R },
  explain: { path: R, act: 'explain' },
  editor: { path: R, act: 'editor' },
  'results-meaning': { path: '/search?q=making+video+games+accessible+to+blind+players' },
  'results-copies': { path: '/search?q=delivery+driver%2C+cargo+bike' },
  'facts-only': { path: '/search?q=Berlin+hybrid&state=meaning-not_configured' },
  stress: { path: `/search?q=${encodeURIComponent(STRESS_Q)}&f=${F4};sen:senior;days:30` },
  loading: { path: R, act: 'loading' },
  empty: { path: `/search?q=backend+engineer%2C+Python&f=wp:remote;reg:EU;pay:400000;fn:engineering` },
  'no-match': { path: '/search?q=Erlang&f=wp:remote;reg:EU&state=meaning-not_configured' },
  'text-only': { path: `${R}&state=meaning-timeout` },
  retried: { path: '/search?q=senior+software+engineer&f=wp:hybrid;reg:EU;sen:senior&state=meaning-not_configured' },
  paused: { path: `${R}&state=paused-ip` },
  unavailable: { path: `${R}&state=unavailable` },
  invalid: { path: `/search?f=${F4}` },
  ignored: { path: '/search?q=backend&f=wp:moon;sen:wizard' },
  legacy: { path: `${R}&state=legacy` },
};
const WRAP_VIEWS = { results: R, parsed: `/search?q=${encodeURIComponent(PARSED_Q)}&f=${F4}`, stress: VIEWS.stress.path };
// What the PR shows: every view at 360 and 1280 in both themes; results also at 1440 and 1920.
const committed = (view, width) => (!ONLY || ONLY.has(view)) && (WIDTHS.includes(width) || (view === 'results' && WIDE.includes(width)));

let ipSeq = 1;
const nextIp = () => `198.51.100.${(ipSeq++ % 250) + 1}`;

/** Runs in the page. Same rules as the mock's script; selectors are the built page's. */
function measure(minTap) {
  const root = document.body;
  const parse = (s) => { const m = s.match(/rgba?\(([^)]+)\)/); if (!m) return null; const p = m[1].split(/[\s,/]+/).filter(Boolean).map(Number); return { r: p[0], g: p[1], b: p[2], a: p.length > 3 ? p[3] : 1 }; };
  const over = (t, u) => ({ r: t.r * t.a + u.r * (1 - t.a), g: t.g * t.a + u.g * (1 - t.a), b: t.b * t.a + u.b * (1 - t.a), a: 1 });
  const bgOf = (el) => { const layers = []; for (let e = el; e; e = e.parentElement) { const c = parse(getComputedStyle(e).backgroundColor); if (c && c.a > 0) { layers.push(c); if (c.a === 1) break; } } let base = { r: 255, g: 255, b: 255, a: 1 }; for (const c of layers.reverse()) base = over(c, base); return base; };
  const lin = (v) => { v /= 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; };
  const lum = (c) => 0.2126 * lin(c.r) + 0.7152 * lin(c.g) + 0.0722 * lin(c.b);
  const ratio = (a, b) => { const x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
  const hex = (c) => '#' + [c.r, c.g, c.b].map((v) => Math.round(v).toString(16).padStart(2, '0')).join('').toUpperCase();
  const shown = (el) => { if (!el.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true })) return false; const r = el.getBoundingClientRect(); return r.width > 1 && r.height > 1; };
  const texts = [];
  const add = (el, colour, sample, kind) => { const bg = bgOf(el); const f = parse(colour); if (!f) return; const fg = over(f, bg); texts.push({ fg: hex(fg), bg: hex(bg), ratio: ratio(fg, bg), px: parseFloat(getComputedStyle(el).fontSize), sample: sample.trim().replace(/\s+/g, ' ').slice(0, 40), kind }); };
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  for (let n = walker.nextNode(); n; n = walker.nextNode()) {
    if (!n.nodeValue.trim()) continue;
    const el = n.parentElement;
    if (!shown(el) || el.closest('style,script,textarea,svg [aria-hidden=true],next-route-announcer')) continue;
    add(el, getComputedStyle(el).color, n.nodeValue, 'text');
  }
  for (const el of root.querySelectorAll('input:not([type=hidden]),textarea,select')) {
    if (!shown(el)) continue;
    if (el.value) add(el, getComputedStyle(el).color, el.value, 'field value');
    else if (el.placeholder) add(el, getComputedStyle(el, '::placeholder').color, el.placeholder, 'placeholder');
  }
  // Tap targets. A result card (li.card, tabindex 0) is a row, not a control: skipped, as in the mock.
  const small = [];
  let minTapSeen = Infinity;
  for (const el of root.querySelectorAll('a[href],button,select,textarea,input:not([type=hidden]),[tabindex="0"]')) {
    if (!shown(el) || el.matches('li.card,.skip') || el.disabled) continue;
    const box = (el.closest('label.search-field') || el).getBoundingClientRect();
    minTapSeen = Math.min(minTapSeen, box.width, box.height);
    if (box.width < minTap - 0.5 || box.height < minTap - 0.5) small.push(`${el.tagName.toLowerCase()}.${String(el.className).split(' ')[0] || '-'} "${(el.textContent || el.value || el.getAttribute('aria-label') || '').trim().slice(0, 24)}" ${Math.round(box.width)}x${Math.round(box.height)}`);
  }
  const rs = getComputedStyle(document.documentElement);
  const token = (n) => rs.getPropertyValue(n).trim();
  const probe = document.createElement('span'); probe.style.display = 'none'; document.body.appendChild(probe);
  const resolve = (v) => { probe.style.color = ''; probe.style.color = v; const c = parse(getComputedStyle(probe).color); return c ? hex(over(c, { r: 255, g: 255, b: 255, a: 1 })) : null; };
  const rgb = (h) => ({ r: parseInt(h.slice(1, 3), 16), g: parseInt(h.slice(3, 5), 16), b: parseInt(h.slice(5, 7), 16) });
  const tokenPairs = (pairs) => pairs.map(([a, b]) => ({ a, b, av: resolve(token(a)), bv: resolve(token(b)) })).filter((p) => p.av && p.bv && token(p.a) && token(p.b)).map((p) => ({ ...p, ratio: ratio(rgb(p.av), rgb(p.bv)) }));
  const nonText = tokenPairs([['--c-control', '--c-bg'], ['--c-control', '--c-surface'], ['--c-focus', '--c-bg'], ['--c-focus', '--c-surface'], ['--c-machine', '--c-tint']]);
  const textTokens = tokenPairs([['--c-on-ink', '--c-ink-hover']]);
  probe.remove();
  let longest = 0;
  const pinned = [];
  for (const el of root.querySelectorAll('*')) {
    const cs = getComputedStyle(el);
    for (const v of `${cs.transitionDuration},${cs.animationDuration}`.split(',')) { const ms = v.trim().endsWith('ms') ? parseFloat(v) : parseFloat(v) * 1000; if (ms > longest) longest = ms; }
    if ((cs.position === 'sticky' || cs.position === 'fixed') && !el.closest('.skip,next-route-announcer,nextjs-portal')) pinned.push(`${el.tagName.toLowerCase()}.${String(el.className).split(' ')[0]} (${cs.position})`);
  }
  const title = document.querySelector('li.card h2.title');
  const field = document.querySelector('.search-field'), ta = document.querySelector('#q');
  const lineH = ta ? parseFloat(getComputedStyle(ta).lineHeight) : 0;
  const chips = [...document.querySelectorAll('.chips > *')].filter(shown);
  const box = ta ? {
    height: Math.round(field.getBoundingClientRect().height), linesShown: Math.round(ta.clientHeight / lineH), linesOfText: Math.round(ta.scrollHeight / lineH), scrolls: ta.scrollHeight > ta.clientHeight + 1,
    button: (() => { const b = document.querySelector('.search .btn-solid').getBoundingClientRect(); return `${Math.round(b.width)}x${Math.round(b.height)}`; })(),
    chips: chips.length, chipRows: new Set(chips.map((c) => Math.round(c.getBoundingClientRect().top))).size, chars: ta.value.length,
  } : null;
  const frame = document.querySelector('main.frame, main');
  const fr = frame ? frame.getBoundingClientRect() : null;
  return { texts, small, minTapSeen, nonText, textTokens, longest, pinned, box, scrollWidth: document.documentElement.scrollWidth, innerWidth: window.innerWidth, titleY: title ? Math.round(title.getBoundingClientRect().top + window.scrollY) : null, frame: fr ? { left: Math.round(fr.left), right: Math.round(window.innerWidth - fr.right) } : null };
}

function compress(buffer) {
  if (!magick) return buffer;
  const tmp = path.join(os.tmpdir(), `built07-${process.pid}-${Date.now()}`);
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
  const pairs = new Map(), nonText = new Map(), textTokens = new Map();
  const f = { titleY: {}, longest: 0, longestReduced: 0, minTap360: Infinity, remote: new Set(), errors: [], keys: {}, pinned: new Set(), wrap: [], fallback: [], wide: {}, js: {} };
  const problems = [];
  let shots = 0, bytes = 0;
  const newContext = (opts) => browser.newContext({ deviceScaleFactor: 1, ...opts, extraHTTPHeaders: { 'x-real-ip': nextIp() } });
  const watch = (page) => {
    page.on('request', (r) => { const u = new URL(r.url()); if (u.host !== host && !['data:', 'about:', 'blob:'].includes(u.protocol)) { f.remote.add(u.host); problems.push(`REMOTE: ${r.url().slice(0, 100)}`); } });
    page.on('pageerror', (e) => { f.errors.push(String(e.message).slice(0, 120)); problems.push(`ERROR: ${String(e.message).slice(0, 120)}`); });
    page.on('console', (m) => { if (m.type() === 'error') { f.errors.push(m.text().slice(0, 120)); problems.push(`CONSOLE: ${m.text().slice(0, 120)}`); } });
  };
  const open = async (page, view) => {
    const v = VIEWS[view];
    await page.goto(BASE + v.path, { waitUntil: 'networkidle' });
    await page.evaluate(() => document.fonts.ready);
    if (v.act === 'explain') {
      await page.locator('.hood-btn:visible').first().click();
      await page.locator('.note-sum:visible').first().click();
    } else if (v.act === 'editor') {
      await page.locator('.chip-add').click();
    } else if (v.act === 'home-loading') {
      // A search from the home page, its /search response held: the status line and aria-busy.
      await page.route('**/search?**', async (route) => { await new Promise((r) => setTimeout(r, 4000)); await route.continue().catch(() => {}); });
      await page.fill('#q', 'backend engineer, Python');
      await page.keyboard.press('Enter');
      await page.locator('p.stages').waitFor({ timeout: 3000 });
    } else if (v.act === 'loading') {
      // Hold the next request (the RSC fetch of the new address), then switch a chip off.
      await page.route('**/search?**', async (route) => { if (route.request().resourceType() !== 'document') { await new Promise((r) => setTimeout(r, 4000)); } await route.continue().catch(() => {}); });
      await page.locator('.chips .chip[aria-pressed="true"]').first().click();
      await page.locator('p.stages').waitFor({ timeout: 3000 });
    }
    await page.waitForTimeout(150);
  };
  const save = async (page, name) => {
    if (CHECKS_ONLY) return;
    const out = compress(await page.screenshot({ fullPage: true, animations: 'disabled' }));
    fs.writeFileSync(path.join(SHOTS, `${name}.png`), out);
    bytes += out.length; shots += 1;
  };

  for (const theme of THEMES) {
    for (const width of WIDTHS) {
      for (const reducedMotion of width === 360 && theme === 'light' ? ['no-preference', 'reduce'] : ['no-preference']) {
        const context = await newContext({ viewport: { width, height: 800 }, colorScheme: theme, reducedMotion });
        const page = await context.newPage();
        watch(page);
        for (const view of Object.keys(VIEWS)) {
          await open(page, view);
          const name = `${view}-${width}-${theme}`;
          const m = await page.evaluate(measure, MIN_TAP);
          await page.unrouteAll({ behavior: 'ignoreErrors' });
          if (reducedMotion === 'reduce') { f.longestReduced = Math.max(f.longestReduced, m.longest); continue; }
          f.longest = Math.max(f.longest, m.longest);
          for (const p of m.pinned) f.pinned.add(p);
          if (m.scrollWidth > m.innerWidth) problems.push(`OVERFLOW ${name}: scrollWidth ${m.scrollWidth} > ${m.innerWidth}`);
          if (width === 360) { f.minTap360 = Math.min(f.minTap360, m.minTapSeen); for (const s of m.small) problems.push(`TAP ${name}: ${s}`); }
          if (view === 'results') f.titleY[`${width}-${theme}`] = m.titleY;
          for (const t of m.texts) {
            const key = `${theme}|${t.fg}|${t.bg}`;
            const prev = pairs.get(key);
            if (!prev) pairs.set(key, { ratio: t.ratio, count: 1, sample: t.sample, px: t.px, kind: t.kind }); else { prev.count += 1; prev.px = Math.min(prev.px, t.px); }
            if (t.ratio < MIN_TEXT) problems.push(`CONTRAST ${name}: ${t.fg} on ${t.bg} = ${t.ratio.toFixed(2)} "${t.sample}"`);
          }
          for (const p of m.nonText) { nonText.set(`${theme}|${p.a}|${p.b}`, p); if (p.ratio < MIN_NON_TEXT) problems.push(`NON-TEXT ${theme}: ${p.a} on ${p.b} = ${p.ratio.toFixed(2)}`); }
          for (const p of m.textTokens) { textTokens.set(`${theme}|${p.a}|${p.b}`, p); if (p.ratio < MIN_TEXT) problems.push(`CONTRAST ${theme}: ${p.a} on ${p.b} = ${p.ratio.toFixed(2)}`); }
          if (committed(view, width)) await save(page, name);
          if (view === 'results' && theme === 'light') f.keys[width] = await keyboard(page);
        }
        await context.close();
      }
    }
  }
  if (f.longestReduced > 10) problems.push(`MOTION: a ${f.longestReduced} ms transition survives prefers-reduced-motion`);
  if (f.pinned.size) problems.push(`PINNED: ${[...f.pinned].join(', ')}`);

  // Wide windows: the frame is centred (handoff 0.1).
  for (const theme of THEMES) for (const width of WIDE) {
    const context = await newContext({ viewport: { width, height: 900 }, colorScheme: theme });
    const page = await context.newPage();
    watch(page);
    await open(page, 'results');
    const m = await page.evaluate(measure, MIN_TAP);
    f.wide[`${width}-${theme}`] = m.frame;
    if (m.frame && Math.abs(m.frame.left - m.frame.right) > 2) problems.push(`CENTRE results-${width}-${theme}: left ${m.frame.left}, right ${m.frame.right}`);
    if (committed('results', width)) await save(page, `results-${width}-${theme}`);
    await context.close();
  }

  // Reflow at 320 and 640.
  const reflow = {};
  for (const width of REFLOW_WIDTHS) {
    const context = await newContext({ viewport: { width, height: 800 }, deviceScaleFactor: 1, colorScheme: 'light' });
    const page = await context.newPage();
    watch(page);
    reflow[width] = { views: 0, overflow: 0, minTap: Infinity };
    for (const view of Object.keys(VIEWS)) {
      await open(page, view);
      const m = await page.evaluate(measure, MIN_TAP);
      await page.unrouteAll({ behavior: 'ignoreErrors' });
      reflow[width].views += 1;
      reflow[width].minTap = Math.min(reflow[width].minTap, m.minTapSeen);
      if (m.scrollWidth > m.innerWidth) { reflow[width].overflow += 1; problems.push(`OVERFLOW ${view}-${width}: scrollWidth ${m.scrollWidth} > ${m.innerWidth}`); }
      if (width === 320) for (const s of m.small) problems.push(`TAP ${view}-320: ${s}`);
    }
    await context.close();
  }

  // The wrapping box at 360, 390 and 768 with three query lengths.
  for (const width of WRAP_WIDTHS) {
    const context = await newContext({ viewport: { width, height: 800 }, colorScheme: 'light' });
    const page = await context.newPage();
    watch(page);
    for (const [view, p] of Object.entries(WRAP_VIEWS)) {
      await page.goto(BASE + p, { waitUntil: 'networkidle' });
      await page.evaluate(() => document.fonts.ready);
      const m = await page.evaluate(measure, MIN_TAP);
      f.wrap.push({ view, width, titleY: m.titleY, overflow: m.scrollWidth > m.innerWidth, ...m.box });
      if (m.box.scrolls && m.box.linesShown !== 5) problems.push(`WRAP ${view}-${width}: the box scrolls at ${m.box.linesShown} lines`);
    }
    await context.close();
  }
  // Without `field-sizing: content`: the script grows the box instead.
  {
    const context = await newContext({ viewport: { width: 360, height: 800 }, deviceScaleFactor: 1, colorScheme: 'light' });
    await context.addInitScript(() => {
      const real = CSS.supports.bind(CSS);
      CSS.supports = (...a) => (String(a[0]).includes('field-sizing') ? false : real(...a));
      document.addEventListener('DOMContentLoaded', () => { const s = document.createElement('style'); s.textContent = '.search textarea{field-sizing:fixed!important}'; document.head.appendChild(s); });
    });
    const page = await context.newPage();
    watch(page);
    for (const [view, p] of Object.entries(WRAP_VIEWS)) {
      await page.goto(BASE + p, { waitUntil: 'networkidle' });
      await page.evaluate(() => document.fonts.ready);
      await page.evaluate(() => window.dispatchEvent(new Event('resize')));
      await page.waitForTimeout(100);
      const m = await page.evaluate(measure, MIN_TAP);
      const native = f.wrap.find((w) => w.view === view && w.width === 360);
      f.fallback.push({ view, height: m.box.height, native: native.height });
      if (Math.abs(m.box.height - native.height) > 1) problems.push(`FALLBACK ${view}: scripted ${m.box.height} px, native ${native.height} px`);
    }
    await context.close();
  }

  // JavaScript each route loads, as the browser transfers it (Next 16's build output has no sizes).
  for (const [route, p] of [['/', '/'], ['/search', R]]) {
    const context = await newContext({ viewport: { width: 1280, height: 800 } });
    const page = await context.newPage();
    const sizes = [];
    page.on('response', async (res) => { if (res.request().resourceType() === 'script') { const body = await res.body().catch(() => Buffer.alloc(0)); sizes.push({ url: res.url(), len: body.length, gz: zlib.gzipSync(body).length }); } });
    await page.goto(BASE + p, { waitUntil: 'networkidle' });
    f.js[route] = { files: sizes.length, bytes: sizes.reduce((n, s) => n + s.len, 0), gz: sizes.reduce((n, s) => n + s.gz, 0) };
    await context.close();
  }
  await browser.close();

  async function keyboard(page) {
    const k = {};
    await page.locator('body').click({ position: { x: 2, y: 2 } });
    await page.keyboard.press('/');
    k.slash = await page.evaluate(() => document.activeElement.id === 'q');
    await page.keyboard.press('Escape');
    await page.keyboard.press('j');
    k.jNeedsFocus = await page.evaluate(() => !document.activeElement.matches('li.card'));
    const order = [];
    for (let i = 0; i < 40; i += 1) {
      await page.keyboard.press('Tab');
      const at = await page.evaluate(() => { const a = document.activeElement; return { card: a.matches('li.card'), visible: a.checkVisibility(), what: a.id === 'q' ? 'search box' : (a.getAttribute('aria-label') || a.textContent || '').trim().replace(/\s+/g, ' ').slice(0, 28) }; });
      if (at.card) break;
      order.push(at.visible ? at.what : `(hidden) ${at.what}`);
    }
    k.order = order;
    k.tabToResult = await page.evaluate(() => document.activeElement.querySelector('h2')?.textContent ?? null);
    k.focusRing = await page.evaluate(() => { const s = getComputedStyle(document.activeElement); return s.outlineStyle !== 'none' && parseFloat(s.outlineWidth) >= 2 ? `${s.outlineWidth} ${s.outlineStyle}` : 'NONE'; });
    await page.keyboard.press('j');
    k.j = await page.evaluate(() => document.activeElement.querySelector('h2')?.textContent ?? null);
    await page.keyboard.press('e');
    k.e = await page.evaluate(() => document.activeElement.hasAttribute('data-open'));
    await page.keyboard.press('e');
    await page.focus('.chip-add');
    await page.keyboard.press('Enter');
    k.editorOpens = await page.evaluate(() => !!document.querySelector('.editor') && document.querySelector('.chip-add').getAttribute('aria-expanded') === 'true');
    await page.keyboard.press('Tab');
    await page.keyboard.press('Tab');
    k.editorFirst = await page.evaluate(() => (document.activeElement.closest('.editor') ? document.activeElement.textContent.trim() : 'OUTSIDE'));
    await page.keyboard.press('Escape');
    k.editorEscape = await page.evaluate(() => !document.querySelector('.editor') && document.activeElement.matches('.chip-add'));
    await page.focus('#q');
    await page.keyboard.press('End');
    await page.keyboard.press('Shift+Enter');
    await page.waitForLoadState('networkidle');
    k.noLineBreak = await page.evaluate(() => !/\n/.test(document.querySelector('#q').value));
    await page.goto(BASE + R, { waitUntil: 'networkidle' });
    await page.fill('#q', '   ');
    await page.keyboard.press('Enter');
    await page.waitForTimeout(150);
    k.emptyRefused = await page.evaluate(() => { const t = document.querySelector('#q'); const e = document.getElementById('q-error'); return t.getAttribute('aria-invalid') === 'true' && !!e && e.getAttribute('role') === 'alert' && document.activeElement === t; });
    const bad = !k.slash || !k.jNeedsFocus || !k.tabToResult || !k.j || k.j === k.tabToResult || !k.e || k.focusRing === 'NONE' || !k.editorOpens || k.editorFirst === 'OUTSIDE' || !k.editorEscape || !k.noLineBreak || !k.emptyRefused;
    if (bad) problems.push(`KEYBOARD: ${JSON.stringify(k)}`);
    await page.goto(BASE + R, { waitUntil: 'networkidle' });
    return k;
  }

  const lines = [];
  lines.push('Design 07, the BUILT pages (PR 7): measured checks', `Generated by built/screenshot.cjs against next start on the synthetic fixture corpus. ${Object.keys(VIEWS).length} views at ${WIDTHS.join(' and ')} px in both themes; results also at ${WIDE.join(' and ')} px; overflow at ${REFLOW_WIDTHS.join(' and ')} px; the search box at ${WRAP_WIDTHS.join(', ')} px.`, '');
  lines.push(`Problems (overflow, tap targets under ${MIN_TAP} px at 320 to 768 px, text contrast under ${MIN_TEXT}:1, non-text under ${MIN_NON_TEXT}:1, any request off the app's own host,`, `script errors, keyboard, motion under reduced motion, anything sticky or fixed, the box, a frame not centred): ${new Set(problems).size}`);
  for (const p of [...new Set(problems)]) lines.push(`  ${p}`);
  const textMin = (t) => Math.min(...[...pairs.entries()].filter(([k]) => k.startsWith(`${t}|`)).map(([, v]) => v.ratio), ...[...textTokens.entries()].filter(([k]) => k.startsWith(`${t}|`)).map(([, v]) => v.ratio));
  const nonMin = (t) => Math.min(...[...nonText.entries()].filter(([k]) => k.startsWith(`${t}|`)).map(([, v]) => v.ratio));
  lines.push('', 'Against the mock (../final/measurements.txt)', 'measure                                              mock             built');
  const row = (l, a, b) => lines.push(`${l.padEnd(52)} ${String(a).padEnd(16)} ${b}`);
  row('first job title y at 360 px, results (light / dark)', `${MOCK.title360} px / ${MOCK.title360} px`, `${f.titleY['360-light']} px / ${f.titleY['360-dark']} px`);
  row('first job title y at 1280 px, results', `${MOCK.title1280} px`, `${f.titleY['1280-light']} px`);
  row('smallest tap target at 360 px', `${MOCK.minTap} px`, `${Math.round(f.minTap360)} px`);
  row('longest transition / under reduced motion', `${MOCK.longest} ms / 0 ms`, `${f.longest} ms / ${f.longestReduced} ms`);
  row('lowest text contrast, light / dark', `${MOCK.textMin.light.toFixed(2)} / ${MOCK.textMin.dark.toFixed(2)}`, `${textMin('light').toFixed(2)} / ${textMin('dark').toFixed(2)}`);
  row('lowest non-text contrast, light / dark', `${MOCK.nonTextMin.light.toFixed(2)} / ${MOCK.nonTextMin.dark.toFixed(2)}`, `${nonMin('light').toFixed(2)} / ${nonMin('dark').toFixed(2)}`);
  lines.push('', 'Frame at wide windows (results): space left / right of main');
  for (const [k, v] of Object.entries(f.wide)) lines.push(`${k.padEnd(12)} ${v ? `${v.left} px / ${v.right} px` : 'n/a'}`);
  lines.push('', 'The wrapping search box (light). results = "backend engineer, Python" (24 chars) with 4 chips; parsed = a 52-character sentence with 4 chips;', 'stress = the 120-character query with 6 chips. Chips counted with "Filter" and "Clear".');
  lines.push('view     width  query chars  lines of text  lines shown  scrolls inside  box height  Search button  chips  chip rows  first job title y  overflow');
  for (const w of f.wrap) lines.push(`${w.view.padEnd(8)} ${String(w.width).padEnd(6)} ${String(w.chars).padEnd(12)} ${String(w.linesOfText).padEnd(14)} ${String(w.linesShown).padEnd(12)} ${(w.scrolls ? 'yes' : 'no').padEnd(15)} ${`${w.height} px`.padEnd(11)} ${w.button.padEnd(14)} ${String(w.chips).padEnd(6)} ${String(w.chipRows).padEnd(10)} ${`${w.titleY} px`.padEnd(18)} ${w.overflow ? 'YES' : 'none'}`);
  lines.push('', 'The same box without `field-sizing: content` (simulated in Chromium), at 360 px');
  for (const x of f.fallback) lines.push(`${x.view.padEnd(8)} scripted ${x.height} px, native ${x.native} px`);
  lines.push('', `Sticky or fixed elements: ${f.pinned.size ? [...f.pinned].join(', ') : 'none. Everything scrolls with the page.'}`);
  lines.push('', 'Reflow (WCAG 1.4.10 and 1.4.4): horizontal overflow');
  for (const [w, r] of Object.entries(reflow)) lines.push(`${String(w).padEnd(5)} px  ${r.views} views, ${r.overflow} with horizontal scrolling${Number(w) === 320 ? `, smallest tap target ${Math.round(r.minTap)} px` : ' (a 1280 px window at 200% zoom)'}`);
  lines.push('', 'Keyboard, on the results view (light)');
  for (const [w, k] of Object.entries(f.keys)) {
    lines.push(`${String(w).padEnd(5)} "/" focuses the box: ${k.slash ? 'yes' : 'NO'}   j with no result focused does nothing: ${k.jNeedsFocus ? 'yes' : 'NO'}   Tab reaches: ${k.tabToResult || 'NO'}   j: ${k.j || 'NO'}   e opens the note: ${k.e ? 'yes' : 'NO'}   focus ring: ${k.focusRing}`);
    lines.push(`      Enter on "Filter" opens the editor: ${k.editorOpens ? 'yes' : 'NO'}   two Tabs later: ${k.editorFirst}   Escape closes it and returns the focus: ${k.editorEscape ? 'yes' : 'NO'}`);
    lines.push(`      Shift+Enter makes no line break: ${k.noLineBreak ? 'yes' : 'NO'}   an empty search is refused (aria-invalid, role=alert, focus kept): ${k.emptyRefused ? 'yes' : 'NO'}`);
    lines.push(`      Tab order before the first result: ${k.order.join(' > ')}`);
  }
  lines.push('', 'Requests off the app\'s own host, and script errors');
  lines.push(`hosts: ${[...f.remote].join(', ') || 'none'}   errors: ${f.errors.length ? [...new Set(f.errors)].join(' | ') : 'none'}`);
  lines.push('', 'JavaScript each route loads on first visit (script responses under next start; gzip size computed here, level 6)');
  for (const [r, j] of Object.entries(f.js)) lines.push(`${r.padEnd(8)} ${j.files} files, ${(j.bytes / 1024).toFixed(1)} KB, ${(j.gz / 1024).toFixed(1)} KB gzipped`);
  lines.push('', 'Text contrast, every foreground/background pair found in the rendered pages (WCAG 1.4.3, 4.5:1)', 'theme  text      on        ratio   runs  smallest  example');
  for (const [key, v] of [...pairs.entries()].sort((a, b) => a[0].split('|')[0].localeCompare(b[0].split('|')[0]) || a[1].ratio - b[1].ratio)) {
    const [theme, fg, bg] = key.split('|');
    lines.push(`${theme.padEnd(6)} ${fg}   ${bg}   ${v.ratio.toFixed(2).padStart(5)}   ${String(v.count).padStart(4)}  ${`${v.px}px`.padEnd(8)}  ${v.kind === 'text' ? '' : `[${v.kind}] `}${v.sample}`);
  }
  lines.push('', 'Contrast from the colour tokens: hover text (4.5:1) and non-text (3:1)', 'theme  token (value)                 on token (value)            ratio');
  for (const [key, v] of [...textTokens, ...nonText]) lines.push(`${key.split('|')[0].padEnd(6)} ${`${v.a} (${v.av})`.padEnd(29)} ${`${v.b} (${v.bv})`.padEnd(27)} ${v.ratio.toFixed(2).padStart(5)}`);
  fs.writeFileSync(path.join(HERE, 'measurements.txt'), lines.join('\n') + '\n');
  console.log(`${shots} screenshots (${(bytes / 1048576).toFixed(2)} MB), ${pairs.size} text pairs, ${new Set(problems).size} problems. See measurements.txt.`);
  process.exitCode = problems.length ? 1 : 0;
})();
