import type { StringTable } from "../i18n";
import { en } from "./en";

/**
 * Pseudo-Arabic locale `ar-XA` — for RTL verification without a real
 * translation. Strings are readable English with accented vowels and «»
 * marks (Android ar-XB convention); `dir` resolves rtl via RTL_LANGS.
 * Placeholders `{name}` are preserved verbatim.
 */

const ACCENT: Record<string, string> = {
  a: "à", e: "è", i: "ì", o: "ò", u: "ù",
  A: "À", E: "È", I: "Ì", O: "Ò", U: "Ù",
};

export function pseudoize(s: string): string {
  // lengthen ~30% like real translations and preserve {placeholders}
  const parts = s.split(/(\{[^}]+\})/g);
  const out = parts
    .map((p) => (p.startsWith("{") ? p : p.replace(/[aeiouAEIOU]/g, (c) => ACCENT[c] ?? c)))
    .join("");
  return `»${out}«`;
}

export const arXA: StringTable = Object.fromEntries(
  Object.entries(en).map(([k, v]) => [k, pseudoize(v)]),
);
