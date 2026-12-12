// Screenshots and measured checks for the design 07 round-3 mocks (Margin, Trace, Braid).
//
// Run with any Playwright that has Chromium (it is not a dependency of this repo, so the root stays
// free of it). If Playwright is installed globally:
//   NODE_PATH="$(npm root -g)" node design/07-search/round-3/screenshot.cjs
//
// Always writes measurements.txt: per direction and theme, the contrast of every text/background
// pair found in the rendered pages, tap targets under 44 px at 360 px, horizontal overflow, the
// y-position of the first job title at 360 px, the longest transition, what the keyboard does,
// every remote request, console errors and the file size.
//
// PNGs are named <direction>-<view>-<width>-<theme>.png (deviceScaleFactor 2):
//   (no flag)       the committed set only (COMMITTED below) into screenshots/
//   --all           also every view of every direction at both widths and themes into
//                   screenshots/all/, which is git-ignored (.gitignore beside this file)
//   --checks-only   no PNGs
//   --only <name>   one direction (margin | trace | braid); measurements.txt is not rewritten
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
const SHOTS = path.join(HERE, 'screenshots');
const SHOTS_ALL = path.join(SHOTS, 'all');
const argv = process.argv.slice(2);
const CHECKS_ONLY = argv.includes('--checks-only');
const ALL = argv.includes('--all');
const ONLY = argv.includes('--only') ? argv[argv.indexOf('--only') + 1] : null;
const WIDTHS = [360, 1280];
const THEMES = ['light', 'dark'];
const DIRECTIONS = ['margin', 'trace', 'braid'].filter((d) => !ONLY || d === ONLY);
const VIEWS = ['home', 'results', 'explain', 'results-meaning', 'results-copies', 'loading', 'empty', 'text-only', 'match', 'match-result', 'match-used-up'];
// The shots kept in git, 8 per direction: what a reviewer needs to compare the three. Everything
// else is one --all run away.
const COMMITTED = new Set(['margin', 'trace', 'braid'].flatMap((d) => [
  `${d}-home-1280-light`, `${d}-results-1280-light`, `${d}-results-360-light`, `${d}-explain-1280-dark`,
  `${d}-explain-360-dark`, `${d}-results-copies-360-light`, `${d}-match-result-1280-light`, `${d}-empty-360-dark`,
]));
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
    if (!shown(el) || el.closest('datalist,option,style,script,svg [aria-hidden=true]')) continue;
    const cs = getComputedStyle(el);
    add(el, el instanceof SVGElement ? cs.fill : cs.color, n.nodeValue, 'text');
  }
  for (const el of root.querySelectorAll('input:not([type=checkbox]):not([type=radio]),textarea,select')) {
    if (!shown(el)) continue;
    if (el.value) add(el, getComputedStyle(el).color, el.value, 'field value');
    else if (el.placeholder) add(el, getComputedStyle(el, '::placeholder').color, el.placeholder, 'placeholder');
  }
  // Tap targets. Links inside a sentence are exempt (WCAG 2.5.8's inline exception): mark them data-inline.
  const small = [];
  let minTapSeen = Infinity;
  for (const el of root.querySelectorAll('a[href],button,summary,select,textarea,input,[role=button],[tabindex="0"]')) {
    if (!shown(el) || el.matches('[data-inline],[data-result]') || el.disabled) continue;
    const box = (el.matches('input[type=checkbox],input[type=radio]') ? el.closest('label') || el : el).getBoundingClientRect();
    minTapSeen = Math.min(minTapSeen, box.width, box.height);
    if (box.width < minTap - 0.5 || box.height < minTap - 0.5) {
      small.push(`${el.tagName.toLowerCase()}.${String(el.className).split(' ')[0] || '-'} "${(el.textContent || el.value || el.getAttribute('aria-label') || '').trim().slice(0, 24)}" ${Math.round(box.width)}x${Math.round(box.height)}`);
    }
  }
  const rs = getComputedStyle(document.documentElement);
  const token = (name) => rs.getPropertyValue(name).trim();
  // Non-text pairs (WCAG 1.4.11): control borders and the focus ring on the page and on raised surfaces,
  // plus whatever the direction declares in <meta name="mock:nontext" content="--c-a/--c-b, ...">.
  const pairs = [['--c-control', '--c-bg'], ['--c-control', '--c-surface'], ['--c-focus', '--c-bg'], ['--c-focus', '--c-surface']];
  const meta = document.querySelector('meta[name="mock:nontext"]');
  if (meta) for (const p of meta.content.split(',')) { const [a, b] = p.trim().split('/'); if (a && b) pairs.push([a, b]); }
  const probe = document.createElement('span'); probe.style.display = 'none'; document.body.appendChild(probe);
  const resolve = (v) => { probe.style.color = ''; probe.style.color = v; const c = parse(getComputedStyle(probe).color); return c ? hex(over(c, { r: 255, g: 255, b: 255, a: 1 })) : null; };
  const nonText = pairs.map(([a, b]) => ({ a, b, av: resolve(token(a)), bv: resolve(token(b)) })).filter((p) => p.av && p.bv && token(p.a) && token(p.b))
    .map((p) => { const c = (h) => ({ r: parseInt(h.slice(1, 3), 16), g: parseInt(h.slice(3, 5), 16), b: parseInt(h.slice(5, 7), 16) }); return { ...p, ratio: ratio(c(p.av), c(p.bv)) }; });
  probe.remove();
  // Longest transition or animation on anything in the page, in ms.
  let longest = 0;
  for (const el of root.querySelectorAll('*')) {
    const cs = getComputedStyle(el);
    for (const v of `${cs.transitionDuration},${cs.animationDuration}`.split(',')) { const ms = v.trim().endsWith('ms') ? parseFloat(v) : parseFloat(v) * 1000; if (ms > longest) longest = ms; }
  }
  const title = document.querySelector('[data-job-title]');
  return { texts, small, minTapSeen, nonText, longest, scrollWidth: document.documentElement.scrollWidth, innerWidth: window.innerWidth, titleY: title ? Math.round(title.getBoundingClientRect().top + window.scrollY) : null, rootTokens: [...document.styleSheets].flatMap((s) => { try { return [...s.cssRules]; } catch { return []; } }).filter((r) => r.selectorText === ':root').reduce((n, r) => n + r.style.length, 0) };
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
  const pairs = new Map();      // direction|theme|fg|bg -> { ratio, count, sample, px }
  const nonText = new Map();    // direction|theme|a|b -> { ratio, av, bv }
  const facts = {};             // direction -> measurements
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

  for (const dir of DIRECTIONS) {
    const filePath = path.join(HERE, `direction-${dir}.html`);
    if (!fs.existsSync(filePath)) { problems.push(`MISSING direction-${dir}.html`); continue; }
    const file = pathToFileURL(filePath).href;
    const f = facts[dir] = { size: fs.statSync(filePath).size, titleY: {}, longest: 0, longestReduced: 0, minTap360: Infinity, remote: new Set(), errors: [], keys: {}, rootTokens: 0 };
    for (const theme of THEMES) {
      for (const width of WIDTHS) {
        for (const reducedMotion of width === 360 && theme === 'light' ? ['no-preference', 'reduce'] : ['no-preference']) {
          const context = await browser.newContext({ viewport: { width, height: 800 }, deviceScaleFactor: 2, colorScheme: theme, reducedMotion });
          const page = await context.newPage();
          page.on('request', (r) => { const u = new URL(r.url()); if (u.protocol !== 'file:' && u.protocol !== 'data:' && u.protocol !== 'about:') { f.remote.add(u.host); if (!FONT_HOSTS.has(u.host)) problems.push(`REMOTE ${dir}: ${r.url().slice(0, 100)}`); } });
          page.on('pageerror', (e) => { f.errors.push(String(e.message).slice(0, 120)); problems.push(`ERROR ${dir}: ${String(e.message).slice(0, 120)}`); });
          page.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) f.errors.push(m.text().slice(0, 120)); });
          for (const view of VIEWS) {
            await page.goto('about:blank');
            await page.goto(`${file}#${view}`, { waitUntil: 'load' });
            await page.evaluate(() => document.fonts.ready);
            await page.waitForTimeout(view === 'loading' ? 60 : 120);
            const name = `${dir}-${view}-${width}-${theme}`;
            const m = await page.evaluate(measure, MIN_TAP);
            if (reducedMotion === 'reduce') { f.longestReduced = Math.max(f.longestReduced, m.longest); continue; }
            f.longest = Math.max(f.longest, m.longest);
            f.rootTokens = m.rootTokens;
            if (m.scrollWidth > m.innerWidth) problems.push(`OVERFLOW ${name}: scrollWidth ${m.scrollWidth} > ${m.innerWidth}`);
            if (width === 360) { f.minTap360 = Math.min(f.minTap360, m.minTapSeen); for (const s of m.small) problems.push(`TAP ${name}: ${s}`); }
            if (view === 'results') f.titleY[`${width}-${theme}`] = m.titleY;
            for (const t of m.texts) {
              const key = `${dir}|${theme}|${t.fg}|${t.bg}`;
              const prev = pairs.get(key);
              if (!prev) pairs.set(key, { ratio: t.ratio, count: 1, sample: t.sample, px: t.px, kind: t.kind });
              else { prev.count += 1; prev.px = Math.min(prev.px, t.px); }
              if (t.ratio < MIN_TEXT) problems.push(`CONTRAST ${name}: ${t.fg} on ${t.bg} = ${t.ratio.toFixed(2)} "${t.sample}"`);
            }
            for (const p of m.nonText) {
              nonText.set(`${dir}|${theme}|${p.a}|${p.b}`, p);
              if (p.ratio < MIN_NON_TEXT) problems.push(`NON-TEXT ${dir} ${theme}: ${p.a} (${p.av}) on ${p.b} (${p.bv}) = ${p.ratio.toFixed(2)}`);
            }
            // The mock's view switcher is fixed to the viewport, so a full-page capture would paint it
            // across the middle of the page. It is measured above and hidden only for the picture.
            await save(name, async () => {
              const hide = await page.addStyleTag({ content: '.mockbar{display:none!important}' });
              const shot = await page.screenshot({ fullPage: true, animations: 'disabled' });
              await hide.evaluate((el) => el.remove());
              return shot;
            });
            if (view === 'results' && theme === 'light') {
              // What the keyboard does: "/" focuses the search box, Tab reaches a result, j moves on, e explains it.
              const k = {};
              await page.keyboard.press('/');
              k.slash = await page.evaluate(() => document.activeElement.matches('[data-search-input]'));
              await page.keyboard.press('Escape');
              for (let i = 0; i < 60; i += 1) { await page.keyboard.press('Tab'); if (await page.evaluate(() => document.activeElement.matches('[data-result]'))) break; }
              k.tabToResult = await page.evaluate(() => document.activeElement.getAttribute('data-result'));
              k.focusRing = await page.evaluate(() => { const s = getComputedStyle(document.activeElement); return s.outlineStyle !== 'none' && parseFloat(s.outlineWidth) >= 2 ? `${s.outlineWidth} ${s.outlineStyle}` : s.boxShadow !== 'none' ? 'box-shadow' : 'NONE'; });
              await save(`${dir}-focus-${width}-${theme}`, () => page.screenshot({ animations: 'disabled' }));
              await page.keyboard.press('j');
              k.j = await page.evaluate(() => document.activeElement.getAttribute('data-result'));
              await page.keyboard.press('e');
              await page.waitForTimeout(250);
              k.e = await page.evaluate(() => { const c = document.activeElement.closest('[data-result]'); return !!c && (c.querySelector('[aria-expanded="true"]') !== null || c.hasAttribute('data-open') || c.getAttribute('aria-expanded') === 'true'); });
              f.keys[width] = k;
              if (!k.slash || !k.tabToResult || !k.j || k.j === k.tabToResult || !k.e || k.focusRing === 'NONE') problems.push(`KEYBOARD ${dir} ${width}: ${JSON.stringify(k)}`);
            }
          }
          await context.close();
        }
      }
    }
    if (f.longestReduced > 10) problems.push(`MOTION ${dir}: a ${f.longestReduced} ms transition survives prefers-reduced-motion`);
  }

  // The compare page embeds each direction in <iframe sandbox="allow-scripts">: an opaque origin, no storage,
  // no popups. This is the check that the mocks still run there, which is how an artifact viewer shows them.
  const sandbox = [];
  const compare = path.join(HERE, 'index.html');
  if (!ONLY && fs.existsSync(compare)) {
    for (const width of WIDTHS) {
      const context = await browser.newContext({ viewport: { width, height: 800 }, deviceScaleFactor: 1 });
      const page = await context.newPage();
      const errors = [];
      page.on('pageerror', (e) => errors.push(String(e.message).slice(0, 120)));
      page.on('request', (r) => { const u = new URL(r.url()); if (u.protocol !== 'file:' && u.protocol !== 'data:' && u.protocol !== 'about:' && !FONT_HOSTS.has(u.host)) problems.push(`REMOTE compare page: ${r.url().slice(0, 100)}`); });
      await page.goto(pathToFileURL(compare).href, { waitUntil: 'load' });
      const m = await page.evaluate(() => ({ scrollWidth: document.documentElement.scrollWidth, innerWidth: window.innerWidth }));
      if (m.scrollWidth > m.innerWidth) problems.push(`OVERFLOW compare page at ${width}: scrollWidth ${m.scrollWidth} > ${m.innerWidth}`);
      if (width === 1280) {
        for (const el of await page.locator('.phone iframe').all()) {
          await el.scrollIntoViewIfNeeded();
          const frame = await (await el.elementHandle()).contentFrame();
          await frame.waitForSelector('[data-result]', { timeout: 10000 }).catch(() => {});
          const before = await frame.locator('[data-result]').count();
          const chip = frame.locator('[data-act="chip"]').first();
          if (await chip.count()) await chip.click();
          await page.waitForTimeout(250);
          const after = await frame.locator('[data-result]').count();
          const name = (await el.getAttribute('src')).replace(/^direction-|\.html.*$/g, '');
          sandbox.push({ name, before, after });
          if (!before || after === before) problems.push(`SANDBOX ${name}: ${before} results, ${after} after switching a chip off`);
        }
      }
      for (const e of errors) problems.push(`ERROR compare page: ${e}`);
      await context.close();
    }
  }
  await browser.close();

  const lines = [];
  lines.push('Design 07, round 3: measured checks', `Generated by screenshot.cjs. Viewports ${WIDTHS.join(' and ')} px, themes ${THEMES.join(' and ')}, ${VIEWS.length} views per direction.`, '');
  lines.push(`Problems (overflow at any width, tap targets under ${MIN_TAP} px at 360 px, text contrast under ${MIN_TEXT}:1, non-text under ${MIN_NON_TEXT}:1,`, `remote requests other than Google Fonts, script errors, keyboard, motion under prefers-reduced-motion): ${problems.length}`);
  for (const p of [...new Set(problems)]) lines.push(`  ${p}`);
  lines.push('', 'Per direction');
  lines.push('direction  file size  first job title y at 360 px (light / dark)  at 1280 px  smallest tap target at 360 px  longest transition  under reduced motion  :root tokens');
  for (const [dir, f] of Object.entries(facts)) {
    lines.push(`${dir.padEnd(10)} ${`${(f.size / 1024).toFixed(1)} KB`.padEnd(10)} ${`${f.titleY['360-light']} px / ${f.titleY['360-dark']} px`.padEnd(43)} ${`${f.titleY['1280-light']} px`.padEnd(11)} ${`${Math.round(f.minTap360)} px`.padEnd(30)} ${`${f.longest} ms`.padEnd(19)} ${`${f.longestReduced} ms`.padEnd(21)} ${f.rootTokens}`);
  }
  lines.push('', 'Keyboard, on the results view (light): "/" focuses the search box; Tab reaches the first result; j moves to the next; e opens its explanation');
  for (const [dir, f] of Object.entries(facts)) for (const [w, k] of Object.entries(f.keys)) lines.push(`${dir.padEnd(10)} ${String(w).padEnd(5)} "/": ${k.slash ? 'yes' : 'NO'}   Tab: ${k.tabToResult || 'NO'}   j: ${k.j || 'NO'}   e: ${k.e ? 'yes' : 'NO'}   focus ring: ${k.focusRing}`);
  lines.push('', 'Remote requests (only Google Fonts is allowed) and script errors');
  for (const [dir, f] of Object.entries(facts)) lines.push(`${dir.padEnd(10)} hosts: ${[...f.remote].join(', ') || 'none'}   errors: ${f.errors.length ? [...new Set(f.errors)].join(' | ') : 'none'}`);
  if (sandbox.length) {
    lines.push('', 'Inside <iframe sandbox="allow-scripts"> on the compare page, from file:// (results shown, then after switching the first chip off)');
    for (const x of sandbox) lines.push(`${x.name.padEnd(10)} ${x.before} results, then ${x.after}`);
  }
  lines.push('', 'Text contrast, every foreground/background pair found in the rendered pages (WCAG 1.4.3, 4.5:1)');
  lines.push('direction  theme  text      on        ratio   runs  smallest  example');
  for (const [key, v] of [...pairs.entries()].sort((a, b) => a[0].split('|').slice(0, 2).join().localeCompare(b[0].split('|').slice(0, 2).join()) || a[1].ratio - b[1].ratio)) {
    const [dir, theme, fg, bg] = key.split('|');
    lines.push(`${dir.padEnd(10)} ${theme.padEnd(6)} ${fg}   ${bg}   ${v.ratio.toFixed(2).padStart(5)}   ${String(v.count).padStart(4)}  ${`${v.px}px`.padEnd(8)}  ${v.kind === 'text' ? '' : `[${v.kind}] `}${v.sample}`);
  }
  lines.push('', 'Non-text contrast from the colour tokens (WCAG 1.4.11, 3:1): control borders, the focus ring, chart marks');
  lines.push('direction  theme  token (value)                 on token (value)            ratio');
  for (const [key, v] of nonText) {
    const [dir, theme] = key.split('|');
    lines.push(`${dir.padEnd(10)} ${theme.padEnd(6)} ${`${v.a} (${v.av})`.padEnd(29)} ${`${v.b} (${v.bv})`.padEnd(27)} ${v.ratio.toFixed(2).padStart(5)}`);
  }
  const report = lines.join('\n') + '\n';
  if (ONLY) console.log(report.split('\nText contrast')[0]);
  else fs.writeFileSync(path.join(HERE, 'measurements.txt'), report);
  console.log(`${shots} screenshots${bytes ? ` (${(bytes / 1048576).toFixed(2)} MB committed set)` : ''}, ${pairs.size} text pairs, ${new Set(problems).size} problems.${ONLY ? '' : ' See measurements.txt.'}`);
  process.exitCode = problems.length ? 1 : 0;
})();
