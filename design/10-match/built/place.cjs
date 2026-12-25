// "Where you can work from" in a real browser (PR 10r): what jsdom can't check. No model, no search.
//
//   pnpm build
//   SEARCH_UI_TEST_STATES=1 LLM_MODE=replay pnpm start -p 3147
//   NODE_PATH="$(npm root -g)" node design/10-match/built/place.cjs [--base http://localhost:3147] [--browser webkit] [--drive-only]
//
// Playwright is installed globally, as for screenshot.cjs. Two parts, both at 360 and 1280 px:
//   drive: picks a country, presses Enter on the offers and clicks past the open list, by keyboard,
//          mouse and touch, and compares the request bodies the page sent.
//   walk:  opens every match test state, light and dark: no sideways scroll, no console error, no new
//          target under 44 px, and the lowest text contrast in the new parts.
// Exits 1 when a check fails.
/* eslint-disable @typescript-eslint/no-require-imports */
const playwright = require('playwright');
const fs = require('node:fs');
const path = require('node:path');

const arg = (name, fallback) => (process.argv.includes(name) ? process.argv[process.argv.indexOf(name) + 1] : fallback);
const BASE = arg('--base', 'http://localhost:3147');
const CV = 'Ana Exemplo, backend engineer. Lisbon, Portugal. Eight years of Python.';
let failed = 0;
const check = (name, ok, saw) => {
  if (!ok) failed++;
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}${saw === undefined ? '' : ` · ${saw}`}`);
};

async function open(browser, width, state, { touch = false, theme = 'light', cv = true } = {}) {
  const context = await browser.newContext({ viewport: { width, height: 900 }, hasTouch: touch, colorScheme: theme });
  const page = await context.newPage();
  page.sent = [];
  page.errors = [];
  page.on('request', (r) => r.method() === 'POST' && r.url().includes('/api/match') && page.sent.push(JSON.parse(r.postData())));
  page.on('console', (m) => m.type() === 'error' && page.errors.push(m.text()));
  page.on('pageerror', (e) => page.errors.push(String(e)));
  await page.goto(`${BASE}/match?state=${state},avail-ok`);
  if (cv) await page.fill('#cv', CV);
  return page;
}
/** Never throws: a match that doesn't start is a failed check, not a crash. */
const settled = (page, timeout = 6_000) => page.waitForFunction(() => document.querySelector('#banner, .results, #cv-error:not([hidden])'), null, { timeout }).catch(() => {});
const places = (page) => JSON.stringify(page.sent.map((b) => b.place));

/** A press where the target is now and a release at the same point: what a hand does. No retargeting. */
async function pressAt(page, selector, touch) {
  const target = page.locator(selector);
  await target.scrollIntoViewIfNeeded();
  const b = await target.boundingBox();
  const [x, y] = [b.x + Math.min(40, b.width / 2), b.y + b.height / 2];
  if (touch) return page.touchscreen.tap(x, y);
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.waitForTimeout(120);
  await page.mouse.up();
}

const COUNTRY = '.place-opt:has-text("A country")';
const ANYWHERE = '.place-opt:has-text("Anywhere")';
const BUTTON = 'button:has-text("Match my CV")';

async function drive(browser, width) {
  const at = (s) => `${width} · ${s}`;
  for (const [keys, code] of [
    [['Portugal', 'Enter'], 'PT'],
    [['Portugal', 'Tab'], 'PT'],
    [['United Kingdom', 'Enter'], 'GB'],
    [['Ireland', 'Tab'], 'IE'],
    [['Niger', 'ArrowDown', 'Tab'], 'NG'],
    [['portu', 'Enter'], 'PT'],
    [['uk', 'Enter'], 'GB'],
    [['po', 'ArrowDown', 'Enter'], 'PT'],
  ]) {
    const page = await open(browser, width, 'match-place-choice');
    await page.focus('.place input:checked');
    await page.keyboard.press('ArrowDown');
    await page.focus('#place-country');
    await page.keyboard.type(keys[0]);
    for (const k of keys.slice(1)) await page.keyboard.press(k);
    const early = page.sent.length;
    await page.focus(BUTTON);
    await page.keyboard.press('Enter');
    await settled(page);
    check(at(`1 keyboard: ${keys.join(', ')}`), early === 0 && page.sent.length === 1 && page.sent[0]?.place?.country === code, places(page));
    await page.context().close();
  }
  for (const touch of [false, true]) {
    const by = touch ? 'touch' : 'mouse';
    let page = await open(browser, width, 'match-place-choice', { touch });
    await pressAt(page, COUNTRY, touch);
    await pressAt(page, '#place-country', touch);
    await page.keyboard.type('po');
    await pressAt(page, '#place-PT', touch);
    await pressAt(page, BUTTON, touch);
    await settled(page);
    check(at(`1 ${by}: po, the Portugal row`), page.sent.length === 1 && page.sent[0]?.place?.country === 'PT', places(page));
    await page.context().close();

    page = await open(browser, width, 'match-place-anywhere', { touch });
    await pressAt(page, COUNTRY, touch);
    await pressAt(page, '#place-country', touch);
    await pressAt(page, ANYWHERE, touch);
    check(at(`3 ${by}: one press on “Anywhere” past the open list`), await page.locator(`${ANYWHERE} input`).isChecked());
    await pressAt(page, BUTTON, touch);
    await settled(page);
    check(at(`3 ${by}: what it sends`), page.sent.length === 1 && page.sent[0]?.place?.from === 'anywhere', places(page));
    await page.context().close();

    page = await open(browser, width, 'match-place-choice', { touch });
    await pressAt(page, COUNTRY, touch);
    await pressAt(page, '#place-country', touch);
    await page.keyboard.type('Portugal');
    await pressAt(page, BUTTON, touch);
    await settled(page);
    check(at(`3 ${by}: one press on Match my CV past the open list`), page.sent.length === 1 && page.sent[0]?.place?.country === 'PT', places(page));
    await page.context().close();

    page = await open(browser, width, 'match-place-filters', { touch });
    await pressAt(page, '.chip-add', touch);
    await page.selectOption('.editor select', 'PT');
    await pressAt(page, '.editor .done .btn', touch);
    await pressAt(page, COUNTRY, touch);
    await pressAt(page, BUTTON, touch);
    await settled(page);
    check(at(`4 ${by}: a Portugal filter, “A country”, none picked`), page.sent.length === 1 && page.sent[0]?.filters?.countries[0] === 'PT', JSON.stringify(page.sent.map(({ place, filters }) => ({ place, countries: filters?.countries }))));
    await page.context().close();
  }
  for (const [state, offer] of [
    ['match-place-cv', 'Change where you can work from'],
    ['match-place-no-country', 'Pick a country'],
    ['match-place-no-jobs', 'Look anywhere instead'],
  ]) {
    const page = await open(browser, width, state);
    await page.click(BUTTON);
    await settled(page);
    await page.focus(`button:has-text("${offer}")`, { timeout: 6_000 });
    // Held: a second down with no up between is a repeat, as a keyboard sends it. Then a fresh press.
    for (let i = 0; i < 4; i++) await page.keyboard.down('Enter');
    await page.keyboard.up('Enter');
    await page.keyboard.press('Enter');
    await page.waitForTimeout(800);
    const inside = await page.evaluate(() => document.querySelector('#place')?.contains(document.activeElement) ?? false);
    check(at(`2 keyboard: “${offer}”, Enter held, then again`), inside && page.sent.length === 1, `${page.sent.length} request`);
    await page.context().close();
  }
}

/** Runs in the page. */
function measure() {
  const rgb = (c) => c.match(/[\d.]+/g).map(Number);
  const lum = (c) => {
    const [r, g, b] = c.slice(0, 3).map((v) => (v / 255 <= 0.03928 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4));
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  };
  let contrast = 99;
  for (const e of document.querySelectorAll('.place *, .place-used *, .places *')) {
    if (!e.offsetParent || !e.textContent.trim()) continue;
    let p = e;
    while (p && rgb(getComputedStyle(p).backgroundColor)[3] === 0) p = p.parentElement;
    const [a, b] = [lum(rgb(getComputedStyle(e).color)), lum(p ? rgb(getComputedStyle(p).backgroundColor) : [255, 255, 255])];
    contrast = Math.min(contrast, (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05));
  }
  const small = [...document.querySelectorAll('.place-opt, .place-country input, .place-used button, .places button, .notice .btn')].filter((e) => e.offsetParent && e.getBoundingClientRect().height < 43.9).length;
  return { contrast, small, over: document.documentElement.scrollWidth - document.documentElement.clientWidth };
}

async function walk(browser) {
  const src = fs.readFileSync(path.join(__dirname, '../../../src/lib/ui/server/match-test-states.ts'), 'utf8');
  const states = [...src.slice(src.indexOf('MATCH_STATES = ['), src.indexOf('] as const')).matchAll(/^ {2}"([a-z-]+)",/gm)].map((m) => m[1]);
  const queue = [360, 1280].flatMap((w) => ['light', 'dark'].flatMap((t) => states.map((s) => [w, t, s])));
  const total = queue.length;
  let bad = 0;
  let contrast = 99;
  await Promise.all(
    Array.from({ length: 8 }, async () => {
      for (let next = queue.shift(); next; next = queue.shift()) {
        const [width, theme, state] = next;
        const page = await open(browser, width, `match-${state}`, { theme });
        const form = await page.evaluate(measure);
        await page.click(BUTTON);
        await settled(page, 45_000);
        for (const b of await page.locator('.places button').all()) await b.click();
        const end = await page.evaluate(measure);
        contrast = Math.min(contrast, form.contrast, end.contrast);
        if (form.small + end.small || form.over > 0 || end.over > 0 || page.errors.length) {
          bad++;
          console.log('FAIL', width, theme, state, JSON.stringify({ form, end, errors: page.errors }));
        }
        await page.context().close();
      }
    }),
  );
  check(`walk: ${states.length} states, ${total} runs`, bad === 0, `${total - bad} clean`);
  check('walk: lowest contrast in the new parts', contrast >= 4.5, `${contrast.toFixed(2)}:1`);
}

(async () => {
  const browser = await playwright[arg('--browser', 'chromium')].launch();
  for (const width of [360, 1280]) await drive(browser, width);
  if (!process.argv.includes('--drive-only')) await walk(browser);
  await browser.close();
  process.exit(failed ? 1 : 0);
})();
