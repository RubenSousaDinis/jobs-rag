// Screenshots and measured checks of the BUILT /eval and /about pages and the header and footer
// (PR 12b, extended in PR 12c), against a running `next start`, compared with the Design 12 mock
// (../index.html, views #eval and #about-unset, and ../measurements.txt).
//
// Neither page reads a database, so the server needs none:
//   env -u DATABASE_URL pnpm build && pnpm exec next start -p 3412   (/match then shows "not set up")
// Then, with Playwright installed globally:
//   NODE_PATH="$(npm root -g)" node design/12-eval-about/built/screenshot.cjs [--base http://localhost:3412] [--checks-only]
//
// Views:
//   eval         /eval as built from the committed eval/results.json (the mock's #eval)
//   eval-worst   /eval with long strings and 40 more run rows put into the page in the browser, for the
//                overflow checks only: the committed file has no such values
//   eval-head    /eval, pictures clipped to the header ("Eval" is new in PR 12c)
//   eval-foot    /eval, pictures clipped to the footer ("How the search is measured" is new in PR 12c)
//   about        /about as built today: every slot of SITE null, today's User-Agent (the mock's #about-unset)
//   about-worst  /about with the longest plausible values put into the slots in the browser (the
//                mock's #about-worst), for the overflow checks only: the build has no such values
//   match-foot   /match, for the footer every page carries
//
// Writes measurements.txt beside this file and <view>-<width>-<theme>.png into screenshots/. Only the
// views of KEEP are pictured; the pictures of PR 12b's views stay as they were committed.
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
const MOCK_FILE = path.join(HERE, '..', 'index.html');
const argv = process.argv.slice(2);
const BASE = argv.includes('--base') ? argv[argv.indexOf('--base') + 1] : 'http://localhost:3412';
const CHECKS_ONLY = argv.includes('--checks-only');
const SHOT_WIDTHS = [360, 1280];
const CHECK_WIDTHS = [320, 360, 640, 1280];
const THEMES = ['light', 'dark'];
const MIN_TEXT = 4.5;
const MIN_TAP = 44;
const MAX_BYTES = 1_500_000;

const EVAL_IDS = ['standing', 'numbers', 'runs', 'tried', 'questions', 'gold', 'again'];
const ABOUT_IDS = ['what', 'source', 'data', 'takedown', 'code'];
const VIEWS = {
  eval: { path: '/eval', ids: EVAL_IDS },
  'eval-worst': { path: '/eval', ids: EVAL_IDS, worst: 'eval' },
  'eval-head': { path: '/eval', ids: EVAL_IDS, head: true },
  'eval-foot': { path: '/eval', ids: EVAL_IDS, foot: true },
  about: { path: '/about', ids: ABOUT_IDS },
  'about-worst': { path: '/about', ids: ABOUT_IDS, worst: 'about' },
  'match-foot': { path: '/match', ids: [], foot: true },
};
// Pictured and kept in git by PR 12c: /eval, and the header and footer it changed. The rest is measured only.
const KEEP = (view) => ['eval', 'eval-head', 'eval-foot'].includes(view);

/** Runs in the page: long strings and many rows in the built /eval, as the mock's #eval-worst has. */
function fillEvalWorst() {
  const long = 'an-unbroken-label-of-the-longest-plausible-length/vectors-file-0123456789abcdef0123456789abcdef0123456789abcdef.json';
  document.querySelectorAll('.run-line').forEach((p) => p.append(` · vectors ${long}`));
  document.querySelectorAll('.run-c').forEach((c) => { c.textContent = '4482ec4ffffffffffffffffffff+dirty'; });
  const q = document.querySelector('li.q .q-text');
  if (q) q.textContent = 'x'.repeat(240);
  const h = document.querySelector('.entry-h');
  if (h) h.textContent = 'A-title-without-a-single-space-that-runs-on-for-a-long-while-to-test-wrapping';
  const body = document.querySelector('table.runs tbody');
  const first = body?.querySelector('tr');
  if (first) for (let i = 0; i < 40; i += 1) body.appendChild(first.cloneNode(true));
}

/** Runs in the page: the mock's #about-worst values, put into the built page's slots. */
function fillWorst() {
  const email = 'requests-for-takedown-of-job-boards.and-anything-else@a-long-subdomain.example.org';
  const box = document.querySelector('.contact');
  box.querySelector('p')?.remove();
  const a = document.createElement('a'); a.href = `mailto:${email}`; a.textContent = email; box.appendChild(a);
  const long = 'A provider sentence of the longest plausible length, quoted as written and dated, about how long the requests and the outputs are kept and when they are deleted, with an exception for abuse monitoring that runs to a second clause.';
  for (const [i, name] of [[0, 'Anthropic'], [1, 'Voyage AI']]) {
    const dd = document.createElement('dd'); dd.className = 'sm';
    dd.append(`${long} `);
    const l = document.createElement('a'); l.href = 'https://provider.example/a/very/long/path/to/the/terms/page'; l.textContent = `${name}’s terms on what it keeps`; dd.appendChild(l);
    document.querySelectorAll('.sent div')[i].appendChild(dd);
  }
  const p = document.querySelectorAll('#what .prose p')[3];
  p.append(' It is run by ');
  const who = document.createElement('a'); who.href = 'https://person.example'; who.textContent = 'An Invented Person With A Rather Long Double-Barrelled Name'; p.append(who, '.');
  const code = document.querySelectorAll('#code .prose p');
  code[0].textContent = 'The whole project is public: the code, the tests, every measurement, and a lesson for each step of building it.';
  code[1].textContent = '';
  const repo = document.createElement('a'); repo.className = 'link'; repo.href = 'https://code.example/an-organisation-with-a-long-name/jobs-rag'; repo.textContent = 'The repository'; code[1].appendChild(repo);
}

/** Runs in the page: contrast of every text run, tap targets, overflow, headings, landmarks. */
function measure({ minTap, ids }) {
  const root = document.body;
  const parse = (s) => { const m = s.match(/rgba?\(([^)]+)\)/); if (!m) return null; const p = m[1].split(/[\s,/]+/).filter(Boolean).map(Number); return { r: p[0], g: p[1], b: p[2], a: p.length > 3 ? p[3] : 1 }; };
  const over = (t, u) => ({ r: t.r * t.a + u.r * (1 - t.a), g: t.g * t.a + u.g * (1 - t.a), b: t.b * t.a + u.b * (1 - t.a), a: 1 });
  const bgOf = (el) => { const layers = []; for (let e = el; e; e = e.parentElement) { const c = parse(getComputedStyle(e).backgroundColor); if (c && c.a > 0) { layers.push(c); if (c.a === 1) break; } } let base = { r: 255, g: 255, b: 255, a: 1 }; for (const c of layers.reverse()) base = over(c, base); return base; };
  const lin = (v) => { v /= 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; };
  const lum = (c) => 0.2126 * lin(c.r) + 0.7152 * lin(c.g) + 0.0722 * lin(c.b);
  const ratio = (a, b) => { const x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
  const shown = (el) => { if (!el.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true })) return false; const r = el.getBoundingClientRect(); return r.width > 1 && r.height > 1; };
  let lowest = Infinity, lowestSample = '', smallestText = Infinity;
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  for (let n = walker.nextNode(); n; n = walker.nextNode()) {
    if (!n.nodeValue.trim()) continue;
    const el = n.parentElement;
    if (!shown(el) || el.closest('style,script,next-route-announcer')) continue;
    const bg = bgOf(el); const f = parse(getComputedStyle(el).color); if (!f) continue;
    const r = ratio(over(f, bg), bg);
    if (r < lowest) { lowest = r; lowestSample = n.nodeValue.trim().slice(0, 30); }
    smallestText = Math.min(smallestText, parseFloat(getComputedStyle(el).fontSize));
  }
  // A link inside a sentence is exempt (WCAG 2.5.8's inline exception), as the mock's data-inline links are.
  // /eval's question ids sit in a span inside the sentence ("One found none: M10."), so the sentence is
  // the nearest p or dd, not always the parent.
  const inline = (el) => { const s = el.tagName === 'A' && el.closest('p, dd'); return !!s
    && (s.textContent || '').trim().length > (el.textContent || '').trim().length && !el.matches('.link, .contact a'); };
  const small = []; let minTapSeen = Infinity; let inlineLinks = 0;
  for (const el of root.querySelectorAll('a[href],button,summary,select,[tabindex="0"]')) {
    if (!shown(el) || el.matches('.skip')) continue;
    if (inline(el)) { inlineLinks += 1; continue; }
    const box = el.getBoundingClientRect();
    minTapSeen = Math.min(minTapSeen, box.width, box.height);
    if (box.width < minTap - 0.5 || box.height < minTap - 0.5) small.push(`${el.tagName.toLowerCase()} "${(el.textContent || '').trim().slice(0, 24)}" ${Math.round(box.width)}x${Math.round(box.height)}`);
  }
  const heads = [...document.querySelectorAll('h1,h2,h3,h4,h5,h6')];
  const headingProblems = [];
  if (heads.filter((h) => h.tagName === 'H1').length !== 1) headingProblems.push('not exactly one h1');
  let prev = 0;
  for (const h of heads) { const lvl = Number(h.tagName[1]); if (lvl > prev + 1) headingProblems.push(`skip to ${h.tagName} "${h.textContent.slice(0, 30)}"`); prev = lvl; }
  const navs = [...document.querySelectorAll('nav')].filter((n) => n.checkVisibility()).map((n) => n.getAttribute('aria-label'));
  const y = (sel) => { const e = document.querySelector(sel); return e ? Math.round(e.getBoundingClientRect().top + window.scrollY) : null; };
  return {
    lowest, lowestSample, smallestText, small, minTapSeen, inlineLinks, headingProblems, navs,
    headings: heads.map((h) => `${h.tagName.toLowerCase()} ${h.textContent.replace(/^\d/, '')}`),
    landmarks: [...document.body.children].filter((e) => e.checkVisibility() && !e.matches('script,next-route-announcer,#app')).map((e) => e.tagName.toLowerCase())
      .concat([...document.querySelectorAll('#app > *')].map((e) => e.tagName.toLowerCase())),
    overflow: document.documentElement.scrollWidth > window.innerWidth,
    scrollWidth: document.documentElement.scrollWidth, innerWidth: window.innerWidth,
    height: document.documentElement.scrollHeight,
    secY: ids.map((id) => y(`#${id}-h`)),
    footY: y('footer'),
    headBottom: (() => { const e = document.querySelector('header'); return e ? Math.round(e.getBoundingClientRect().bottom + window.scrollY) : 0; })(),
    tbc: document.querySelectorAll('.tbc').length + (document.body.textContent.toLowerCase().includes('to be confirmed') ? 1 : 0),
  };
}

function compress(buffer) {
  if (!magick) return buffer;
  const tmp = path.join(os.tmpdir(), `fe12c-${process.pid}-${Date.now()}`);
  try {
    fs.writeFileSync(`${tmp}-in.png`, buffer);
    execFileSync('magick', [`${tmp}-in.png`, '-dither', 'None', '-colors', '24', '-define', 'png:compression-level=9', '-strip', `png8:${tmp}-out.png`], { stdio: 'ignore', timeout: 60000 });
    return fs.readFileSync(`${tmp}-out.png`);
  } catch { return buffer; } finally { fs.rmSync(`${tmp}-in.png`, { force: true }); fs.rmSync(`${tmp}-out.png`, { force: true }); }
}

(async () => {
  if (!CHECKS_ONLY) {
    fs.mkdirSync(SHOTS, { recursive: true });
    for (const f of fs.readdirSync(SHOTS)) if (f.endsWith('.png') && KEEP(f.replace(/-\d+-(light|dark)\.png$/, ''))) fs.rmSync(path.join(SHOTS, f));
  }
  const browser = await chromium.launch();
  const host = new URL(BASE).host;
  const problems = [];
  const results = {};
  const sizes = [];
  let bytes = 0;

  const run = async (view, width, theme, { openDetails = false, js = true } = {}) => {
    const ctx = await browser.newContext({ viewport: { width, height: 900 }, deviceScaleFactor: 1, colorScheme: theme, javaScriptEnabled: js });
    const page = await ctx.newPage();
    page.on('request', (r) => { const u = new URL(r.url()); if (u.host !== host && !['data:', 'about:', 'blob:'].includes(u.protocol)) problems.push(`REMOTE: ${r.url().slice(0, 100)}`); });
    page.on('pageerror', (e) => problems.push(`ERROR ${view}: ${String(e.message).slice(0, 120)}`));
    page.on('console', (m) => { if (m.type() === 'error') problems.push(`CONSOLE ${view}: ${m.text().slice(0, 120)}`); });
    await page.goto(BASE + VIEWS[view].path, { waitUntil: 'networkidle' });
    await page.evaluate(() => document.fonts.ready);
    if (VIEWS[view].worst === 'about') await page.evaluate(fillWorst);
    if (VIEWS[view].worst === 'eval') await page.evaluate(fillEvalWorst);
    if (openDetails) await page.evaluate(() => document.querySelectorAll('details').forEach((d) => { d.open = true; }));
    const m = await page.evaluate(measure, { minTap: MIN_TAP, ids: VIEWS[view].ids });
    return { ctx, page, m };
  };

  for (const view of Object.keys(VIEWS)) {
    for (const width of CHECK_WIDTHS) {
      for (const theme of THEMES) {
        for (const openDetails of [false, true]) {
          const { ctx, page, m } = await run(view, width, theme, { openDetails });
          const key = `${view} ${width} ${theme}${openDetails ? ' open' : ''}`;
          results[key] = m;
          if (m.overflow) problems.push(`OVERFLOW ${key}: ${m.scrollWidth} > ${m.innerWidth}`);
          if (width <= 360 && m.small.length) problems.push(`TAP ${key}: ${m.small.join('; ')}`);
          if (m.lowest < MIN_TEXT) problems.push(`CONTRAST ${key}: ${m.lowest.toFixed(2)} "${m.lowestSample}"`);
          if (m.smallestText < 12) problems.push(`TEXT ${key}: ${m.smallestText} px`);
          if (m.headingProblems.length) problems.push(`HEADINGS ${key}: ${m.headingProblems.join('; ')}`);
          if (m.tbc) problems.push(`TBC ${key}`);
          if (!CHECKS_ONLY && !openDetails && SHOT_WIDTHS.includes(width) && KEEP(view)) {
            let shot = { fullPage: true, animations: 'disabled' };
            if (VIEWS[view].foot) {
              const top = Math.max(0, m.footY - 24);
              shot = { ...shot, clip: { x: 0, y: top, width, height: m.height - top } };
            }
            if (VIEWS[view].head) shot = { ...shot, fullPage: false, clip: { x: 0, y: 0, width, height: m.headBottom + 24 } };
            const png = compress(await page.screenshot(shot));
            const name = `${view}-${width}-${theme}.png`;
            fs.writeFileSync(path.join(SHOTS, name), png);
            sizes.push([name, png.length]); bytes += png.length;
          }
          await ctx.close();
        }
      }
    }
  }

  // Without JavaScript: the whole page is in the HTML.
  const nojs = await run('about', 360, 'light', { js: false });
  const nojsSections = await nojs.page.evaluate(() => document.querySelectorAll('main section.sec h2').length);
  const nojsRows = await nojs.page.evaluate(() => document.querySelectorAll('li.kept-row').length);
  await nojs.ctx.close();
  if (nojsSections !== 5 || nojsRows !== 6) problems.push(`NOJS: ${nojsSections} sections, ${nojsRows} rows`);
  const nojsEval = await run('eval', 360, 'light', { js: false });
  const evalNojs = await nojsEval.page.evaluate(() => ({
    sections: document.querySelectorAll('main section.sec h2').length,
    questions: document.querySelectorAll('li.q').length,
    runs: document.querySelectorAll('table.runs tbody tr').length,
    stats: [...document.querySelectorAll('.stat-n')].map((e) => e.textContent).join(' '),
  }));
  await nojsEval.ctx.close();
  if (evalNojs.sections !== 7 || evalNojs.questions !== 30) problems.push(`NOJS /eval: ${evalNojs.sections} sections, ${evalNojs.questions} questions`);

  // The mock's #about-unset and #eval, measured the same way, light, details closed.
  const mock = {};
  const mockEval = {};
  for (const [store, hash, ids] of [[mock, 'about-unset', ABOUT_IDS], [mockEval, 'eval', EVAL_IDS]]) {
    for (const width of SHOT_WIDTHS) {
      const ctx = await browser.newContext({ viewport: { width, height: 900 }, deviceScaleFactor: 1, colorScheme: 'light' });
      const page = await ctx.newPage();
      await page.goto(`file://${MOCK_FILE}#${hash}`);
      await page.evaluate(() => document.fonts.ready);
      // The mock's own additions, taken out before measuring: its note under the lead and its bar's padding.
      await page.evaluate(() => { document.querySelector('.mocknote')?.remove(); document.querySelector('.mockbar')?.remove(); document.body.style.paddingBottom = '0'; });
      store[width] = await page.evaluate(measure, { minTap: MIN_TAP, ids });
      await ctx.close();
    }
  }
  await browser.close();
  if (bytes > MAX_BYTES) problems.push(`SIZE: ${(bytes / 1e6).toFixed(2)} MB over 1.5 MB`);

  const r = (k) => results[k];
  const lines = [];
  lines.push('Design 12, the BUILT /eval and /about pages, the header and the footer (PR 12b, PR 12c): measured checks');
  lines.push('Generated by built/screenshot.cjs against next start (no database), compared with the mock\'s #eval and #about-unset (../index.html).', '');
  lines.push(`Problems (overflow at 320/360/640/1280 with <details> closed and open, tap targets under ${MIN_TAP} px at 320 and 360 px, text contrast under ${MIN_TEXT}:1,`);
  lines.push('text under 12 px, heading order, "to be confirmed", requests off the app\'s host, script errors, content missing without JavaScript, screenshots over 1.5 MB): ' + problems.length);
  for (const p of problems) lines.push(`  ${p}`);
  lines.push('');
  lines.push('Mock #eval against the built /eval, light, <details> closed (y of each h2, page height)');
  lines.push('The mock\'s note under the lead, its bar and the bar\'s bottom padding are removed before measuring. With no model client the built');
  lines.push('header has no "Match my CV". The mock\'s third row is a stand-in with 26 invented ranks; the built page reads the real saved row.');
  lines.push('width  what               mock     built    diff');
  for (const width of SHOT_WIDTHS) {
    const mk = mockEval[width]; const b = r(`eval ${width} light`);
    EVAL_IDS.forEach((id, i) => {
      lines.push(`${String(width).padEnd(6)} h2 #${id.padEnd(14)} ${String(mk.secY[i]).padEnd(8)} ${String(b.secY[i]).padEnd(8)} ${b.secY[i] - mk.secY[i]}`);
    });
    lines.push(`${String(width).padEnd(6)} page height        ${String(mk.height).padEnd(8)} ${String(b.height).padEnd(8)} ${b.height - mk.height}`);
  }
  lines.push('');
  lines.push('Mock #about-unset against the built /about, light, <details> closed (y of each h2, page height)');
  lines.push('With no model client the built header has no "Match my CV".');
  lines.push('width  what               mock     built    diff');
  for (const width of SHOT_WIDTHS) {
    const mk = mock[width]; const b = r(`about ${width} light`);
    ABOUT_IDS.forEach((id, i) => {
      lines.push(`${String(width).padEnd(6)} h2 #${id.padEnd(14)} ${String(mk.secY[i]).padEnd(8)} ${String(b.secY[i]).padEnd(8)} ${b.secY[i] - mk.secY[i]}`);
    });
    lines.push(`${String(width).padEnd(6)} page height        ${String(mk.height).padEnd(8)} ${String(b.height).padEnd(8)} ${b.height - mk.height}`);
  }
  lines.push('');
  const all = Object.entries(results);
  const minOf = (f, theme) => Math.min(...all.filter(([k]) => k.includes(theme)).map(([, m]) => f(m)));
  lines.push(`Lowest text contrast, all views and widths: light ${minOf((m) => m.lowest, 'light').toFixed(2)}, dark ${minOf((m) => m.lowest, 'dark').toFixed(2)} (mock: 6.11 / 7.08 lowest in the product)`);
  lines.push(`Smallest text: ${minOf((m) => m.smallestText, ' ')} px`);
  lines.push(`Smallest tap target at 320 and 360 px (links inside a sentence exempt, as the mock's data-inline): ${Math.min(...all.filter(([k]) => / (320|360) /.test(k)).map(([, m]) => m.minTapSeen))} px`);
  lines.push(`Links inside a sentence on /about (exempt): ${r('about 360 light').inlineLinks} today, ${r('about-worst 360 light').inlineLinks} with every slot filled`);
  lines.push('Horizontal overflow:');
  for (const width of CHECK_WIDTHS) {
    const ks = all.filter(([k]) => k.split(' ')[1] === String(width));
    lines.push(`  ${width} px  ${ks.length} runs (${Object.keys(VIEWS).length} views × 2 themes × closed/open), ${ks.filter(([, m]) => m.overflow).length} with horizontal scrolling`);
  }
  lines.push(`Without JavaScript: /about ${nojsSections} of 5 sections and ${nojsRows} of 6 rows of "What happens to what you type" in the HTML`);
  lines.push(`Without JavaScript: /eval ${evalNojs.sections} of 7 sections, ${evalNojs.questions} of 30 questions, ${evalNojs.runs} run rows, the three numbers "${evalNojs.stats}"`);
  lines.push('');
  lines.push(`Navs at 1280 px: ${r('eval 1280 light').navs.join(' | ')}   at 360 px: ${r('eval 360 light').navs.join(' | ')}`);
  lines.push('Headings, /eval:');
  for (const h of r('eval 1280 light').headings) lines.push(`  ${h}`);
  lines.push('Headings, /about:');
  for (const h of r('about 1280 light').headings) lines.push(`  ${h}`);
  lines.push('');
  lines.push(`Screenshots written by this run: ${sizes.length} files, ${(bytes / 1e6).toFixed(2)} MB (limit 1.5 MB)`);
  for (const [n, s] of sizes) lines.push(`  ${n.padEnd(30)} ${Math.round(s / 1000)} KB`);
  fs.writeFileSync(path.join(HERE, 'measurements.txt'), lines.join('\n') + '\n');
  console.log(`${sizes.length} screenshots (${(bytes / 1e6).toFixed(2)} MB), ${problems.length} problems. See measurements.txt.`);
})();
