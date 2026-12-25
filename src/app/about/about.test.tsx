// @vitest-environment jsdom
// /about: every slot in both states, both forms of the crawler's paragraph, the privacy rows word for
// word, headings and landmarks (design 12 handoff 6.3, 7, 8). PR 12b.
//
// The expected words are typed here from the handoff, not imported from about-words.ts, so a change
// to the page's words fails a test until the handoff's words are changed too.

import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import { AboutPage } from "@/components/about-page";
import type { SiteFacts } from "@/lib/ui/site-facts";

vi.mock("next/font/google", () => {
  const font = () => ({ variable: "font-var", className: "font-class" });
  return { IBM_Plex_Mono: font, Newsreader: font, Schibsted_Grotesk: font };
});
vi.mock("next/navigation", () => ({ usePathname: () => "/about" }));

const REPO = "https://code.example/jobs-rag";
const UNSET: SiteFacts = { repoUrl: REPO, anthropicRetention: null, voyageRetention: null, runBy: null };
// Synthetic values: none of them is a decided fact (handoff 9, "Open after this round").
const SET: SiteFacts = {
  repoUrl: REPO,
  anthropicRetention: { words: "Example provider sentence one.", href: "https://anthropic.example/terms" },
  voyageRetention: { words: "Example provider sentence two.", href: "https://voyage.example/terms" },
  runBy: { name: "An Example Person", href: "https://person.example" },
};

const doc = (facts: SiteFacts, crawlerNamesAbout = false) => {
  const html = renderToStaticMarkup(<AboutPage site={facts} crawlerNamesAbout={crawlerNamesAbout} />);
  const d = new DOMParser().parseFromString(`<!doctype html><body>${html}</body>`, "text/html");
  return { html, d, text: (sel: string) => [...d.querySelectorAll(sel)].map((e) => (e.textContent ?? "").replace(/\s+/g, " ").trim()) };
};

afterEach(() => {
  vi.resetModules();
  vi.doUnmock("@/lib/ashby/client");
});

describe("every optional slot of SITE, null (today)", () => {
  const { html, d, text } = doc(UNSET);

  it("retention: each provider's retention dd is left out, and what it receives is still said", () => {
    const dds = [...d.querySelectorAll(".sent div")].map((div) => div.querySelectorAll("dd").length);
    expect(dds).toEqual([1, 1, 1]);
    expect(html).not.toContain("terms on what it keeps");
    expect(text(".sent dd")[0]).toContain("its models read it twice");
  });

  it("who runs it: the sentence is left out", () => {
    expect(text("#what .prose p")[3]).toBe("It is free to use, within limits that keep its costs fixed.");
    expect(html).not.toContain("It is run by");
  });
});

describe("every optional slot of SITE, set", () => {
  const { d, text } = doc(SET);

  it("every link that leaves the site opens a new tab and says so after its visible words (PR 7i)", () => {
    const external = [...d.querySelectorAll<HTMLAnchorElement>("a[href^='http']")];
    expect(external.map((a) => [a.textContent?.trim(), a.getAttribute("aria-label")])).toEqual([
      ["An Example Person", "An Example Person (opens in a new tab)"],
      ["Anthropic’s terms on what it keeps", "Anthropic’s terms on what it keeps (opens in a new tab)"],
      ["Voyage AI’s terms on what it keeps", "Voyage AI’s terms on what it keeps (opens in a new tab)"],
      ["Open an issue on GitHub", "Open an issue on GitHub (opens in a new tab)"],
      ["The repository", "The repository (opens in a new tab)"],
    ]);
    for (const a of external) {
      expect(a.getAttribute("target")).toBe("_blank");
      expect(a.getAttribute("rel")).toBe("noopener noreferrer");
    }
  });

  it("retention: the wording, then a link whose words name the destination", () => {
    const sm = [...d.querySelectorAll(".sent dd.sm")];
    expect(sm.map((e) => e.textContent?.trim())).toEqual([
      "Example provider sentence one. Anthropic’s terms on what it keeps",
      "Example provider sentence two. Voyage AI’s terms on what it keeps",
    ]);
    expect(sm.map((e) => e.querySelector("a")?.getAttribute("href"))).toEqual(["https://anthropic.example/terms", "https://voyage.example/terms"]);
  });

  it("who runs it: the sentence, with the name as a link", () => {
    expect(text("#what .prose p")[3]).toBe("It is free to use, within limits that keep its costs fixed. It is run by An Example Person .");
    expect(d.querySelector('#what a[href="https://person.example"]')?.textContent?.trim()).toBe("An Example Person");
  });
});

describe("the page as it ships: the public repository and the takedown route (PR 7i, #76)", () => {
  const shipped = async () => {
    const { default: About } = await import("./page");
    return new DOMParser().parseFromString(`<!doctype html><body>${renderToStaticMarkup(<About />)}</body>`, "text/html");
  };
  const words = (e: Element | null | undefined) => (e?.textContent ?? "").replace(/\s+/g, " ").trim();

  it("section 5 says the project is public and links to the repository; so does section 1", async () => {
    const d = await shipped();
    expect(words(d.querySelector("#code .prose p"))).toBe(
      "The whole project is public: the code, the tests, every measurement, and a lesson for each step of building it.",
    );
    const a = d.querySelector("#code a.link");
    expect(a?.getAttribute("href")).toBe("https://github.com/RubenSousaDinis/jobs-rag");
    expect(words(a)).toBe("The repository");
    expect(words(d.querySelector('#what a[href="#code"]'))).toBe("the code is public");
  });

  it("section 4 tells an employer to open an issue naming the board, and links to the new-issue form", async () => {
    const d = await shipped();
    expect(words(d.querySelector("#takedown .sec-lead"))).toBe(
      "If you are an employer and do not want your job board on this site, open a GitHub issue that names the board. Its address on Ashby is enough.",
    );
    const links = [...d.querySelectorAll("#takedown a")];
    expect(links.map((a) => a.getAttribute("href"))).toEqual(["https://github.com/RubenSousaDinis/jobs-rag/issues/new"]);
    expect(words(links[0])).toBe("Open an issue on GitHub");
  });

  it("section 4 says the issue is public and needs an account before the link, not after it", async () => {
    const d = await shipped();
    const section = words(d.querySelector("#takedown"));
    const warning = section.indexOf("The issue is public: anyone can read it. You need a GitHub account to open one.");
    expect(warning).toBeGreaterThan(-1);
    expect(section.indexOf("Open an issue on GitHub")).toBeGreaterThan(warning);
  });

  it("nothing says the code or a takedown address is still to come", async () => {
    const all = words((await shipped()).body);
    for (const gone of ["address below", "not published yet", "not open yet", "when the site launches"]) expect(all).not.toContain(gone);
  });
});

describe("no empty slot and no “to be confirmed”, in either state", () => {
  it.each([
    ["null", UNSET],
    ["set", SET],
  ])("slots %s", (_name, facts) => {
    const { html, d } = doc(facts);
    expect(html.toLowerCase()).not.toContain("to be confirmed");
    expect(html).not.toContain("tbc");
    for (const el of d.querySelectorAll("p, dd, dt, li, h1, h2, h3, a, b, strong")) expect((el.textContent ?? "").trim()).not.toBe("");
  });
});

describe("section 4's last paragraph follows the crawler's User-Agent (handoff 5.5)", () => {
  const rest = "It reads only what a board publishes to everyone, once a day, at most two requests at a time, and it asks whether a board has changed before reading it again.";

  it("false: “How the boards are read.”", () => {
    expect(doc(UNSET, false).text("#takedown .points p")[2]).toBe(`How the boards are read. The crawler names itself in its User-Agent. ${rest}`);
  });

  it("true: “If you found this page in your server’s logs.”", () => {
    expect(doc(UNSET, true).text("#takedown .points p")[2]).toBe(
      `If you found this page in your server’s logs. The crawler that reads the boards names itself and this page in its User-Agent. ${rest}`,
    );
  });

  it("CRAWLER_NAMES_ABOUT is read from USER_AGENT: today's shape gives false", async () => {
    vi.doMock("@/lib/ashby/client", () => ({ USER_AGENT: "jobs-rag/0.1.0" }));
    expect((await import("@/lib/ui/site-facts")).CRAWLER_NAMES_ABOUT).toBe(false);
  });

  it("CRAWLER_NAMES_ABOUT is read from USER_AGENT: PR 13's shape gives true", async () => {
    vi.doMock("@/lib/ashby/client", () => ({ USER_AGENT: "jobs-rag/0.1.0 (+https://jobs-rag.example/about)" }));
    expect((await import("@/lib/ui/site-facts")).CRAWLER_NAMES_ABOUT).toBe(true);
  });

  it("the built page, with the real USER_AGENT of today, shows the first form", async () => {
    const { default: About } = await import("./page");
    const html = renderToStaticMarkup(<About />);
    expect(html).toContain("<b>How the boards are read.</b> The crawler names itself in its User-Agent.");
    expect(html).not.toContain("server’s logs");
  });
});

describe("what happens to what you type: the seven rows, word for word", () => {
  // Handoff 6.3, with the CTO's review addition to row 4 and the CTO's three corrections against the
  // code (PR 12b): "to the millisecond" (twice) and "the rate limits".
  const ROWS = [
    [
      "Your CV",
      "Not kept",
      "It is held in memory for the one request that matches it. It is not written to the database, to the logs or to the cache.",
      "in memory for one request · not in the database, not in logs, not in the cache",
    ],
    [
      "What is drafted from your CV: a short profile, search phrases and their embeddings",
      "Not kept",
      "The same: in memory for that one request. The cache that speeds up repeated searches is skipped for them.",
      "the query cache is bypassed for CV-derived queries",
    ],
    ["The result of a CV match", "Not kept", "It is sent to your browser and nowhere else. It lives in that tab: a reload loses it.", "returned to the browser only"],
    [
      "What you type in the search box",
      "Kept, as text",
      "The text is stored with no network address, no session and no time finer than the day. It is used to answer repeated searches faster, and to grow the list of questions the search is measured with. The usage counters below record that a search was read, and when, but not its text. If the search server does not answer, the site may also store a scramble, made with a secret key, of the search together with that day’s scramble of your network address, and the time to the minute. It lets the page try again without counting twice against your limit. It works for one to two minutes. Storing a new one deletes up to 100 that have run out, and the first search of a new day (UTC) deletes those of earlier days.",
      "table query_cache: the text and a date · no IP, no session, no timestamp finer than a day · table rate_limits, search_retry keys: an HMAC of the search and the daily hash, the minute",
    ],
    [
      "Your network (IP) address",
      "Not kept",
      "The address itself is never stored. What is stored is a scramble of it that changes daily, in two places: with the counts for the rate limits, and with the usage counters below, next to each call to a model. It is also one of the two things scrambled together when the search server does not answer, as described above. Because it changes every day, one day’s scramble cannot be matched with another’s.",
      "a salted HMAC of the address, in rate_limits and in llm_usage.ip_hash, and an input of the search_retry keys in rate_limits · the salt rotates daily, so hashes cannot be joined across days",
    ],
    [
      "Usage counters",
      "Kept",
      "For each call to a model: when it was made, to the millisecond, what it was for (reading a search or matching a CV), tokens, cost, time taken, which model, how it ended, and that day’s scramble of the network address it came from. Nothing of what was typed or pasted.",
      "table llm_usage: at (to the millisecond), kind, model, tokens, cost, ms, outcome, ip_hash (the daily hash)",
    ],
    // PR 13e, #10.
    [
      "The pages that are opened",
      "Kept",
      "About how many times each page was opened that day, and from which site or app: its name only, such as www.linkedin.com or com.linkedin.android. It is kept with no network address, no browser, nothing of what was typed, and no time finer than the day.",
      "table page_loads: day, path, referring site or app, loads · no IP or hash of it, no cookie, no query string, no timestamp finer than a day",
    ],
  ];
  const { d } = doc(UNSET);
  const rows = [...d.querySelectorAll("li.kept-row")].map((li) =>
    [".kept-what", ".verdict", ".kept-why", ".kept-how"].map((s) => li.querySelector(s)?.textContent ?? null),
  );

  it("the rows, in order", () => {
    expect(rows).toEqual(ROWS);
  });

  it("filled tag for the three rows that keep something, outlined for the rest", () => {
    const filled = [...d.querySelectorAll("li.kept-row .verdict")].map((v) => v.classList.contains("verdict-strong"));
    expect(filled).toEqual([false, false, false, true, false, true, true]);
  });

  // The three sentences the CTO corrected against the code, pinned one by one.
  it("llm_usage.at is written from toISOString() (budget.ts): the page says “to the millisecond”, never “to the second”", () => {
    expect(rows[5]?.[2]).toContain("when it was made, to the millisecond,");
    expect(rows[5]?.[3]).toContain("at (to the millisecond)");
    expect(d.body.textContent).not.toContain("to the second");
  });

  it("the per-address limits are hourly and daily (rules.ts): “the rate limits” and “within limits”, never “daily limits”", () => {
    expect(rows[4]?.[2]).toContain("with the counts for the rate limits,");
    expect(doc(UNSET).text("#what .prose p")[3]).toBe("It is free to use, within limits that keep its costs fixed.");
    expect(d.body.textContent).not.toContain("daily limits");
  });

  it("the match page's own words are not contradicted (words.ts, FORM_WORDS.privacy)", () => {
    const all = d.body.textContent ?? "";
    for (const phrase of ["read it twice", "three search phrases", "e-mail addresses, phone numbers and links", "Not your name or street address: delete those yourself if you prefer", "a reload loses it"]) {
      expect(all).toContain(phrase);
    }
  });
});

describe("who else receives it: each receiver's sentence, whole (CTO review, PR 12b round 1)", () => {
  // Where a visitor's words go besides this site. Typed from handoff 6.3; the first two are the
  // sentences the spec itself had wrong until PR 12's review (decision 2).
  const SENT = [
    ["Anthropic", "Your CV, when you ask for a match: its models read it twice. With it goes the place the match uses: the country read from your CV, the one you picked, your country and region filters, or that you would work anywhere. Your search sentence, when a model reads it into filters."],
    ["Voyage AI", "The three search phrases drafted from your CV, and your search sentence, to search by meaning."],
    [
      "This site’s own search server",
      "Your search sentence, and the three search phrases drafted from a CV. With a match go also the filters you set, their countries and regions included. With no country or region filter, the country the match looks in goes instead: the one read from your CV, or the one you picked. When a match uses a place, also the ids of the jobs it found, to ask what each ad says about where you must live. It never receives the CV, the rest of the profile or a network address, and it does not log what requests contain.",
    ],
  ];
  const rows = (facts: SiteFacts) =>
    [...doc(facts).d.querySelectorAll(".sent > div")].map((div) => [div.querySelector("dt")?.textContent, div.querySelector("dd:not(.sm)")?.textContent]);

  it.each(SENT.map((row, i) => [row[0], i] as const))("%s: the whole sentence, slots null", (_name, i) => {
    expect(rows(UNSET)[i]).toEqual(SENT[i]);
  });

  it.each(SENT.map((row, i) => [row[0], i] as const))("%s: the whole sentence, slots set (the retention line comes after it)", (_name, i) => {
    expect(rows(SET)[i]).toEqual(SENT[i]);
  });

  it("three receivers, in this order, and no other", () => {
    expect(rows(UNSET).map((r) => r[0])).toEqual(SENT.map((r) => r[0]));
  });
});

describe("headings, landmarks and links (handoff 8)", () => {
  const { d } = doc(UNSET);

  it("one h1, no level skipped, in the handoff's order", () => {
    const hs = [...d.querySelectorAll("h1, h2, h3, h4, h5, h6")].map((h) => `${h.tagName.toLowerCase()} ${(h.textContent ?? "").replace(/^\d/, "")}`);
    expect(hs).toEqual([
      "h1 About jobs-rag",
      "h2 What it is",
      "h2 Where the jobs come from",
      "h2 What happens to what you type",
      "h3 Your CV",
      "h3 What is drafted from your CV: a short profile, search phrases and their embeddings",
      "h3 The result of a CV match",
      "h3 What you type in the search box",
      "h3 Your network (IP) address",
      "h3 Usage counters",
      "h3 The pages that are opened",
      "h3 Who else receives it",
      "h2 Employers: taking your jobs off this site",
      "h2 The code",
    ]);
  });

  it("main#main; each section a region named by its h2; the section number hidden from screen readers", () => {
    expect(d.querySelector("main")?.id).toBe("main");
    const secs = [...d.querySelectorAll("section.sec")];
    expect(secs.map((s) => s.id)).toEqual(["what", "source", "data", "takedown", "code"]);
    for (const s of secs) {
      const h = d.getElementById(s.getAttribute("aria-labelledby") ?? "");
      expect(h?.tagName).toBe("H2");
      expect(h?.parentElement).toBe(s);
      expect(h?.querySelector(".sec-n")?.getAttribute("aria-hidden")).toBe("true");
    }
  });

  it("the list of sections twice (folded and in the margin), both named “On this page”, each row a fragment link", () => {
    const navs = [...d.querySelectorAll('nav[aria-label="On this page"]')];
    expect(navs).toHaveLength(2);
    expect(navs[0]?.closest("details.toc-fold")?.querySelector("summary")?.textContent).toBe("On this page");
    expect(navs[1]?.closest(".side")).not.toBeNull();
    for (const n of navs) expect([...n.querySelectorAll("a")].map((a) => a.getAttribute("href"))).toEqual(["#what", "#source", "#data", "#takedown", "#code"]);
  });

  it("section 1 links to /eval inside its sentence (PR 12c)", () => {
    const a = d.querySelector('#what a[href="/eval"]');
    expect(a?.textContent).toBe("the search is measured against a fixed list of questions");
    expect(doc(UNSET).text("#what .prose p")[2]).toBe(
      "Nothing here is meant to be taken on trust. Every search can show how it ran, the search is measured against a fixed list of questions, and the code is public.",
    );
  });

  it("the Ashby notice is a note", () => {
    expect(d.querySelector("#source .notice")?.getAttribute("role")).toBe("note");
    expect(d.querySelector("#source .notice strong")?.textContent).toBe("Not affiliated with or endorsed by Ashby.");
  });
});

describe("the route", () => {
  it("title and description as handoff 4; no robots of its own (it follows the layout, which PR 13 opens)", async () => {
    const { metadata, dynamic } = await import("./page");
    expect(metadata.title).toBe("About, privacy and takedown · jobs-rag");
    expect(metadata.description).toBe("What jobs-rag is, where its jobs come from, what it keeps of what you type, and how an employer takes a board off it.");
    expect(metadata.robots).toBeUndefined();
    expect(dynamic).toBe("force-static");
  });
});

describe("section 3 says a PDF is read on the device (PR 10k, handoff 11.6)", () => {
  it("a paragraph before “What is removed first.”, word for word", () => {
    const paras = doc(UNSET).text(".prose p");
    const pdf = paras.findIndex((p) => p.startsWith("A PDF is read on your device."));
    expect(paras[pdf]).toBe(
      "A PDF is read on your device. If you choose a PDF on the match page, your browser takes the text out of it and puts it in the box, where you can check it. The file itself is never sent, to this site or anyone else: only the text is, when you press Match my CV, as if you had pasted it.",
    );
    expect(paras[pdf + 1]).toMatch(/^What is removed first\./);
  });
});
