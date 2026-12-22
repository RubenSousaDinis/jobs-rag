// The CV guard on synthetic CVs: what is removed, what is left alone, and what is known to slip
// through. PR 10a. Every name, address and number below is invented.

import { describe, expect, it } from "vitest";
import { guardCv, isPhone, MAX_CV_CHARS, PLACEHOLDERS, redactContacts } from "./redact";

const { email: E, phone: P, link: L } = PLACEHOLDERS;

describe("e-mail addresses", () => {
  it.each([
    ["plain", "Contact: ana.silva@example.com", `Contact: ${E}`],
    ["plus tag", "ana+jobs@example.com today", `${E} today`],
    ["subdomains", "write to a_silva@mail.eu.example.co.uk.", `write to ${E}.`],
    ["hyphen and digits", "x-1.y@my-host9.example.pt,", `${E},`],
    ["percent", "joao%work@example.org", E],
    ["in brackets", "(ana@example.dev)", `(${E})`],
    ["accented local part and host", "joão@exemplo-ção.pt", E],
  ])("%s", (_n, input, expected) => {
    expect(redactContacts(input).text).toBe(expected);
  });
});

describe("links", () => {
  it.each([
    ["https", "Portfolio: https://ana.example.dev/work?x=1", `Portfolio: ${L}`],
    ["http in parentheses", "(see http://example.org/a)", `(see ${L})`],
    ["www without scheme", "www.example.com/ana.", `${L}.`],
    ["linkedin without scheme", "linkedin.com/in/ana-silva-123", L],
    ["github without scheme", "Code at github.com/anasilva, mostly Go", `Code at ${L}, mostly Go`],
    ["capitalised with a path", "LinkedIn.com/in/ana", L],
    ["bare lower-case domain", "Blog: ana-silva.dev", `Blog: ${L}`],
    ["bare domain, country TLD", "see portfolio.example.pt for more", `see ${L} for more`],
    ["end of sentence", "My site is anasilva.me.", `My site is ${L}.`],
  ])("%s", (_n, input, expected) => {
    expect(redactContacts(input).text).toBe(expected);
  });

  it.each([
    ["Node.js"],
    ["ASP.NET Core"],
    ["Vue.js and Next.js"],
    ["e.g. Kafka, i.e. streams"],
    ["Python 3.11.2"],
    ["Socket.IO"],
    ["Built .NET services"],
  ])("leaves %s alone", (input) => {
    expect(redactContacts(input)).toEqual({ text: input, removed: { emails: 0, phones: 0, links: 0 } });
  });
});

describe("phone numbers", () => {
  it.each([
    ["Portuguese mobile, international", "Tel: +351 912 345 678", `Tel: ${P}`],
    ["Portuguese mobile, no spaces", "+351912345678", P],
    ["US with area code in parentheses", "+1 (415) 555-0132", P],
    ["US national", "(415) 555-0132", P],
    ["US dashes", "415-555-0132", P],
    ["US dots", "415.555.0132", P],
    ["UK London", "+44 20 7946 0958", P],
    ["German with 00 prefix", "0049 30 1234567", P],
    ["French pairs", "+33 6 12 34 56 78", P],
    ["Brazilian mobile", "+55 11 91234-5678", P],
    ["inside a sentence", "Call me on 912 345 678 after 6pm.", `Call me on ${P} after 6pm.`],
    ["national, no spaces", "mobile 912345678", `mobile ${P}`],
    ["ten digits, no spaces", "4155550132", P],
  ])("%s", (_n, input, expected) => {
    expect(redactContacts(input).text).toBe(expected);
  });

  it.each([
    ["a year", "Since 2019 I lead the team"],
    ["a year range with a hyphen", "Acme, 2015-2020"],
    ["a year range with an en dash", "Acme, 2015 – 2020"],
    ["a list of years", "Winner 2019 2020 2021"],
    ["a salary with a comma", "expecting €85,000 a year"],
    ["a salary range without commas", "target 85000-95000 EUR"],
    ["a salary in k", "120k to 140k"],
    ["a big salary with commas", "USD 1,250,000"],
    ["a Portuguese postcode", "Rua das Flores 10, 1000-001 Lisboa"],
    ["a US ZIP+4", "San Francisco, CA 94107-1234"],
    ["a UK postcode", "London SW1A 1AA"],
    ["a German postcode", "10115 Berlin"],
    ["a date with slashes", "on 12/03/2021"],
    ["a dotted date", "from 15.03.2021"],
    ["a percentage and a count", "cut latency 35% for 10,000,000 users"],
    ["a version", "Kubernetes 1.29.3"],
    ["eight digits", "ticket 12345678"],
  ])("leaves %s alone", (_n, input) => {
    expect(redactContacts(input)).toEqual({ text: input, removed: { emails: 0, phones: 0, links: 0 } });
  });

  it("isPhone: digits from 9 to 15, prefix or parentheses decide alone", () => {
    expect(isPhone("12345678")).toBe(false);
    expect(isPhone("123456789")).toBe(true);
    expect(isPhone("1234567890123456")).toBe(false);
    expect(isPhone("+1 415 555 01")).toBe(true);
    expect(isPhone("+1 415 555")).toBe(false);
    expect(isPhone("2019 2020 2021")).toBe(false);
    expect(isPhone("85000-95000")).toBe(false);
  });
});

describe("known misses and over-redactions (documented in redact.ts and the PR)", () => {
  it.each([
    ["a spelled-out address", "ana at example dot com"],
    ["a bare domain with a capital", "AnaSilva.dev"],
    ["a scheme-less link to an unlisted TLD", "ana.photography"],
    ["a phone of eight digits", "Tel 2345 6789"],
    ["a phone spelled with words", "nine one two, three four five"],
  ])("misses %s", (_n, input) => {
    expect(redactContacts(input)).toEqual({ text: input, removed: { emails: 0, phones: 0, links: 0 } });
  });

  it.each([
    ["an IP address", "192.168.100.200"], // public-hygiene: allow (synthetic private IP)
    ["a big number written with spaces", "1 500 000 000"],
    ["socket.io written in lower case", "socket.io"],
  ])("over-redacts %s", (_n, input) => {
    const out = redactContacts(input);
    expect(out.text).not.toBe(input);
  });
});

describe("a whole synthetic CV", () => {
  const cv = [
    "Ana Exemplo — Senior Backend Engineer",
    "ana.exemplo+cv@mail.example.com · +351 912 345 678 · linkedin.com/in/ana-exemplo · https://ana.example.dev",
    "",
    "Experience",
    "Fintech Lda, Lisbon (2019-2024): built payment APIs in Go for 2,000,000 users; salary band €85,000.",
    "Reach me on 912345678 or at github.com/anaexemplo.",
  ].join("\n");

  it("removes every contact detail, keeps the rest, and counts what it removed", () => {
    const out = redactContacts(cv);
    expect(out.text).toBe(
      [
        "Ana Exemplo — Senior Backend Engineer",
        `${E} · ${P} · ${L} · ${L}`,
        "",
        "Experience",
        "Fintech Lda, Lisbon (2019-2024): built payment APIs in Go for 2,000,000 users; salary band €85,000.",
        `Reach me on ${P} or at ${L}.`,
      ].join("\n"),
    );
    expect(out.removed).toEqual({ emails: 1, phones: 2, links: 3 });
  });
});

describe("guardCv", () => {
  it(`refuses more than ${MAX_CV_CHARS.toLocaleString("en")} characters, before anything else`, () => {
    expect(guardCv("a".repeat(MAX_CV_CHARS))).toMatchObject({ ok: true });
    expect(guardCv("a".repeat(MAX_CV_CHARS + 1))).toEqual({ ok: false, reason: "cv_too_long", length: MAX_CV_CHARS + 1, maxChars: MAX_CV_CHARS });
  });

  it.each([[""], ["   \n\t  "], ["\u0000\u0001\u0007"]])("refuses an empty CV: %j", (input) => {
    expect(guardCv(input)).toEqual({ ok: false, reason: "cv_empty" });
  });

  it("turns control characters into spaces, keeps tabs and newlines, and trims", () => {
    expect(guardCv("  Go\u0000developer\r\nRust\tC  ")).toEqual({ ok: true, cv: "Go developer\nRust\tC", removed: { emails: 0, phones: 0, links: 0 } });
  });

  it("replaces a lone surrogate, which is not valid Unicode, and keeps a whole emoji (#43)", () => {
    // JSON can carry one ("\\ud83d"), and an API that rejects it would let a CV fail the
    // profile call on purpose, which gives the day's match back. The real API's answer is untested.
    expect(guardCv("Go \ud83d dev \udc00 \u{1F680}")).toMatchObject({ ok: true, cv: "Go \ufffd dev \ufffd \u{1F680}" });
  });

  it("redacts after the length check", () => {
    expect(guardCv("me: ana@example.com")).toEqual({ ok: true, cv: `me: ${E}`, removed: { emails: 1, phones: 0, links: 0 } });
  });
});

// The guard runs before the rate limit, so its cost is paid for every request, refused or not.
// Two patterns used to be quadratic on long runs of their own characters (350 to 580 ms per call
// on these inputs; prose costs about 1.5 ms). Measured after the fix: under 5 ms each, locally.
//
// A busy machine must not fail this (issue #47). So the cost is CPU time, which doesn't count the
// time spent waiting for a core, and the best of five, because CPU time still counts a garbage
// collection or compilation that lands on one sample. A quadratic pattern is over the bound in all
// five. (A ratio between two input sizes was tried: too noisy, see lesson 05v.)
describe("guardCv's cost on hostile input", () => {
  const BOUND_MS = 50;
  const SAMPLES = 5;
  const cpuMs = (run: () => void): number => {
    const before = process.cpuUsage();
    run();
    const { user, system } = process.cpuUsage(before);
    return (user + system) / 1000;
  };
  const fill = (unit: string, head = "") => (head + unit.repeat(Math.ceil(MAX_CV_CHARS / unit.length))).slice(0, MAX_CV_CHARS);
  it.each([
    ["a", fill("a")],
    ["a.", fill("a.")],
    ["1-", fill("1-")],
    ["a-", fill("a-")],
    ["a@ then a-", fill("a-", "a@")],
    ["www.", fill("www.")],
    ["1.", fill("1.")],
    ["a.a ", fill("a.a ")],
    ["1 ", fill("1 ")],
    ["(1)", fill("(1)")],
    ["a@", fill("a@")],
    ["a-.", fill("a-.")],
    ["a@a.", fill("a@a.")],
    ["+1 ", fill("+1 ")],
    // Found while fixing: each was quadratic before (350 to 480 ms).
    ["a--", fill("a--")],
    ["a_", fill("a_")],
    ["a%", fill("a%")],
    ["1.1", fill("1.1")],
    ["é.", fill("é.")],
    ["_a.", fill("_a.")],
  ])("%s, %#", (_n, text) => {
    expect(text).toHaveLength(MAX_CV_CHARS);
    guardCv(text); // warm up the compiled patterns
    let best = Infinity;
    for (let i = 0; i < SAMPLES && best >= BOUND_MS; i++) best = Math.min(best, cpuMs(() => guardCv(text)));
    expect(best).toBeLessThan(BOUND_MS);
  });

  it("still finds a second address glued to the first (the bounded local part)", () => {
    expect(redactContacts("ana@x.pt-joe@y.pt").text).toBe(`${E}${E}`);
  });

  it("a link may now start after an underscore, which only removes more", () => {
    expect(redactContacts("ana_x.github.com/a").text).toBe(`ana_${L}`);
  });
});
