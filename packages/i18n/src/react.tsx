/** Thin React binding: provider + useI18n(). */
import { createContext, useContext, useMemo, useEffect, type ReactNode } from "react";
import { createI18n, type I18n, type StringTable } from "./i18n";
import { TABLES } from "./index";

export { LOCALES } from "./index";

const Ctx = createContext<I18n>(createI18n("en", TABLES));

/**
 * `overrides` lays strings over the table of `locale` (a skin's words, ADR-SKINS).
 * Keys it does not name fall through to the locale, then to English, as usual.
 */
export function I18nProvider({ locale, overrides, post, children }: { locale: string; overrides?: StringTable; post?: (s: string) => string; children: ReactNode }) {
  const i18n = useMemo(() => {
    if (!overrides || !Object.keys(overrides).length) return createI18n(locale, TABLES, post);
    const tables: Record<string, StringTable> = { ...TABLES };
    tables[locale] = { ...(tables[locale] ?? {}), ...overrides };
    return createI18n(locale, tables, post);
  }, [locale, overrides, post]);
  // dir + lang on <html> drive mirror layout and bidi handling globally.
  useEffect(() => {
    document.documentElement.dir = i18n.dir;
    document.documentElement.lang = i18n.locale;
  }, [i18n]);
  return <Ctx.Provider value={i18n}>{children}</Ctx.Provider>;
}

export function useI18n(): I18n {
  return useContext(Ctx);
}
