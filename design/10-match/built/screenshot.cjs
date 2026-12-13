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
// PR 10d adds `--match`: the BUILT match page (parts A and C) instead, every view reached through the
// test states (`?state=avail-…` for the first load, `?state=match-…` for what the route streams), with
// an invented CV typed into the box. It writes measurements-match.txt and match-*.png, and leaves PR
// 9c's files alone. It also checks, in a real browser, what jsdom can't: the leave guard's dialog,
// that Back after a jump link keeps the result, and that nothing of the CV reaches the address,
// localStorage, sessionStorage or a cookie.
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
const MATCH = argv.includes('--match');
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
const KEEP_SEARCH = (view, theme) => view !== 'parsed-stress-explain' && (theme === 'light' || view === 'parsed-explain');

// ---- PR 10d: the match page ----

// An invented CV (CLAUDE.md: never a real person's), with an address, a phone and a link to remove.
const CV_TEXT = [
  'Rita Inventada. Backend engineer. rita@example.com, +351 900 000 000, https://example.com/rita',
  'Seven years of backend work in Python and Django, five of them on money-moving systems.',
  'Rebuilt an invoicing ledger as double-entry postings; owned the PostgreSQL migrations and the on-call rota.',
  'Celery workers, idempotent webhooks, queues. Some Go for internal tools. Lives in Porto; wants remote work in the EU.',
].join('\n');
const longText = (n) => (CV_TEXT + '\n').repeat(Math.ceil(n / (CV_TEXT.length + 1))).slice(0, n);
// `clip`: the picture stops there (the 2.5 MB budget). A notice over the form is clipped under the
// notice and the box; the form below is the same as match-form. Everything is still measured whole.
const N = 1000;
const MATCH_VIEWS = {
  'match-form': { path: '/match' },
  'match-near': { path: '/match', act: 'type', chars: 13_800, clip: 1100 },
  'match-over': { path: '/match', act: 'type', chars: 15_204, clip: 1100 },
  'match-limit': { path: '/match?state=avail-ip', clip: N },
  'match-config': { path: '/match?state=avail-config', clip: N },
  'match-wait': { path: '/match?state=match-slow', act: 'wait' },
  'match-slow': { path: '/match?state=match-slow', act: 'slow' },
  'match-cancelled': { path: '/match?state=match-slow', act: 'cancel', clip: N },
  'match-result': { path: '/match?state=match-result', act: 'run', clip: 1800 },
  'match-result-open': { path: '/match?state=match-result', act: 'open', clip: 1800 },
  'match-cut': { path: '/match?state=match-cut', act: 'run', clip: 1300 },
  'match-one': { path: '/match?state=match-one', act: 'run', clip: 1500 },
  'match-none': { path: '/match?state=match-none-fit', act: 'run', clip: 1300 },
  'match-words': { path: '/match?state=match-words-only', act: 'run', clip: 1100 },
  'match-worst': { path: '/match?state=match-worst', act: 'run', clip: 1800 },
  'match-failed': { path: '/match?state=match-failed-timeout', act: 'run', clip: 1300 },
  'match-failed-budget': { path: '/match?state=match-failed-budget', act: 'run', clip: 1100 },
  'match-profile': { path: '/match?state=match-profile-timeout', act: 'run', clip: N },
  'match-search-down': { path: '/match?state=match-search-down', act: 'run', clip: N },
  'match-no-jobs': { path: '/match?state=match-no-jobs', act: 'run', clip: N },
  'match-internal': { path: '/match?state=match-garbled', act: 'run', clip: N },
  'match-home': { path: '/', clip: 1100 },
};
// Kept in git: light for every view at both widths, dark for the form and the result only. The rest
// is measured in both themes and not kept (the 2.5 MB budget).
const KEEP_MATCH = (view, theme, width) => theme === 'light' || (width === 360 && (view === 'match-form' || view === 'match-result'));
const VIEWS_ALL = MATCH ? MATCH_VIEWS : VIEWS;
const KEEP = MATCH ? KEEP_MATCH : KEEP_SEARCH;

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
    h1: document.querySelector('h1')?.textContent ?? null,
    cvLeak: ['Rita Inventada', 'double-entry postings'].some((m) => location.href.includes(encodeURIComponent(m)) || location.href.includes(m) || document.cookie.includes(m)
      || Object.keys(localStorage).some((k) => (localStorage.getItem(k) || '').includes(m)) || Object.keys(sessionStorage).some((k) => (sessionStorage.getItem(k) || '').includes(m))),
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
  const kept = [];
  const dialogs = [];
  const newContext = (opts) => browser.newContext({ deviceScaleFactor: 1, ...opts, extraHTTPHeaders: { 'x-real-ip': nextIp() } });
  const watch = (page) => {
    page.on('request', (r) => { const u = new URL(r.url()); if (u.host !== host && !['data:', 'about:', 'blob:'].includes(u.protocol)) problems.push(`REMOTE: ${r.url().slice(0, 100)}`); });
    page.on('pageerror', (e) => problems.push(`ERROR: ${String(e.message).slice(0, 120)}`));
    page.on('console', (m) => { if (m.type() === 'error') problems.push(`CONSOLE: ${m.text().slice(0, 120)}`); });
    // The leave guard (beforeunload) asks before a wait or a result is left: accept, and count it.
    page.on('dialog', (d) => { dialogs.push(d.type()); d.accept().catch(() => {}); });
  };
  const open = async (page, view) => {
    const v = VIEWS_ALL[view];
    await page.goto(BASE + v.path, { waitUntil: 'networkidle' });
    await page.evaluate(() => document.fonts.ready);
    const fillCv = async (text) => {
      // As a paste: the whole text at once, then React's change event.
      await page.locator('#cv').fill(text);
    };
    const submit = () => page.locator('form .go button').click();
    if (MATCH && v.act) {
      if (v.act === 'type') await fillCv(longText(v.chars));
      else {
        await fillCv(CV_TEXT);
        await submit();
        if (v.act === 'wait') await page.waitForTimeout(2600);
        else if (v.act === 'slow') await page.getByText('Taking longer than usual.', { exact: true }).first().waitFor({ timeout: 30000 });
        else if (v.act === 'cancel') { await page.waitForTimeout(1500); await page.getByRole('button', { name: 'Cancel' }).click(); }
        else {
          await page.waitForFunction(() => { const h = document.querySelector('h1')?.textContent; return h && h !== 'Matching your CV'; }, null, { timeout: 30000 });
          if (v.act === 'open') await page.locator('.fit .note .all').first().click();
        }
      }
    } else if (v.act === 'explain') {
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
    if (CHECKS_ONLY || !KEEP(view, theme, page.viewportSize().width)) return;
    let shot = { fullPage: true, animations: 'disabled' };
    if (VIEWS_ALL[view].clip) {
      const full = await page.evaluate(() => document.documentElement.scrollHeight);
      shot = { ...shot, clip: { x: 0, y: 0, width: page.viewportSize().width, height: Math.min(full, VIEWS_ALL[view].clip) } };
    } else if (VIEWS_ALL[view].top) {
      const bottom = await page.evaluate(() => { const c = document.querySelector('li.card'); return c ? Math.ceil(c.getBoundingClientRect().bottom + window.scrollY) + 16 : null; });
      if (bottom) shot = { ...shot, clip: { x: 0, y: 0, width: page.viewportSize().width, height: bottom } };
    }
    const out = compress(await page.screenshot(shot));
    fs.writeFileSync(path.join(SHOTS, `${name}.png`), out);
    if (MATCH) kept.push([`${name}.png`, out.length]);
    bytes += out.length; shots += 1;
  };

  for (const theme of THEMES) {
    for (const width of WIDTHS) {
      const context = await newContext({ viewport: { width, height: 800 }, colorScheme: theme });
      const page = await context.newPage();
      watch(page);
      for (const view of Object.keys(VIEWS_ALL)) {
        await open(page, view);
        const name = `${view}-${width}-${theme}`;
        const m = await page.evaluate(measure, MIN_TAP);
        if (m.scrollWidth > m.innerWidth) problems.push(`OVERFLOW ${name}: ${m.scrollWidth} > ${m.innerWidth}`);
        if (width === 360) for (const s of m.small) problems.push(`TAP ${name}: ${s}`);
        if (m.lowest < MIN_TEXT) problems.push(`CONTRAST ${name}: ${m.lowest.toFixed(2)} "${m.lowestSample}"`);
        if (m.madeFromModel) problems.push(`MARKUP ${name}: ${m.madeFromModel} elements made from the model's strings`);
        if (m.cvLeak) problems.push(`CV ${name}: the CV reached the address, storage or a cookie`);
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
    for (const view of Object.keys(VIEWS_ALL)) {
      if (view === 'parse-loading' || view === 'match-slow') continue; // a held request; a 21 s wait
      await open(page, view);
      const m = await page.evaluate(measure, MIN_TAP);
      if (m.scrollWidth > m.innerWidth) { over += 1; problems.push(`OVERFLOW ${view}-${width}`); }
      if (m.small.length) for (const s of m.small) problems.push(`TAP ${view}-${width}: ${s}`);
    }
    reflow.push(`${width} px  ${Object.keys(VIEWS_ALL).length - 1} views, ${over} with horizontal scrolling`);
    await context.close();
  }
  const browserChecks = [];
  if (MATCH) {
    const context = await newContext({ viewport: { width: 1280, height: 800 }, colorScheme: 'light' });
    const page = await context.newPage();
    watch(page);
    // Back after a jump link: the fragment changes, Back returns to the list, the result stays.
    await open(page, 'match-result');
    const before = await page.locator('h1').textContent();
    await page.locator('nav.index a').nth(2).click();
    await page.waitForTimeout(300);
    const hash = await page.evaluate(() => location.hash);
    const focused = await page.evaluate(() => document.activeElement?.id || '');
    await page.goBack();
    await page.waitForTimeout(500);
    const after = await page.locator('h1').textContent();
    const ok = before === after && hash.startsWith('#job-') && focused === hash.slice(1);
    browserChecks.push(`Back after a jump link: ${ok ? 'result kept' : 'FAILED'} (jumped to ${hash}, focus on #${focused}; heading before "${before}", after "${after}")`);
    if (!ok) problems.push('BACK: the result did not survive Back after a jump link');
    // Leaving a result asks first; leaving the form does not.
    const n0 = dialogs.length;
    await page.goto(BASE + '/match', { waitUntil: 'networkidle' });
    const asked = dialogs.length - n0;
    const n1 = dialogs.length;
    await page.locator('#cv').fill(CV_TEXT);
    await page.goto(BASE + '/match', { waitUntil: 'networkidle' });
    const askedOnForm = dialogs.length - n1;
    browserChecks.push(`Leave guard: leaving a result asked ${asked} time(s) (beforeunload); leaving the filled form asked ${askedOnForm}`);
    if (asked !== 1 || askedOnForm !== 0) problems.push('GUARD: the leave guard did not behave');
    // A reload is an empty form.
    await page.locator('#cv').fill(CV_TEXT);
    await page.reload({ waitUntil: 'networkidle' });
    const afterReload = await page.locator('#cv').inputValue();
    browserChecks.push(`Reload with a CV typed: the box holds ${afterReload.length} characters afterwards`);
    if (afterReload.length) problems.push('RELOAD: the CV came back after a reload');
    await context.close();
  }
  await browser.close();

  const pad = (s, n) => String(s).padEnd(n);
  const out = [];
  if (MATCH) {
    out.push('Design 10, parts A and C, the BUILT match page (PR 10d): measured checks');
    out.push('Generated by built/screenshot.cjs --match against next start on the synthetic fixture corpus; every match is a test state (no model, no database for the match).');
    out.push('');
    out.push(`Problems (overflow, tap targets under 44 px at 360, text contrast under 4.5:1, markup made from model or ad strings, the CV in the address/storage/cookie, requests off the app's host, script errors): ${problems.length}`);
    for (const p of problems) out.push(`  ${p}`);
    out.push('');
    out.push('Heading and page height, light');
    out.push(`${pad('view', 22)}${pad('height 360', 12)}${pad('height 1280', 13)}h1`);
    for (const view of Object.keys(VIEWS_ALL)) {
      const a = rows.find((r) => r.view === view && r.width === 360 && r.theme === 'light');
      const b = rows.find((r) => r.view === view && r.width === 1280 && r.theme === 'light');
      out.push(`${pad(view, 22)}${pad(a.height, 12)}${pad(b.height, 13)}${(a.h1 || '').slice(0, 70)}`);
    }
    out.push('');
    out.push(`Lowest text contrast: light ${lowest.light.toFixed(2)}, dark ${lowest.dark.toFixed(2)}`);
    out.push(`Smallest text: ${Math.min(...rows.map((r) => r.smallestText))} px`);
    out.push(`Smallest tap target at 360 px: ${Math.round(Math.min(...rows.filter((r) => r.width === 360).map((r) => r.minTapSeen)))} px`);
    out.push(`Elements made from model or ad strings (<script>, <img onerror>, <b>bold</b> in match-worst), all views: ${rows.reduce((n, r) => n + r.madeFromModel, 0)}`);
    out.push('Reflow:');
    for (const r of reflow) out.push(`  ${r}`);
    out.push('In a real browser:');
    for (const c of browserChecks) out.push(`  ${c}`);
    if (!CHECKS_ONLY) out.push(`\n${shots} screenshots kept, ${(bytes / 1e6).toFixed(2)} MB`);
    fs.writeFileSync(path.join(HERE, 'measurements-match.txt'), `${out.join('\n')}\n`);
    console.log(out.join('\n'));
    return;
  }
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
