// PR 7e (#141): the cited mark in dark mode was #181D30 on #121317, 1.11:1, and nobody could see the
// proof. jsdom computes no colours, so this reads tokens.css itself and checks the WCAG ratios, so a
// later token change can't quietly bring the bug back.

import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const css = readFileSync(path.join(__dirname, "tokens.css"), "utf8");

function block(selector: "light" | "dark"): string {
  if (selector === "light") return css.slice(0, css.indexOf("@media (prefers-color-scheme: dark)"));
  const from = css.indexOf("@media (prefers-color-scheme: dark)");
  return css.slice(from, css.indexOf("\n}\n", from));
}

function token(scheme: "light" | "dark", name: string): string {
  const m = block(scheme).match(new RegExp(`${name}:\\s*(#[0-9A-Fa-f]{6})\\s*;`));
  if (!m?.[1]) throw new Error(`${name} has no hex value in the ${scheme} block`);
  return m[1];
}

// WCAG 2.x relative luminance and contrast ratio.
function luminance(hex: string): number {
  const channel = (i: number) => {
    const v = parseInt(hex.slice(i, i + 2), 16) / 255;
    return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * channel(1) + 0.7152 * channel(3) + 0.0722 * channel(5);
}
function contrast(a: string, b: string): number {
  const [la, lb] = [luminance(a), luminance(b)];
  return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
}

describe("contrast()", () => {
  it("matches the WCAG reference points", () => {
    expect(contrast("#FFFFFF", "#000000")).toBeCloseTo(21, 5);
    expect(contrast("#777777", "#FFFFFF")).toBeCloseTo(4.48, 2);
  });
});

describe("--c-mark, the cited part of a passage (#141)", () => {
  it("light: the same colour --c-tint had, so light mode doesn't change", () => {
    expect(token("light", "--c-mark")).toBe("#EEF2FF");
  });

  it("dark: the fill stands out from the page and from the surface", () => {
    const mark = token("dark", "--c-mark");
    expect(contrast(mark, token("dark", "--c-bg"))).toBeGreaterThanOrEqual(2.2);
    expect(contrast(mark, token("dark", "--c-surface"))).toBeGreaterThanOrEqual(2);
  });

  it("dark: text on the mark stays at WCAG AA, and the underline stays visible on it", () => {
    const mark = token("dark", "--c-mark");
    expect(contrast(token("dark", "--c-ink"), mark)).toBeGreaterThanOrEqual(4.5);
    expect(contrast(token("dark", "--c-machine"), mark)).toBeGreaterThanOrEqual(3);
  });
});
