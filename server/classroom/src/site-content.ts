import { randomUUID } from "node:crypto";
import type { LeagueStore, Res } from "./league";

export const SITE_PAGES = ["home", "about", "learn", "practice", "jobs", "showcase", "events", "people", "base", "help", "partners"] as const;
export type SitePageId = typeof SITE_PAGES[number];
export interface SiteBlock {
  id: string; title: string; text: string; subtitle: string; image: string;
  imageAlt: string; link: string; linkLabel: string; hidden: boolean;
}
export interface SitePage { fields: Record<string, string>; blocks: SiteBlock[] }
export interface SiteDocument {
  id: SitePageId; draft: SitePage; published: SitePage; version: number;
  updatedAt: number; publishedAt: number | null; updatedBy: string;
}
export interface SiteImage {
  id: string; object: string; mime: string; size: number; ready: boolean; owner: string;
}
const leader = (id: string, title: string, subtitle: string, text: string): SiteBlock => ({
  id, title, subtitle, text, image: `/media/leadership-${id}.jpg`, imageAlt: title, link: "", linkLabel: "", hidden: false,
});
export function defaultSitePage(id: SitePageId): SitePage {
  const leaders = [
    leader("koptsev", "Алексей Копцев", "Президент Лиги", "Более 25 лет в индустрии, более 30 коммерчески успешных игр. Работал в Alawar, Wargaming, Cyberia Nova и SibArtisans. Ментор инди-команд: помогает с продюсированием, питчингом и выходом к издателям. В портфолио — «Смута», «Земский собор» и «Смутное время»."),
    leader("lauk", "Станислав Лаук-Дубицкий", "Директор по научной деятельности", "Кандидат биологических наук, доцент, продюсер и эксперт по грантам. Основатель журнала ГИКИ и участник научного и грантового направления Лиги; поддерживает публикации молодых авторов и междисциплинарное наставничество."),
    leader("lyapuntsova", "Елена Ляпунцова", "Руководитель образовательного направления", "Профессор МГТУ им. Н. Э. Баумана."),
    leader("savina", "Мария Савина", "HR Архитектор", "Более 25 лет в управлении персоналом, основатель кадрового агентства, психолог, педагог"),
    leader("kovalenko", "Михаил Коваленко", "Руководитель направления по работе с вузами", "Старший преподаватель кафедры игровой индустрии РТУ МИРЭА, руководитель САО «Игровая и креативная индустрия», основатель игровой студии BAITIS, директор deep corp., трекер-наставник технологических стартапов, резидент Сколково."),
    leader("mursalimov", "Анвар Мурсалимов", "Руководитель школьного направления", "Российский специалист в сфере образования, игровой индустрии и цифровых медиа. Академический директор (декан) факультета игровой индустрии и киберспорта, преподаватель образовательных программ в Университете «Синергия», автор и руководитель образовательного проекта «Детский киберспортивный клуб „КС1741“» (Москва)."),
    leader("ganin", "Леонид Ганин", "Куратор юношеского трека видеоигр", "Разработчик, геймдизайнер, продюсер, основатель платформы для no-code создания игр."),
    leader("sharipov", "Никита Шарипов", "Куратор видеоген трека лиги", "Разработчик, режиссер, спикер, белый хакер."),
  ];
  const baseSpaces: SiteBlock[] = [
    { id: "atrium", title: "Атриум", subtitle: "650 м² · до 1 500 человек", text: "Пространство с большим интерьерным медиаэкраном для презентаций, выставок и событий.", image: "https://gamehubmoscow.ru/infra/exhibition-zone.webp", imageAlt: "Атриум Московского кластера видеоигр и анимации", link: "https://gamehubmoscow.ru/exhibition-zone", linkLabel: "Подробнее", hidden: false },
    { id: "cyber-arena", title: "Киберарена", subtitle: "290 м² · 20 игровых ПК", text: "Игровые компьютеры, консоли и оборудование для трансляций, турниров и лекций.", image: "https://gamehubmoscow.ru/infra/cyber-arena.webp", imageAlt: "Киберарена с игровыми компьютерами", link: "https://gamehubmoscow.ru/cyberarena", linkLabel: "Подробнее", hidden: false },
    { id: "mocap", title: "Мокап-студия", subtitle: "60 камер трекинга движения", text: "Профессиональная площадка для захвата движений и создания цифрового контента.", image: "https://gamehubmoscow.ru/infra/mockup.webp", imageAlt: "Оборудование студии захвата движения", link: "https://gamehubmoscow.ru/mocap-studio", linkLabel: "Подробнее", hidden: false },
    { id: "recording", title: "Студия звукозаписи", subtitle: "5 студий, включая подкастную", text: "Запись, саунд-дизайн, сведение и мастеринг для аудиовизуальных проектов.", image: "https://gamehubmoscow.ru/infra/recording-studio.webp", imageAlt: "Студия звукозаписи в кластере", link: "https://gamehubmoscow.ru/recording-studio", linkLabel: "Подробнее", hidden: false },
    { id: "lecture-hall", title: "Лекторий", subtitle: "180 м² · до 110 человек", text: "Площадка для лекций, презентаций, питч-сессий и образовательных программ.", image: "https://gamehubmoscow.ru/infra/lecture-hall.webp", imageAlt: "Лекторий Московского кластера", link: "https://gamehubmoscow.ru/lecture-hall", linkLabel: "Подробнее", hidden: false },
    { id: "screening-room", title: "Кинозал", subtitle: "Экран 8К · 25 мест", text: "Показы и презентации в кинозале с оборудованием для цветокоррекции.", image: "https://gamehubmoscow.ru/infra/screening-room.webp", imageAlt: "Кинозал с большим экраном", link: "https://gamehubmoscow.ru/screening-hall", linkLabel: "Подробнее", hidden: false },
  ];
  const aboutBlocks: SiteBlock[] = [
    { id: "track-education", title: "Образовательный", subtitle: "Трек 01", text: "Лекции, воркшопы и интенсивы от практиков игровой индустрии.", image: "", imageAlt: "", link: "", linkLabel: "", hidden: false },
    { id: "track-competition", title: "Соревновательный", subtitle: "Трек 02", text: "Геймджемы, хакатоны и баттлы в отдельных компетенциях.", image: "", imageAlt: "", link: "", linkLabel: "", hidden: false },
    { id: "track-career", title: "Карьерный", subtitle: "Трек 03", text: "Сквозной маршрут от оценки компетенций до подготовки к стажировке.", image: "", imageAlt: "", link: "", linkLabel: "", hidden: false },
    { id: "track-analytics", title: "Аналитический", subtitle: "Трек 04", text: "Разбор игр, кейс-клубы и обсуждение решений игровой разработки.", image: "", imageAlt: "", link: "", linkLabel: "", hidden: false },
    { id: "track-research", title: "Научно-исследовательский", subtitle: "Трек 05", text: "Исследования игровой индустрии, публикации и отраслевые конференции.", image: "", imageAlt: "", link: "", linkLabel: "", hidden: false },
    { id: "track-project", title: "Проектный", subtitle: "Трек 06", text: "Инкубаторы и работа над проектами с результатом от прототипа до демо.", image: "", imageAlt: "", link: "", linkLabel: "", hidden: false },
    { id: "track-testing", title: "Тестовый", subtitle: "Трек 07", text: "Playtest-сессии и фестивали прототипов с обратной связью аудитории.", image: "", imageAlt: "", link: "", linkLabel: "", hidden: false },
    { id: "track-community", title: "Нетворкинговый", subtitle: "Трек 08", text: "Митапы, клубы по интересам и игровые встречи сообщества.", image: "", imageAlt: "", link: "", linkLabel: "", hidden: false },
    { id: "career-profile", title: "Профилирование компетенций", subtitle: "Этап 01", text: "Понять текущий уровень по направлениям: геймдизайн, код, арт, звук, продюсирование, QA и нарратив.", image: "", imageAlt: "", link: "", linkLabel: "", hidden: false },
    { id: "career-assessment", title: "Практическая оценка", subtitle: "Этап 02", text: "Проверить профессиональные и гибкие навыки на игровых задачах и командных кейсах.", image: "", imageAlt: "", link: "", linkLabel: "", hidden: false },
    { id: "career-events", title: "Карьерные встречи", subtitle: "Этап 03", text: "Познакомиться с индустрией, требованиями студий и актуальными возможностями.", image: "", imageAlt: "", link: "", linkLabel: "", hidden: false },
    { id: "career-mentoring", title: "Наставничество", subtitle: "Этап 04", text: "Получать обратную связь от практиков своего направления и уровня.", image: "", imageAlt: "", link: "", linkLabel: "", hidden: false },
    { id: "career-support", title: "Индивидуальная поддержка", subtitle: "Этап 05", text: "Подготовить портфолио, пройти разбор и получить рекомендации перед собеседованием.", image: "", imageAlt: "", link: "", linkLabel: "", hidden: false },
    { id: "career-internships", title: "Стажировки", subtitle: "Этап 06", text: "Пробовать себя в студиях в рамках подходящих программ и с корректным оформлением.", image: "", imageAlt: "", link: "", linkLabel: "", hidden: false },
    { id: "principle-access", title: "Доступность", subtitle: "Принцип 01", text: "Открытый вход для молодых авторов и волонтёрская база экспертов.", image: "", imageAlt: "", link: "", linkLabel: "", hidden: false },
    { id: "principle-industry", title: "Связь с индустрией", subtitle: "Принцип 02", text: "Содержание программ опирается на реальные запросы студий и рынка.", image: "", imageAlt: "", link: "", linkLabel: "", hidden: false },
    { id: "principle-peer", title: "Равный — равному", subtitle: "Принцип 03", text: "Участники делятся опытом и помогают друг другу расти.", image: "", imageAlt: "", link: "", linkLabel: "", hidden: false },
    { id: "principle-project", title: "Проектный подход", subtitle: "Принцип 04", text: "Обучение завершается практическим результатом: прототипом, арт-паком или документом.", image: "", imageAlt: "", link: "", linkLabel: "", hidden: false },
    { id: "principle-inclusion", title: "Инклюзивность", subtitle: "Принцип 05", text: "Лига объединяет технологические, творческие и управленческие специальности.", image: "", imageAlt: "", link: "", linkLabel: "", hidden: false },
    { id: "outcome-skills", title: "Компетенции", subtitle: "Результат 01", text: "Профессиональные и гибкие навыки, связанные с запросами студий.", image: "", imageAlt: "", link: "", linkLabel: "", hidden: false },
    { id: "outcome-portfolio", title: "Портфолио", subtitle: "Результат 02", text: "Прототипы, арт-паки и документы для демонстрации своей работы.", image: "", imageAlt: "", link: "", linkLabel: "", hidden: false },
    { id: "outcome-network", title: "Профессиональные связи", subtitle: "Результат 03", text: "Знакомство с разработчиками, наставниками и сообществом Лиги.", image: "", imageAlt: "", link: "", linkLabel: "", hidden: false },
    { id: "outcome-passport", title: "HR-паспорт", subtitle: "Результат 04", text: "Профиль компетенций и рекомендации для дальнейшего развития.", image: "", imageAlt: "", link: "", linkLabel: "", hidden: false },
    { id: "outcome-support", title: "Поддержка", subtitle: "Результат 05", text: "Обратная связь и психологическое сопровождение в интенсивной работе.", image: "", imageAlt: "", link: "", linkLabel: "", hidden: false },
    { id: "outcome-career", title: "Карьерные возможности", subtitle: "Результат 06", text: "Информация о стажировках и предложениях партнёров, когда они доступны.", image: "", imageAlt: "", link: "", linkLabel: "", hidden: false },
    { id: "outcome-publications", title: "Публикации", subtitle: "Результат 07", text: "Возможность подготовить материал для отраслевого журнала ГИКИ.", image: "", imageAlt: "", link: "", linkLabel: "", hidden: false },
    { id: "region-moscow", title: "Москва · Сколково", subtitle: "Текущая база", text: "Текущая база лиги", image: "", imageAlt: "", link: "geo:55.6988,37.347", linkLabel: "", hidden: false },
    { id: "region-rostov", title: "Ростовская область · Ростов-на-Дону", subtitle: "План развития", text: "План развития регионального направления", image: "", imageAlt: "", link: "geo:47.2357,39.7015", linkLabel: "", hidden: false },
    { id: "region-kazan", title: "Казань", subtitle: "План развития", text: "Планируемое направление развития", image: "", imageAlt: "", link: "geo:55.7961,49.1064", linkLabel: "", hidden: false },
    { id: "region-novosibirsk", title: "Новосибирск", subtitle: "План развития", text: "Планируемое направление развития", image: "", imageAlt: "", link: "geo:55.0084,82.9357", linkLabel: "", hidden: false },
    { id: "region-vladivostok", title: "Владивосток", subtitle: "План развития", text: "Планируемое направление развития", image: "", imageAlt: "", link: "geo:43.1155,131.8855", linkLabel: "", hidden: false },
  ];
  return { fields: {}, blocks: id === "people" ? leaders : id === "base" ? baseSpaces : id === "about" ? aboutBlocks : [] };
}
export function siteDocument(store: LeagueStore, id: SitePageId): SiteDocument {
  return store.siteDocument(id) ?? { id, draft: defaultSitePage(id), published: defaultSitePage(id), version: 0, updatedAt: 0, publishedAt: null, updatedBy: "" };
}
const safeMapCoordinate = (s: string) => {
  const match = /^geo:(-?\d+(?:\.\d+)?),(-?\d+(?:\.\d+)?)$/.exec(s);
  if (!match) return false;
  const latitude = Number(match[1]);
  const longitude = Number(match[2]);
  return latitude >= -90 && latitude <= 90 && longitude >= -180 && longitude <= 180;
};
export const safeSiteLink = (s: string) => !s || /^#\/[a-zA-Z0-9/?=&_-]*$/.test(s) || safeMapCoordinate(s) || (() => {
  if (/^\/(?:media\/[a-zA-Z0-9._-]+|site\/image\/[a-f0-9-]{36})$/.test(s)) return true;
  try { const u = new URL(s); return u.protocol === "https:" && !u.username && !u.password; } catch { return false; }
})();
export const safeSiteImage = (s: string) => !s || /^\/site\/image\/[a-f0-9-]{36}$/.test(s) || /^\/media\/[a-zA-Z0-9._-]+$/.test(s) || (() => {
  try { const u = new URL(s); return u.protocol === "https:" && !u.username && !u.password; } catch { return false; }
})();
function readPage(value: unknown, store: LeagueStore): SitePage | null {
  if (!value || typeof value !== "object") return null;
  const p = value as SitePage;
  if (!p.fields || typeof p.fields !== "object" || Array.isArray(p.fields) || !Array.isArray(p.blocks) || p.blocks.length > 80) return null;
  const fields: Record<string, string> = Object.create(null);
  if (Object.keys(p.fields).length > 250) return null;
  for (const [k, v] of Object.entries(p.fields)) {
    if (!/^[a-zA-Z][a-zA-Z0-9._-]{0,79}$/.test(k) || typeof v !== "string" || v.length > 12000) return null;
    if (/(?:Url|Href|Link)$/i.test(k) && !safeSiteLink(v)) return null;
    if (/videoUrl$/i.test(k) && v && !/^\/media\/[a-zA-Z0-9._-]+$/.test(v) && !/^https:\/\//.test(v)) return null;
    if (/(?:Image|Poster)$/i.test(k) && !safeSiteImage(v)) return null;
    fields[k] = v;
  }
  const ids = new Set<string>();
  for (const b of p.blocks) {
    if (!b || typeof b !== "object" || typeof b.id !== "string" || !/^[a-zA-Z0-9_-]{1,80}$/.test(b.id) || ids.has(b.id)) return null;
    ids.add(b.id);
    for (const key of ["title", "text", "subtitle", "image", "imageAlt", "link", "linkLabel"] as const) if (typeof b[key] !== "string" || b[key].length > (key === "text" ? 12000 : 1000)) return null;
    if (typeof b.hidden !== "boolean" || !safeSiteLink(b.link) || !safeSiteImage(b.image)) return null;
    if (b.image.startsWith("/site/image/") && !store.siteImage(b.image.split("/").pop()!)?.ready) return null;
  }
  return structuredClone({ fields, blocks: p.blocks });
}
export function handleSiteContent(ctx: {
  method: string; path: string; body: Record<string, unknown>; userId?: string; platformAdmin: boolean; store: LeagueStore;
}): Res | null {
  const { method, path, body, store } = ctx;
  if (!path.startsWith("/site/")) return null;
  const reply = (status: number, data: unknown): Res => ({ status, body: data });
  if (path === "/site/content" && method === "GET") return reply(200, {
    pages: Object.fromEntries(SITE_PAGES.map((id) => [id, siteDocument(store, id).published])),
  });
  if ((path === "/site/admin/uploads" && method === "POST") ||
      (/^\/site\/admin\/uploads\/[a-f0-9-]{36}\/complete$/.test(path) && method === "POST") ||
      (/^\/site\/admin\/uploads\/[a-f0-9-]{36}\/preview$/.test(path) && method === "GET") ||
      (/^\/site\/image\/[a-f0-9-]{36}$/.test(path) && method === "GET")) return null;
  if (path !== "/site/admin" && !/^\/site\/admin\/[^/]+(?:\/publish)?$/.test(path)) return null;
  if (!ctx.userId) return reply(401, { error: "UNAUTHORIZED", message: "Войдите в аккаунт администратора платформы." });
  if (!ctx.platformAdmin) return reply(403, { error: "FORBIDDEN", message: "Управление сайтом доступно только администратору платформы." });
  if (path === "/site/admin" && method === "GET") return reply(200, { documents: SITE_PAGES.map((id) => siteDocument(store, id)) });
  const route = /^\/site\/admin\/([^/]+)(\/publish)?$/.exec(path);
  if (!route || !SITE_PAGES.includes(route[1] as SitePageId)) return null;
  const id = route[1] as SitePageId;
  const doc = siteDocument(store, id);
  if (body.version !== doc.version) return reply(409, { error: "CONTENT_CONFLICT", message: "Этот раздел уже изменён. Обновите страницу перед сохранением." });
  if (method === "PUT" && !route[2]) {
    const draft = readPage(body.draft, store);
    if (!draft) return reply(400, { error: "BAD_CONTENT", message: "Проверьте поля, ссылки и изображения. Допускаются HTTPS-ссылки и загруженные изображения." });
    const next = { ...doc, draft, version: doc.version + 1, updatedAt: Date.now(), updatedBy: ctx.userId };
    store.putSiteDocument(next);
    return reply(200, { document: next });
  }
  if (method === "POST" && route[2]) {
    const next = { ...doc, published: structuredClone(doc.draft), version: doc.version + 1, publishedAt: Date.now(), updatedBy: ctx.userId };
    store.putSiteDocument(next);
    return reply(200, { document: next });
  }
  return reply(405, { error: "METHOD_NOT_ALLOWED" });
}

export function newSiteImage(owner: string, mime: string, size: number): SiteImage {
  const id = randomUUID();
  return { id, object: `site-content/${id}`, owner, mime, size, ready: false };
}

export function publicStorageLocation(): { bucket: string; prefix: string } {
  const root = process.env.PUBLIC_OBJECT_SEARCH_PATHS?.split(",")[0]?.trim();
  if (!root) throw new Error("Public App Storage is not configured");
  const [bucket, ...prefix] = root.replace(/^\/+/, "").split("/");
  if (!bucket) throw new Error("Public App Storage is not configured");
  return { bucket, prefix: prefix.join("/") };
}

export async function signedSiteImageUpload(id: string): Promise<string> {
  const { bucket, prefix } = publicStorageLocation();
  const response = await fetch("http://127.0.0.1:1106/object-storage/signed-object-url", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      bucket_name: bucket,
      object_name: `${prefix ? `${prefix}/` : ""}site-content/${id}`,
      method: "PUT",
      expires_at: new Date(Date.now() + 15 * 60_000).toISOString(),
    }),
    signal: AbortSignal.timeout(30_000),
  });
  if (!response.ok) throw new Error("Could not prepare an App Storage upload");
  const data = await response.json() as { signed_url?: unknown };
  if (typeof data.signed_url !== "string") throw new Error("App Storage returned no upload URL");
  return data.signed_url;
}

export async function signedSiteImagePreview(id: string): Promise<string> {
  const { bucket, prefix } = publicStorageLocation();
  const response = await fetch("http://127.0.0.1:1106/object-storage/signed-object-url", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      bucket_name: bucket,
      object_name: `${prefix ? `${prefix}/` : ""}site-content/${id}`,
      method: "GET",
      expires_at: new Date(Date.now() + 10 * 60_000).toISOString(),
    }),
    signal: AbortSignal.timeout(30_000),
  });
  if (!response.ok) throw new Error("Could not prepare an image preview");
  const data = await response.json() as { signed_url?: unknown };
  if (typeof data.signed_url !== "string") throw new Error("App Storage returned no preview URL");
  return data.signed_url;
}

export async function readSiteImage(id: string): Promise<{ bytes: Buffer; mime: string } | null> {
  const { bucket, prefix } = publicStorageLocation();
  const file = (await import("./public-media")).mediaStorage.bucket(bucket).file(`${prefix ? `${prefix}/` : ""}site-content/${id}`);
  try {
    const [meta] = await file.getMetadata();
    if (Number(meta.size) > 5 * 1024 * 1024) return null;
    const [bytes] = await file.download();
    const mime = typeof meta.contentType === "string" ? meta.contentType : "application/octet-stream";
    return { bytes, mime };
  } catch { return null; }
}

export function sniffSiteImage(bytes: Buffer): string | null {
  if (bytes.length >= 8 && bytes.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))) return "image/png";
  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return "image/jpeg";
  if (bytes.length >= 12 && bytes.toString("ascii", 0, 4) === "RIFF" && bytes.toString("ascii", 8, 12) === "WEBP") return "image/webp";
  return null;
}

export async function verifyUploadedSiteImage(id: string): Promise<string | null> {
  const { bucket, prefix } = publicStorageLocation();
  const file = (await import("./public-media")).mediaStorage.bucket(bucket).file(`${prefix ? `${prefix}/` : ""}site-content/${id}`);
  try {
    const [meta] = await file.getMetadata();
    const size = Number(meta.size);
    if (!Number.isSafeInteger(size) || size < 12 || size > 5 * 1024 * 1024) return null;
    const [bytes] = await file.download();
    if (bytes.byteLength !== size) return null;
    const mime = sniffSiteImage(bytes);
    if (!mime) return null;
    await file.setMetadata({ contentType: mime, cacheControl: "public, max-age=3600" });
    return mime;
  } catch { return null; }
}
