// Screenshots and measured checks for the Design 10 mock (CV match, and search with parsed filters).
// Adapted from ../07-search/final/screenshot.cjs, so the numbers compare like for like.
//
// Run with any Playwright that has Chromium (it is not a dependency of this repo, so the root stays
// free of it). If Playwright is installed globally:
//   NODE_PATH="$(npm root -g)" node design/10-match/screenshot.cjs
//
// Always writes measurements.txt: the contrast of every text/background pair found in the rendered
// pages, tap targets under 44 px at 320 and 360 px, horizontal overflow at 320, 360, 640 and 1280 px,
// anything sticky or fixed, the longest transition, what the keyboard does on the result, the form
// and the parsed search, whether text from the model or the ad can become markup, every request the
// page makes, console errors, page lengths, the file size.
//
// PNGs are named <view>-<width>-<theme>.png (deviceScaleFactor 1):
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
const THEMES = ['light', 'dark'];
// Design 07's final mock and the built page, from ../07-search/final/measurements.txt, for the comparison lines.
const D07 = { parsedTitle360: 326, resultsTitle1280: 268, minTap: 44, longest: 140, textMin: { light: 6.11, dark: 7.08 }, nonTextMin: { light: 3.5, dark: 4.16 }, rootTokens: 54 };
// The shots kept in git: what the PR body shows. Everything else is one --all run away.
const COMMITTED = new Set([
  'match-filled-360-light', 'match-filled-1280-light', 'match-progress-360-light', 'match-progress-1280-light',
  'match-result-360-light', 'match-result-1280-light', 'match-result-360-dark', 'match-result-1280-dark',
  'match-cited-360-light', 'match-cited-1280-light', 'match-failed-360-light', 'match-failed-1280-light',
  'match-limit-ip-360-light', 'match-limit-ip-1280-light', 'match-worst-360-light',
  'parsed-explain-360-light', 'parsed-explain-1280-light', 'parsed-explain-360-dark', 'parsed-explain-1280-dark',
  'parse-failed-360-light', 'parse-failed-1280-light', 'parse-both-360-light',
  // Review round 1: the endings the match code has (PR 10a), and the citation of a sentence.
  'match-cut-360-light', 'match-sentences-1280-light', 'match-failed-budget-360-light', 'match-profile-timeout-360-light', 'match-internal-360-light',
]);
// Committed shots cut to their top N px, to keep the folder under 4 MB: the part that is new is at the top.
// The dark result is cut too: the whole page is committed in light, and dark needs only to show the
// head, the list and the first job. --all still writes the whole page into screenshots/all/.
const CLIP = { 'match-sentences-1280-light': 1250, 'match-failed-budget-360-light': 900, 'match-profile-timeout-360-light': 480, 'match-internal-360-light': 480,
  'match-result-360-dark': 2600, 'match-result-1280-dark': 1700 };
// The first version of this mock (PR #39 at 22d25ee), before the list of jobs was added to the result.
const ROUND0 = { title360: 456, title1280: 399, height360: 5786, height1280: 3420 };
const wanted = (name) => !CHECKS_ONLY && (ALL || COMMITTED.has(name));
const MIN_TEXT = 4.5;
const MIN_NON_TEXT = 3;
const MIN_TAP = 44;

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
  let smallestText = Infinity;
  const add = (el, colour, sample, kind) => {
    const bg = bgOf(el);
    const fgRaw = parse(colour);
    if (!fgRaw) return;
    const fg = over(fgRaw, bg);
    const cs = getComputedStyle(el);
    const px = parseFloat(cs.fontSize);
    if (!el.closest('.mockbar,.toast')) smallestText = Math.min(smallestText, px);
    texts.push({ fg: hex(fg), bg: hex(bg), ratio: ratio(fg, bg), px, sample: sample.trim().replace(/\s+/g, ' ').slice(0, 40), kind });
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
  // Markup that only untrusted text could have brought in: the mock's own templates make none of these.
  const injected = document.querySelectorAll('#app script, #app img, #app iframe, #app [onerror]').length + [...document.querySelectorAll('#app b')].filter((b) => b.textContent === 'negrito').length;
  // A face loads when a view first uses it, so the serif is only asked for where a passage of an ad is shown.
  const serifShown = [...document.querySelectorAll('.quote p, .cited:not(.cited-facts) p')].some(shown);
  const fontsOk = [...document.fonts].every((face) => face.status !== 'error') && ['600 16px "Schibsted Grotesk"', '500 12px "IBM Plex Mono"', ...(serifShown ? ['400 16px "Newsreader"'] : [])].every((face) => document.fonts.check(face));
  // The list of jobs at the top of a result: what it costs in height (its margins included), and where it sits.
  const ix = document.querySelector('.index');
  const index = ix ? (() => { const r = ix.getBoundingClientRect(), cs = getComputedStyle(ix), rows = [...ix.querySelectorAll('a')].map((a) => a.getBoundingClientRect().height), h1 = document.querySelector('h1').getBoundingClientRect();
    return { height: Math.round(r.height + parseFloat(cs.marginTop) + parseFloat(cs.marginBottom)), rows: rows.length, minRow: Math.round(Math.min(...rows)), maxRow: Math.round(Math.max(...rows)), beside: r.left > h1.left + 300 }; })() : null;
  return { index, texts, small, minTapSeen, smallestText, nonText, textTokens, longest, pinned, injected, fontsOk, scrollWidth: document.documentElement.scrollWidth, innerWidth: window.innerWidth, pageHeight: document.documentElement.scrollHeight, titleY: title ? Math.round(title.getBoundingClientRect().top + window.scrollY) : null, rootTokens: [...document.styleSheets].flatMap((s) => { try { return [...s.cssRules]; } catch { return []; } }).filter((r) => r.selectorText === ':root').reduce((n, r) => n + [...r.style].filter((p) => !['--font-schibsted', '--font-newsreader', '--font-plex-mono'].includes(p)).length, 0) };
}

async function compress(buffer) {
  if (sharp) return sharp(buffer).png({ palette: true, effort: 10, dither: 0 }).toBuffer();
  if (!magick) return buffer;
  // Through temp files, not stdin: piping a large PNG into `magick` stalled about one call in four.
  const tmp = path.join(os.tmpdir(), `design10-${process.pid}-${Date.now()}`);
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
  const f = { size: fs.statSync(FILE).size, titleY: {}, height: {}, longest: 0, longestReduced: 0, minTap360: Infinity, smallestText: Infinity, requests: new Set(), errors: [], keys: {}, rootTokens: 0, pinned: new Set(), injected: 0, fontsOk: true, index: {}, marks: {} };
  const problems = [];
  let shots = 0;
  let bytes = 0;
  const save = async (name, take) => {
    if (!wanted(name)) return;
    const out = !ALL && CLIP[name] ? null : await compress(await take());
    if (COMMITTED.has(name)) { const kept = CLIP[name] ? await compress(await take(CLIP[name])) : out; fs.writeFileSync(path.join(SHOTS, `${name}.png`), kept); bytes += kept.length; }
    if (ALL) fs.writeFileSync(path.join(SHOTS_ALL, `${name}.png`), out);
    shots += 1;
  };
  // The mock must make no request at all: anything that is not the file itself or a data: URL is a problem.
  const watch = async (context, page) => {
    await context.route('**/*', (route) => { const u = new URL(route.request().url()); if (u.protocol === 'file:' || u.protocol === 'data:' || u.protocol === 'about:') route.continue(); else route.abort(); });
    page.on('request', (r) => { const u = new URL(r.url()); if (u.protocol !== 'file:' && u.protocol !== 'data:' && u.protocol !== 'about:') { f.requests.add(r.url().slice(0, 100)); problems.push(`REQUEST: ${r.url().slice(0, 100)}`); } else if (u.protocol === 'file:' && u.pathname !== new URL(file).pathname) { f.requests.add(r.url().slice(0, 100)); problems.push(`REQUEST: ${r.url().slice(0, 100)}`); } });
    page.on('pageerror', (e) => { f.errors.push(String(e.message).slice(0, 120)); problems.push(`ERROR: ${String(e.message).slice(0, 120)}`); });
    page.on('console', (m) => { if (m.type() === 'error') { f.errors.push(m.text().slice(0, 120)); problems.push(`CONSOLE: ${m.text().slice(0, 120)}`); } });
  };
  const open = async (page, view) => {
    await page.goto('about:blank');
    await page.goto(`${file}#${view}`, { waitUntil: 'load' });
    await page.evaluate(() => document.fonts.ready);
    await page.waitForTimeout(80);
  };
  // The mock's view switcher is fixed to the viewport, so a full-page capture would paint it across
  // the middle of the page. It is measured and hidden only for the picture.
  const shoot = async (page, clipHeight) => {
    const hide = await page.addStyleTag({ content: '.mockbar{display:none!important}body{padding-bottom:0!important}' });
    const shot = await page.screenshot({ fullPage: true, animations: 'disabled', ...(clipHeight ? { clip: { x: 0, y: 0, width: page.viewportSize().width, height: clipHeight } } : {}) });
    await hide.evaluate((el) => el.remove());
    return shot;
  };
  const active = (page, fn) => page.evaluate(fn);
  let VIEWS = [];

  for (const theme of THEMES) {
    for (const width of WIDTHS) {
      for (const reducedMotion of width === 360 && theme === 'light' ? ['no-preference', 'reduce'] : ['no-preference']) {
        const context = await browser.newContext({ viewport: { width, height: 800 }, deviceScaleFactor: 1, colorScheme: theme, reducedMotion });
        const page = await context.newPage();
        await watch(context, page);
        if (!VIEWS.length) { await open(page, 'home'); VIEWS = await page.evaluate(() => window.MOCK.VIEWS); }
        for (const view of VIEWS) {
          await open(page, view);
          const name = `${view}-${width}-${theme}`;
          const m = await page.evaluate(measure, MIN_TAP);
          if (reducedMotion === 'reduce') { f.longestReduced = Math.max(f.longestReduced, m.longest); continue; }
          f.longest = Math.max(f.longest, m.longest);
          f.rootTokens = m.rootTokens;
          f.injected += m.injected;
          f.smallestText = Math.min(f.smallestText, m.smallestText);
          if (!m.fontsOk) { f.fontsOk = false; problems.push(`FONTS ${name}: an embedded typeface did not load`); }
          if (m.injected) problems.push(`MARKUP ${name}: ${m.injected} element(s) made from untrusted text`);
          for (const p of m.pinned) f.pinned.add(p);
          if (m.scrollWidth > m.innerWidth) problems.push(`OVERFLOW ${name}: scrollWidth ${m.scrollWidth} > ${m.innerWidth}`);
          if (width === 360) { f.minTap360 = Math.min(f.minTap360, m.minTapSeen); for (const s of m.small) problems.push(`TAP ${name}: ${s}`); }
          if (theme === 'light') { f.titleY[`${view}-${width}`] = m.titleY; f.height[`${view}-${width}`] = m.pageHeight; }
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
          await save(name, (clipHeight) => shoot(page, clipHeight));

          if (theme !== 'light') continue;
          if (m.index) f.index[`${view}-${width}`] = m.index;
          if (view === 'match-sentences' || view === 'match-cited') {
            // A citation shorter than its passage marks the cited part; a whole-passage citation and the facts passage carry no mark.
            const marks = await active(page, () => ({ ad: document.querySelectorAll('.cited:not([hidden]):not(.cited-facts) mark').length, facts: document.querySelectorAll('.cited-facts mark').length, says: [...document.querySelectorAll('.cited:not([hidden]) cite')].filter((c) => /marked part/.test(c.textContent)).length }));
            f.marks[`${view} ${width}`] = marks;
            if (marks.facts || (view === 'match-sentences' ? !marks.ad || marks.says === 0 : marks.ad || marks.says)) problems.push(`MARKS ${name}: ${JSON.stringify(marks)}`);
          }
          if (view === 'match-result') {
            // The result: Tab reaches the first job, j moves on, e opens every citation of that job;
            // a source line is a button that opens its passage in place and keeps the focus.
            const k = {};
            await page.keyboard.press('j');
            k.jNeedsFocus = await active(page, () => !document.activeElement.matches('[data-result]'));
            const order = [];
            for (let i = 0; i < 40; i += 1) {
              await page.keyboard.press('Tab');
              const at = await active(page, () => { const a = document.activeElement; return { result: a.matches('[data-result]'), what: (a.getAttribute('aria-label') || a.textContent || '').trim().replace(/\s+/g, ' ').slice(0, 30) }; });
              if (at.result) break;
              order.push(at.what);
            }
            k.order = order;
            k.tabToResult = await active(page, () => document.activeElement.getAttribute('data-result'));
            k.focusRing = await active(page, () => { const s = getComputedStyle(document.activeElement); return s.outlineStyle !== 'none' && parseFloat(s.outlineWidth) >= 2 ? `${s.outlineWidth} ${s.outlineStyle}` : 'NONE'; });
            await page.keyboard.press('Tab');
            k.firstInside = await active(page, () => (document.activeElement.textContent || '').trim().replace(/\s+/g, ' ').slice(0, 40));
            // On a phone the "open all" button comes first; in both layouts the next source line is a button.
            await page.focus('[data-result="ql-ledger"] .src-btn');
            k.srcName = await active(page, () => (document.activeElement.textContent || '').trim().replace(/\s+/g, ' '));
            await page.keyboard.press('Enter');
            k.srcOpens = await active(page, () => { const b = document.activeElement; const q = document.getElementById(b.getAttribute('aria-controls')); return b.matches('.src-btn') && b.getAttribute('aria-expanded') === 'true' && !q.hidden && q.textContent.length > 40; });
            k.quoteFont = await active(page, () => getComputedStyle(document.querySelector('.cited:not([hidden]) p')).fontFamily.split(',')[0].replace(/["']/g, ''));
            await page.keyboard.press('Enter');
            k.srcCloses = await active(page, () => document.activeElement.getAttribute('aria-expanded') === 'false');
            await page.focus('[data-result="ql-ledger"]');
            await page.keyboard.press('j');
            k.j = await active(page, () => document.activeElement.getAttribute('data-result'));
            await page.keyboard.press('e');
            k.e = await active(page, () => { const c = document.activeElement.closest('[data-result]'); const b = [...c.querySelectorAll('.src-btn')]; return b.length > 0 && b.every((x) => x.getAttribute('aria-expanded') === 'true'); });
            k.factsFont = await active(page, () => { const p = document.querySelector('.cited-facts p'); return p ? getComputedStyle(p).fontFamily.split(',')[0].replace(/["']/g, '') : 'NONE'; });
            k.outLinks = await active(page, () => [...document.querySelectorAll('.acts a, .rest-head a')].every((a) => a.target === '_blank' && /noopener/.test(a.rel) && /opens in a new tab/.test(a.getAttribute('aria-label'))));
            // The list at the top: a row is a link that moves the focus to its job, a card or a row of the lists below.
            await page.focus('.index a');
            await page.keyboard.press('Enter');
            await page.waitForTimeout(60);
            k.jump = await active(page, () => document.activeElement.id);
            await page.focus('.index .ix-rest a');
            await page.keyboard.press('Enter');
            await page.waitForTimeout(60);
            k.jumpRest = await active(page, () => (document.activeElement.matches('.rest-item') ? document.activeElement.id : 'NO'));
            if (k.jump !== 'job-ql-ledger' || k.jumpRest !== 'job-qn-backend') problems.push(`INDEX ${width}: ${JSON.stringify({ jump: k.jump, jumpRest: k.jumpRest })}`);
            f.keys[`result ${width}`] = k;
            if (!k.jNeedsFocus || !k.tabToResult || k.focusRing === 'NONE' || !k.srcOpens || !k.srcCloses || !k.j || k.j === 'ql-ledger' || !k.e || k.quoteFont !== 'Newsreader' || k.factsFont === 'Newsreader' || !k.outLinks) problems.push(`KEYBOARD result ${width}: ${JSON.stringify(k)}`);
          }
          if (view === 'match') {
            // The form: an empty CV is refused in words with the focus in the box; the count is quiet
            // until 90% of the limit; past the limit nothing is cut and the error says by how much.
            const k = {};
            await page.click('.go .btn-solid');
            await page.waitForTimeout(60);
            k.emptyRefused = await active(page, () => { const t = document.querySelector('[data-cv]'), e = document.getElementById('cv-error'); return document.activeElement === t && t.getAttribute('aria-invalid') === 'true' && !e.hidden && e.getAttribute('role') === 'alert' && t.getAttribute('aria-describedby').includes('cv-error'); });
            k.emptyWords = await active(page, () => document.getElementById('cv-error').textContent);
            await page.fill('[data-cv]', 'x'.repeat(13499));
            k.countQuiet = await active(page, () => document.getElementById('cv-count').hidden && document.getElementById('cv-error').hidden);
            await page.fill('[data-cv]', 'x'.repeat(13500));
            k.countAt = await active(page, () => (document.getElementById('cv-count').hidden ? 'HIDDEN' : document.getElementById('cv-count').textContent));
            await page.fill('[data-cv]', 'x'.repeat(15001));
            k.overKept = await active(page, () => document.querySelector('[data-cv]').value.length);
            k.overWords = await active(page, () => (document.getElementById('cv-error').hidden ? 'HIDDEN' : document.getElementById('cv-error').textContent));
            await page.fill('[data-cv]', 'x'.repeat(15000));
            k.atLimitOk = await active(page, () => document.getElementById('cv-error').hidden && !document.querySelector('[data-cv]').hasAttribute('aria-invalid'));
            f.keys[`form ${width}`] = k;
            if (!k.emptyRefused || !k.countQuiet || k.countAt === 'HIDDEN' || k.overKept !== 15001 || k.overWords === 'HIDDEN' || !k.atLimitOk) problems.push(`FORM ${width}: ${JSON.stringify(k)}`);
          }
          if (view === 'match-limit-ip') {
            // A refused button stays in the tab order, says why, and starts nothing.
            const k = {};
            await page.focus('.go .btn-solid');
            k.focusable = await active(page, () => document.activeElement.matches('[aria-disabled="true"]'));
            await page.keyboard.press('Enter');
            await page.waitForTimeout(60);
            k.startsNothing = await active(page, () => location.hash === '#match-limit-ip' && !document.querySelector('.steps'));
            k.focusOnNotice = await active(page, () => document.activeElement.id === 'banner');
            f.keys[`limit ${width}`] = k;
            if (!k.focusable || !k.startsNothing || !k.focusOnNotice) problems.push(`LIMIT ${width}: ${JSON.stringify(k)}`);
          }
          if (view === 'parsed') {
            // The parsed search: a chip the model set says so in its name; switching it off keeps it in place.
            const k = {};
            k.chipName = await active(page, () => document.querySelector('.chip[data-by="model"]').getAttribute('aria-label'));
            const order = [];
            for (let i = 0; i < 40; i += 1) {
              await page.keyboard.press('Tab');
              const at = await active(page, () => { const a = document.activeElement; return { result: a.matches('[data-result]'), what: a.matches('[data-search-input]') ? 'search box' : (a.getAttribute('aria-label') || a.textContent || '').trim().replace(/\s+/g, ' ').slice(0, 44) }; });
              if (at.result) break;
              order.push(at.what);
            }
            k.order = order;
            await page.focus('.chip[data-by="model"]');
            await page.keyboard.press('Enter');
            await page.waitForTimeout(60);
            k.offStays = await active(page, () => { const c = document.querySelector('.chip[data-by="model"]'); return c.getAttribute('aria-pressed') === 'false' && document.activeElement === c && document.querySelectorAll('.chip[data-by="model"]').length === 4; });
            f.keys[`parsed ${width}`] = k;
            if (!/read from your sentence/.test(k.chipName) || !k.offStays) problems.push(`PARSED ${width}: ${JSON.stringify(k)}`);
          }
        }
        await context.close();
      }
    }
  }
  if (f.longestReduced > 10) problems.push(`MOTION: a ${f.longestReduced} ms transition survives prefers-reduced-motion`);
  if (f.pinned.size) problems.push(`PINNED: ${[...f.pinned].join(', ')}`);
  if (f.smallestText < 12) problems.push(`TEXT SIZE: ${f.smallestText} px text in the product`);

  // Reflow: no horizontal scrolling at 320 px, nor at 640 px (a 1280 px window zoomed to 200%).
  const reflow = {};
  for (const width of REFLOW_WIDTHS) {
    const context = await browser.newContext({ viewport: { width, height: 800 }, deviceScaleFactor: 1, colorScheme: 'light' });
    const page = await context.newPage();
    await watch(context, page);
    reflow[width] = { views: 0, overflow: 0, minTap: Infinity };
    for (const view of VIEWS) {
      await open(page, view);
      // Every citation open, where there are any: the longest lines of the page are inside them.
      await page.evaluate(() => document.querySelectorAll('.src-btn[aria-expanded="false"]').forEach((b) => b.click()));
      const m = await page.evaluate(measure, MIN_TAP);
      reflow[width].views += 1;
      reflow[width].minTap = Math.min(reflow[width].minTap, m.minTapSeen);
      if (m.scrollWidth > m.innerWidth) { reflow[width].overflow += 1; problems.push(`OVERFLOW ${view}-${width}: scrollWidth ${m.scrollWidth} > ${m.innerWidth}`); }
      if (width === 320) for (const s of m.small) problems.push(`TAP ${view}-320: ${s}`);
    }
    await context.close();
  }

  // The wait, run for real once: the three steps in order, the clock counting, then the result with the focus on its heading.
  const wait = {};
  {
    const context = await browser.newContext({ viewport: { width: 360, height: 800 }, deviceScaleFactor: 1, colorScheme: 'light' });
    const page = await context.newPage();
    await watch(context, page);
    await open(page, 'match-filled');
    await page.focus('.go .btn-solid');
    await page.keyboard.press('Enter');
    await page.waitForTimeout(150);
    wait.focusOnHeading = await active(page, () => document.activeElement.tagName === 'H1' && document.activeElement.textContent === 'Matching your CV');
    wait.first = await active(page, () => document.querySelector('.step[aria-current="step"] b').textContent);
    wait.live1 = await active(page, () => document.getElementById('step-live').textContent);
    await page.waitForTimeout(2600);
    wait.third = await active(page, () => document.querySelector('.step[aria-current="step"] b').textContent);
    wait.clock = await active(page, () => document.querySelector('[data-clock]').textContent);
    wait.noBar = await active(page, () => !document.querySelector('progress,[role=progressbar]') && !/%/.test(document.querySelector('.steps').textContent));
    await page.click('[data-act="cancel"]');
    await page.waitForTimeout(100);
    wait.cancel = await active(page, () => location.hash === '#match-cancelled' && document.querySelector('[data-cv]').value.length > 100 && document.activeElement.id === 'banner');
    await page.click('.go .btn-solid');
    await page.waitForTimeout(6600);
    wait.result = await active(page, () => location.hash === '#match-result' && document.activeElement.tagName === 'H1');
    if (!wait.focusOnHeading || wait.first !== 'Reading your CV' || wait.third !== 'Writing the reasons' || !/running · \d+ s/.test(wait.clock) || !wait.noBar || !wait.cancel || !wait.result) problems.push(`WAIT: ${JSON.stringify(wait)}`);
    await context.close();
  }
  await browser.close();

  const lines = [];
  lines.push('Design 10 mock (CV match, and search with parsed filters): measured checks', `Generated by screenshot.cjs. ${VIEWS.length} views at ${WIDTHS.join(' and ')} px in ${THEMES.join(' and ')}; overflow also at ${REFLOW_WIDTHS.join(' and ')} px, with every citation open.`, '');
  lines.push(`Problems (overflow at any width, tap targets under ${MIN_TAP} px at 320 and 360 px, text contrast under ${MIN_TEXT}:1, non-text under ${MIN_NON_TEXT}:1, any request,`, `script errors, keyboard, the form, the wait, markup made from untrusted text, text under 12 px, motion under prefers-reduced-motion, anything sticky or fixed): ${new Set(problems).size}`);
  for (const p of [...new Set(problems)]) lines.push(`  ${p}`);

  const textMin = (theme) => Math.min(...[...pairs.entries()].filter(([k]) => k.startsWith(`${theme}|`)).map(([, v]) => v.ratio), ...[...textTokens.entries()].filter(([k]) => k.startsWith(`${theme}|`)).map(([, v]) => v.ratio));
  const nonMin = (theme) => Math.min(...[...nonText.entries()].filter(([k]) => k.startsWith(`${theme}|`)).map(([, v]) => v.ratio));
  lines.push('', 'Against Design 07\'s final mock (../07-search/final/measurements.txt)');
  lines.push('measure                                              Design 07        Design 10');
  const row = (label, a, b) => lines.push(`${label.padEnd(52)} ${String(a).padEnd(16)} ${b}`);
  row('first job title y at 360 px, parsed search', `${D07.parsedTitle360} px`, `${f.titleY['parsed-360']} px`);
  row('first job title y at 1280 px, parsed search', `${D07.resultsTitle1280} px (results)`, `${f.titleY['parsed-1280']} px`);
  row('smallest tap target at 360 px', `${D07.minTap} px`, `${Math.round(f.minTap360)} px`);
  row('smallest text in the product', '12 px', `${f.smallestText} px`);
  row('longest transition / under reduced motion', `${D07.longest} ms / 0 ms`, `${f.longest} ms / ${f.longestReduced} ms`);
  row('lowest text contrast, light / dark', `${D07.textMin.light.toFixed(2)} / ${D07.textMin.dark.toFixed(2)}`, `${textMin('light').toFixed(2)} / ${textMin('dark').toFixed(2)}`);
  row('lowest non-text contrast, light / dark', `${D07.nonTextMin.light.toFixed(2)} / ${D07.nonTextMin.dark.toFixed(2)}`, `${nonMin('light').toFixed(2)} / ${nonMin('dark').toFixed(2)}`);
  row(':root tokens (the three font variables aside)', String(D07.rootTokens), String(f.rootTokens));
  row('views', '18', String(VIEWS.length));
  row('file size', '110.2 KB', `${(f.size / 1024).toFixed(1)} KB, fonts embedded`);

  lines.push('', 'Page length and first job title (light). The mock\'s own bar adds 92 px of bottom padding to every page.');
  lines.push('view                    360 px: height  first title y    1280 px: height  first title y');
  for (const view of VIEWS) lines.push(`${view.padEnd(23)} ${`${f.height[`${view}-360`]} px`.padEnd(15)} ${`${f.titleY[`${view}-360`] ?? '-'}`.padEnd(16)} ${`${f.height[`${view}-1280`]} px`.padEnd(16)} ${f.titleY[`${view}-1280`] ?? '-'}`);

  lines.push('', 'The list of jobs at the top of a result (review round 1): its height with its margins, and the first job title before and after');
  lines.push('view              width    rows  row height     list height  where                       first title y');
  for (const [key, ix] of Object.entries(f.index)) {
    const width = key.endsWith('-1280') ? 1280 : 360, view = key.replace(/-(360|1280)$/, '');
    const before = view === 'match-result' ? ` (was ${width === 360 ? ROUND0.title360 : ROUND0.title1280} without the list and the "removed" line)` : '';
    lines.push(`${view.padEnd(17)} ${`${width} px`.padEnd(8)} ${String(ix.rows).padEnd(5)} ${`${ix.minRow} to ${ix.maxRow} px`.padEnd(14)} ${`${ix.height} px`.padEnd(12)} ${(ix.beside ? 'in the margin, beside the head' : 'in the column, under the head').padEnd(30)}${f.titleY[key] ?? '-'}${before}`);
  }
  lines.push(`match-result page height: ${f.height['match-result-360']} px at 360 px (was ${ROUND0.height360}), ${f.height['match-result-1280']} px at 1280 px (was ${ROUND0.height1280}). Reasons are one paragraph each now (what PR 10a returns); the pair layout is #match-pairs: ${f.height['match-pairs-360']} px and ${f.height['match-pairs-1280']} px.`);
  lines.push('', 'A citation shorter than its passage (#match-sentences) marks the cited part; a whole passage (#match-cited) and the facts passage carry no mark');
  for (const [key, mk] of Object.entries(f.marks)) lines.push(`${key.padEnd(22)} marked parts in open ad passages: ${mk.ad}   captions that say so: ${mk.says}   marks in the facts passage: ${mk.facts}`);

  lines.push('', `Sticky or fixed elements in the product (the mock's own bar, toast and skip link aside): ${f.pinned.size ? [...f.pinned].join(', ') : 'none. Everything scrolls with the page.'}`);
  lines.push('', 'Reflow (WCAG 1.4.10 and 1.4.4): horizontal overflow, every citation open');
  for (const [w, r] of Object.entries(reflow)) lines.push(`${String(w).padEnd(5)} px  ${r.views} views, ${r.overflow} with horizontal scrolling${Number(w) === 320 ? `, smallest tap target ${Math.round(r.minTap)} px` : ' (a 1280 px window at 200% zoom)'}`);

  lines.push('', 'Keyboard and behaviour (light)');
  const yn = (v) => (v ? 'yes' : 'NO');
  for (const [name, k] of Object.entries(f.keys)) {
    if (name.startsWith('result')) {
      lines.push(`${name.padEnd(12)} j with no job focused does nothing: ${yn(k.jNeedsFocus)}   Tab reaches: ${k.tabToResult || 'NO'}   focus ring: ${k.focusRing}   j: ${k.j || 'NO'}   e opens every citation of the job: ${yn(k.e)}`);
      lines.push(`             a source line "${k.srcName}" opens its passage on Enter and keeps the focus: ${yn(k.srcOpens)}   closes again: ${yn(k.srcCloses)}`);
      lines.push(`             typeface of an ad passage: ${k.quoteFont}   of the facts passage: ${k.factsFont}   every link to an ad opens a new tab and says so: ${yn(k.outLinks)}`);
      lines.push(`             Tab order before the first job: ${k.order.join(' > ')}   then inside it: ${k.firstInside}`);
      lines.push(`             Enter on the first row of the list moves the focus to: ${k.jump}   on the first "Not a fit" row: ${k.jumpRest}`);
    } else if (name.startsWith('form')) {
      lines.push(`${name.padEnd(12)} empty CV refused with aria-invalid, role=alert and the focus in the box: ${yn(k.emptyRefused)} ("${k.emptyWords}")`);
      lines.push(`             count hidden at 13,499 characters: ${yn(k.countQuiet)}   shown at 13,500: "${k.countAt}"   15,001 pasted, kept: ${k.overKept} ("${k.overWords}")   15,000 is valid: ${yn(k.atLimitOk)}`);
    } else if (name.startsWith('limit')) {
      lines.push(`${name.padEnd(12)} the refused button takes the focus: ${yn(k.focusable)}   Enter starts nothing: ${yn(k.startsNothing)}   and moves the focus to the notice: ${yn(k.focusOnNotice)}`);
    } else {
      lines.push(`${name.padEnd(12)} a model-set chip is named "${k.chipName}"   switched off, it stays in place with the focus: ${yn(k.offStays)}`);
      lines.push(`             Tab order before the first result: ${k.order.join(' > ')}`);
    }
  }
  lines.push('', 'The wait, run once at 360 px (the mock\'s wait is about 6 s)');
  lines.push(`focus moves to the heading "Matching your CV": ${yn(wait.focusOnHeading)}   first step running: ${wait.first}   announced: "${wait.live1}"   after 2.7 s: ${wait.third}, "${wait.clock}"`);
  lines.push(`no progress bar and no percentage: ${yn(wait.noBar)}   Cancel brings back the form with the CV and the focus on the notice: ${yn(wait.cancel)}   the result arrives with the focus on its heading: ${yn(wait.result)}`);

  lines.push('', 'Text from the model or the ad that could become markup (the stress views carry <script>, <img onerror> and <b> in such text)');
  lines.push(`elements made from it, all views: ${f.injected}`);
  lines.push('', 'Requests and script errors (every request except the file itself is blocked and counted)');
  lines.push(`requests: ${[...f.requests].join(', ') || 'none'}   embedded typefaces loaded in every view: ${yn(f.fontsOk)}   errors: ${f.errors.length ? [...new Set(f.errors)].join(' | ') : 'none'}`);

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
