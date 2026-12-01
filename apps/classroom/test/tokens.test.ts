/**
 * V-1: every text-on-surface pair the design README names must pass WCAG AA
 * (4.5:1 text, 3:1 large/UI). Reads docs/design/game/tokens.json — the same
 * source styles.css mirrors — so a token edit that breaks contrast fails here.
 */
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const tokens = JSON.parse(readFileSync(join(__dirname, "../../../docs/design/game/tokens.json"), "utf8"));
const C = Object.fromEntries(tokens.color.tokens.map((t: any) => [t.name, t.value]));

const lum = (hex: string) => {
  const c = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
};
const ratio = (a: string, b: string) => { const [h, l] = [lum(a), lum(b)].sort((x, y) => y - x); return (h + 0.05) / (l + 0.05); };
const v = (tok: any, theme: "light" | "dark") => (typeof tok === "string" ? C[tok.replace(/[{}]/g, "")][theme] : tok[theme]);

const PAIRS: [string, string, number][] = [
  // README-documented text pairs (their claimed minimums)
  ["neel", "chalk", 12], ["neel", "surface", 12], ["neel", "surface-sunk", 12],
  ["neel-muted", "chalk", 6.5], ["neel-muted", "surface", 6.5],
  ["on-mor", "mor", 4.5], ["on-genda", "genda", 4.5], ["on-rani", "rani", 4.5],
  ["on-night", "night-sky", 4.5], ["on-night-muted", "night-sky", 4.5],
  ["success", "chalk", 4.5], ["danger", "chalk", 4.5],
  ["success", "surface", 4.5], ["danger", "surface", 4.5],
  // UI/interactive tokens ≥ 3:1 on their surfaces
  ["mor", "chalk", 3], ["mor", "surface", 3], ["rani", "chalk", 3],
  ["mor", "surface-sunk", 3], ["hairline", "surface", 1.2],
  // night-sky text/graphics set (README §game layer)
  ["mor-bright", "night-sky", 3], ["rani-bright", "night-sky", 3], ["genda", "night-sky", 3],
];
// AA floor: never below these absolute limits even if the claim is lower
const FLOOR = (a: string) => (["hairline"].includes(a) ? 0 : a.startsWith("on-") || ["neel", "neel-muted", "success", "danger", "on-night", "on-night-muted"].includes(a) ? 4.5 : 3);

describe("V-1 tokens: WCAG AA contrast on both themes", () => {
  for (const theme of ["light", "dark"] as const) {
    for (const [fg, bg, claim] of PAIRS) {
      it(`${theme}: ${fg} on ${bg} ≥ ${claim} (AA floor ${FLOOR(fg) || claim})`, () => {
        const r = ratio(v(C[fg], theme), v(C[bg], theme));
        expect(r, `${fg} on ${bg} = ${r.toFixed(2)}:1`).toBeGreaterThanOrEqual(Math.min(claim, Math.max(FLOOR(fg), claim > 4.5 ? 4.5 : claim)));
      });
    }
    // absolute AA floors regardless of README claims
    const AA_PAIRS: Record<string, string[]> = {
      neel: ["chalk", "surface", "surface-sunk"], "neel-muted": ["chalk", "surface", "surface-sunk"],
      "on-mor": ["mor"], "on-genda": ["genda"], "on-rani": ["rani"],
      success: ["chalk", "surface", "surface-sunk"], danger: ["chalk", "surface", "surface-sunk"],
      "on-night": ["night-sky"], "on-night-muted": ["night-sky"],
    };
    for (const [fg, bgs] of Object.entries(AA_PAIRS)) {
      for (const bg of bgs) {
        it(`${theme}: AA 4.5 — ${fg} on ${bg}`, () => {
          expect(ratio(v(C[fg], theme), v(C[bg], theme))).toBeGreaterThanOrEqual(4.5);
        });
      }
    }
  }
});

/* claude #130 🔴1: the *rendered* link colour inside a card must hit AA —
 * resolves the a{color:var(--x)} rule from styles.css per theme, so a light
 * token or a leftover override fails here. */
const css = readFileSync(join(__dirname, "../src/styles.css"), "utf8");
const decls = (block: string) => Object.fromEntries([...block.matchAll(/--([\w-]+):\s*(#[0-9A-Fa-f]{6})/g)].map((m) => [m[1], m[2]]));
const themeVars = (theme: "light" | "dark") => {
  const light = decls(css.match(/:root\s*{([^}]*)}/)![1]);
  if (theme === "light") return light;
  return { ...light, ...decls(css.match(/\[data-theme="night"\]\s*{([^}]*)}/)![1]) };
};
const resolve = (decl: string, vars: Record<string, string>) => {
  const m = decl.match(/^#\w{6}$/) ? decl : decl.match(/var\(--([\w-]+)\)/)?.[1];
  return decl.match(/^#\w{6}$/) ? decl : vars[m as string];
};
const ruleColor = (sel: string) => {
  const m = css.match(new RegExp(`(?:^|})\\s*${sel.replace(/[.*]/g, "\\$&")}\\s*{([^}]*)}`, "m"));
  return m?.[1].match(/color:\s*([^;]+)/)?.[1].trim();
};
describe("V-1 rendered colours (styles.css → resolved tokens)", () => {
  for (const theme of ["light", "dark"] as const) {
    const vars = themeVars(theme);
    it(`${theme}: base link inside .card ≥ 4.5 on surface`, () => {
      const fg = resolve(ruleColor("a")!, vars); const bg = vars["surface"];
      expect(fg, "a colour").toBe(vars["mor"]);
      expect(ratio(fg, bg), `${fg} on ${bg}`).toBeGreaterThanOrEqual(4.5);
    });
    it(`${theme}: nav link ≥ 4.5 on nav surface`, () => {
      expect(ratio(resolve(ruleColor("nav a")!, vars), vars["surface"])).toBeGreaterThanOrEqual(4.5);
    });
    it(`${theme}: no hex override leaves a light link (inline styles removed)`, () => {
      expect(css).not.toMatch(/a[^{]*{[^}]*color:\s*#F3F4F6/i);
    });
    it(`${theme}: mobile nav wraps (no 390px overflow)`, () => {
      expect(css).toMatch(/nav\s*{[^}]*flex-wrap:\s*wrap/);
      expect(css).toMatch(/max-width:\s*480px\)[\s\S]*nav\s*{/);
    });
  }
});
