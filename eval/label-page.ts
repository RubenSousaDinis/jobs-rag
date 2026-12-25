// The labelling page: one local, self-contained HTML file for grading the pool. PR 6b; lesson 06b.
//
// Built for the labeller's time (target: under 20 s a judgement). One candidate at a time, the query
// and its intent always on screen, the query's words marked in the passages; keys 0, 1, 2 grade and
// move on, ← / → (or k / j) go back and forward, o opens the ad, e exports. Grades are kept in
// localStorage as they are given, so closing the tab loses nothing; "Export" downloads the JSON that
// eval/gold-real-labels.json holds (eval/labels.ts), which is committed.
//
// Security: the ads' text is untrusted. It is embedded as JSON inside a <script type="application/
// json"> element with every "<" escaped, so no ad can close the element, and the page only ever puts
// it on screen through textContent, never innerHTML. No network: no fonts, no scripts, no images.

import type { LabelsFile } from "./labels";
import type { Pool } from "./pool";

/** JSON safe inside a <script> element: no "<" (so no "</script>"), no line separators JS chokes on. */
export function scriptJson(value: unknown): string {
  return JSON.stringify(value).replace(/</g, "\\u003c").replace(/\u2028/g, "\\u2028").replace(/\u2029/g, "\\u2029");
}

export interface PageOptions {
  /** Which round this page is, shown in the header ("Slim round: …"); absent for the full pool. */
  round?: string | null;
  /**
   * Earlier gold versions whose grades in localStorage this page reads too, because their queries are
   * the same as this version's (eval/labels.ts, CARRY_OVER_GOLD_VERSIONS). The current key wins.
   */
  carryOver?: readonly string[];
  /**
   * Gives the round its own localStorage key (PR 6e). Such a page reads no other round's grades,
   * `carryOver` included, and never writes over them; in its export the committed file wins for
   * every card that is not on the page.
   */
  store?: string;
}

/** What the page embeds: the pool without `foundBy` (where a job came from is not shown). */
export function pageData(pool: Pool, existing: LabelsFile, page: PageOptions = {}) {
  return {
    round: page.round ?? null,
    carryOver: page.store ? [] : [...(page.carryOver ?? [])],
    store: page.store ?? null,
    goldVersion: pool.goldVersion,
    capturedOn: pool.capturedOn,
    queries: pool.queries.map((q) => ({
      id: q.id,
      group: q.group,
      query: q.query,
      intent: q.intent,
      filters: q.filters ?? null,
      candidates: q.candidates.map((c) => ({ job: c.job, copies: c.copies, title: c.title, company: c.company, location: c.location, workplace: c.workplace, url: c.url, passages: c.passages })),
    })),
    existing: existing.goldVersion === pool.goldVersion ? existing.labels : [],
  };
}

export function labelPageHtml(pool: Pool, existing: LabelsFile, page: PageOptions = {}): string {
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'">
<title>jobs-rag · label the real gold set</title>
<style>
:root { color-scheme: light dark; --bg:#fbfaf7; --fg:#1c1b19; --muted:#6b675f; --line:#e3dfd6; --card:#fff; --mark:#ffe58a; --g0:#c2410c; --g1:#a16207; --g2:#15803d; --accent:#1d4ed8; }
@media (prefers-color-scheme: dark) { :root { --bg:#151412; --fg:#ece9e2; --muted:#9a958b; --line:#2e2b27; --card:#1d1b18; --mark:#6b5512; --g0:#fb923c; --g1:#facc15; --g2:#4ade80; --accent:#93c5fd; } }
* { box-sizing: border-box; }
body { margin:0; font: 15px/1.5 ui-sans-serif, system-ui, -apple-system, "Segoe UI", sans-serif; background:var(--bg); color:var(--fg); }
header { position:sticky; top:0; z-index:2; background:var(--bg); border-bottom:1px solid var(--line); padding:12px 20px; }
.bar { display:flex; gap:16px; align-items:baseline; flex-wrap:wrap; font-size:13px; color:var(--muted); }
.bar strong { color:var(--fg); }
.progress { height:4px; background:var(--line); border-radius:2px; margin-top:8px; overflow:hidden; }
.progress > div { height:100%; background:var(--accent); width:0; }
.q { margin-top:8px; font-size:19px; font-weight:600; }
.intent { color:var(--muted); font-size:14px; max-width:80ch; }
.filters { font: 12px ui-monospace, SFMono-Regular, Menlo, monospace; color:var(--muted); }
main { display:grid; grid-template-columns: 260px 1fr; gap:20px; padding:16px 20px 80px; }
/* Narrow: titles shrink instead of widening the page, and the header scrolls away, or a CV query would cover most of a phone. */
@media (max-width: 800px) { main { grid-template-columns: minmax(0, 1fr); } nav { order:2; } header { position:static; } }
nav ol { list-style:none; margin:0; padding:0; font-size:13px; }
nav li { padding:4px 8px; border-radius:6px; cursor:pointer; display:flex; gap:8px; align-items:baseline; }
nav li.on { background:var(--card); outline:1px solid var(--line); }
nav .g { width:1.2em; text-align:center; font-weight:700; }
nav .t { overflow:hidden; text-overflow:ellipsis; white-space:nowrap; }
.card { background:var(--card); border:1px solid var(--line); border-radius:10px; padding:18px 20px; }
.title { font-size:20px; font-weight:650; margin:0; }
.meta { color:var(--muted); margin:2px 0 12px; }
.passage { border-left:3px solid var(--line); padding:2px 0 2px 12px; margin:10px 0; white-space:pre-wrap; }
.section { font-size:12px; color:var(--muted); text-transform:uppercase; letter-spacing:.04em; }
mark { background:var(--mark); color:inherit; border-radius:2px; padding:0 1px; }
.grades { display:flex; gap:10px; margin:4px 0 8px; flex-wrap:wrap; }
button { font:inherit; border:1px solid var(--line); background:var(--card); color:var(--fg); border-radius:8px; padding:8px 14px; cursor:pointer; }
button.sel { outline:2px solid var(--accent); }
button kbd { font: 12px ui-monospace, monospace; color:var(--muted); margin-right:6px; }
.g0 { color:var(--g0); } .g1 { color:var(--g1); } .g2 { color:var(--g2); }
.help { font-size:12px; color:var(--muted); margin-top:14px; }
a { color:var(--accent); }
.done { font-size:18px; }
#round { color:var(--fg); font-weight:600; background:var(--mark); border-radius:4px; padding:0 6px; }
#round:empty { display:none; }
</style>
</head>
<body>
<header>
  <div class="bar">
    <span id="round"></span>
    <span>Query <strong id="qpos"></strong> · <span id="qgroup"></span></span>
    <span>Candidate <strong id="cpos"></strong></span>
    <span>Judged <strong id="judged"></strong></span>
    <span id="pace"></span>
    <span style="margin-left:auto"><button id="export" type="button"><kbd>e</kbd>Export labels</button></span>
  </div>
  <div class="progress"><div id="bar"></div></div>
  <div class="q" id="query"></div>
  <div class="intent" id="intent"></div>
  <div class="filters" id="filters"></div>
</header>
<main>
  <nav><ol id="list"></ol></nav>
  <section id="view"></section>
</main>
<script type="application/json" id="data">${scriptJson(pageData(pool, existing, page))}</script>
<script>
"use strict";
const D = JSON.parse(document.getElementById("data").textContent);
const KEY = "jobs-rag-labels:" + D.goldVersion + (D.store ? ":" + D.store : "");
const STOP = new Set("a an and are as at be by for from in into is it of on or the their them they this to with who what want i my me our we you your all day every other".split(" "));

// grades: "Q job" -> 0|1|2, for the candidate's own id. Existing labels match any copy.
const grades = new Map();
for (const q of D.queries) for (const c of q.candidates) {
  const hit = D.existing.find((l) => l.q === q.id && c.copies.includes(l.job));
  if (hit) grades.set(q.id + " " + c.job, hit.grade);
}
// "Q copy" -> "Q card": another pool may have shown the card under a different copy's id.
const own = new Map();
for (const q of D.queries) for (const c of q.candidates) for (const id of c.copies) own.set(q.id + " " + id, q.id + " " + c.job);
function load(key) {
  try {
    for (const [k, v] of Object.entries(JSON.parse(localStorage.getItem(key) || "{}"))) if (v === 0 || v === 1 || v === 2) grades.set(own.get(k) || k, v);
  } catch (e) {}
}
// Grades given on a page of an earlier, equivalent gold version first, so this version's win.
for (const v of D.carryOver) load("jobs-rag-labels:" + v);
load(KEY);
const save = () => localStorage.setItem(KEY, JSON.stringify(Object.fromEntries(grades)));
// Carried-over grades are written under this version's key at once, so they no longer depend on the old key.
if (D.carryOver.length && grades.size) save();

const flat = [];
D.queries.forEach((q, qi) => q.candidates.forEach((c, ci) => flat.push({ qi, ci })));
let pos = Math.max(0, flat.findIndex(({ qi, ci }) => !grades.has(D.queries[qi].id + " " + D.queries[qi].candidates[ci].job)));
if (flat.length && pos === -1) pos = 0;
const times = [];
let shownAt = Date.now();

const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
const $ = (id) => document.getElementById(id);

function words(q) {
  return [...new Set(q.toLowerCase().split(/[^a-z0-9+#.]+/).filter((w) => w.length > 2 && !STOP.has(w)))];
}

// The query's words, marked by building text nodes and <mark> elements: never innerHTML.
function marked(text, ws) {
  const frag = document.createDocumentFragment();
  if (!ws.length) { frag.append(text); return frag; }
  // A crude stem: the word's first letters, so "engineer" also marks "engineering".
  const esc = ws.map((w) => w.slice(0, Math.max(4, w.length - 2)).replace(/[.*+?^\${}()|[\\]\\\\]/g, "\\\\$&"));
  const re = new RegExp("\\\\b(" + esc.join("|") + ")[a-z]*", "gi");
  let last = 0;
  for (const m of text.matchAll(re)) {
    frag.append(text.slice(last, m.index));
    frag.append(el("mark", null, m[0]));
    last = m.index + m[0].length;
  }
  frag.append(text.slice(last));
  return frag;
}

function render() {
  const total = flat.length;
  const judged = flat.filter(({ qi, ci }) => grades.has(D.queries[qi].id + " " + D.queries[qi].candidates[ci].job)).length;
  $("judged").textContent = judged + " / " + total;
  $("bar").style.width = (total ? (100 * judged) / total : 100) + "%";
  if (times.length) {
    const med = [...times].sort((a, b) => a - b)[Math.floor(times.length / 2)];
    $("pace").textContent = "median " + Math.round(med / 1000) + " s a judgement · ~" + Math.round(((total - judged) * med) / 60000) + " min left";
  }
  const view = $("view");
  view.replaceChildren();
  if (!total) { view.append(el("p", null, "The pool is empty.")); return; }
  const { qi, ci } = flat[pos];
  const q = D.queries[qi];
  const c = q.candidates[ci];
  $("qpos").textContent = (qi + 1) + " / " + D.queries.length + " (" + q.id + ")";
  $("qgroup").textContent = q.group;
  $("round").textContent = D.round || "";
  $("cpos").textContent = (ci + 1) + " / " + q.candidates.length;
  $("query").textContent = q.query;
  $("intent").textContent = q.intent;
  $("filters").textContent = q.filters ? "filters: " + JSON.stringify(q.filters) : "";

  const list = $("list");
  list.replaceChildren();
  q.candidates.forEach((x, i) => {
    const g = grades.get(q.id + " " + x.job);
    const li = el("li", i === ci ? "on" : "");
    li.append(el("span", "g" + (g == null ? "" : " g" + g), g == null ? "·" : String(g)), el("span", "t", x.title + " · " + x.company));
    li.addEventListener("click", () => { pos = flat.findIndex((f) => f.qi === qi && f.ci === i); shownAt = Date.now(); render(); });
    list.append(li);
  });

  const card = el("article", "card");
  card.append(el("h2", "title", c.title));
  const meta = el("p", "meta", c.company + " · " + c.location + (c.workplace ? " · " + c.workplace : "") + (c.copies.length > 1 ? " · " + c.copies.length + " copies" : "") + " · ");
  const a = el("a", null, "open the ad ↗");
  a.href = c.url; a.target = "_blank"; a.rel = "noopener noreferrer";
  meta.append(a);
  card.append(meta);
  const g = grades.get(q.id + " " + c.job);
  const row = el("div", "grades");
  [["0", "not what was asked"], ["1", "related, worth a look"], ["2", "would apply / exactly it"]].forEach(([k, t]) => {
    const b = el("button", "g" + k + (String(g) === k ? " sel" : ""));
    b.type = "button";
    b.append(el("kbd", null, k), t);
    b.addEventListener("click", () => grade(Number(k)));
    row.append(b);
  });
  card.append(row);
  // A CV paragraph has too many words for marks to help: they would cover every passage.
  const qw = words(q.query);
  const ws = qw.length > 10 ? [] : qw;
  for (const p of c.passages) {
    const d = el("div", "passage");
    d.append(el("div", "section", p.section || "ad"));
    d.append(marked(p.text, ws));
    card.append(d);
  }
  card.append(el("p", "help", "0 / 1 / 2 grade and go on · ← → or k j move · o opens the ad · e exports. Grades are saved in this browser as you go."));
  view.append(card);
  if (judged === total) view.append(el("p", "done", "Every candidate is graded. Press e to export, and commit the file as eval/gold-real-labels.json."));
}

function grade(n) {
  const { qi, ci } = flat[pos];
  const q = D.queries[qi];
  grades.set(q.id + " " + q.candidates[ci].job, n);
  save();
  const spent = Date.now() - shownAt;
  if (spent < 5 * 60 * 1000) times.push(spent);
  const next = flat.findIndex((f, i) => i > pos && !grades.has(D.queries[f.qi].id + " " + D.queries[f.qi].candidates[f.ci].job));
  pos = next === -1 ? Math.min(pos + 1, flat.length - 1) : next;
  shownAt = Date.now();
  render();
}

function move(d) { pos = Math.min(Math.max(pos + d, 0), flat.length - 1); shownAt = Date.now(); render(); }

function exportLabels() {
  const labels = [];
  const inPool = new Set();
  for (const q of D.queries) for (const c of q.candidates) {
    for (const id of c.copies) inPool.add(q.id + " " + id);
    const g = grades.get(q.id + " " + c.job);
    if (g != null) labels.push({ q: q.id, job: c.job, grade: g });
  }
  // Grades for jobs not in this pool (given on another pool's page, or carried over) and labels from
  // the committed file are kept, never dropped: a slim page's export must not lose the full page's work.
  // A round with its own store only adds to the committed file, so there the committed grade wins.
  const kept = new Set();
  const committed = new Set(D.store ? D.existing.map((l) => l.q + " " + l.job) : []);
  for (const [k, g] of grades) {
    if (inPool.has(k) || committed.has(k)) continue;
    const [q, job] = k.split(" ");
    if (q && job) { labels.push({ q, job, grade: g }); kept.add(k); }
  }
  for (const l of D.existing) if (!inPool.has(l.q + " " + l.job) && !kept.has(l.q + " " + l.job)) labels.push(l);
  labels.sort((a, b) => (a.q < b.q ? -1 : a.q > b.q ? 1 : a.job < b.job ? -1 : a.job > b.job ? 1 : 0));
  const lines = labels.map((l) => "    " + JSON.stringify({ q: l.q, job: l.job, grade: l.grade }));
  const text = '{\\n  "version": 1,\\n  "goldVersion": ' + JSON.stringify(D.goldVersion) + ',\\n  "labels": [' + (lines.length ? "\\n" + lines.join(",\\n") + "\\n  " : "") + "]\\n}\\n";
  const url = URL.createObjectURL(new Blob([text], { type: "application/json" }));
  const link = el("a");
  link.href = url; link.download = "gold-real-labels.json";
  document.body.append(link); link.click(); link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

$("export").addEventListener("click", exportLabels);
document.addEventListener("keydown", (e) => {
  if (e.metaKey || e.ctrlKey || e.altKey) return;
  if (e.key === "0" || e.key === "1" || e.key === "2") grade(Number(e.key));
  else if (e.key === "ArrowRight" || e.key === "j") move(1);
  else if (e.key === "ArrowLeft" || e.key === "k") move(-1);
  else if (e.key === "o") { const { qi, ci } = flat[pos]; window.open(D.queries[qi].candidates[ci].url, "_blank", "noopener"); }
  else if (e.key === "e") exportLabels();
  else return;
  e.preventDefault();
});
render();
</script>
</body>
</html>
`;
}
