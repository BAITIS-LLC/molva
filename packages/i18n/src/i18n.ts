/**
 * @saitory/i18n — string tables + locale formats + direction (R-1).
 *
 * Design: plain tables keyed by dot-path (`catalog.title`), `t()` with
 * `{name}` interpolation, `fmtNum`/`fmtDate` via Intl, `dir()` for RTL,
 * `negotiateLocale` for Accept-Language-ish matching. No dependencies.
 *
 * Locales shipped: `en` (complete), `ar-XA` pseudo-locale (accented English
 * + RTL) used to verify RTL mirroring without a real translation.
 */

export type StringTable = Record<string, string>;

export const RTL_LANGS = new Set(["ar", "he", "fa", "ur", "ar-XA"]);

/** Base language subtag, e.g. "ar-EG" → "ar", "pt-BR" → "pt". */
export function baseLang(locale: string): string {
  return locale.split(/[-_]/)[0] ?? locale;
}

export function isRtl(locale: string): boolean {
  return RTL_LANGS.has(locale) || RTL_LANGS.has(baseLang(locale));
}

/**
 * Pick the best supported locale for a requested one.
 *   negotiateLocale("ar-EG", ["en","ar"]) → "ar"
 *   negotiateLocale("fr",    ["en"])      → "en" (first = fallback)
 */
export function negotiateLocale(want: string | undefined, supported: readonly string[]): string {
  if (supported.length === 0) return "en";
  if (!want) return supported[0]!;
  const norm = want.trim();
  if (supported.includes(norm)) return norm;
  const base = baseLang(norm);
  const pref = supported.find((l) => l === base || baseLang(l) === base);
  return pref ?? supported[0]!;
}

/** Accept-Language header → best supported locale. */
export function fromAcceptLanguage(header: string | undefined, supported: readonly string[]): string {
  if (!header) return supported[0] ?? "en";
  const prefs = header
    .split(",")
    .map((p) => {
      const [tag, q] = p.trim().split(";");
      return { tag: tag!.trim(), q: q ? Number(q.replace("q=", "")) || 0 : 1 };
    })
    .sort((a, b) => b.q - a.q);
  for (const { tag } of prefs) {
    const hit = negotiateLocale(tag, supported);
    if (tag === "*" ) return supported[0]!;
    if (supported.includes(hit)) return hit;
  }
  return supported[0] ?? "en";
}

export type PluralForms = { one: string; few: string; many: string; other?: string };

/** Russian: 1, 21, 31… one; 2–4 few; 5–20 and 11–14 many. English: 1 one, else other. */
export function pluralCategory(locale: string, n: number): keyof PluralForms {
  const abs = Math.abs(Math.floor(n));
  const lang = baseLang(locale);
  if (lang === "ru") {
    const mod10 = abs % 10;
    const mod100 = abs % 100;
    if (mod10 === 1 && mod100 !== 11) return "one";
    if (mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)) return "few";
    return "many";
  }
  return abs === 1 ? "one" : "other";
}

export interface I18n {
  readonly locale: string;
  readonly dir: "ltr" | "rtl";
  /** Lookup with `{name}` interpolation. Missing key → `⟦key⟧` (visible). */
  t(key: string, params?: Record<string, string | number>): string;
  /** Pick a plural form. `{n}` inside the form is replaced. */
  plural(n: number, forms: PluralForms): string;
  fmtNum(n: number, opts?: Intl.NumberFormatOptions): string;
  fmtDate(d: Date | number, opts?: Intl.DateTimeFormatOptions): string;
}

/** `post` runs over every finished line (a skin fills its {@term} words there). */
export function createI18n(locale: string, tables: Record<string, StringTable>, post?: (s: string) => string): I18n {
  const loc = negotiateLocale(locale, Object.keys(tables));
  const table = tables[loc] ?? {};
  const en = tables.en ?? {};
  return {
    locale: loc,
    dir: isRtl(loc) ? "rtl" : "ltr",
    t(key, params) {
      let s = table[key] ?? en[key];
      if (s === undefined) return `⟦${key}⟧`;
      if (params) for (const [k, v] of Object.entries(params)) {
        s = s.split(`{${k}}`).join(String(v));
      }
      return post ? post(s) : s;
    },
    plural(n, forms) {
      const cat = pluralCategory(loc, n);
      const s = forms[cat] ?? forms.other ?? forms.many;
      return s.split("{n}").join(String(n));
    },
    fmtNum(n, opts) {
      return new Intl.NumberFormat(loc === "ar-XA" ? "ar-EG" : loc, opts).format(n);
    },
    fmtDate(d, opts = { dateStyle: "medium" }) {
      return new Intl.DateTimeFormat(loc === "ar-XA" ? "ar-EG" : loc, opts).format(d);
    },
  };
}
