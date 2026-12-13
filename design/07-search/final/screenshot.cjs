// Screenshots and measured checks for the final search mock (design 07: Margin with the wrapping
// search box). Adapted from ../round-3/screenshot.cjs, so the numbers compare like for like.
//
// Run with any Playwright that has Chromium (it is not a dependency of this repo, so the root stays
// free of it). If Playwright is installed globally:
//   NODE_PATH="$(npm root -g)" node design/07-search/final/screenshot.cjs
//
// Always writes measurements.txt: the contrast of every text/background pair found in the rendered
// pages, tap targets under 44 px at 360 px, horizontal overflow at 320, 360, 640 and 1280 px, the
// y-position of the first job title, how the wrapping search box behaves at 360, 390 and 768 px with
// a short query, a sentence and a 120-character query with six chips, anything sticky or fixed, the
// longest transition, what the keyboard does, every remote request, console errors, the file size.
//
// PNGs are named <view>-<width>-<theme>.png (deviceScaleFactor 2):
//   (no flag)       the committed set only (COMMITTED below) into screenshots/
//   --all           also every view at 360 and 1280 px in both themes into screenshots/all/, which
//                   is git-ignored (.gitignore beside this file)
//   --checks-only   no PNGs
// PNGs are palette-compressed with sharp when it can be required, else with ImageMagick (`magick`)
// when it is on the PATH, else written as they come.
//
// CommonJS on purpose: NODE_PATH lets require() find Playwright outside the repo, and ESM imports
// ignore NODE_PATH. Hence the lint exception below.
/* eslint-disable @typescript-eslint/no-require-imports */
const { chromium } = require('playwright');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const { pathToFileURL } = require('node:url');
const { execFileSync } = require('node:child_process');

let sharp = null;
try { sharp = require('sharp'); } catch { /* optional */ }
let magick = false;
try { execFileSync('magick', ['-version'], { stdio: 'ignore' }); magick = true; } catch { /* optional */ }

const HERE = __dirname;
const FILE = path.join(HERE, 'index.html');
const SHOTS = path.join(HERE, 'screenshots');
const SHOTS_ALL = path.join(SHOTS, 'all');
const argv = process.argv.slice(2);
const CHECKS_ONLY = argv.includes('--checks-only');
const ALL = argv.includes('--all');
const WIDTHS = [360, 1280];
const REFLOW_WIDTHS = [320, 640]; // WCAG 1.4.10: 320 CSS px; 640 is a 1280 px window at 200% zoom
const WRAP_WIDTHS = [360, 390, 768];
const WRAP_VIEWS = ['results', 'parsed', 'stress'];
const THEMES = ['light', 'dark'];
const VIEWS = ['home', 'results', 'explain', 'editor', 'results-meaning', 'results-copies', 'stress', 'loading', 'empty', 'no-match', 'text-only', 'retried', 'unavailable', 'invalid', 'parsed', 'match', 'match-result', 'match-used-up'];
// Round 3's Margin, from ../round-3/measurements.txt, for the comparison lines.
const ROUND3 = { title360: 304, title1280: 268, minTap: 44, longest: 140, textMin: { light: 6.11, dark: 7.08 }, nonTextMin: { light: 3.5, dark: 4.16 } };
// The shots kept in git: what the PR body shows. Everything else is one --all run away.
const COMMITTED = new Set([
  'home-360-light', 'home-1280-light', 'results-360-light', 'results-1280-light', 'results-360-dark', 'results-1280-dark',
  'explain-360-light', 'explain-1280-light', 'text-only-360-light', 'text-only-1280-light',
  'stress-360-light', 'stress-390-light', 'stress-768-light', 'editor-360-light', 'retried-360-light', 'unavailable-360-light', 'parsed-1280-light',
]);
const wanted = (name) => !CHECKS_ONLY && (ALL || COMMITTED.has(name));
const MIN_TEXT = 4.5;
const MIN_NON_TEXT = 3;
const MIN_TAP = 44;
const FONT_HOSTS = new Set(['fonts.googleapis.com', 'fonts.gstatic.com']);

/** Runs in the page: every visible text run, its colour and effective background; small tap targets; tokens. */
function measure(minTap) {
  const root = document.body;
  const parse = (s) => {
    const m = s.match(/rgba?\(([^)]+)\)/);
    if (!m) return null;
    const p = m[1].split(/[\s,/]+/).filter(Boolean).map(Number);
    return { r: p[0], g: p[1], b: p[2], a: p.length > 3 ? p[3] : 1 };
  };
  const over = (top, under) => ({
    r: top.r * top.a + under.r * (1 - top.a), g: top.g * top.a + under.g * (1 - top.a), b: top.b * top.a + under.b * (1 - top.a), a: 1,
  });
  const bgOf = (el) => {
    const layers = [];
    for (let e = el; e; e = e.parentElement) {
      const c = parse(getComputedStyle(e).backgroundColor);
      if (c && c.a > 0) { layers.push(c); if (c.a === 1) break; }
    }
    let base = { r: 255, g: 255, b: 255, a: 1 };
    for (const c of layers.reverse()) base = over(c, base);
    return base;
  };
  const lin = (v) => { v /= 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; };
  const lum = (c) => 0.2126 * lin(c.r) + 0.7152 * lin(c.g) + 0.0722 * lin(c.b);
  const ratio = (a, b) => { const x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
  const hex = (c) => '#' + [c.r, c.g, c.b].map((v) => Math.round(v).toString(16).padStart(2, '0')).join('').toUpperCase();
  const shown = (el) => {
    if (!el.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true })) return false;
    const r = el.getBoundingClientRect();
    return r.width > 1 && r.height > 1; // drops visually hidden text
  };
  const texts = [];
  const add = (el, colour, sample, kind) => {
    const bg = bgOf(el);
    const fgRaw = parse(colour);
    if (!fgRaw) return;
    const fg = over(fgRaw, bg);
    const cs = getComputedStyle(el);
    texts.push({ fg: hex(fg), bg: hex(bg), ratio: ratio(fg, bg), px: parseFloat(cs.fontSize), sample: sample.trim().replace(/\s+/g, ' ').slice(0, 40), kind });
  };
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  for (let n = walker.nextNode(); n; n = walker.nextNode()) {
    if (!n.nodeValue.trim()) continue;
    const el = n.parentElement;
    if (!shown(el) || el.closest('datalist,option,optgroup,style,script,textarea,svg [aria-hidden=true]')) continue;
    const cs = getComputedStyle(el);
    add(el, el instanceof SVGElement ? cs.fill : cs.color, n.nodeValue, 'text');
  }
  for (const el of root.querySelectorAll('input:not([type=checkbox]):not([type=radio]),textarea,select')) {
    if (!shown(el)) continue;
    if (el.value) add(el, getComputedStyle(el).color, el.value, 'field value');
    else if (el.placeholder) add(el, getComputedStyle(el, '::placeholder').color, el.placeholder, 'placeholder');
  }
  // Tap targets. Links inside a sentence are exempt (WCAG 2.5.8's inline exception): mark them data-inline.
  // The search textarea's target is the bordered label around it, which focuses it on a tap.
  const small = [];
  let minTapSeen = Infinity;
  for (const el of root.querySelectorAll('a[href],button,summary,select,textarea,input,[role=button],[tabindex="0"]')) {
    if (!shown(el) || el.matches('[data-inline],[data-result]') || el.disabled) continue;
    const box = (el.matches('input[type=checkbox],input[type=radio]') ? el.closest('label') || el : el.closest('label.search-field') || el).getBoundingClientRect();
    minTapSeen = Math.min(minTapSeen, box.width, box.height);
    if (box.width < minTap - 0.5 || box.height < minTap - 0.5) {
      small.push(`${el.tagName.toLowerCase()}.${String(el.className).split(' ')[0] || '-'} "${(el.textContent || el.value || el.getAttribute('aria-label') || '').trim().slice(0, 24)}" ${Math.round(box.width)}x${Math.round(box.height)}`);
    }
  }
  const rs = getComputedStyle(document.documentElement);
  const token = (name) => rs.getPropertyValue(name).trim();
  // Pairs the pages never show at rest, declared in <meta name="mock:nontext"> (3:1) and
  // <meta name="mock:text"> (4.5:1, for hover states): "--c-a/--c-b, ...".
  const declared = (name, base) => { const out = [...base]; const meta = document.querySelector(`meta[name="${name}"]`); if (meta) for (const p of meta.content.split(',')) { const [a, b] = p.trim().split('/'); if (a && b) out.push([a, b]); } return out; };
  const probe = document.createElement('span'); probe.style.display = 'none'; document.body.appendChild(probe);
  const resolve = (v) => { probe.style.color = ''; probe.style.color = v; const c = parse(getComputedStyle(probe).color); return c ? hex(over(c, { r: 255, g: 255, b: 255, a: 1 })) : null; };
  const rgb = (h) => ({ r: parseInt(h.slice(1, 3), 16), g: parseInt(h.slice(3, 5), 16), b: parseInt(h.slice(5, 7), 16) });
  const tokenPairs = (pairs) => pairs.map(([a, b]) => ({ a, b, av: resolve(token(a)), bv: resolve(token(b)) })).filter((p) => p.av && p.bv && token(p.a) && token(p.b)).map((p) => ({ ...p, ratio: ratio(rgb(p.av), rgb(p.bv)) }));
  const nonText = tokenPairs(declared('mock:nontext', [['--c-control', '--c-bg'], ['--c-control', '--c-surface'], ['--c-focus', '--c-bg'], ['--c-focus', '--c-surface']]));
  const textTokens = tokenPairs(declared('mock:text', []));
  probe.remove();
  // Longest transition or animation on anything in the page, in ms.
  let longest = 0;
  const pinned = [];
  for (const el of root.querySelectorAll('*')) {
    const cs = getComputedStyle(el);
    for (const v of `${cs.transitionDuration},${cs.animationDuration}`.split(',')) { const ms = v.trim().endsWith('ms') ? parseFloat(v) : parseFloat(v) * 1000; if (ms > longest) longest = ms; }
    // Anything that stays put while the page scrolls. The mock's own bar, its toast and the skip link are not product.
    if ((cs.position === 'sticky' || cs.position === 'fixed') && !el.closest('.mockbar,.toast,.skip')) pinned.push(`${el.tagName.toLowerCase()}.${String(el.className).split(' ')[0]} (${cs.position})`);
  }
  const title = document.querySelector('[data-job-title]');
  // The "Mock note" strip on screens that are not PR 7's is mock chrome: positions are measured from below it.
  const scopeEl = document.querySelector('.scope');
  const scopeH = scopeEl ? scopeEl.getBoundingClientRect().height : 0;
  const field = document.querySelector('.search-field'), ta = document.querySelector('[data-search-input]');
  const lineH = ta ? parseFloat(getComputedStyle(ta).lineHeight) : 0;
  const chips = [...document.querySelectorAll('.chips > *')].filter(shown);
  const box = ta ? {
    height: Math.round(field.getBoundingClientRect().height), fieldWidth: Math.round(field.getBoundingClientRect().width),
    linesShown: Math.round(ta.clientHeight / lineH), linesOfText: Math.round(ta.scrollHeight / lineH), scrolls: ta.scrollHeight > ta.clientHeight + 1,
    button: (() => { const b = document.querySelector('.search .btn-solid').getBoundingClientRect(); return `${Math.round(b.width)}x${Math.round(b.height)}`; })(),
    chips: chips.length, chipRows: new Set(chips.map((c) => Math.round(c.getBoundingClientRect().top))).size, chars: ta.value.length,
  } : null;
  return { texts, small, minTapSeen, nonText, textTokens, longest, pinned, box, scrollWidth: document.documentElement.scrollWidth, innerWidth: window.innerWidth, titleY: title ? Math.round(title.getBoundingClientRect().top + window.scrollY - scopeH) : null, rootTokens: [...document.styleSheets].flatMap((s) => { try { return [...s.cssRules]; } catch { return []; } }).filter((r) => r.selectorText === ':root').reduce((n, r) => n + r.style.length, 0) };
}

async function compress(buffer) {
  if (sharp) return sharp(buffer).png({ palette: true, effort: 10, dither: 0 }).toBuffer();
  if (!magick) return buffer;
  // Through temp files, not stdin: piping a large PNG into `magick` stalled about one call in four.
  const tmp = path.join(os.tmpdir(), `design07-${process.pid}-${Date.now()}`);
  try {
    fs.writeFileSync(`${tmp}-in.png`, buffer);
    execFileSync('magick', [`${tmp}-in.png`, '-dither', 'None', '-colors', '255', '-define', 'png:compression-level=9', '-strip', `png8:${tmp}-out.png`], { stdio: 'ignore', timeout: 60000 });
    return fs.readFileSync(`${tmp}-out.png`);
  } catch { return buffer; } finally { fs.rmSync(`${tmp}-in.png`, { force: true }); fs.rmSync(`${tmp}-out.png`, { force: true }); }
}

(async () => {
  if (!CHECKS_ONLY) fs.mkdirSync(ALL ? SHOTS_ALL : SHOTS, { recursive: true });
  const browser = await chromium.launch();
  const file = pathToFileURL(FILE).href;
  const pairs = new Map();      // theme|fg|bg -> { ratio, count, sample, px }
  const nonText = new Map();    // theme|a|b -> { ratio, av, bv }
  const textTokens = new Map();
  const f = { size: fs.statSync(FILE).size, titleY: {}, longest: 0, longestReduced: 0, minTap360: Infinity, remote: new Set(), errors: [], keys: {}, rootTokens: 0, pinned: new Set(), wrap: [], fallback: [] };
  const problems = [];
  let shots = 0;
  let bytes = 0;
  const save = async (name, take) => {
    if (!wanted(name)) return;
    const out = await compress(await take());
    if (COMMITTED.has(name)) { fs.writeFileSync(path.join(SHOTS, `${name}.png`), out); bytes += out.length; }
    if (ALL) fs.writeFileSync(path.join(SHOTS_ALL, `${name}.png`), out);
    shots += 1;
  };
  const watch = (page) => {
    page.on('request', (r) => { const u = new URL(r.url()); if (u.protocol !== 'file:' && u.protocol !== 'data:' && u.protocol !== 'about:') { f.remote.add(u.host); if (!FONT_HOSTS.has(u.host)) problems.push(`REMOTE: ${r.url().slice(0, 100)}`); } });
    page.on('pageerror', (e) => { f.errors.push(String(e.message).slice(0, 120)); problems.push(`ERROR: ${String(e.message).slice(0, 120)}`); });
    page.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) f.errors.push(m.text().slice(0, 120)); });
  };
  const open = async (page, view) => {
    await page.goto('about:blank');
    await page.goto(`${file}#${view}`, { waitUntil: 'load' });
    await page.evaluate(() => document.fonts.ready);
    await page.waitForTimeout(view === 'loading' ? 60 : 120);
  };
  // The mock's view switcher is fixed to the viewport, so a full-page capture would paint it across
  // the middle of the page. It is measured and hidden only for the picture.
  const shoot = async (page) => {
    const hide = await page.addStyleTag({ content: '.mockbar{display:none!important}' });
    const shot = await page.screenshot({ fullPage: true, animations: 'disabled' });
    await hide.evaluate((el) => el.remove());
    return shot;
  };

  for (const theme of THEMES) {
    for (const width of WIDTHS) {
      for (const reducedMotion of width === 360 && theme === 'light' ? ['no-preference', 'reduce'] : ['no-preference']) {
        const context = await browser.newContext({ viewport: { width, height: 800 }, deviceScaleFactor: 2, colorScheme: theme, reducedMotion });
        const page = await context.newPage();
        watch(page);
        for (const view of VIEWS) {
          await open(page, view);
          const name = `${view}-${width}-${theme}`;
          const m = await page.evaluate(measure, MIN_TAP);
          if (reducedMotion === 'reduce') { f.longestReduced = Math.max(f.longestReduced, m.longest); continue; }
          f.longest = Math.max(f.longest, m.longest);
          f.rootTokens = m.rootTokens;
          for (const p of m.pinned) f.pinned.add(p);
          if (m.scrollWidth > m.innerWidth) problems.push(`OVERFLOW ${name}: scrollWidth ${m.scrollWidth} > ${m.innerWidth}`);
          if (width === 360) { f.minTap360 = Math.min(f.minTap360, m.minTapSeen); for (const s of m.small) problems.push(`TAP ${name}: ${s}`); }
          if (view === 'results') f.titleY[`${width}-${theme}`] = m.titleY;
          for (const t of m.texts) {
            const key = `${theme}|${t.fg}|${t.bg}`;
            const prev = pairs.get(key);
            if (!prev) pairs.set(key, { ratio: t.ratio, count: 1, sample: t.sample, px: t.px, kind: t.kind });
            else { prev.count += 1; prev.px = Math.min(prev.px, t.px); }
            if (t.ratio < MIN_TEXT) problems.push(`CONTRAST ${name}: ${t.fg} on ${t.bg} = ${t.ratio.toFixed(2)} "${t.sample}"`);
          }
          for (const p of m.nonText) {
            nonText.set(`${theme}|${p.a}|${p.b}`, p);
            if (p.ratio < MIN_NON_TEXT) problems.push(`NON-TEXT ${theme}: ${p.a} (${p.av}) on ${p.b} (${p.bv}) = ${p.ratio.toFixed(2)}`);
          }
          for (const p of m.textTokens) {
            textTokens.set(`${theme}|${p.a}|${p.b}`, p);
            if (p.ratio < MIN_TEXT) problems.push(`CONTRAST ${theme}: ${p.a} (${p.av}) on ${p.b} (${p.bv}) = ${p.ratio.toFixed(2)}`);
          }
          await save(name, () => shoot(page));
          if (view === 'results' && theme === 'light') {
            // What the keyboard does: "/" focuses the search box, Tab reaches a result, j moves on, e explains it.
            const k = {};
            await page.keyboard.press('/');
            k.slash = await page.evaluate(() => document.activeElement.matches('[data-search-input]'));
            await page.keyboard.press('Escape');
            // j with no result focused must do nothing: single-key shortcuts act only on a focused result (WCAG 2.1.4).
            await page.keyboard.press('j');
            k.jNeedsFocus = await page.evaluate(() => !document.activeElement.matches('[data-result]'));
            const order = [];
            for (let i = 0; i < 60; i += 1) {
              await page.keyboard.press('Tab');
              const at = await page.evaluate(() => { const a = document.activeElement; return { result: a.matches('[data-result]'), what: a.matches('[data-search-input]') ? 'search box' : (a.getAttribute('aria-label') || a.textContent || '').trim().replace(/\s+/g, ' ').slice(0, 28) }; });
              if (at.result) break;
              order.push(at.what);
            }
            k.order = order;
            k.tabToResult = await page.evaluate(() => document.activeElement.getAttribute('data-result'));
            k.focusRing = await page.evaluate(() => { const s = getComputedStyle(document.activeElement); return s.outlineStyle !== 'none' && parseFloat(s.outlineWidth) >= 2 ? `${s.outlineWidth} ${s.outlineStyle}` : s.boxShadow !== 'none' ? 'box-shadow' : 'NONE'; });
            await page.keyboard.press('j');
            k.j = await page.evaluate(() => document.activeElement.getAttribute('data-result'));
            await page.keyboard.press('e');
            await page.waitForTimeout(250);
            k.e = await page.evaluate(() => { const c = document.activeElement.closest('[data-result]'); return !!c && c.querySelector('[aria-expanded="true"]') !== null; });
            // The filter editor: Enter on "+ Filter" opens it, Escape inside closes it and gives the focus back.
            await page.focus('[data-act="editor"]');
            await page.keyboard.press('Enter');
            await page.waitForTimeout(200);
            k.editorOpens = await page.evaluate(() => !!document.querySelector('.editor') && document.querySelector('[data-act="editor"]').getAttribute('aria-expanded') === 'true');
            // The focus stays on the button, as a disclosure should. "Clear" comes next, then the editor's first switch.
            await page.keyboard.press('Tab');
            await page.keyboard.press('Tab');
            k.editorFirst = await page.evaluate(() => (document.activeElement.closest('.editor') ? document.activeElement.textContent.trim() : 'OUTSIDE'));
            await page.keyboard.press('Escape');
            await page.waitForTimeout(100);
            k.editorEscape = await page.evaluate(() => !document.querySelector('.editor') && document.activeElement.matches('[data-act="editor"]'));
            // The search box: Shift+Enter never makes a line break; an empty search is not sent and says why.
            await page.focus('[data-search-input]');
            await page.keyboard.press('Shift+Enter');
            await page.waitForTimeout(700);
            k.noLineBreak = await page.evaluate(() => !/\n/.test(document.querySelector('[data-search-input]').value));
            await page.fill('[data-search-input]', '   ');
            await page.keyboard.press('Enter');
            await page.waitForTimeout(150);
            k.emptyRefused = await page.evaluate(() => { const t = document.querySelector('[data-search-input]'); const e = document.getElementById('q-error'); return t.getAttribute('aria-invalid') === 'true' && t.getAttribute('aria-describedby') === 'q-error' && !!e && e.getAttribute('role') === 'alert' && document.activeElement === t; });
            f.keys[width] = k;
            const bad = !k.slash || !k.jNeedsFocus || !k.tabToResult || !k.j || k.j === k.tabToResult || !k.e || k.focusRing === 'NONE' || !k.editorOpens || k.editorFirst === 'OUTSIDE' || !k.editorEscape || !k.noLineBreak || !k.emptyRefused;
            if (bad) problems.push(`KEYBOARD ${width}: ${JSON.stringify(k)}`);
          }
        }
        await context.close();
      }
    }
  }
  if (f.longestReduced > 10) problems.push(`MOTION: a ${f.longestReduced} ms transition survives prefers-reduced-motion`);
  if (f.pinned.size) problems.push(`PINNED: ${[...f.pinned].join(', ')}`);

  // Reflow: no horizontal scrolling at 320 px, nor at 640 px (a 1280 px window zoomed to 200%).
  const reflow = {};
  for (const width of REFLOW_WIDTHS) {
    const context = await browser.newContext({ viewport: { width, height: 800 }, deviceScaleFactor: 1, colorScheme: 'light' });
    const page = await context.newPage();
    watch(page);
    reflow[width] = { views: 0, overflow: 0, minTap: Infinity };
    for (const view of VIEWS) {
      await open(page, view);
      const m = await page.evaluate(measure, MIN_TAP);
      reflow[width].views += 1;
      reflow[width].minTap = Math.min(reflow[width].minTap, m.minTapSeen);
      if (m.scrollWidth > m.innerWidth) { reflow[width].overflow += 1; problems.push(`OVERFLOW ${view}-${width}: scrollWidth ${m.scrollWidth} > ${m.innerWidth}`); }
      if (width === 320) for (const s of m.small) problems.push(`TAP ${view}-320: ${s}`);
    }
    await context.close();
  }

  // The merge: Trace's wrapping box inside Margin's layout, at three phone and tablet widths.
  for (const width of WRAP_WIDTHS) {
    const context = await browser.newContext({ viewport: { width, height: 800 }, deviceScaleFactor: 2, colorScheme: 'light' });
    const page = await context.newPage();
    watch(page);
    for (const view of WRAP_VIEWS) {
      await open(page, view);
      // The PR 9 view opens with "How it ran" expanded; closed here, so its first title compares with the others.
      const hood = page.locator('.hood-btn[aria-expanded="true"]:visible').first();
      if (await hood.count()) { await hood.click(); await page.waitForTimeout(100); }
      const m = await page.evaluate(measure, MIN_TAP);
      f.wrap.push({ view, width, titleY: m.titleY, overflow: m.scrollWidth > m.innerWidth, ...m.box });
      if (m.scrollWidth > m.innerWidth) problems.push(`OVERFLOW ${view}-${width}: scrollWidth ${m.scrollWidth} > ${m.innerWidth}`);
      for (const s of m.small) problems.push(`TAP ${view}-${width}: ${s}`);
      if (m.box.scrolls && m.box.linesShown !== 5) problems.push(`WRAP ${view}-${width}: the box scrolls at ${m.box.linesShown} lines, not at the 5-line limit`);
      if (width !== 360) await save(`${view}-${width}-light`, () => shoot(page));
    }
    await context.close();
  }

  // Browsers without `field-sizing: content`: the same box, grown by the script instead.
  {
    const context = await browser.newContext({ viewport: { width: 360, height: 800 }, deviceScaleFactor: 1, colorScheme: 'light' });
    await context.addInitScript(() => { const real = CSS.supports.bind(CSS); CSS.supports = (...a) => (String(a[0]).includes('field-sizing') ? false : real(...a)); });
    const page = await context.newPage();
    watch(page);
    for (const view of WRAP_VIEWS) {
      await page.goto('about:blank');
      await page.goto(`${file}#${view}`, { waitUntil: 'load' });
      await page.addStyleTag({ content: '.search textarea{field-sizing:fixed!important}' });
      await page.evaluate(() => document.fonts.ready);
      await page.evaluate(() => window.MOCK.autosize());
      await page.waitForTimeout(100);
      const m = await page.evaluate(measure, MIN_TAP);
      const native = f.wrap.find((w) => w.view === view && w.width === 360);
      f.fallback.push({ view, height: m.box.height, native: native.height });
      // One pixel of slack: the script reads scrollHeight, a whole number, and two lines are 44.8 px.
      if (Math.abs(m.box.height - native.height) > 1) problems.push(`FALLBACK ${view}: the scripted box is ${m.box.height} px tall, the native one ${native.height} px`);
    }
    await context.close();
  }
  await browser.close();

  const lines = [];
  lines.push('Design 07, final mock (Margin with the wrapping search box): measured checks', `Generated by screenshot.cjs. ${VIEWS.length} views at ${WIDTHS.join(' and ')} px in ${THEMES.join(' and ')}; overflow also at ${REFLOW_WIDTHS.join(' and ')} px; the search box at ${WRAP_WIDTHS.join(', ')} px.`, '');
  lines.push(`Problems (overflow at any width, tap targets under ${MIN_TAP} px at 320 to 768 px, text contrast under ${MIN_TEXT}:1, non-text under ${MIN_NON_TEXT}:1, remote requests other than`, `Google Fonts, script errors, keyboard, motion under prefers-reduced-motion, anything sticky or fixed, the search box): ${new Set(problems).size}`);
  for (const p of [...new Set(problems)]) lines.push(`  ${p}`);

  const textMin = (theme) => Math.min(...[...pairs.entries()].filter(([k]) => k.startsWith(`${theme}|`)).map(([, v]) => v.ratio), ...[...textTokens.entries()].filter(([k]) => k.startsWith(`${theme}|`)).map(([, v]) => v.ratio));
  const nonMin = (theme) => Math.min(...[...nonText.entries()].filter(([k]) => k.startsWith(`${theme}|`)).map(([, v]) => v.ratio));
  lines.push('', 'Against round 3\'s Margin (../round-3/measurements.txt)');
  lines.push('measure                                              round 3 Margin   final');
  const row = (label, a, b) => lines.push(`${label.padEnd(52)} ${String(a).padEnd(16)} ${b}`);
  row('first job title y at 360 px, results (light / dark)', `${ROUND3.title360} px / ${ROUND3.title360} px`, `${f.titleY['360-light']} px / ${f.titleY['360-dark']} px`);
  row('first job title y at 1280 px, results', `${ROUND3.title1280} px`, `${f.titleY['1280-light']} px`);
  row('smallest tap target at 360 px', `${ROUND3.minTap} px`, `${Math.round(f.minTap360)} px`);
  row('longest transition / under reduced motion', `${ROUND3.longest} ms / 0 ms`, `${f.longest} ms / ${f.longestReduced} ms`);
  row('lowest text contrast, light / dark', `${ROUND3.textMin.light.toFixed(2)} / ${ROUND3.textMin.dark.toFixed(2)}`, `${textMin('light').toFixed(2)} / ${textMin('dark').toFixed(2)}`);
  row('lowest non-text contrast, light / dark', `${ROUND3.nonTextMin.light.toFixed(2)} / ${ROUND3.nonTextMin.dark.toFixed(2)}`, `${nonMin('light').toFixed(2)} / ${nonMin('dark').toFixed(2)}`);
  row('file size', '87.0 KB', `${(f.size / 1024).toFixed(1)} KB`);
  row(':root tokens', '49', String(f.rootTokens));
  row('views', '11', String(VIEWS.length));

  lines.push('', 'The wrapping search box in Margin\'s layout (light). results = "backend engineer, Python" with 4 chips; parsed = the 54-character sentence', 'with 4 chips (PR 9); stress = a 120-character query with 6 chips. Chips counted with "+ Filter" and "Clear".');
  lines.push('view     width  query chars  lines of text  lines shown  scrolls inside  box height  Search button  chips  chip rows  first job title y  overflow');
  for (const w of f.wrap) lines.push(`${w.view.padEnd(8)} ${String(w.width).padEnd(6)} ${String(w.chars).padEnd(12)} ${String(w.linesOfText).padEnd(14)} ${String(w.linesShown).padEnd(12)} ${(w.scrolls ? 'yes' : 'no').padEnd(15)} ${`${w.height} px`.padEnd(11)} ${w.button.padEnd(14)} ${String(w.chips).padEnd(6)} ${String(w.chipRows).padEnd(10)} ${`${w.titleY} px`.padEnd(18)} ${w.overflow ? 'YES' : 'none'}`);
  lines.push('', 'The same box where `field-sizing: content` is not supported (simulated in Chromium: CSS.supports answers no and the property is', 'switched off, so the script sets the height), at 360 px');
  for (const x of f.fallback) lines.push(`${x.view.padEnd(8)} scripted ${x.height} px, native ${x.native} px`);

  lines.push('', `Sticky or fixed elements in the product (the mock's own bar, toast and skip link aside): ${f.pinned.size ? [...f.pinned].join(', ') : 'none. Everything scrolls with the page.'}`);
  lines.push('', 'Reflow (WCAG 1.4.10 and 1.4.4): horizontal overflow');
  for (const [w, r] of Object.entries(reflow)) lines.push(`${String(w).padEnd(5)} px  ${r.views} views, ${r.overflow} with horizontal scrolling${Number(w) === 320 ? `, smallest tap target ${Math.round(r.minTap)} px` : ' (a 1280 px window at 200% zoom)'}`);

  lines.push('', 'Keyboard, on the results view (light)');
  for (const [w, k] of Object.entries(f.keys)) {
    lines.push(`${String(w).padEnd(5)} "/" focuses the search box: ${k.slash ? 'yes' : 'NO'}   j with no result focused does nothing: ${k.jNeedsFocus ? 'yes' : 'NO'}   Tab reaches: ${k.tabToResult || 'NO'}   j: ${k.j || 'NO'}   e opens the note: ${k.e ? 'yes' : 'NO'}   focus ring: ${k.focusRing}`);
    lines.push(`      Enter on "+ Filter" opens the editor: ${k.editorOpens ? 'yes' : 'NO'}   two Tabs later (past "Clear") the focus is on: ${k.editorFirst}   Escape closes it and returns the focus: ${k.editorEscape ? 'yes' : 'NO'}`);
    lines.push(`      Shift+Enter in the search box makes no line break: ${k.noLineBreak ? 'yes' : 'NO'}   an empty search is refused with aria-invalid, role=alert and the focus kept: ${k.emptyRefused ? 'yes' : 'NO'}`);
    lines.push(`      Tab order before the first result: ${k.order.join(' > ')}`);
  }
  lines.push('', 'Remote requests (only Google Fonts is allowed) and script errors');
  lines.push(`hosts: ${[...f.remote].join(', ') || 'none'}   errors: ${f.errors.length ? [...new Set(f.errors)].join(' | ') : 'none'}`);

  lines.push('', 'Text contrast, every foreground/background pair found in the rendered pages (WCAG 1.4.3, 4.5:1)');
  lines.push('theme  text      on        ratio   runs  smallest  example');
  for (const [key, v] of [...pairs.entries()].sort((a, b) => a[0].split('|')[0].localeCompare(b[0].split('|')[0]) || a[1].ratio - b[1].ratio)) {
    const [theme, fg, bg] = key.split('|');
    lines.push(`${theme.padEnd(6)} ${fg}   ${bg}   ${v.ratio.toFixed(2).padStart(5)}   ${String(v.count).padStart(4)}  ${`${v.px}px`.padEnd(8)}  ${v.kind === 'text' ? '' : `[${v.kind}] `}${v.sample}`);
  }
  lines.push('', 'Text contrast of states the pages do not show at rest, from the colour tokens (hover)');
  lines.push('theme  token (value)                 on token (value)            ratio');
  for (const [key, v] of textTokens) lines.push(`${key.split('|')[0].padEnd(6)} ${`${v.a} (${v.av})`.padEnd(29)} ${`${v.b} (${v.bv})`.padEnd(27)} ${v.ratio.toFixed(2).padStart(5)}`);
  lines.push('', 'Non-text contrast from the colour tokens (WCAG 1.4.11, 3:1): control borders, the focus ring, the marks and bars');
  lines.push('theme  token (value)                 on token (value)            ratio');
  for (const [key, v] of nonText) lines.push(`${key.split('|')[0].padEnd(6)} ${`${v.a} (${v.av})`.padEnd(29)} ${`${v.b} (${v.bv})`.padEnd(27)} ${v.ratio.toFixed(2).padStart(5)}`);
  fs.writeFileSync(path.join(HERE, 'measurements.txt'), lines.join('\n') + '\n');
  console.log(`${shots} screenshots${bytes ? ` (${(bytes / 1048576).toFixed(2)} MB committed set)` : ''}, ${pairs.size} text pairs, ${new Set(problems).size} problems. See measurements.txt.`);
  process.exitCode = problems.length ? 1 : 0;
})();
