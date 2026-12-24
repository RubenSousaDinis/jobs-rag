> **Draft.** Not yet edited by Rúben. Remove this line when the edit pass is done.

# 7h. Installable without a service worker

> Code at tag [`lesson-7h`](../../../../tree/lesson-7h). Later fixes don't reach this tag; see `main`
> for the current code.

## The concept

A website can be installed: it gets an icon on the home screen or in the dock and opens in its own
window, with no address bar. What the browser needs for that is a **manifest**, a small JSON file with
the app's name, its start page, its colours and its icons.

Many guides add a **service worker** in the same step: a script that stays in the browser and can
answer requests itself, which is how a site works offline. The two are separate decisions. This app
searches and matches on a server, so offline it could only show an error, and a cached copy could keep
serving an old version after a deploy. It has a manifest and no service worker.

Installing can also remove something: the window may have no Back button. So every page needs its own
way home, and a link to a job ad must not replace the app. That rule covers ad links only. The
provider-terms and repository links on `/about` would open in the same tab once their addresses are set;
none of them renders today.

## What was built

- [`src/app/manifest.ts`](../../../../blob/lesson-7h/src/app/manifest.ts): the manifest. Next serves it
  at `/manifest.webmanifest` and links it from every page.
- [`scripts/render-icons.ts`](../../../../blob/lesson-7h/scripts/render-icons.ts): draws every icon from
  two letter outlines and the colour tokens (`pnpm icons`).
- [`src/app/layout.tsx`](../../../../blob/lesson-7h/src/app/layout.tsx): the window's colour, one for
  light and one for dark.
- [`src/components/home-proof.tsx`](../../../../blob/lesson-7h/src/components/home-proof.tsx): the home
  page's "View the ad" opens a new tab. It was the one ad link that still replaced the page.
- [`src/test/built/installable.built.ts`](../../../../blob/lesson-7h/src/test/built/installable.built.ts):
  starts the built app and checks the manifest and icons over HTTP. CI runs it after the build.
- PR: 7h

The set has two kinds of 512 px icon. The plain one has rounded corners and is shown as it is. The
**maskable** one fills the whole square, because Android cuts it to the phone's own shape: a circle, a
rounded square. Only a centred circle, 80% of the width, is sure to survive the cut. That is the
**safe zone**, and the mark must fit inside it.

## What was measured

| Variant | Metric | Value | Measured / estimated | Command |
|---|---|---|---|---|
| Chosen: manifest, no service worker | Chrome's installability errors | 0 | measured | `node check.mjs` (below), against `pnpm start` |
| Control: a URL with no manifest | the same check | 1, `no-manifest` | measured | same |
| Chosen | service workers, caches, storage entries, cookies after 7 pages | 0 | measured | same |
| Chosen | the six icon files together | 15,763 bytes | measured | `pnpm icons` |
| Chosen | maskable: furthest pixel of the mark from the centre | 194.5 px; the safe zone ends at 204.8 | measured | `node safe-zone.mjs` (below) |
| Lost: `j-r` as the mark | readable at 16 px | no: two letters and a hyphen in 16 px blur together | judged by eye | both drawn side by side |
| Lost: a white tile | visible on a white home screen | no: its edge disappears | judged by eye | same |

Two throwaway scripts gave those numbers. Save them in the repository's root and delete them after. The
first asks a fresh, headless Chrome (set `CHROME` to its program file) over the DevTools protocol:

```js
// check.mjs: CHROME="/path/to/chrome" node check.mjs http://localhost:3000
import { spawn } from "node:child_process";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";

const base = process.argv[2];
const profile = mkdtempSync(`${tmpdir()}/pwa-`);
// The mock keychain: without it, Chrome on a Mac hung here on its first page.
const flags = ["--headless=new", "--use-mock-keychain", "--remote-debugging-port=0", `--user-data-dir=${profile}`];
const chrome = spawn(process.env.CHROME, flags);
const port = await new Promise((ok) => chrome.stderr.on("data", (d) => /:(\d+)\/devtools/.test(d) && ok(RegExp.$1)));
const tab = await (await fetch(`http://127.0.0.1:${port}/json/new`, { method: "PUT" })).json();
const ws = new WebSocket(tab.webSocketDebuggerUrl);
await new Promise((ok) => (ws.onopen = ok));
const waiting = [];
ws.onmessage = (m) => {
  const { id, result } = JSON.parse(m.data);
  waiting[id]?.(result);
};
const send = (method, params = {}) =>
  new Promise((ok) => ws.send(JSON.stringify({ id: waiting.push(ok) - 1, method, params })));
const open = async (path) => {
  await send("Page.navigate", { url: base + path });
  await new Promise((ok) => setTimeout(ok, 2000));
};
const stored = `(async () => JSON.stringify({
  workers: (await navigator.serviceWorker.getRegistrations()).length, caches: (await caches.keys()).length,
  local: localStorage.length, session: sessionStorage.length, databases: (await indexedDB.databases()).length }))()`;

await open("/icons/icon-192.png"); // the control: a URL with no manifest
console.log("control", JSON.stringify(await send("Page.getInstallabilityErrors")));
await open("/");
console.log("home", JSON.stringify(await send("Page.getInstallabilityErrors")));
for (const path of ["/", "/search", "/search?q=backend", "/match", "/match/example", "/about", "/eval"]) {
  await open(path);
  const { result } = await send("Runtime.evaluate", { expression: stored, awaitPromise: true });
  console.log(path, result.value, "cookies:", (await send("Storage.getCookies")).cookies.length);
}
chrome.kill();
ws.close();
```

The second looks for the mark's furthest pixel from the centre:

```js
// safe-zone.mjs: node safe-zone.mjs
import { createRequire } from "node:module";
const sharp = createRequire(createRequire(import.meta.url).resolve("next/package.json"))("sharp");
const { data, info } = await sharp("public/icons/icon-maskable-512.png").removeAlpha().raw().toBuffer({ resolveWithObject: true });
const at = (x, y) => data.subarray((y * info.width + x) * 3, (y * info.width + x) * 3 + 3);
let furthest = 0;
for (let y = 0; y < 512; y++)
  for (let x = 0; x < 512; x++) if (!at(x, y).equals(at(0, 0))) furthest = Math.max(furthest, Math.hypot(x - 255.5, y - 255.5));
console.log(`${furthest.toFixed(1)} px of ${(512 * 0.4).toFixed(1)}`);
```

The mark that won is "j" and the blue hyphen: the wordmark's first letter and its one coloured
character.

![The icon at 16, 32 and 192 px, on white and on dark grey](images/7h-icon-16-32-192.png)

The test was checked by breaking what it guards. With the 512 px file copied over the 192 px one, it
failed with `expected [ '512x512' ] to deeply equal [ '192x192' ]`. With the file deleted, it failed
with `expected 404 to be 200`.

## Pitfalls

- **An icon's declared size is a claim.** The manifest says `192x192`, and nothing in the build compares
  that with the file. The test reads the width and height from the PNG's own first bytes.
- **The first proof of the test was empty.** The first time the icon was broken on purpose, the build
  itself had failed on a type error, so all six tests were skipped. "It didn't pass" is not "it caught
  the bug": look for the message you expected.
- **One theme colour in the manifest, two on the page.** The manifest holds a single colour, so it has
  the light one. The page's `theme-color` tags follow the visitor's theme once it opens.
- **The manifest can't read a CSS variable.** The two background colours are copied into a TypeScript
  file, and the test compares the copies with `tokens.css`, so they can't drift apart unnoticed.
- **Installing through the DevTools protocol opened a normal tab.** `PWA.install` alone left the
  page's `display-mode` query false. It turned true after also setting the app's display mode to
  `standalone` with `PWA.changeAppUserSettings`.
- A desktop Chrome is not a phone. Installing on a real iPhone or Android was not tested here.

## Try it

Make the manifest lie, and see who notices.

```sh
cp public/icons/icon-512.png public/icons/icon-192.png
pnpm build && pnpm test:built
```

The build passes and the test fails. Now leave the wrong file there and make the manifest agree with it:
change that icon's `sizes` to `"512x512"` in `src/app/manifest.ts`, and run the second line again. The
size check passes and a different test fails. Which one, and what would a phone be missing without it?

```sh
git checkout public/icons/icon-192.png src/app/manifest.ts
```
