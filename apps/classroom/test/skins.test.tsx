/**
 * Skins (skin.ts, skins.css): every skin keeps WCAG AA on the pairs the league theme
 * uses, every word it replaces exists, and switching a skin changes the words.
 */
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { renderToString } from "react-dom/server";
import { I18nProvider, useI18n } from "@saitory/i18n/react";
import { ru } from "@saitory/i18n";
import { SKIN_IDS, SKINS } from "../src/skin";

const css = readFileSync(join(__dirname, "../src/skins.css"), "utf8");
const block = (id: string) => {
  const m = css.match(new RegExp(`html\\[data-brand="molva"\\]\\[data-skin="${id}"\\] \\{([^}]*)\\}`));
  if (!m) throw new Error(`no token block for ${id}`);
  return Object.fromEntries([...m[1]!.matchAll(/--([\w-]+):\s*(#[0-9A-Fa-f]{6})/g)].map((x) => [x[1], x[2]]));
};
const lum = (hex: string) => {
  const c = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  return 0.2126 * c[0]! + 0.7152 * c[1]! + 0.0722 * c[2]!;
};
const ratio = (a: string, b: string) => { const [h, l] = [lum(a), lum(b)].sort((x, y) => y - x); return (h! + 0.05) / (l! + 0.05); };

const TEXT: [string, string][] = [
  ["neel", "chalk"], ["neel", "surface"], ["neel", "surface-sunk"], ["neel-muted", "chalk"], ["neel-muted", "surface"],
  ["on-mor", "mor"], ["on-genda", "genda"], ["on-rani", "rani"], ["on-night", "night-sky"], ["on-night-muted", "night-sky"],
  ["success", "chalk"], ["danger", "chalk"], ["mor-bright", "chalk"], ["mor-bright", "surface"],
];
const UI: [string, string][] = [["mor", "chalk"], ["mor", "surface"], ["rani", "chalk"], ["genda", "night-sky"], ["focus", "chalk"]];

describe("skins", () => {
  for (const id of ["signal", "slavic"]) {
    const t = block(id);
    for (const [fg, bg] of TEXT) it(`${id}: ${fg} on ${bg} ≥ 4.5`, () => expect(ratio(t[fg]!, t[bg]!)).toBeGreaterThanOrEqual(4.5));
    for (const [fg, bg] of UI) it(`${id}: ${fg} on ${bg} ≥ 3`, () => expect(ratio(t[fg]!, t[bg]!)).toBeGreaterThanOrEqual(3));
  }

  it("slavic is green", () => {
    const mor = block("slavic").mor!;
    const [r, g, b] = [1, 3, 5].map((i) => parseInt(mor.slice(i, i + 2), 16));
    expect(g).toBeGreaterThan(r!); expect(g).toBeGreaterThan(b!);
  });

  it("every replaced platform string exists in the Russian table", () => {
    for (const id of SKIN_IDS) for (const key of Object.keys(SKINS[id].i18n)) expect(ru, `${id}: ${key}`).toHaveProperty([key]);
  });

  it("the neutral skin changes nothing", () => {
    expect(SKINS.neutral.i18n).toEqual({});
    expect(SKINS.neutral.league).toEqual({});
  });

  it("a skin's words reach the screen through the i18n provider", () => {
    const Hero = () => <b>{useI18n().t("classroom.nav.hero")}</b>;
    const html = (o?: Record<string, string>) => renderToString(<I18nProvider locale="ru" overrides={o}><Hero /></I18nProvider>);
    expect(html()).toContain("Мой герой");
    expect(html(SKINS.slavic.i18n)).toContain("Мой мастер");
    expect(html(SKINS.signal.i18n)).toContain("Мой искатель");
  });
});
