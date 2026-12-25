// The colours in src/app/globals.css: what is read or used must stand out from what is behind it, in light and in dark.
// The limits are those of WCAG 2.2: 4.5:1 for text, 3:1 for the edge of a control and for a bar in a chart.
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const CSS = readFileSync("src/app/globals.css", "utf8");

/** Each colour by name, first as it is in light and then as it is in dark. */
const PAIRS = [...CSS.matchAll(/--([a-z-]+):\s*light-dark\((#[0-9a-f]{6}), (#[0-9a-f]{6})\);/g)];
const LIGHT = Object.fromEntries(PAIRS.map(([, name, light]) => [name!, light!]));
const DARK = Object.fromEntries(PAIRS.map(([, name, , dark]) => [name!, dark!]));

/**
 * Each text colour, and the surfaces it is written on. A pair turned round has the same contrast: `card` on `danger` in
 * the window that asks before a step, and `background` on `foreground` in the message that confirms one.
 */
const TEXT: [string, string[]][] = [
  ["foreground", ["background", "card", "subtle", "primary-soft", "border", "band", "band-warm"]],
  ["muted", ["background", "card", "subtle", "border", "band", "band-warm"]],
  ["primary", ["background", "card", "subtle", "band", "band-warm"]],
  ["primary-strong", ["background", "card", "subtle", "primary-soft", "band", "band-warm"]],
  ["on-primary", ["primary", "primary-strong"]],
  ["on-brand", ["brand", "brand-raised"]],
  ["success", ["success-soft", "card"]],
  ["warning", ["warning-soft"]],
  ["danger", ["danger-soft", "card", "subtle"]],
  ["neutral", ["neutral-soft"]],
];

/** Each edge or bar, and what it lies on. The focus ring is `primary-strong`, and `on-brand` on the brand's colour. */
const EDGES: [string, string[]][] = [
  ["control", ["background", "card", "subtle", "band", "band-warm"]],
  ["danger", ["background", "card", "subtle"]],
  ["primary-strong", ["background", "card", "subtle", "primary-soft", "danger-soft", "band", "band-warm"]],
  ["chart", ["card", "chart-track"]],
];

function luminance(hex: string): number {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const s = Number.parseInt(hex.slice(i, i + 2), 16) / 255;
    return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
}

function contrast(a: string, b: string): number {
  const [low, high] = [luminance(a), luminance(b)].sort((x, y) => x - y);
  return (high! + 0.05) / (low! + 0.05);
}

/** The pairs that fall short, as "muted on card: 4.1". */
function tooClose(colours: Record<string, string>, pairs: [string, string[]][], least: number): string[] {
  return pairs.flatMap(([front, behind]) =>
    behind
      .map((back) => ({ back, ratio: contrast(colours[front]!, colours[back]!) }))
      .filter(({ ratio }) => ratio < least)
      .map(({ back, ratio }) => `${front} on ${back}: ${ratio.toFixed(2)}`),
  );
}

describe("contrast", () => {
  it("is measured as WCAG defines it", () => {
    expect(contrast("#000000", "#ffffff")).toBeCloseTo(21, 5);
    // The lightest grey that still passes for text on white.
    expect(contrast("#767676", "#ffffff")).toBeCloseTo(4.54, 2);
  });
});

describe.each([
  ["light", LIGHT],
  ["dark", DARK],
])("the %s colours", (_, colours) => {
  it("keep text readable on every surface it is written on", () => {
    expect(tooClose(colours, TEXT, 4.5)).toEqual([]);
  });

  it("keep controls, the focus ring and bars visible", () => {
    expect(tooClose(colours, EDGES, 3)).toEqual([]);
  });
});

describe("the list of colours", () => {
  it("gives every colour a page can use a value for light and one for dark", () => {
    const used = [...CSS.matchAll(/--color-[a-z-]+: var\(--([a-z-]+)\);/g)].map(([, name]) => name!);
    expect(used.length).toBeGreaterThan(20);
    expect(used.toSorted()).toEqual(Object.keys(LIGHT).toSorted());
  });

  it("has no colour that this file doesn't check", () => {
    const checked = new Set([...TEXT, ...EDGES].flatMap(([front, behind]) => [front, ...behind]));
    expect(Object.keys(LIGHT).filter((name) => !checked.has(name))).toEqual([]);
  });
});
