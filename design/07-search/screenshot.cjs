// Screenshots and measured checks for the design 07 mocks.
//
// Run (Playwright lives outside the repo, so the root stays free of package.json and node_modules):
//   mkdir -p /tmp/pw && cd /tmp/pw && npm init -y && npm i playwright sharp && npx playwright install chromium \
//     && NODE_PATH=/tmp/pw/node_modules node <repo>/design/07-search/screenshot.cjs
//
// Writes checks.txt: horizontal overflow, tap targets under 44 px, and the contrast ratio of every
// text/background pair found in the rendered pages. The checks always cover every state of both
// directions at both widths and in both themes.
//
// PNGs are named <direction>-<state>-<width>-<theme>.png (deviceScaleFactor 2):
//   (no flag)      the committed set only (COMMITTED below, 19 files) into screenshots/
//   --all          also every state of both directions, plus the focus shots, into screenshots/all/,
//                  which is git-ignored (design/07-search/.gitignore): 116 files, about 20 MB
//   --checks-only  no PNGs
// The repo keeps only the shots a reviewer reads; any other state is one --all run away.
// sharp is optional: when present, PNGs are palette-compressed (same pixels, about 60% smaller).
//
// CommonJS on purpose: NODE_PATH lets require() find Playwright outside the repo, and ESM imports
// ignore NODE_PATH. Hence the lint exception below.
/* eslint-disable @typescript-eslint/no-require-imports */
const { chromium } = require('playwright');
const fs = require('node:fs');
const path = require('node:path');
const { pathToFileURL } = require('node:url');

let sharp = null;
try { sharp = require('sharp'); } catch { /* optional */ }

const HERE = __dirname;
const SHOTS = path.join(HERE, 'screenshots');
const SHOTS_ALL = path.join(SHOTS, 'all');
const CHECKS_ONLY = process.argv.includes('--checks-only');
const ALL = process.argv.includes('--all');
const WIDTHS = [360, 1280];
const THEMES = ['light', 'dark'];
const STATES = ['home', 'results', 'results-hood', 'chip-edit', 'filters-not-parsed', 'text-only', 'budget',
  'ip-limit', 'loading', 'empty', 'error', 'panel-variants'];
const DIRECTIONS = { a: [...STATES, 'editors'], b: STATES };
// The shots kept in git: A's key states at both widths in light, A's results in dark, and B's
// results and open panel. Every clone carries these, so the list stays short.
const COMMITTED = new Set([
  ...['home', 'results', 'results-hood', 'chip-edit', 'filters-not-parsed', 'empty', 'focus-chip']
    .flatMap((state) => WIDTHS.map((width) => `a-${state}-${width}-light`)),
  'a-results-360-dark', 'a-results-1280-dark',
  'b-results-360-light', 'b-results-1280-light', 'b-results-hood-1280-light',
]);
const wanted = (name) => !CHECKS_ONLY && (ALL || COMMITTED.has(name));
const MIN_TEXT = 4.5;
const MIN_NON_TEXT = 3;
const MIN_TAP = 44;

// Non-text pairs (WCAG 1.4.11, 3:1): control borders, the focus ring, chart marks. Read from the tokens.
const NON_TEXT = [
  ['--c-control', '--c-bg'], ['--c-control', '--c-raised'], ['--c-control', '--c-chip'], ['--c-control', '--c-field'],
  ['--c-focus', '--c-bg'], ['--c-focus', '--c-raised'], ['--c-focus', '--c-ink'],
  ['--c-notice', '--c-raised'], ['--c-error', '--c-raised'], ['--c-bar', '--c-raised'],
  ['--c-vector', '--c-surface'], ['--c-textsearch', '--c-surface'],
];

/** Runs in the page: every visible text run of the shown screen, with its colour and effective background. */
function measure(minTap) {
  const root = document.querySelector('.screen:target') || document.querySelector('.screen:has(:target)') || document.querySelector('#home');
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
    return r.width > 1 && r.height > 1; // drops .sr-only
  };
  const texts = [];
  const add = (el, colour, sample, kind) => {
    const bg = bgOf(el);
    const fg = over(parse(colour), bg);
    const cs = getComputedStyle(el);
    texts.push({ fg: hex(fg), bg: hex(bg), ratio: ratio(fg, bg), px: parseFloat(cs.fontSize), weight: cs.fontWeight, sample: sample.trim().replace(/\s+/g, ' ').slice(0, 40), kind });
  };
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  for (let n = walker.nextNode(); n; n = walker.nextNode()) {
    if (!n.nodeValue.trim()) continue;
    const el = n.parentElement;
    if (!shown(el) || el.closest('datalist,option,style,script')) continue;
    add(el, getComputedStyle(el).color, n.nodeValue, 'text');
  }
  for (const el of root.querySelectorAll('input:not([type=checkbox]):not([type=radio]),textarea,select')) {
    if (!shown(el)) continue;
    if (el.value) add(el, getComputedStyle(el).color, el.value, 'field value');
    else if (el.placeholder) add(el, getComputedStyle(el, '::placeholder').color, el.placeholder, 'placeholder');
  }
  const small = [];
  for (const el of root.querySelectorAll('a[href],button,summary,select,textarea,input')) {
    if (!shown(el)) continue;
    const box = (el.matches('input[type=checkbox],input[type=radio]') ? el.closest('label') : el).getBoundingClientRect();
    if (box.width < minTap - 0.5 || box.height < minTap - 0.5) {
      small.push(`${el.tagName.toLowerCase()}.${el.className || '-'} "${(el.textContent || el.value || '').trim().slice(0, 24)}" ${Math.round(box.width)}x${Math.round(box.height)}`);
    }
  }
  const rs = getComputedStyle(document.documentElement);
  const tokens = {};
  for (const name of ['--c-bg', '--c-raised', '--c-surface', '--c-chip', '--c-field', '--c-ink', '--c-control', '--c-focus', '--c-notice', '--c-error', '--c-bar', '--c-vector', '--c-textsearch']) {
    tokens[name] = rs.getPropertyValue(name).trim();
  }
  return { texts, small, tokens, scrollWidth: document.documentElement.scrollWidth, innerWidth: window.innerWidth };
}

const hexLum = (h) => {
  const n = parseInt(h.slice(1), 16);
  const lin = (v) => { v /= 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; };
  return 0.2126 * lin(n >> 16) + 0.7152 * lin((n >> 8) & 255) + 0.0722 * lin(n & 255);
};
const hexRatio = (a, b) => { const x = hexLum(a), y = hexLum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };

(async () => {
  if (!CHECKS_ONLY) fs.mkdirSync(ALL ? SHOTS_ALL : SHOTS, { recursive: true });
  const browser = await chromium.launch();
  const pairs = new Map();      // direction|theme|fg|bg -> { ratio, count, sample, px }
  const nonText = new Map();    // direction|theme|fg token|bg token -> ratio
  const problems = [];
  let shots = 0;
  const save = async (name, take) => {
    if (!wanted(name)) return;
    const buffer = await take();
    const out = sharp ? await sharp(buffer).png({ palette: true, effort: 10, dither: 0 }).toBuffer() : buffer;
    if (COMMITTED.has(name)) fs.writeFileSync(path.join(SHOTS, `${name}.png`), out);
    if (ALL) fs.writeFileSync(path.join(SHOTS_ALL, `${name}.png`), out);
    shots += 1;
  };

  for (const [dir, states] of Object.entries(DIRECTIONS)) {
    const file = pathToFileURL(path.join(HERE, `direction-${dir}.html`)).href;
    for (const theme of THEMES) {
      for (const width of WIDTHS) {
        const context = await browser.newContext({ viewport: { width, height: 800 }, deviceScaleFactor: 2, colorScheme: theme, reducedMotion: 'reduce' });
        const page = await context.newPage();
        for (const state of states) {
          await page.goto('about:blank');
          await page.goto(`${file}#${state}`);
          const name = `${dir}-${state}-${width}-${theme}`;
          const m = await page.evaluate(measure, MIN_TAP);
          if (m.scrollWidth > m.innerWidth) problems.push(`OVERFLOW ${name}: scrollWidth ${m.scrollWidth} > ${m.innerWidth}`);
          for (const s of m.small) problems.push(`TAP ${name}: ${s}`);
          for (const t of m.texts) {
            const key = `${dir}|${theme}|${t.fg}|${t.bg}`;
            const prev = pairs.get(key);
            if (!prev) pairs.set(key, { ratio: t.ratio, count: 1, sample: t.sample, px: t.px, kind: t.kind });
            else { prev.count += 1; prev.px = Math.min(prev.px, t.px); }
            if (t.ratio < MIN_TEXT) problems.push(`CONTRAST ${name}: ${t.fg} on ${t.bg} = ${t.ratio.toFixed(2)} "${t.sample}"`);
          }
          for (const [fg, bg] of NON_TEXT) {
            if (!m.tokens[fg] || !m.tokens[bg]) continue;
            const r = hexRatio(m.tokens[fg], m.tokens[bg]);
            nonText.set(`${dir}|${theme}|${fg}|${bg}`, { r, fg: m.tokens[fg], bg: m.tokens[bg] });
            if (r < MIN_NON_TEXT) problems.push(`NON-TEXT ${dir} ${theme}: ${fg} on ${bg} = ${r.toFixed(2)}`);
          }
          // A's open panel sits under the same cards as #results, so only the panel is shot.
          const panelOnly = dir === 'a' && state === 'results-hood';
          await save(name, () => (panelOnly
            ? page.locator('.screen:target .hood').screenshot({ animations: 'disabled' })
            : page.screenshot({ fullPage: true, animations: 'disabled' })));
          if (state === 'results') {
            // Keyboard focus, reached with the Tab key so :focus-visible applies as it would for a user.
            for (const [label, selector] of [['chip', '.chip-edit, .filter-summary'], ['action', '.actions .btn-primary']]) {
              const focusName = `${dir}-focus-${label}-${width}-${theme}`;
              if (!wanted(focusName)) continue;
              for (let i = 0; i < 40; i += 1) {
                await page.keyboard.press('Tab');
                if (await page.evaluate((sel) => document.activeElement.matches(sel), selector)) break;
              }
              await save(focusName, () => page.screenshot({ animations: 'disabled' }));
            }
          }
        }
        await context.close();
      }
    }
  }
  await browser.close();

  const lines = [];
  lines.push('Design 07 mocks: measured checks', `Generated by screenshot.cjs. Viewports ${WIDTHS.join(' and ')} px, themes ${THEMES.join(' and ')}.`, '');
  lines.push(`Problems (overflow, tap targets under ${MIN_TAP} px, text contrast under ${MIN_TEXT}:1, non-text under ${MIN_NON_TEXT}:1): ${problems.length}`);
  for (const p of problems) lines.push(`  ${p}`);
  lines.push('', 'Text contrast, every foreground/background pair found in the rendered pages (WCAG 1.4.3, 4.5:1)');
  lines.push('direction  theme  text      on        ratio   runs  smallest  example');
  for (const [key, v] of [...pairs.entries()].sort((a, b) => a[0].split('|').slice(0, 2).join().localeCompare(b[0].split('|').slice(0, 2).join()) || a[1].ratio - b[1].ratio)) {
    const [dir, theme, fg, bg] = key.split('|');
    lines.push(`${dir.toUpperCase().padEnd(10)} ${theme.padEnd(6)} ${fg}   ${bg}   ${v.ratio.toFixed(2).padStart(5)}   ${String(v.count).padStart(4)}  ${`${v.px}px`.padEnd(8)}  ${v.kind === 'text' ? '' : `[${v.kind}] `}${v.sample}`);
  }
  lines.push('', 'Non-text contrast from the colour tokens (WCAG 1.4.11, 3:1): control borders, focus ring, status rules, chart marks');
  lines.push('direction  theme  token (value)                 on token (value)            ratio');
  for (const [key, v] of nonText) {
    const [dir, theme, fg, bg] = key.split('|');
    lines.push(`${dir.toUpperCase().padEnd(10)} ${theme.padEnd(6)} ${`${fg} (${v.fg})`.padEnd(29)} ${`${bg} (${v.bg})`.padEnd(27)} ${v.r.toFixed(2).padStart(5)}`);
  }
  fs.writeFileSync(path.join(HERE, 'checks.txt'), lines.join('\n') + '\n');
  console.log(`${shots} screenshots, ${pairs.size} text pairs, ${problems.length} problems. See checks.txt.`);
  process.exitCode = problems.length ? 1 : 0;
})();
