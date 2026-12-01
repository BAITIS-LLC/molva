import { describe, expect, it } from "vitest";
import { createI18n, negotiateLocale, fromAcceptLanguage, isRtl, pluralCategory, TABLES, LOCALES, pseudoize } from "../src/index";

describe("negotiateLocale", () => {
  it("exact → prefix → fallback order", () => {
    expect(negotiateLocale("ar-EG", ["en", "ar"])).toBe("ar");
    expect(negotiateLocale("ar", ["en", "ar-XA"])).toBe("ar-XA");
    expect(negotiateLocale("fr", ["en"])).toBe("en");
    expect(negotiateLocale(undefined, ["en", "ar-XA"])).toBe("en");
  });
  it("Accept-Language header parsing", () => {
    expect(fromAcceptLanguage("ar-EG,ar;q=0.9,en;q=0.8", ["en", "ar-XA"])).toBe("ar-XA");
    expect(fromAcceptLanguage("en-US,en;q=0.9", ["en"])).toBe("en");
    expect(fromAcceptLanguage(undefined, ["en"])).toBe("en");
  });
});

describe("direction", () => {
  it("en ltr; ar/ar-XA/he/fa rtl", () => {
    expect(isRtl("en")).toBe(false);
    expect(isRtl("ar-XA")).toBe(true);
    expect(isRtl("ar")).toBe(true);
    expect(isRtl("he-IL")).toBe(true);
    const i = createI18n("ar-XA", TABLES);
    expect(i.dir).toBe("rtl");
  });
});

describe("t()", () => {
  it("lookup + {param} interpolation + missing key visible", () => {
    const i = createI18n("en", TABLES);
    expect(i.t("classroom.catalog.title")).toBe("Catalog");
    expect(i.t("classroom.player.quizHint", { n: 3, pass: 70 })).toBe("3 questions. Pass at 70%.");
    expect(i.t("no.such.key")).toBe("⟦no.such.key⟧");
  });
  it("pseudo-arabic: accented, wrapped, placeholders intact", () => {
    const i = createI18n("ar-XA", TABLES);
    const s = i.t("classroom.player.quizHint", { n: 3, pass: 70 });
    expect(s.startsWith("»")).toBe(true);
    expect(s).toContain("3"); // placeholders interpolated, not accented
    expect(s).toContain("70%");
    expect(pseudoize("Hello {x}")).toBe("»Hèllò {x}«");
  });
});

describe("Intl formats", () => {
  it("fmtNum/fmtDate follow locale (ar-XA → ar-EG digits)", () => {
    const en = createI18n("en", TABLES);
    const ar = createI18n("ar-XA", TABLES);
    expect(en.fmtNum(1234.5)).toBe("1,234.5");
    expect(ar.fmtNum(1234)).toContain("١"); // Arabic-Indic digit
    expect(en.fmtDate(Date.UTC(2026, 0, 15))).toContain("Jan");
    const ru = createI18n("ru", TABLES);
    expect(ru.fmtNum(1234.5)).toMatch(/1[\s\u00a0]234,5|1234,5/);
    expect(ru.fmtDate(Date.UTC(2026, 0, 15))).toMatch(/янв/i);
  });
});

describe("Russian plurals", () => {
  it("1 / 2 / 5 / 11 / 21", () => {
    expect(pluralCategory("ru", 1)).toBe("one");
    expect(pluralCategory("ru", 2)).toBe("few");
    expect(pluralCategory("ru", 5)).toBe("many");
    expect(pluralCategory("ru", 11)).toBe("many");
    expect(pluralCategory("ru", 21)).toBe("one");
    const ru = createI18n("ru", TABLES);
    expect(ru.plural(2, { one: "{n} урок", few: "{n} урока", many: "{n} уроков" })).toBe("2 урока");
    expect(createI18n("en", TABLES).plural(1, { one: "{n} lesson", few: "{n} lessons", many: "{n} lessons" })).toBe("1 lesson");
  });
});

describe("table completeness", () => {
  it("ar-XA covers every en key; no stray keys", () => {
    const en = TABLES.en, xa = TABLES["ar-XA"];
    expect(Object.keys(xa).sort()).toEqual(Object.keys(en).sort());
    expect(LOCALES).toEqual(["en", "ar-XA", "hi", "ta", "bn", "mr", "ru"]);
  });
  it("ru covers every en key", () => {
    expect(Object.keys(TABLES.ru).sort()).toEqual(Object.keys(TABLES.en).sort());
    expect(TABLES.ru["classroom.nav.signIn"]).toBe("Войти");
    expect(TABLES.ru["studio.editor.tab"]).toBe("Редактор");
  });
  for (const lang of ["hi", "ta", "bn", "mr"] as const) {
    it(`${lang} draft covers every common.* + classroom.* en key; other namespaces fall back to en`, () => {
      const en = TABLES.en, tb = TABLES[lang];
      const scope = Object.keys(en).filter((k) => k.startsWith("common.") || k.startsWith("classroom."));
      expect(Object.keys(tb).sort()).toEqual(scope.sort());
      const i = createI18n(lang, TABLES);
      expect(i.t("classroom.nav.signIn")).toBe(tb["classroom.nav.signIn"]);
      expect(i.t("studio.title")).toBe(en["studio.title"]); // uncovered namespace → en fallback, not ⟦key⟧
    });
  }
});
