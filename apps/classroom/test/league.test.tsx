import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { renderToStaticMarkup } from "react-dom/server";
import { I18nProvider } from "@saitory/i18n/react";
import { BRAND } from "../src/brand";
import { BrandLogo, MolvaMark } from "../src/BrandLogo";
import { MolvaLanding } from "../src/MolvaLanding";
import { LeagueHelp, LeaguePeople, SocialReturn } from "../src/LeagueCommunity";
import { OpportunityBoard, PartnerPortal, Showcase } from "../src/League";
import { icsOf, LeagueEvents, monthGrid, whenText, zoneShort } from "../src/LeagueEvents";
import type { LeagueEvent } from "../src/leagueApi";
import { useLeagueText, type LeagueKey } from "../src/leagueText";
import { useNavText } from "../src/navText";

const src = (name: string) => readFileSync(new URL(`../src/${name}`, import.meta.url), "utf8");
const server = (name: string) => readFileSync(new URL(`../../../server/classroom/src/${name}`, import.meta.url), "utf8");
const inRu = (el: JSX.Element) => renderToStaticMarkup(<I18nProvider locale="ru">{el}</I18nProvider>);
const inEn = (el: JSX.Element) => renderToStaticMarkup(<I18nProvider locale="en">{el}</I18nProvider>);

function Say({ k, p }: { k: LeagueKey; p?: Record<string, string | number> }) { const { L } = useLeagueText(); return <>{L(k, p)}</>; }
function Err({ code }: { code: string }) { const { E } = useLeagueText(); return <>{E({ code })}</>; }
function Nav({ en }: { en: string }) { return <>{useNavText()(en)}</>; }

describe("the league's words", () => {
  const table = src("leagueText.ts");
  const pairs = [...table.matchAll(/"([\w.{}-]+)": "((?:[^"\\]|\\.)*)"/g)];
  it("has Russian for every key", () => {
    expect(pairs.length).toBeGreaterThan(300);
    for (const [, key, ru] of pairs) expect(ru!.trim(), key).not.toBe("");
    // a brand name such as VK or OnlyGames may stand alone; everything else is Russian
    const notRu = pairs.filter(([, k, ru]) => !/[а-яё]/i.test(ru!) && !/^\d|14\+/.test(k!) && !/^(VK ID|Яндекс ID|Mail\.ru|OnlyGames|VK|Telegram|\d+\+?)$/.test(ru!)).map((p) => `${p[1]}=${p[2]}`);
    expect(notRu).toEqual([]);
  });
  it("says in words every refusal a person can cause from a form", () => {
    const keys = new Set(pairs.map((p) => p[1]));
    const codes = new Set([...`${server("league.ts")}\n${server("league-community.ts")}`.matchAll(/err\(4(?:00|03|09|22|29), "([A-Z_]+)"/g)].map((m) => m[1]!));
    // refusals of the interface itself (a wrong enum, a route), which no form can send
    const notFromAForm = new Set(["BAD_KIND", "BAD_DISCIPLINE", "BAD_FORMAT", "BAD_MIN_AGE", "BAD_NUMBER", "BAD_STATUS", "BAD_CATEGORY", "FORBIDDEN", "NOT_A_PARTNER", "ALREADY_A_PARTNER", "OWN_OPPORTUNITY", "OWN_PROJECT", "NOT_PUBLISHED", "ALREADY_DECIDED", "CLOSED"]);
    const missing = [...codes].filter((c) => !notFromAForm.has(c) && !keys.has(`e.${c}`));
    expect(missing).toEqual([]);
    expect(inRu(<Err code="CONTACTS_NOT_ALLOWED" />)).toContain("Уберите телефоны");
    expect(inRu(<Err code="SOMETHING_NEW" />)).toContain("Не получилось");
  });
  it("fills in numbers and names", () => {
    expect(inRu(<Say k="board.from" p={{ n: 16 }} />)).toBe("от 16 лет");
  });
  it("puts the header and the dashboard into Russian", () => {
    expect(inRu(<Nav en="Skill map" />)).toBe("Карта навыков");
    expect(inRu(<Nav en="Something not in the table" />)).toBe("Something not in the table");
  });
});

describe("the brand", () => {
  it("uses the MOLVA brand and league sections", () => {
    expect(BRAND).toMatchObject({ id: "molva", league: true, theme: "night" });
    const html = inEn(<BrandLogo />);
    expect(html).toContain("<svg");
    expect(html).toContain("Молодежная Лига");
  });
  it("draws the league's mark as a vector", () => {
    const svg = renderToStaticMarkup(<MolvaMark size={26} />);
    expect(svg).toContain("<polygon");
    expect(svg).toContain('aria-hidden="true"');
  });
  it("keeps the league theme behind its own attribute, so the default build looks the same", () => {
    const css = src("brand-molva.css");
    // every rule that touches a base element or token is scoped to the brand
    const unscoped = css.split("}").map((r) => r.trim()).filter((r) => /^(?:html|body|a|button|nav|h[1-3]|\.badge|\.tabs|\.card)\b/.test(r) && !r.includes('data-brand="molva"'));
    expect(unscoped).toEqual([]);
    expect(css).toContain("--mor: #FF8347");
  });
  it("keeps account-only navigation and empty sections out of the guest menu", () => {
    const app = src("App.tsx");
    for (const href of ["#/dashboard", "#/studio", "#/workbench", "#/internships", "#/training", "#/constellation", "#/collection", "#/team", "#/alchemy-pets", "#/review", "#/mistakes", "#/messages", "#/hero", "#/prologue", "#/assistant"]) {
      expect(app, href).toMatch(new RegExp(`\\{me && (?:!isTeacher && )?<a role="menuitem"[^>]+href="${href}"`));
    }
    for (const section of ["nav-pillar-deck-pets", "nav-pillar-studio", "nav-pillar-hero"]) {
      expect(app, section).toContain(`{me && <p className="nav-menu-label" data-testid="${section}"`);
    }
  });
});

describe("the calendar", () => {
  const jam = { id: "e1", title: "Зимний джем; день 1, зал", summary: "Два дня.", city: "Казань", place: "Зал", day: "2026-12-05", endDay: "2026-12-06", startTime: "12:00", endTime: "18:00", timeZone: "Europe/Moscow", startsAt: Date.UTC(2026, 11, 5, 9), endsAt: Date.UTC(2026, 11, 6, 15), status: "published" } as LeagueEvent;
  it("lays a month out in weeks from Monday", () => {
    const nov = monthGrid(2026, 10); // November 2026 starts on a Sunday
    expect(nov[0]).toEqual([null, null, null, null, null, null, "2026-11-01"]);
    expect(nov.at(-1)![0]).toBe("2026-11-30");
    expect(nov.flat().filter(Boolean)).toHaveLength(30);
    expect(monthGrid(2027, 1).flat().filter(Boolean)).toHaveLength(28); // February 2027 starts on a Monday: four full weeks
    expect(monthGrid(2027, 1)).toHaveLength(4);
    expect(monthGrid(2028, 1).flat().filter(Boolean)).toHaveLength(29); // a leap year
  });
  it("says a date the way the organiser set it, with the zone named", () => {
    expect(whenText(jam)).toBe("5–6 декабря, 12:00–18:00 МСК");
    expect(whenText({ ...jam, endDay: "2026-12-05", endTime: "" })).toBe("5 декабря, 12:00 МСК");
    expect(whenText({ ...jam, day: "2026-11-30", endDay: "2026-12-01" })).toBe("30 ноября – 1 декабря, 12:00–18:00 МСК");
    expect(whenText({ ...jam, endDay: "2026-12-05", timeZone: "Asia/Yekaterinburg" }, true)).toBe("суббота, 5 декабря, 12:00–18:00 МСК+2");
    expect(zoneShort("Europe/Kaliningrad")).toBe("МСК−1");
    expect(zoneShort("UTC")).toBe("UTC");
  });
  it("writes an .ics a calendar app can read", () => {
    const ics = icsOf(jam, "https://molva.example/#/league/events/e1");
    expect(ics.split("\r\n")).toEqual(expect.arrayContaining(["BEGIN:VCALENDAR", "BEGIN:VEVENT", "DTSTART:20261205T090000Z", "DTEND:20261206T150000Z", "END:VEVENT", "END:VCALENDAR"]));
    // commas and semicolons are escaped, as the format asks
    expect(ics).toContain("SUMMARY:Зимний джем\\; день 1\\, зал");
    expect(ics).toContain("LOCATION:Казань\\, Зал");
    expect(icsOf({ ...jam, status: "cancelled" }, "x")).toContain("STATUS:CANCELLED");
  });
  it("names itself before any event has loaded", () => {
    expect(inRu(<LeagueEvents me={null} route="/league/events" />)).toContain("Календарь и события");
  });
});

describe("the league's screens (first paint, before any data)", () => {
  it("landing: one headline, both entrances, the three sections and the five kinds of help", () => {
    const html = inRu(<MolvaLanding signedIn={false} onLogin={() => {}} />);
    expect(html.match(/<h1/g)).toHaveLength(1);
    expect(html).toContain('href="#/login"');
    expect(html).toContain('href="#/partners"');
    for (const href of ["#/league/practice", "#/league/jobs", "#/league/showcase", "#/league/help?c=tools", "#/league/help?c=grants"]) expect(html).toContain(`href="${href}"`);
    expect(html).toContain('role="img"');
    // the visitor can try the world in another skin straight on the hero (ADR-SKINS)
    expect(html).toContain('aria-label="Посмотреть мир платформы другим скином"');
    for (const id of ["neutral", "signal", "slavic"]) expect(html).toContain(`data-testid="mv-skin-${id}"`);
    // the geography section renders as dependency-free SVG with the two views
    expect(html).toContain('data-testid="mv-svg-ru"');
    expect(html).toContain('data-testid="mv-map-pin-moscow"');
    expect(html).toContain('data-testid="mv-map-moscow"');
    expect(html).toContain('class="mv-svg-land"');
    // fog of war: unexplored territory is dark, known points light it up
    expect(html).toContain('data-testid="mv-fog"');
    expect(inRu(<MolvaLanding signedIn onLogin={() => {}} />)).toContain('href="#/dashboard"');
  });
  it("each section names itself and says what it is for", () => {
    expect(inRu(<OpportunityBoard mode="practice" me={null} />)).toContain("Практика и стажировки");
    expect(inRu(<OpportunityBoard mode="jobs" me={null} />)).toContain("Отклик уходит через платформу");
    expect(inRu(<Showcase me={null} />)).toContain("Без лайков и рейтингов");
    expect(inRu(<LeaguePeople me={null} />)).toContain("Амбассадоры");
    const help = inRu(<LeagueHelp me={null} />);
    for (const word of ["Инструменты разработки", "Консультации", "Издание", "Продюсирование", "Помощь в грантах"]) expect(help).toContain(word);
  });
  it("the partners' entrance is its own sign-in, with registration", () => {
    const html = inRu(<PartnerPortal me={null} onLogin={() => {}} />);
    expect(html).toContain("Вход для партнёров");
    expect(html).toContain('type="password"');
    expect(html).toContain("Новая организация");
  });
  it("a return from a sign-in service without a code says so instead of hanging", () => {
    expect(inRu(<SocialReturn onLogin={() => {}} />)).toContain("Ссылка для входа устарела");
  });
});
