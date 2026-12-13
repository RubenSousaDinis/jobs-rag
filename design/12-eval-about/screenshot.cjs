// Screenshots and measured checks for the Design 12 mock (the /eval and /about pages).
// Adapted from ../10-match/screenshot.cjs, so the numbers compare like for like.
//
// Run with any Playwright that has Chromium (it is not a dependency of this repo, so the root stays
// free of it). If Playwright is installed globally:
//   NODE_PATH="$(npm root -g)" node design/12-eval-about/screenshot.cjs
//
// Always writes measurements.txt: the contrast of every text/background pair found in the rendered
// pages (every <details> closed, then open), tap targets under 44 px at 320 and 360 px, horizontal
// overflow at 320, 360, 640 and 1280 px, anything sticky or fixed, the longest transition, heading
// order, landmarks, table headers, what the keyboard does, whether a missing number is ever drawn
// as a number, whether text from a saved row or the gold file can become markup, every request the
// page makes, console errors, page lengths, the file size, and whether parts 1 and 2 of the mock's
// CSS are src/app/tokens.css and src/app/globals.css byte for byte.
//
// PNGs (deviceScaleFactor 1), named <shot>-<width>-<theme>.png:
//   (no flag)       the committed set only (SHOTS below) into screenshots/, each cut to the part a
//                   reviewer needs so the folder stays under 2 MB
//   --all           also every view, whole, at 360 and 1280 px in both themes into screenshots/all/,
//                   which is git-ignored (.gitignore beside this file)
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
const ROOT = path.join(HERE, '..', '..');
const FILE = path.join(HERE, 'index.html');
const SHOTS_DIR = path.join(HERE, 'screenshots');
const SHOTS_ALL = path.join(SHOTS_DIR, 'all');
const argv = process.argv.slice(2);
const CHECKS_ONLY = argv.includes('--checks-only');
const ALL = argv.includes('--all');
const WIDTHS = [360, 1280];
const REFLOW_WIDTHS = [320, 640]; // WCAG 1.4.10: 320 CSS px; 640 is a 1280 px window at 200% zoom
const THEMES = ['light', 'dark'];
const MIN_TEXT = 4.5;
const MIN_NON_TEXT = 3;
const MIN_TAP = 44;
const MAX_BYTES = 2000000; // 2 MB, counted the strict way
// Design 10's mock, from ../10-match/measurements.txt, for the comparison lines.
const D10 = { minTap: 44, smallest: 12, longest: 140, textMin: { light: 6.11, dark: 7.08 }, nonTextMin: { light: 3.5, dark: 4.16 }, rootTokens: 55 };

// The shots kept in git: what the PR body shows. [name, view, width, theme, from, height, open]
//   from    a selector: the shot starts 16 px above that element. null: the top of the page.
//   height  in px. null: to the end of the page.
//   open    a selector of <details> to open first, or null.
const SHOTS = [
  ['eval', 'eval', 360, 'light', null, 2560, null],
  ['eval', 'eval', 1280, 'light', null, 1530, null],
  ['eval', 'eval', 360, 'dark', null, 1000, null],
  ['eval', 'eval', 1280, 'dark', null, 980, null],
  ['eval-worked', 'eval', 360, 'light', '#numbers', 2250, null],
  ['eval-worked', 'eval', 1280, 'light', '#numbers', 1400, null],
  ['eval-tried', 'eval', 360, 'light', '#tried', 1560, null],
  ['eval-tried', 'eval', 1280, 'light', '#tried', 940, null],
  ['eval-questions', 'eval', 360, 'light', '#questions', 2300, null],
  ['eval-questions', 'eval', 1280, 'light', '#questions', 2300, null],
  ['eval-questions-long', 'eval', 360, 'light', '#s1-q-C01', 1500, '#s1-q-C02 details'],
  ['eval-today-no-ranks', 'eval-today', 1280, 'light', '#questions', 520, null],
  ['eval-modes', 'eval-modes', 360, 'light', null, 2300, null],
  ['eval-modes', 'eval-modes', 1280, 'light', null, 2140, null],
  ['eval-50-runs', 'eval-50', 360, 'light', '#runs', 1500, null],
  ['eval-50-runs', 'eval-50', 1280, 'light', '#runs', 1320, null],
  ['eval-worst-numbers', 'eval-worst', 360, 'light', '#s3', 2300, null],
  ['eval-worst-runs', 'eval-worst', 1280, 'light', '#s2-runs', 900, null],
  ['eval-worst-questions', 'eval-worst', 360, 'light', '#s2-questions', 2300, null],
  ['eval-empty', 'eval-empty', 360, 'light', null, 1100, null],
  ['about', 'about', 360, 'light', null, 3250, null],
  ['about', 'about', 1280, 'light', null, null, null],
  ['about', 'about', 360, 'dark', '#data', 1400, null],
  ['about-unset', 'about-unset', 360, 'light', '#takedown', 1000, null],
  ['about-worst', 'about-worst', 360, 'light', '.sent', null, null],
];

/** Runs in the page: every visible text run, its colour and effective background; small tap targets; structure. */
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
  let smallestText = Infinity;
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  for (let n = walker.nextNode(); n; n = walker.nextNode()) {
    if (!n.nodeValue.trim()) continue;
    const el = n.parentElement;
    if (!shown(el) || el.closest('option,optgroup,style,script')) continue;
    const cs = getComputedStyle(el);
    const bg = bgOf(el);
    const fgRaw = parse(cs.color);
    if (!fgRaw) continue;
    const fg = over(fgRaw, bg);
    const px = parseFloat(cs.fontSize);
    if (!el.closest('.mockbar,.toast')) smallestText = Math.min(smallestText, px);
    texts.push({ fg: hex(fg), bg: hex(bg), ratio: ratio(fg, bg), px, sample: n.nodeValue.trim().replace(/\s+/g, ' ').slice(0, 40) });
  }
  // Tap targets. Links inside a sentence are exempt (WCAG 2.5.8's inline exception): the mock marks them data-inline.
  const small = [];
  let minTapSeen = Infinity;
  for (const el of root.querySelectorAll('a[href],button,summary,select,[tabindex="0"]')) {
    if (!shown(el) || el.matches('[data-inline]')) continue;
    const box = el.getBoundingClientRect();
    minTapSeen = Math.min(minTapSeen, box.width, box.height);
    if (box.width < minTap - 0.5 || box.height < minTap - 0.5) small.push(`${el.tagName.toLowerCase()}.${String(el.className).split(' ')[0] || '-'} "${(el.textContent || el.getAttribute('aria-label') || '').trim().slice(0, 24)}" ${Math.round(box.width)}x${Math.round(box.height)}`);
  }
  const rs = getComputedStyle(document.documentElement);
  const token = (name) => rs.getPropertyValue(name).trim();
  const declared = (name, base) => { const out = [...base]; const meta = document.querySelector(`meta[name="${name}"]`); if (meta) for (const p of meta.content.split(',')) { const [a, b] = p.trim().split('/'); if (a && b) out.push([a, b]); } return out; };
  const probe = document.createElement('span'); probe.style.display = 'none'; document.body.appendChild(probe);
  const resolve = (v) => { probe.style.color = ''; probe.style.color = v; const c = parse(getComputedStyle(probe).color); return c ? hex(over(c, { r: 255, g: 255, b: 255, a: 1 })) : null; };
  const rgb = (h) => ({ r: parseInt(h.slice(1, 3), 16), g: parseInt(h.slice(3, 5), 16), b: parseInt(h.slice(5, 7), 16) });
  const tokenPairs = (pairs) => pairs.map(([a, b]) => ({ a, b, av: resolve(token(a)), bv: resolve(token(b)) })).filter((p) => p.av && p.bv && token(p.a) && token(p.b)).map((p) => ({ ...p, ratio: ratio(rgb(p.av), rgb(p.bv)) }));
  const nonText = tokenPairs(declared('mock:nontext', [['--c-control', '--c-bg'], ['--c-control', '--c-surface'], ['--c-focus', '--c-bg'], ['--c-focus', '--c-surface']]));
  const textTokens = tokenPairs(declared('mock:text', []));
  // Reported, not enforced: the strip's empty cells are decoration (the filled cells and the words beside them carry the facts).
  const quiet = tokenPairs([['--c-line', '--c-bg']]);
  probe.remove();
  let longest = 0;
  const pinned = [];
  for (const el of root.querySelectorAll('*')) {
    const cs = getComputedStyle(el);
    for (const v of `${cs.transitionDuration},${cs.animationDuration}`.split(',')) { const ms = v.trim().endsWith('ms') ? parseFloat(v) : parseFloat(v) * 1000; if (ms > longest) longest = ms; }
    if ((cs.position === 'sticky' || cs.position === 'fixed') && !el.closest('.mockbar,.toast,.skip')) pinned.push(`${el.tagName.toLowerCase()}.${String(el.className).split(' ')[0]} (${cs.position})`);
  }
  const app = document.getElementById('app');
  // Markup that only untrusted text could have brought in: the mock's own templates make none of these.
  const injected = app.querySelectorAll('script, img, iframe, [onerror]').length + [...app.querySelectorAll('b')].filter((b) => b.textContent === 'negrito').length;
  const fontsOk = [...document.fonts].every((face) => face.status !== 'error') && ['600 16px "Schibsted Grotesk"', '500 12px "IBM Plex Mono"'].every((face) => document.fonts.check(face));
  const serif = [...app.querySelectorAll('*')].filter((el) => shown(el) && el.childNodes.length && [...el.childNodes].some((n) => n.nodeType === 3 && n.nodeValue.trim()) && /Newsreader/.test(getComputedStyle(el).fontFamily)).length;

  // Structure: what a screen reader's lists of headings, landmarks and tables would hold.
  const structure = [];
  const heads = [...app.querySelectorAll('h1,h2,h3,h4,h5,h6')].filter((h) => h.checkVisibility());
  if (heads.filter((h) => h.tagName === 'H1').length !== 1) structure.push(`${heads.filter((h) => h.tagName === 'H1').length} h1`);
  let prev = 0;
  for (const h of heads) { const l = Number(h.tagName[1]); if (l > prev + 1) structure.push(`h${l} after h${prev}: "${h.textContent.trim().slice(0, 30)}"`); prev = l; }
  for (const [sel, n] of [['header', 1], ['main', 1], ['footer', 1]]) if (app.querySelectorAll(sel).length !== n) structure.push(`${app.querySelectorAll(sel).length} <${sel}>`);
  const navs = [...app.querySelectorAll('nav')].filter((x) => x.checkVisibility());
  const navNames = navs.map((x) => x.getAttribute('aria-label') || '');
  if (navNames.some((x) => !x)) structure.push('a nav with no name');
  if (new Set(navNames).size !== navNames.length) structure.push(`two navs shown with one name: ${navNames.join(' | ')}`);
  for (const t of app.querySelectorAll('table')) {
    const by = t.getAttribute('aria-labelledby');
    if (!(t.getAttribute('aria-label') || (by && document.getElementById(by)))) structure.push('a table with no name');
    if ([...t.querySelectorAll('th')].some((th) => !th.getAttribute('scope'))) structure.push('a th with no scope');
  }
  for (const s of app.querySelectorAll('section')) { const by = s.getAttribute('aria-labelledby'); if (!by || !document.getElementById(by)) structure.push('a section with no heading for a name'); }
  const ids = [...app.querySelectorAll('[id]')].map((e) => e.id);
  const twice = ids.filter((id, i) => ids.indexOf(id) !== i);
  if (twice.length) structure.push(`ids used twice: ${[...new Set(twice)].slice(0, 5).join(', ')}`);
  for (const a of app.querySelectorAll('a[href^="#"][data-act="jump"]')) if (!document.getElementById(a.getAttribute('href').slice(1))) structure.push(`a link to #${a.getAttribute('href').slice(1)}, which is not on the page`);
  // A number that is missing must be drawn as a dash with words for a screen reader: never as 0, NaN or a blank.
  const words = app.innerText;
  const junk = (words.match(/\bNaN\b|\bundefined\b|\bInfinity\b|\[object /g) || []).length + ([...app.querySelectorAll('*')].filter((el) => !el.closest('.w-side') && [...el.childNodes].some((n) => n.nodeType === 3 && /\bnull\b/.test(n.nodeValue))).length);
  const dashes = [...app.querySelectorAll('.none[aria-hidden="true"]')];
  const dashesBad = dashes.filter((d) => d.textContent !== '—' || !d.nextElementSibling || !d.nextElementSibling.matches('.vh') || !d.nextElementSibling.textContent.trim()).length;
  const emptyCells = [...app.querySelectorAll('td')].filter((td) => td.checkVisibility() && !td.textContent.trim()).length;
  const firstStat = app.querySelector('.stat-n');
  // Anything wider than the window, for the overflow report.
  const wide = document.documentElement.scrollWidth > window.innerWidth ? [...app.querySelectorAll('*')].filter((el) => el.checkVisibility() && el.getBoundingClientRect().right > window.innerWidth + 0.5 && ![...el.children].some((c) => c.getBoundingClientRect().right > window.innerWidth + 0.5)).slice(0, 4).map((el) => `${el.tagName.toLowerCase()}.${String(el.className).split(' ')[0] || '-'} to ${Math.round(el.getBoundingClientRect().right)} px`) : [];
  return { texts, small, minTapSeen, smallestText, nonText, textTokens, quiet, longest, pinned, injected, fontsOk, serif, structure, junk, dashes: dashes.length, dashesBad, emptyCells, wide,
    headings: heads.map((h) => `${h.tagName.toLowerCase()} ${h.textContent.trim().replace(/\s+/g, ' ').slice(0, 60)}`), navs: navNames,
    tbc: app.querySelectorAll('.tbc').length, details: app.querySelectorAll('details').length, rows: app.querySelectorAll('.tbl.runs tbody tr').length, questions: app.querySelectorAll('.q').length,
    firstStatY: firstStat ? Math.round(firstStat.getBoundingClientRect().top + window.scrollY) : null,
    scrollWidth: document.documentElement.scrollWidth, innerWidth: window.innerWidth, pageHeight: document.documentElement.scrollHeight,
    rootTokens: [...document.styleSheets].flatMap((s) => { try { return [...s.cssRules]; } catch { return []; } }).filter((r) => r.selectorText === ':root').reduce((n, r) => n + [...r.style].filter((p) => !['--font-schibsted', '--font-newsreader', '--font-plex-mono'].includes(p)).length, 0) };
}

async function compress(buffer) {
  if (sharp) return sharp(buffer).png({ palette: true, effort: 10, dither: 0 }).toBuffer();
  if (!magick) return buffer;
  // Through temp files, not stdin: piping a large PNG into `magick` stalled about one call in four (Design 10).
  const tmp = path.join(os.tmpdir(), `design12-${process.pid}-${Date.now()}`);
  try {
    fs.writeFileSync(`${tmp}-in.png`, buffer);
    execFileSync('magick', [`${tmp}-in.png`, '-dither', 'None', '-colors', '255', '-define', 'png:compression-level=9', '-strip', `png8:${tmp}-out.png`], { stdio: 'ignore', timeout: 60000 });
    return fs.readFileSync(`${tmp}-out.png`);
  } catch { return buffer; } finally { fs.rmSync(`${tmp}-in.png`, { force: true }); fs.rmSync(`${tmp}-out.png`, { force: true }); }
}

(async () => {
  if (!CHECKS_ONLY) { fs.mkdirSync(SHOTS_DIR, { recursive: true }); if (ALL) fs.mkdirSync(SHOTS_ALL, { recursive: true }); }
  const browser = await chromium.launch();
  const file = pathToFileURL(FILE).href;
  const pairs = new Map();      // theme|fg|bg -> { ratio, count, sample, px }
  const nonText = new Map();
  const textTokens = new Map();
  const quiet = new Map();
  const f = { size: fs.statSync(FILE).size, height: {}, firstStatY: {}, longest: 0, longestReduced: 0, minTap360: Infinity, smallestText: Infinity, requests: new Set(), errors: [], keys: {}, rootTokens: 0, pinned: new Set(), injected: 0, fontsOk: true, serif: 0, views: {}, structure: 0, junk: 0, emptyCells: 0 };
  const problems = [];
  const sizes = [];
  let bytes = 0;

  // The mock must make no request at all: anything that is not the file itself or a data: URL is a problem.
  const watch = async (context, page) => {
    await context.route('**/*', (route) => { const u = new URL(route.request().url()); if (u.protocol === 'file:' || u.protocol === 'data:' || u.protocol === 'about:') route.continue(); else route.abort(); });
    page.on('request', (r) => { const u = new URL(r.url()); if ((u.protocol !== 'file:' && u.protocol !== 'data:' && u.protocol !== 'about:') || (u.protocol === 'file:' && u.pathname !== new URL(file).pathname)) { f.requests.add(r.url().slice(0, 100)); problems.push(`REQUEST: ${r.url().slice(0, 100)}`); } });
    page.on('pageerror', (e) => { f.errors.push(String(e.message).slice(0, 120)); problems.push(`ERROR: ${String(e.message).slice(0, 120)}`); });
    page.on('console', (m) => { if (m.type() === 'error') { f.errors.push(m.text().slice(0, 120)); problems.push(`CONSOLE: ${m.text().slice(0, 120)}`); } });
  };
  const open = async (page, view) => {
    await page.goto('about:blank');
    await page.goto(`${file}#${view}`, { waitUntil: 'load' });
    await page.evaluate(() => document.fonts.ready);
    await page.waitForTimeout(60);
  };
  const openDetails = (page, sel) => page.evaluate((s) => { document.querySelectorAll(s).forEach((d) => { d.open = true; }); }, sel || 'details');
  // The mock's view switcher is fixed to the viewport, so a full-page capture would paint it across
  // the middle of the page. It is measured and hidden only for the picture.
  const shoot = async (page, from, height) => {
    const hide = await page.addStyleTag({ content: '.mockbar{display:none!important}body{padding-bottom:0!important}' });
    await page.evaluate(() => { if (document.activeElement) document.activeElement.blur(); window.scrollTo(0, 0); });
    const box = await page.evaluate((sel) => { const el = sel ? document.querySelector(sel) : null; return { y: el ? Math.max(0, Math.round(el.getBoundingClientRect().top + window.scrollY) - 16) : 0, h: document.documentElement.scrollHeight, missing: Boolean(sel) && !el }; }, from);
    if (box.missing) problems.push(`SHOT: ${from} is not on the page`);
    const clip = { x: 0, y: box.y, width: page.viewportSize().width, height: Math.max(1, Math.min(height || Infinity, box.h - box.y)) };
    const shot = await page.screenshot({ fullPage: true, animations: 'disabled', clip });
    await hide.evaluate((el) => el.remove());
    return shot;
  };
  const record = (name, theme, width, m, tapToo) => {
    f.longest = Math.max(f.longest, m.longest);
    f.rootTokens = m.rootTokens;
    f.injected += m.injected;
    f.serif += m.serif;
    f.junk += m.junk;
    f.emptyCells += m.emptyCells;
    f.smallestText = Math.min(f.smallestText, m.smallestText);
    if (!m.fontsOk) { f.fontsOk = false; problems.push(`FONTS ${name}: an embedded typeface did not load`); }
    if (m.injected) problems.push(`MARKUP ${name}: ${m.injected} element(s) made from untrusted text`);
    if (m.smallestText < 12) problems.push(`SMALL TEXT ${name}: ${m.smallestText} px`);
    if (m.junk) problems.push(`MISSING ${name}: ${m.junk} place(s) where NaN, undefined, null or Infinity is drawn`);
    if (m.dashesBad) problems.push(`MISSING ${name}: ${m.dashesBad} dash(es) with no words for a screen reader`);
    if (m.emptyCells) problems.push(`MISSING ${name}: ${m.emptyCells} table cell(s) left blank`);
    for (const s of m.structure) { f.structure += 1; problems.push(`STRUCTURE ${name}: ${s}`); }
    for (const p of m.pinned) { f.pinned.add(p); problems.push(`PINNED ${name}: ${p}`); }
    if (m.scrollWidth > m.innerWidth) problems.push(`OVERFLOW ${name}: scrollWidth ${m.scrollWidth} > ${m.innerWidth} (${m.wide.join('; ')})`);
    if (tapToo) { f.minTap360 = Math.min(f.minTap360, m.minTapSeen); for (const s of m.small) problems.push(`TAP ${name}: ${s}`); }
    for (const t of m.texts) {
      const key = `${theme}|${t.fg}|${t.bg}`;
      const prev = pairs.get(key);
      if (!prev) pairs.set(key, { ratio: t.ratio, count: 1, sample: t.sample, px: t.px });
      else { prev.count += 1; prev.px = Math.min(prev.px, t.px); }
      if (t.ratio < MIN_TEXT) problems.push(`CONTRAST ${name}: ${t.fg} on ${t.bg} = ${t.ratio.toFixed(2)} "${t.sample}"`);
    }
    for (const p of m.nonText) { nonText.set(`${theme}|${p.a}|${p.b}`, p); if (p.ratio < MIN_NON_TEXT) problems.push(`NON-TEXT ${theme}: ${p.a} (${p.av}) on ${p.b} (${p.bv}) = ${p.ratio.toFixed(2)}`); }
    for (const p of m.textTokens) { textTokens.set(`${theme}|${p.a}|${p.b}`, p); if (p.ratio < MIN_TEXT) problems.push(`CONTRAST ${theme}: ${p.a} (${p.av}) on ${p.b} (${p.bv}) = ${p.ratio.toFixed(2)}`); }
    for (const p of m.quiet) quiet.set(`${theme}|${p.a}|${p.b}`, p);
  };
  let VIEWS = [];
  let check = null;
  const active = (page, fn, arg) => page.evaluate(fn, arg);
  const where = () => { const a = document.activeElement; return (a.getAttribute('aria-label') || a.innerText || a.tagName).trim().replace(/\s+/g, ' ').slice(0, 44); };

  for (const theme of THEMES) {
    for (const width of WIDTHS) {
      for (const reducedMotion of width === 360 && theme === 'light' ? ['no-preference', 'reduce'] : ['no-preference']) {
        const context = await browser.newContext({ viewport: { width, height: 800 }, deviceScaleFactor: 1, colorScheme: theme, reducedMotion });
        const page = await context.newPage();
        await watch(context, page);
        if (!VIEWS.length) { await open(page, 'eval'); VIEWS = await page.evaluate(() => window.MOCK.VIEWS); check = await page.evaluate(() => window.MOCK.check); }
        for (const view of VIEWS) {
          await open(page, view);
          const name = `${view}-${width}-${theme}`;
          const m = await page.evaluate(measure, MIN_TAP);
          if (reducedMotion === 'reduce') { f.longestReduced = Math.max(f.longestReduced, m.longest); continue; }
          record(name, theme, width, m, width === 360);
          if (theme === 'light') {
            // Lengths are taken without the mock's own note in the page's head, which the product does not have.
            const bare = await page.evaluate(() => { const st = document.createElement('style'); st.textContent = '#app .split .mocknote{display:none}'; document.head.appendChild(st); const el = document.querySelector('#app .stat-n'); const out = { y: el ? Math.round(el.getBoundingClientRect().top + window.scrollY) : null, h: document.documentElement.scrollHeight }; st.remove(); return out; });
            f.height[`${view}-${width}`] = bare.h; f.firstStatY[`${view}-${width}`] = bare.y; if (width === 1280) f.views[view] = m;
          }
          if (ALL && !CHECKS_ONLY) fs.writeFileSync(path.join(SHOTS_ALL, `${name}.png`), await compress(await shoot(page, null, null)));
          // Again with every <details> open: the earlier runs, the long questions, the folded list of sections.
          await openDetails(page);
          record(`${name}, details open`, theme, width, await page.evaluate(measure, MIN_TAP), width === 360);
        }
        if (!CHECKS_ONLY && reducedMotion !== 'reduce') {
          for (const [shot, view, w, th, from, height, toOpen] of SHOTS) {
            if (w !== width || th !== theme) continue;
            await open(page, view);
            if (toOpen) await openDetails(page, toOpen);
            const png = await compress(await shoot(page, from, height));
            fs.writeFileSync(path.join(SHOTS_DIR, `${shot}-${w}-${th}.png`), png);
            bytes += png.length; sizes.push([`${shot}-${w}-${th}.png`, png.length]);
          }
        }

        if (theme === 'light' && reducedMotion !== 'reduce') {
          // Keyboard. The two pages have no script in the product: what is checked is the order of the
          // stops, the focus ring, and that the three kinds of <details> open and close from the keyboard.
          const k = {};
          await open(page, 'eval');
          const order = [];
          for (let i = 0; i < (width === 360 ? 6 : 12); i += 1) { await page.keyboard.press('Tab'); order.push(await active(page, where)); }
          k.order = order;
          k.focusRing = await active(page, () => { const s = getComputedStyle(document.activeElement); return s.outlineStyle !== 'none' && parseFloat(s.outlineWidth) >= 2 ? `${s.outlineWidth} ${s.outlineStyle}` : 'NONE'; });
          if (width === 360) {
            await page.focus('.toc-fold > summary');
            await page.keyboard.press('Enter');
            k.foldOpens = await active(page, () => document.querySelector('.toc-fold').open && document.querySelector('.toc-fold nav').checkVisibility());
            await page.keyboard.press('Tab');
            k.foldFirst = await active(page, where);
            await page.keyboard.press('Enter');
            await page.waitForTimeout(80);
            k.foldJump = await active(page, () => (document.activeElement.closest('section') || { id: 'NO' }).id);
            k.sideHidden = await active(page, () => !document.querySelector('.side > .toc').checkVisibility());
          } else {
            k.foldHidden = await active(page, () => !document.querySelector('.toc-fold').checkVisibility() && document.querySelector('.side > .toc').checkVisibility());
            await page.focus('.side .toc a[href="#questions"]');
            await page.keyboard.press('Enter');
            await page.waitForTimeout(80);
            k.tocJump = await active(page, () => (document.activeElement.closest('section') || { id: 'NO' }).id);
          }
          await page.focus('.q-long > summary');
          k.longName = await active(page, where);
          await page.keyboard.press('Enter');
          k.longOpens = await active(page, () => { const d = document.activeElement.closest('details'); return d.open && d.querySelector('.q-full').checkVisibility() && !d.querySelector('.q-cut').checkVisibility() && document.activeElement.matches('summary'); });
          await page.keyboard.press('Space');
          k.longCloses = await active(page, () => !document.activeElement.closest('details').open);
          await open(page, 'eval-50');
          await page.focus('.rows-more > summary');
          k.moreName = await active(page, where);
          await page.keyboard.press('Enter');
          k.moreOpens = await active(page, () => { const d = document.activeElement.closest('details'); return d.open && d.querySelector('table').checkVisibility() && document.activeElement.matches('summary'); });
          k.moreRows = await active(page, () => document.activeElement.closest('details').querySelectorAll('tbody tr').length);
          await page.keyboard.press('Enter');
          k.moreCloses = await active(page, () => !document.activeElement.closest('details').open);
          f.keys[width] = k;
          const bad = k.focusRing === 'NONE' || !k.longOpens || !k.longCloses || !k.moreOpens || !k.moreCloses || (width === 360 ? !k.foldOpens || k.foldJump !== 'standing' || !k.sideHidden : !k.foldHidden || k.tocJump !== 'questions');
          if (bad) problems.push(`KEYBOARD ${width}: ${JSON.stringify(k)}`);
        }
        await context.close();
      }
    }
  }

  // Reflow: no horizontal scrolling at 320 px, nor at 640 px (a 1280 px window zoomed to 200%), closed and open.
  const reflow = {};
  for (const width of REFLOW_WIDTHS) {
    const context = await browser.newContext({ viewport: { width, height: 800 }, deviceScaleFactor: 1, colorScheme: 'light' });
    const page = await context.newPage();
    await watch(context, page);
    reflow[width] = { views: 0, overflow: 0, minTap: Infinity };
    for (const view of VIEWS) {
      for (const state of ['closed', 'open']) {
        await open(page, view);
        if (state === 'open') await openDetails(page);
        const m = await page.evaluate(measure, MIN_TAP);
        reflow[width].views += 1;
        if (m.scrollWidth > m.innerWidth) { reflow[width].overflow += 1; problems.push(`OVERFLOW ${view}-${width}, details ${state}: scrollWidth ${m.scrollWidth} > ${m.innerWidth} (${m.wide.join('; ')})`); }
        if (width === 320) { reflow[width].minTap = Math.min(reflow[width].minTap, m.minTapSeen); for (const s of m.small) problems.push(`TAP ${view}-320: ${s}`); }
        if (m.smallestText < 12) problems.push(`SMALL TEXT ${view}-${width}: ${m.smallestText} px`);
      }
    }
    await context.close();
  }
  await browser.close();

  // The size limit is on the files in the folder, which is what gets committed. So they are weighed
  // from disk in every mode: after --checks-only, and after a shot that shows nothing new was put back.
  const taken = sizes.length;
  sizes.length = 0;
  bytes = 0;
  if (fs.existsSync(SHOTS_DIR)) {
    for (const name of fs.readdirSync(SHOTS_DIR).filter((n) => n.endsWith('.png'))) {
      const n = fs.statSync(path.join(SHOTS_DIR, name)).size;
      sizes.push([name, n]); bytes += n;
    }
  }

  // The mock's parts 1 and 2 must be the built CSS, byte for byte: Design 12 adds to the system and changes none of it.
  const html = fs.readFileSync(FILE, 'utf8');
  const css = {};
  for (const name of ['tokens.css', 'globals.css']) {
    css[name] = html.includes(fs.readFileSync(path.join(ROOT, 'src', 'app', name), 'utf8').trimEnd());
    if (!css[name]) problems.push(`CSS: the mock does not hold src/app/${name} unchanged`);
  }
  // The ranks the mock invents for the run PR 12 saves must add up to the real row of eval/results.json.
  const real = JSON.parse(fs.readFileSync(path.join(ROOT, 'eval', 'results.json'), 'utf8'));
  const last = real[real.length - 1];
  const near = (a, b) => Math.abs(a - b) < 1e-9;
  const sums = check && near(check.computed.recallAtK, last.recallAtK) && near(check.computed.hitAtK, last.hitAtK) && near(check.computed.mrr, last.mrr)
    && Object.keys(last.perGroupRecall).every((g) => near(check.computed.perGroupRecall[g], last.perGroupRecall[g])) && check.computed.queries === last.gold.queries && check.computed.answers === last.gold.answers;
  const sameAsFile = check && JSON.stringify(check.real) === JSON.stringify(last);
  if (!sums) problems.push('RANKS: the per-question ranks drawn in #eval do not add up to the last row of eval/results.json');
  if (!sameAsFile) problems.push('ROWS: the mock\'s copy of the last row of eval/results.json differs from the file');
  if (f.serif) problems.push(`SERIF: ${f.serif} element(s) set in the serif, which is for an employer's words only`);
  if (f.longestReduced > 0) problems.push(`MOTION: ${f.longestReduced} ms of transition under prefers-reduced-motion`);
  if (bytes > MAX_BYTES) problems.push(`SIZE: the committed screenshots weigh ${(bytes / 1e6).toFixed(2)} MB, over 2 MB`);

  const lines = [];
  const uniq = [...new Set(problems)];
  const yn = (v) => (v ? 'yes' : 'NO');
  lines.push('Design 12 mock (the /eval and /about pages): measured checks', `Generated by screenshot.cjs. ${VIEWS.length} views at ${WIDTHS.join(' and ')} px in ${THEMES.join(' and ')}, each with every <details> closed and then open; overflow also at ${REFLOW_WIDTHS.join(' and ')} px.`, '');
  lines.push(`Problems (overflow at any width, tap targets under ${MIN_TAP} px at 320 and 360 px, text contrast under ${MIN_TEXT}:1, non-text under ${MIN_NON_TEXT}:1, text under 12 px,`, 'a missing number drawn as a number or left blank, heading order, landmarks, tables, keyboard, markup made from untrusted text, any request,', `script errors, motion under prefers-reduced-motion, anything sticky or fixed, the built CSS changed, screenshots over 2 MB): ${uniq.length}`);
  for (const p of uniq) lines.push(`  ${p}`);

  const textMin = (theme) => Math.min(...[...pairs.entries()].filter(([k]) => k.startsWith(`${theme}|`)).map(([, v]) => v.ratio), ...[...textTokens.entries()].filter(([k]) => k.startsWith(`${theme}|`)).map(([, v]) => v.ratio));
  const nonMin = (theme) => Math.min(...[...nonText.entries()].filter(([k]) => k.startsWith(`${theme}|`)).map(([, v]) => v.ratio));
  lines.push('', 'Against Design 10\'s mock (../10-match/measurements.txt)');
  lines.push('measure                                              Design 10        Design 12');
  const row = (label, a, b) => lines.push(`${label.padEnd(52)} ${String(a).padEnd(16)} ${b}`);
  row('smallest tap target at 360 px', `${D10.minTap} px`, `${Math.round(f.minTap360)} px`);
  row('smallest tap target at 320 px', '44 px', `${Math.round(reflow[320].minTap)} px`);
  row('smallest text in the product', `${D10.smallest} px`, `${f.smallestText} px`);
  row('longest transition / under reduced motion', `${D10.longest} ms / 0 ms`, `${f.longest} ms / ${f.longestReduced} ms`);
  row('lowest text contrast, light / dark', `${D10.textMin.light.toFixed(2)} / ${D10.textMin.dark.toFixed(2)}`, `${textMin('light').toFixed(2)} / ${textMin('dark').toFixed(2)}`);
  row('lowest non-text contrast, light / dark', `${D10.nonTextMin.light.toFixed(2)} / ${D10.nonTextMin.dark.toFixed(2)}`, `${nonMin('light').toFixed(2)} / ${nonMin('dark').toFixed(2)}`);
  row(':root tokens (the three font variables aside)', String(D10.rootTokens), `${f.rootTokens} (one new: --strip-h)`);
  row('file size', '415.4 KB', `${(f.size / 1024).toFixed(1)} KB, fonts embedded`);

  lines.push('', 'Horizontal overflow (WCAG 1.4.10 and 1.4.4), every view, <details> closed and open');
  const over = (w) => uniq.filter((p) => p.startsWith('OVERFLOW') && new RegExp(`-${w}[-, ]`).test(p)).length;
  for (const w of [320, 360, 640, 1280]) lines.push(`${String(w).padEnd(5)} px  ${w === 320 || w === 640 ? reflow[w].views : VIEWS.length * 2 * THEMES.length} renderings, ${over(w)} with horizontal scrolling${w === 640 ? ' (a 1280 px window at 200% zoom)' : ''}`);
  lines.push('No table scrolls sideways inside its own box either: none has overflow-x, and each fits 320 px as a table.');

  lines.push('', 'Page length (light), and where the first headline number starts. Both without the mock\'s own note in the page\'s head; the mock\'s bar adds 92 px of bottom padding to every page.');
  lines.push('view          360 px: height  first number y    1280 px: height  first number y   runs listed  questions listed  <details>  dashes for a missing value  "to be confirmed" slots');
  for (const view of VIEWS) { const v = f.views[view]; lines.push(`${view.padEnd(13)} ${`${f.height[`${view}-360`]} px`.padEnd(15)} ${`${f.firstStatY[`${view}-360`] ?? '-'}`.padEnd(17)} ${`${f.height[`${view}-1280`]} px`.padEnd(16)} ${`${f.firstStatY[`${view}-1280`] ?? '-'}`.padEnd(16)} ${String(v.rows).padEnd(12)} ${String(v.questions).padEnd(17)} ${String(v.details).padEnd(10)} ${String(v.dashes).padEnd(27)} ${v.tbc}`); }

  lines.push('', 'A missing number is never drawn as a number');
  lines.push(`places where NaN, undefined, null or Infinity is drawn, all views: ${f.junk}   table cells left blank: ${f.emptyCells}   every dash has words for a screen reader beside it: ${yn(!uniq.some((p) => p.includes('dash(es)')))}`);

  lines.push('', 'The numbers drawn are the numbers saved');
  lines.push(`the mock's copy of the last row of eval/results.json is the file's row: ${yn(sameAsFile)}`);
  lines.push(`the 30 per-question ranks drawn in #eval (4 real, 26 invented) score to that row: ${yn(sums)}${check ? `   recall ${check.computed.recallAtK.toFixed(6)} vs ${last.recallAtK.toFixed(6)}, hit ${check.computed.hitAtK.toFixed(6)} vs ${last.hitAtK.toFixed(6)}, MRR ${check.computed.mrr.toFixed(6)} vs ${last.mrr.toFixed(6)}` : ''}`);

  lines.push('', 'Headings, landmarks and tables (every view, both widths, both themes)');
  lines.push(`problems: ${f.structure} (one h1; no level skipped; one header, main and footer; every nav named, and no two shown with one name; every table named, every th with a scope; every section named by its heading; no id twice; every in-page link has a target)`);
  for (const view of ['eval', 'about']) {
    lines.push(`${view}, at 1280 px: navs: ${f.views[view].navs.join(' | ')}`);
    for (const h of f.views[view].headings) lines.push(`  ${h.startsWith('h1') ? '' : h.startsWith('h2') ? '  ' : h.startsWith('h3') ? '    ' : '      '}${h}`);
  }

  lines.push('', 'Keyboard (light). The product has no script on these pages: a list of sections, links and native <details>.');
  for (const [w, k] of Object.entries(f.keys)) {
    lines.push(`${`${w} px`.padEnd(8)} Tab order from the top: ${k.order.join(' > ')}`);
    lines.push(`         focus ring: ${k.focusRing}`);
    if (Number(w) === 360) lines.push(`         the list of sections is folded, and the margin's copy is not shown: ${yn(k.sideHidden)}   Enter opens it: ${yn(k.foldOpens)}   its first link: "${k.foldFirst}"   Enter on it moves the focus into section: ${k.foldJump}`);
    else lines.push(`         the list of sections stands open in the margin, and the folded copy is not shown: ${yn(k.foldHidden)}   Enter on "Each question of the latest run" moves the focus into section: ${k.tocJump}`);
    lines.push(`         a long question ("${k.longName}") opens whole on Enter and keeps the focus: ${yn(k.longOpens)}   Space closes it: ${yn(k.longCloses)}`);
    lines.push(`         "${k.moreName}" opens on Enter and keeps the focus: ${yn(k.moreOpens)} (${k.moreRows} more rows)   Enter closes it: ${yn(k.moreCloses)}`);
  }

  lines.push('', `Sticky or fixed elements in the product (the mock's own bar, toast and skip link aside): ${f.pinned.size ? [...f.pinned].join(', ') : 'none. Everything scrolls with the page.'}`);
  lines.push('', 'Text from a saved row or the gold file that could become markup (the worst-case views carry <script>, <img onerror> and <b> in such text)');
  lines.push(`elements made from it, all views: ${f.injected}`);
  lines.push('', 'Typefaces');
  lines.push(`embedded typefaces loaded in every view: ${yn(f.fontsOk)}   elements set in the serif (an employer's words only; these pages show none): ${f.serif}`);
  lines.push('', 'Requests and script errors (every request except the file itself is blocked and counted)');
  lines.push(`requests: ${[...f.requests].join(', ') || 'none'}   errors: ${f.errors.length ? [...new Set(f.errors)].join(' | ') : 'none'}`);
  lines.push('', 'The built CSS, unchanged inside the mock');
  lines.push(`src/app/tokens.css byte for byte: ${yn(css['tokens.css'])}   src/app/globals.css byte for byte: ${yn(css['globals.css'])}`);

  if (sizes.length) {
    lines.push('', `Committed screenshots: ${sizes.length} files, ${(bytes / 1e6).toFixed(2)} MB (limit 2 MB = 2,000,000 bytes)`);
    for (const [name, n] of sizes.sort((a, b) => a[0].localeCompare(b[0]))) lines.push(`${name.padEnd(40)} ${(n / 1024).toFixed(0).padStart(5)} KB`);
  }

  lines.push('', 'Text contrast, every foreground/background pair found in the rendered pages (WCAG 1.4.3, 4.5:1)');
  lines.push('theme  text      on        ratio   runs  smallest  example');
  for (const [key, v] of [...pairs.entries()].sort((a, b) => a[0].split('|')[0].localeCompare(b[0].split('|')[0]) || a[1].ratio - b[1].ratio)) {
    const [theme, fg, bg] = key.split('|');
    lines.push(`${theme.padEnd(6)} ${fg}   ${bg}   ${v.ratio.toFixed(2).padStart(5)}   ${String(v.count).padStart(5)}  ${`${v.px}px`.padEnd(8)}  ${v.sample}`);
  }
  lines.push('', 'Text contrast of states the pages do not show at rest, from the colour tokens (hover)');
  lines.push('theme  token (value)                 on token (value)            ratio');
  for (const [key, v] of textTokens) lines.push(`${key.split('|')[0].padEnd(6)} ${`${v.a} (${v.av})`.padEnd(29)} ${`${v.b} (${v.bv})`.padEnd(27)} ${v.ratio.toFixed(2).padStart(5)}`);
  lines.push('', 'Non-text contrast from the colour tokens (WCAG 1.4.11, 3:1): control borders, the focus ring, a filled cell of the rank strip, the line where the top 10 ends');
  lines.push('theme  token (value)                 on token (value)            ratio');
  for (const [key, v] of nonText) lines.push(`${key.split('|')[0].padEnd(6)} ${`${v.a} (${v.av})`.padEnd(29)} ${`${v.b} (${v.bv})`.padEnd(27)} ${v.ratio.toFixed(2).padStart(5)}`);
  lines.push('', 'Reported, not enforced: the empty cells of the rank strip. They are under 3:1 on purpose. A strip is hidden from screen readers and is never the');
  lines.push('only carrier: the ranks are written in words beside it, and the cells that carry a fact (filled, outlined, the dividing line) are in the table above.');
  for (const [key, v] of quiet) lines.push(`${key.split('|')[0].padEnd(6)} ${`${v.a} (${v.av})`.padEnd(29)} ${`${v.b} (${v.bv})`.padEnd(27)} ${v.ratio.toFixed(2).padStart(5)}`);
  fs.writeFileSync(path.join(HERE, 'measurements.txt'), lines.join('\n') + '\n');
  console.log(`${taken} screenshots taken${bytes ? ` (${sizes.length} in the folder, ${(bytes / 1e6).toFixed(2)} MB)` : ''}, ${pairs.size} text pairs, ${uniq.length} problems. See measurements.txt.`);
  process.exitCode = uniq.length ? 1 : 0;
})();
