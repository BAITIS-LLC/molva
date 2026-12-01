/**
 * Russian nouns with their forms, and phrase templates that agree with them
 * (docs/ADR-SKINS.md §2). A skin names the same things in different words; a
 * phrase is written once and comes out right in every skin: «Морок повержен»,
 * «Машина повержена», «5 искр», «2 зарубки».
 *
 * Template syntax, inside braces:
 *   {term}            nominative singular
 *   {term:gen}        a case: nom gen dat acc ins prep
 *   {term:dat:pl}     a case, plural
 *   {term:count:n}    the noun for the number in param n: 1 искра, 2 искры, 5 искр
 *   {term?м|ж|с|мн}   a word that agrees with the term's gender (мн for plural-only nouns)
 *   {Term…}           a capital first letter (any of the above)
 *   {param}           a plain parameter
 * In i18n lines terms are written {@term…} (renderTerms), so they never clash with parameters.
 */
import { pluralCategory } from "@saitory/i18n";

export const CASES = ["nom", "gen", "dat", "acc", "ins", "prep"] as const;
export type Case = (typeof CASES)[number];
export type Gender = "m" | "f" | "n";

export interface Noun {
  gender: Gender;
  animate: boolean;
  sg: readonly [string, string, string, string, string, string];
  pl?: readonly [string, string, string, string, string, string];
}

/**
 * Shorthand: "эльф|эльфа|эльфу|эльфа|эльфом|эльфе" plus the plural the same way.
 * Throws on a wrong number of forms, so a typo fails at load, not on screen.
 */
export function noun(gender: Gender, animate: boolean, sg: string, pl?: string): Noun {
  const split = (s: string) => {
    const f = s.split("|");
    if (f.length !== 6) throw new Error(`noun needs 6 forms: ${s}`);
    return f as unknown as Noun["sg"];
  };
  return { gender, animate, sg: split(sg), ...(pl ? { pl: split(pl) } : {}) };
}

export function form(n: Noun, c: Case = "nom", plural = false): string {
  const i = CASES.indexOf(c);
  return (plural && n.pl ? n.pl : n.sg)[i]!;
}

/** 1 → nom sg, 2–4 → gen sg, 5+ → gen pl (Russian counting). */
export function countForm(n: Noun, count: number): string {
  const cat = pluralCategory("ru", count);
  if (cat === "one") return n.sg[0];
  if (cat === "few") return n.sg[1];
  return (n.pl ?? n.sg)[1];
}

const cap = (s: string) => (s ? s[0]!.toUpperCase() + s.slice(1) : s);

export type Lexicon<K extends string> = Record<K, Noun>;

/**
 * Fill a template. Unknown terms and parameters are left visible as {name}, so a
 * mistake shows up in tests and on screen instead of silently disappearing.
 */
export function render<K extends string>(template: string, lex: Lexicon<K>, params: Record<string, string | number> = {}): string {
  return template.replace(/\{([^{}]+)\}/g, (whole, body: string) => {
    const agree = body.match(/^([\p{L}_]+)\?(.+)$/u);
    if (agree) {
      const [, key, variants] = agree;
      const n = lex[key!.toLowerCase() as K];
      if (!n) return whole;
      const v = variants!.split("|");
      const pick = n.pl && !n.sg[0] ? v[3] : n.gender === "m" ? v[0] : n.gender === "f" ? v[1] : v[2];
      return pick ?? whole;
    }
    const [rawKey, a, b] = body.split(":");
    const key = rawKey!;
    const lower = key.toLowerCase();
    const n = lex[lower as K];
    if (!n) return lower in params ? String(params[lower]) : key in params ? String(params[key]) : whole;
    let out: string;
    if (a === "count") {
      const c = Number(params[b ?? "n"]);
      if (!Number.isFinite(c)) return whole;
      out = countForm(n, c);
    } else {
      const c = (a ?? "nom") as Case;
      if (!CASES.includes(c)) return whole;
      out = form(n, c, b === "pl");
    }
    return key[0] !== lower[0] ? cap(out) : out;
  });
}

/**
 * Fill only the {@term…} tokens of a finished string (an i18n line after its own
 * parameters are in). The @ keeps terms apart from ordinary parameters such as {course}.
 */
export function renderTerms<K extends string>(s: string, lex: Lexicon<K>): string {
  if (!s.includes("{@")) return s;
  return s.replace(/\{@([^{}]+)\}/g, (whole, body: string) => {
    const out = render(`{${body}}`, lex);
    return out === `{${body}}` ? whole : out;
  });
}
