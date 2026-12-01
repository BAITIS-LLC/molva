import { describe, expect, it } from "vitest";
import { memLeagueStore } from "../src/league";
import { handleSiteContent, siteDocument } from "../src/site-content";

const admin = { method: "GET", path: "/site/admin", body: {}, userId: "root", platformAdmin: true, store: memLeagueStore() };

describe("public site content", () => {
  it("ships the eight approved leadership profiles as public defaults", () => {
    const d = siteDocument(admin.store, "people");
    expect(d.published.blocks.map(({ title, subtitle, text }) => [title, subtitle, text])).toEqual([
      ["Алексей Копцев", "Президент Лиги", "Более 25 лет в индустрии, более 30 коммерчески успешных игр. Работал в Alawar, Wargaming, Cyberia Nova и SibArtisans. Ментор инди-команд: помогает с продюсированием, питчингом и выходом к издателям. В портфолио — «Смута», «Земский собор» и «Смутное время»."],
      ["Станислав Лаук-Дубицкий", "Директор по научной деятельности", "Кандидат биологических наук, доцент, продюсер и эксперт по грантам. Основатель журнала ГИКИ и участник научного и грантового направления Лиги; поддерживает публикации молодых авторов и междисциплинарное наставничество."],
      ["Елена Ляпунцова", "Руководитель образовательного направления", "Профессор МГТУ им. Н. Э. Баумана."],
      ["Мария Савина", "HR Архитектор", "Более 25 лет в управлении персоналом, основатель кадрового агентства, психолог, педагог"],
      ["Михаил Коваленко", "Руководитель направления по работе с вузами", "Старший преподаватель кафедры игровой индустрии РТУ МИРЭА, руководитель САО «Игровая и креативная индустрия», основатель игровой студии BAITIS, директор deep corp., трекер-наставник технологических стартапов, резидент Сколково."],
      ["Анвар Мурсалимов", "Руководитель школьного направления", "Российский специалист в сфере образования, игровой индустрии и цифровых медиа. Академический директор (декан) факультета игровой индустрии и киберспорта, преподаватель образовательных программ в Университете «Синергия», автор и руководитель образовательного проекта «Детский киберспортивный клуб „КС1741“» (Москва)."],
      ["Леонид Ганин", "Куратор юношеского трека видеоигр", "Разработчик, геймдизайнер, продюсер, основатель платформы для no-code создания игр."],
      ["Никита Шарипов", "Куратор видеоген трека лиги", "Разработчик, режиссер, спикер, белый хакер."],
    ]);
  });

  it("serves the league overview with editable tracks, principles, and career steps", () => {
    const store = memLeagueStore();
    const about = siteDocument(store, "about");
    expect(about.published.blocks.filter((block) => block.id.startsWith("track-"))).toHaveLength(8);
    expect(about.published.blocks.filter((block) => block.id.startsWith("career-"))).toHaveLength(6);
    expect(about.published.blocks.filter((block) => block.id.startsWith("principle-"))).toHaveLength(5);
    expect(about.published.blocks.filter((block) => block.id.startsWith("outcome-"))).toHaveLength(7);
    expect(about.published.blocks.filter((block) => block.id.startsWith("region-"))).toHaveLength(5);

    const draft = structuredClone(about.draft);
    draft.fields.title = "О Лиге";
    draft.blocks.find((block) => block.id === "track-education")!.text = "Лекции и мастерские.";
    draft.blocks.find((block) => block.id === "region-kazan")!.link = "geo:55.7961,49.1064";
    const saved = handleSiteContent({ ...admin, method: "PUT", path: "/site/admin/about", body: { version: about.version, draft }, store });
    expect(saved?.status).toBe(200);
    const published = handleSiteContent({ ...admin, method: "POST", path: "/site/admin/about/publish", body: { version: 1 }, store });
    expect(published?.status).toBe(200);
    const response = handleSiteContent({ ...admin, method: "GET", path: "/site/content", store });
    expect(response?.body).toMatchObject({ pages: { about: { fields: { title: "О Лиге" } } } });
  });

  it("only platform admins can read drafts and mutate, and publishing is explicit", () => {
    const store = memLeagueStore();
    const { userId: _ignored, ...guest } = admin;
    expect(handleSiteContent({ ...guest, method: "GET", store })?.status).toBe(401);
    expect(handleSiteContent({ ...admin, platformAdmin: false, method: "PUT", path: "/site/admin/home", store })?.status).toBe(403);
    const initial = siteDocument(store, "home");
    const draft = { fields: { heroTitle: "Черновик" }, blocks: [] };
    const saved = handleSiteContent({ ...admin, method: "PUT", path: "/site/admin/home", body: { version: initial.version, draft }, store });
    expect(saved?.status).toBe(200);
    expect(store.siteDocument("home")?.published.fields).toEqual({});
    expect(handleSiteContent({ ...admin, method: "GET", path: "/site/content", store })?.body).toMatchObject({ pages: { home: { fields: {} } } });
    const published = handleSiteContent({ ...admin, method: "POST", path: "/site/admin/home/publish", body: { version: 1 }, store });
    expect(published?.status).toBe(200);
    expect(store.siteDocument("home")?.published.fields.heroTitle).toBe("Черновик");
  });

  it("rejects stale edits, unsafe links, and unregistered uploaded image paths", () => {
    const store = memLeagueStore();
    expect(handleSiteContent({ ...admin, method: "PUT", path: "/site/admin/home", body: { version: 4, draft: { fields: {}, blocks: [] } }, store })?.status).toBe(409);
    expect(handleSiteContent({ ...admin, method: "PUT", path: "/site/admin/home", body: { version: 0, draft: { fields: { videoUrl: "javascript:alert(1)" }, blocks: [] } }, store })?.status).toBe(400);
    expect(handleSiteContent({ ...admin, method: "PUT", path: "/site/admin/base", body: { version: 0, draft: { fields: { heroImage: "javascript:alert(1)" }, blocks: [] } }, store })?.status).toBe(400);
    expect(handleSiteContent({ ...admin, method: "PUT", path: "/site/admin/base", body: { version: 0, draft: { fields: { heroImage: "https://images.example.org/hero.webp" }, blocks: [] } }, store })?.status).toBe(200);
    expect(handleSiteContent({ ...admin, method: "PUT", path: "/site/admin/people", body: { version: 0, draft: { fields: {}, blocks: [{ id: "leader", title: "Фото", subtitle: "", text: "", image: "/site/image/00000000-0000-0000-0000-000000000000", imageAlt: "", link: "", linkLabel: "", hidden: false }] } }, store })?.status).toBe(400);
    const about = siteDocument(store, "about");
    const invalidCoordinates = structuredClone(about.draft);
    invalidCoordinates.blocks.find((block) => block.id === "region-kazan")!.link = "geo:91,181";
    expect(handleSiteContent({ ...admin, method: "PUT", path: "/site/admin/about", body: { version: about.version, draft: invalidCoordinates }, store })?.status).toBe(400);
  });
});
