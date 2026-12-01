/** Skins speak correct Russian: every term has all its forms, phrases agree in gender, case and number. */
import { describe, expect, it } from "vitest";
import { countForm, noun, render } from "../src/skins/grammar";
import { NEUTRAL, SIGNAL, SLAVIC, TERMS, type Term } from "../src/skins/lexicons";

const ALL = { NEUTRAL, SIGNAL, SLAVIC };

describe("lexicons", () => {
  for (const [name, lex] of Object.entries(ALL)) {
    it(`${name} names every term of the ontology`, () => {
      expect(Object.keys(lex).sort()).toEqual([...TERMS].sort());
      for (const t of TERMS) for (const f of lex[t as Term].sg) expect(f.trim(), `${name}.${t}`).not.toBe("");
    });
  }
  it("rejects a noun with a missing form", () => expect(() => noun("m", true, "эльф|эльфа")).toThrow());
});

describe("render", () => {
  it("agrees a verb with the gender of the word each skin uses", () => {
    const t = "{Boss} {boss?повержен|повержена|повержено|повержены}";
    expect(render(t, NEUTRAL)).toBe("Босс повержен");
    expect(render(t, SIGNAL)).toBe("Повелитель Шума повержен");
    expect(render(t, SLAVIC)).toBe("Владыка морока повержен");
    const r = "{Raid} {raid?начался|началась|началось|начались}";
    expect(render(r, NEUTRAL)).toBe("Рейд начался");
    expect(render(r, SLAVIC)).toBe("Вылазка началась");
  });
  it("puts a word in the case the phrase needs", () => {
    const t = "Отряд бьёт по {boss:dat}";
    expect(render(t, SIGNAL)).toBe("Отряд бьёт по повелителю Шума");
    expect(render(t, SLAVIC)).toBe("Отряд бьёт по владыке морока");
    expect(render("Нет {enemy:gen:pl}", SLAVIC)).toBe("Нет мороков");
  });
  it("counts in Russian", () => {
    const t = "+{n} {xp:count:n}";
    expect([1, 2, 5, 11, 21, 22].map((n) => render(t, SIGNAL, { n }))).toEqual(["+1 искра", "+2 искры", "+5 искр", "+11 искр", "+21 искра", "+22 искры"]);
    expect(render(t, SLAVIC, { n: 5 })).toBe("+5 зарубок");
    expect(render(t, NEUTRAL, { n: 3 })).toBe("+3 очка опыта");
    expect(countForm(SLAVIC.currency, 2)).toBe("куны");
  });
  it("fills parameters and leaves unknown names visible", () => {
    expect(render("{name} в {squad:prep}", SIGNAL, { name: "Аня" })).toBe("Аня в отряде");
    expect(render("{nothing}", SIGNAL)).toBe("{nothing}");
  });
  it("declines adjectival nouns", () => {
    expect(render("с {dir_qa:ins:pl}", SLAVIC)).toBe("с домовыми");
    expect(render("у {dir_game_design:gen}", SLAVIC)).toBe("у лешего");
    expect(render("{level3:nom}", SLAVIC)).toBe("мастеровой");
    expect(render("о {dir_production:prep}", SLAVIC)).toBe("о связном");
  });
});
