import { useEffect, useMemo, useState, type FormEvent } from "react";
import { apiUrl, IS_DEMO } from "./apiContext";
import { getToken } from "./api";

export const SITE_PAGE_IDS = ["home", "about", "learn", "practice", "jobs", "showcase", "events", "people", "base", "help", "partners"] as const;
export type SitePageId = typeof SITE_PAGE_IDS[number];
const LEADER_IDS = ["koptsev", "lauk", "lyapuntsova", "savina", "kovalenko", "mursalimov", "ganin", "sharipov"];
export interface SiteBlock {
  id: string; title: string; subtitle: string; text: string; image: string; imageAlt: string;
  link: string; linkLabel: string; hidden: boolean;
}
export interface SitePage { fields: Record<string, string>; blocks: SiteBlock[] }
export interface SiteDocument {
  id: SitePageId; draft: SitePage; published: SitePage; version: number;
  updatedAt: number; publishedAt: number | null; updatedBy: string;
}
interface FieldDefinition { key: string; label: string; fallback: string; multiline?: boolean; image?: boolean; hint?: string }
export const SITE_PAGE_INFO: Record<SitePageId, { title: string; fields: FieldDefinition[] }> = {
  home: { title: "Главная", fields: [
    { key: "heroTitle", label: "Заголовок на первом экране", fallback: "Учись, делай, показывай — в лиге видеоигр и анимации" },
    { key: "heroText", label: "Текст на первом экране", fallback: "Курсы по игровым движкам, 3D, анимации, звуку и сценарию. Практика от студий. Витрина проектов участников.", multiline: true },
    { key: "videoTitle", label: "Заголовок видеоролика", fallback: "МОЛВА в движении" },
    { key: "videoUrl", label: "Ссылка на видео", fallback: "/media/molva-intro.mp4", hint: "HTTPS-ссылка или видео сайта" },
    { key: "videoPoster", label: "Обложка видео", fallback: "/media/molva-intro.jpg", image: true },
    { key: "howTitle", label: "Заголовок блока о лиге", fallback: "Как работает лига" },
    { key: "stepOneTitle", label: "Шаг 1 — заголовок", fallback: "Учись" },
    { key: "stepOneText", label: "Шаг 1 — описание", fallback: "Короткие видеоуроки, тренажёры для глаза и слуха, карта навыков по каждому направлению.", multiline: true },
    { key: "stepTwoTitle", label: "Шаг 2 — заголовок", fallback: "Делай" },
    { key: "stepTwoText", label: "Шаг 2 — описание", fallback: "Ежедневные брифы, критика по линзам ремесла, вторая версия работы. Практика и стажировки от студий.", multiline: true },
    { key: "stepThreeTitle", label: "Шаг 3 — заголовок", fallback: "Показывай" },
    { key: "stepThreeText", label: "Шаг 3 — описание", fallback: "Витрина проектов лиги и отклики на вакансии — с портфолио, которое вы собрали сами.", multiline: true },
    { key: "peopleTitle", label: "Заголовок людей на главной", fallback: "Люди лиги" },
    { key: "partnersTitle", label: "Заголовок партнёров", fallback: "Партнёры лиги" },
    { key: "partnersText", label: "Описание партнёров", fallback: "Студии, школы и фестивали, которые дают участникам настоящие задачи.", multiline: true },
    { key: "helpTitle", label: "Заголовок помощи на главной", fallback: "Помощь проектам" },
  ] },
  about: { title: "О Лиге", fields: [
    { key: "title", label: "Заголовок страницы", fallback: "От учёбы — к работе в игровой индустрии" },
    { key: "intro", label: "Вводный текст", fallback: "МОЛВА соединяет студентов и молодых специалистов со студиями разработки игр и анимации. Здесь можно развивать навыки, пробовать их на практике и выстраивать путь в индустрию.", multiline: true },
    { key: "missionTitle", label: "Заголовок миссии", fallback: "Индустрии нужны новые авторы. Им нужен понятный вход." },
    { key: "missionText", label: "Описание миссии", fallback: "Лига развивает кадровый потенциал игровой индустрии и помогает пройти путь от образования к работе. Через практику, поддержку и знакомство со студиями участники постепенно собирают свой профессиональный маршрут.", multiline: true },
    { key: "audienceText", label: "Описание аудитории", fallback: "МОЛВА для студентов профильных вузов и молодых специалистов с опытом работы до трёх лет. Для тех, кто учится создавать игры и анимацию, и тех, кто уже начинает свой профессиональный путь.", multiline: true },
    { key: "platformStatus", label: "Статус платформы", fallback: "В разработке · исследуем формат" },
    { key: "platformTitle", label: "Заголовок платформы", fallback: "Обучение, устроенное как хорошая игра." },
    { key: "platformText", label: "Описание платформы", fallback: "Мы разрабатываем концепцию учебной платформы, которая адаптирует идеи корпоративных LMS для разработки игр. В основе — RPG-механики: расы и классы, визуальные статусы и достижения, а также персональные маршруты по возрасту, роли и уровню навыков. Есть альфа-версия собственной разработки; команда сравнивает её развитие с готовыми решениями, включая iSpring, по стоимости и масштабируемости.", multiline: true },
    { key: "gamificationText", label: "Описание геймификации", fallback: "В концепции — коллекционные знаки за участие и вклад, рейтинг и доска почёта, а также дополнительные возможности для активных участников. Это планируемые механики, а не уже запущенная функция.", multiline: true },
    { key: "regionsTitle", label: "Заголовок карты регионов", fallback: "Одна база. Несколько направлений роста." },
    { key: "regionsText", label: "Описание карты регионов", fallback: "Сейчас база лиги находится в Москве, в Сколково. Ростовская область, Казань, Новосибирск и Владивосток отмечены как планы развития, а не действующие филиалы.", multiline: true },
  ] },
  learn: { title: "Обучение", fields: [
    { key: "title", label: "Заголовок", fallback: "Обучение и развитие" },
    { key: "intro", label: "Описание", fallback: "Практические знания для создания видеоигр и анимации.", multiline: true },
  ] },
  practice: { title: "Практика", fields: [
    { key: "title", label: "Заголовок", fallback: "Практика и стажировки" },
    { key: "intro", label: "Описание", fallback: "Проекты и задачи от студий и школ лиги.", multiline: true },
  ] },
  jobs: { title: "Работа", fields: [
    { key: "title", label: "Заголовок", fallback: "Работа в индустрии" },
    { key: "intro", label: "Описание", fallback: "Вакансии партнёров лиги.", multiline: true },
  ] },
  showcase: { title: "Витрина", fields: [
    { key: "title", label: "Заголовок", fallback: "Витрина проектов" },
    { key: "intro", label: "Описание", fallback: "Игры и анимация, созданные участниками лиги.", multiline: true },
  ] },
  events: { title: "События", fields: [
    { key: "title", label: "Заголовок", fallback: "События лиги" },
    { key: "intro", label: "Описание", fallback: "Встречи, лекции, показы и практические события.", multiline: true },
  ] },
  people: { title: "Люди", fields: [
    { key: "title", label: "Заголовок", fallback: "Люди лиги" },
    { key: "intro", label: "Описание", fallback: "Руководители, специалисты и участники профессионального сообщества.", multiline: true },
  ] },
  base: { title: "База", fields: [
    { key: "title", label: "Заголовок первого экрана", fallback: "База лиги — в кластере видеоигр и анимации" },
    { key: "intro", label: "Описание первого экрана", fallback: "Профессиональная среда, где встречаются команды, технологии и идеи для видеоигр и анимации. Здесь находится база МОЛВА.", multiline: true },
    { key: "heroImage", label: "Фотография первого экрана", fallback: "https://gamehubmoscow.ru/infra/exhibition-zone.webp", image: true },
    { key: "aboutTitle", label: "Заголовок описания кластера", fallback: "Всё для индустрии — в одном месте" },
    { key: "aboutText", label: "Описание кластера", fallback: "Московский кластер видеоигр и анимации объединяет студии и инфраструктуру для создания цифровых проектов. В кластере есть пространства для разработки, записи, захвата движения, показов и встреч.", multiline: true },
    { key: "planImage", label: "Изображение плана кластера", fallback: "https://gamehubmoscow.ru/images/demo/deckstop_demo/infra/3D-%D0%BF%D0%BB%D0%B0%D0%BD%20%D0%BA%D0%BB%D0%B0%D1%81%D1%82%D0%B5%D1%80%D0%B0.webp", image: true },
    { key: "planImageAlt", label: "Описание плана для доступности", fallback: "3D-план пространств Московского кластера видеоигр и анимации" },
    { key: "planLink", label: "Ссылка с плана кластера", fallback: "https://gamehubmoscow.ru/rent", hint: "HTTPS-ссылка" },
    { key: "planLabel", label: "Подпись ссылки на план", fallback: "Смотреть план и всю инфраструктуру" },
    { key: "spacesTitle", label: "Заголовок инфраструктуры", fallback: "Пространства кластера" },
    { key: "locationTitle", label: "Заголовок адреса", fallback: "Москва, Сколково" },
    { key: "locationText", label: "Адрес и как добраться", fallback: "Инновационный центр Сколково, улица Николы Теслы, 1, стр. 1. Вход через бизнес-центр «Амальтея».", multiline: true },
    { key: "routeUrl", label: "Ссылка на маршрут", fallback: "https://yandex.ru/maps/?mode=routes&rtext=55.698718%2C37.345572%7E55.696388%2C37.347298%7E55.695730%2C37.345397&rtt=pd&lang=ru_RU&ruri=~~ymapsbm1%3A%2F%2Forg%3Foid%3D208281817536&indoorLevel=1&ll=37.347193,55.697483&z=17.11", hint: "HTTPS-ссылка" },
    { key: "routeImage", label: "Изображение маршрута", fallback: "https://gamehubmoscow.ru/images/demo/footer-routes/walk.jpg", image: true },
    { key: "routeImageAlt", label: "Описание изображения маршрута", fallback: "Пешеходная схема маршрута от станции МЦД «Сколково» до кластера" },
    { key: "routeLabel", label: "Подпись кнопки маршрута", fallback: "Построить маршрут" },
  ] },
  help: { title: "Помощь", fields: [
    { key: "title", label: "Заголовок", fallback: "Помощь проектам" },
    { key: "intro", label: "Описание", fallback: "Инструменты, консультации, публикация, продюсирование и гранты.", multiline: true },
  ] },
  partners: { title: "Партнёрам", fields: [
    { key: "title", label: "Заголовок", fallback: "Партнёрам лиги" },
    { key: "intro", label: "Описание", fallback: "Поддержите молодых авторов и находите таланты для своей команды.", multiline: true },
  ] },
};

export const defaultSitePage = (id: SitePageId): SitePage => ({
  fields: Object.fromEntries(SITE_PAGE_INFO[id].fields.map((f) => [f.key, f.fallback])),
  blocks: [],
});
export const pageField = (page: SitePage | null | undefined, id: SitePageId, key: string, fallback?: string) =>
  page?.fields[key] || fallback || SITE_PAGE_INFO[id].fields.find((f) => f.key === key)?.fallback || "";
export const imageSrc = (path: string) => {
  return path.startsWith("/site/image/") ? apiUrl(path) : path;
};

export function useSitePage(id: SitePageId) {
  const [page, setPage] = useState<SitePage | null>(null);
  useEffect(() => {
    let alive = true;
    fetch(apiUrl("/site/content"), { headers: { accept: "application/json" }, cache: "no-store" })
      .then((r) => r.ok ? r.json() as Promise<{ pages?: Record<SitePageId, SitePage> }> : Promise.reject(new Error("Не удалось загрузить содержимое")))
      .then((d) => { if (alive) setPage(d.pages?.[id] ?? null); })
      .catch(() => { if (alive) setPage(null); });
    return () => { alive = false; };
  }, [id]);
  const blocks = useMemo(() => (page?.blocks ?? []).filter((b) => !b.hidden), [page]);
  return { page, blocks, field: (key: string, fallback?: string) => pageField(page, id, key, fallback) };
}

export function SiteEditorial({ pageId }: { pageId: SitePageId }) {
  const { blocks } = useSitePage(pageId);
  const visible = blocks.filter((b) => pageId !== "people" || !LEADER_IDS.includes(b.id));
  if (!visible.length) return null;
  return <section className="lg" aria-label="Дополнительная информация">
    <div className="lg-grid">
      {visible.map((b) => <article className="lg-card" key={b.id}>
        {b.image && <img src={imageSrc(b.image)} alt={b.imageAlt || b.title} loading="lazy" style={{ width: "100%", maxHeight: 280, objectFit: "cover" }} />}
        {b.subtitle && <p className="lg-org">{b.subtitle}</p>}
        <h2>{b.title}</h2>
        {b.text && <p className="lg-text">{b.text}</p>}
        {b.link && <a href={b.link} target={b.link.startsWith("https:") ? "_blank" : undefined} rel={b.link.startsWith("https:") ? "noopener noreferrer" : undefined}>{b.linkLabel || "Подробнее"} →</a>}
      </article>)}
    </div>
  </section>;
}

export function SiteContentHeader({ pageId, title, intro }: { pageId: SitePageId; title: string; intro: string }) {
  const { field } = useSitePage(pageId);
  return <div><h1>{field("title", title)}</h1><p>{field("intro", intro)}</p></div>;
}

export function SiteLeadership() {
  const { blocks } = useSitePage("people");
  const leaders = blocks.filter((b) => LEADER_IDS.includes(b.id));
  if (!leaders.length) return null;
  return <section className="site-leadership" aria-labelledby="site-leadership-title">
    <div className="site-leadership-head"><p>РУКОВОДСТВО ЛИГИ</p><h2 id="site-leadership-title">Руководство лиги</h2></div>
    <div className="site-leader-grid">
      {leaders.map((person) => <article key={person.id} className="site-leader-card" data-testid={`league-leader-${person.id}`}>
        <img src={imageSrc(person.image)} alt={person.imageAlt || person.title} loading="lazy" />
        <div><p>{person.subtitle}</p><h3>{person.title}</h3><span>{person.text}</span></div>
      </article>)}
    </div>
  </section>;
}

export function SiteAdminBootstrap({ onActivated }: { onActivated: () => Promise<void> }) {
  const [eligible, setEligible] = useState<boolean | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  useEffect(() => {
    let active = true;
    request<{ eligible: boolean }>("/auth/initial-platform-admin", "GET")
      .then((result) => { if (active) setEligible(result.eligible); })
      .catch((e) => { if (active) { setEligible(false); setError(e instanceof Error ? e.message : "Не удалось проверить доступ."); } });
    return () => { active = false; };
  }, []);
  const activate = async () => {
    setBusy(true); setError(""); setMessage("");
    try {
      await request("/auth/initial-platform-admin", "POST", {});
      await onActivated();
      setMessage("Полный доступ администратора платформы включён.");
    } catch (e) { setError(e instanceof Error ? e.message : "Не удалось включить доступ."); }
    finally { setBusy(false); }
  };
  return <section className="site-cms site-cms-bootstrap" data-testid="site-admin-bootstrap">
    <p className="site-cms-kicker">МОЛВА · АДМИНИСТРИРОВАНИЕ</p>
    <h1>Настройка доступа администратора</h1>
    {eligible === null && <p role="status">Проверяем право на первоначальную настройку…</p>}
    {eligible && <>
      <p>Для этого аккаунта можно включить полный доступ администратора платформы. После активации откроются административные разделы и управление сайтом.</p>
      <button type="button" className="site-cms-add" disabled={busy} onClick={() => void activate()}>{busy ? "Включаем доступ…" : "Включить полный доступ"}</button>
    </>}
    {eligible === false && !error && <p className="lg-note">Этому аккаунту не назначен доступ для первоначальной настройки. Войдите в аккаунт, для которого владелец проекта подготовил доступ.</p>}
    {error && <p className="err" role="alert">{error}</p>}
    {message && <p className="lg-note" role="status">{message}</p>}
  </section>;
}

async function request<T>(path: string, method: string, body?: unknown): Promise<T> {
  const token = getToken();
  const response = await fetch(apiUrl(path), {
    method, headers: { "content-type": "application/json", ...(token ? { authorization: `Bearer ${token}` } : {}) },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
  const data = await response.json().catch(() => ({})) as T & { message?: string; error?: string };
  if (!response.ok) throw new Error(data.message || data.error || `Ошибка ${response.status}`);
  return data;
}

const blankBlock = (): SiteBlock => ({ id: crypto.randomUUID(), title: "", subtitle: "", text: "", image: "", imageAlt: "", link: "", linkLabel: "", hidden: false });
const MANAGEMENT_LINKS: Partial<Record<SitePageId, { label: string; href: string }[]>> = {
  practice: [{ label: "Задачи и стажировки", href: "#/league/practice" }, { label: "Очередь модерации лиги", href: "#/league/moderation" }],
  jobs: [{ label: "Вакансии партнёров", href: "#/league/jobs" }, { label: "Партнёры и публикации", href: "#/league/moderation" }],
  showcase: [{ label: "Модерация проектов", href: "#/league/moderation" }],
  events: [{ label: "Календарь и публикации событий", href: "#/league/events" }, { label: "Очередь модерации лиги", href: "#/league/moderation" }],
  people: [{ label: "Карточки сообщества", href: "#/league/moderation" }],
  help: [{ label: "Материалы помощи", href: "#/league/help" }, { label: "Очередь модерации лиги", href: "#/league/moderation" }],
  partners: [{ label: "Организации и партнёры", href: "#/league/moderation" }],
};

export function SiteContentAdmin() {
  const [pageId, setPageId] = useState<SitePageId>("home");
  const [docs, setDocs] = useState<SiteDocument[]>([]);
  const [draft, setDraft] = useState<SitePage>(defaultSitePage("home"));
  const [version, setVersion] = useState(0);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [previews, setPreviews] = useState<Record<string, string>>({});
  const load = async (id = pageId) => {
    const data = await request<{ documents: SiteDocument[] }>("/site/admin", "GET");
    setDocs(data.documents);
    const doc = data.documents.find((d) => d.id === id);
    setDraft(doc ? { ...defaultSitePage(id), ...doc.draft, fields: { ...defaultSitePage(id).fields, ...doc.draft.fields } } : defaultSitePage(id));
    setVersion(doc?.version ?? 0);
    setPreviews({});
  };
  useEffect(() => { void load().catch((e) => setError(e.message)); }, []);
  const selectPage = async (id: SitePageId) => {
    setPageId(id); setError(""); setMessage("");
    try {
      const doc = docs.find((d) => d.id === id);
      setDraft(doc ? { ...defaultSitePage(id), ...doc.draft, fields: { ...defaultSitePage(id).fields, ...doc.draft.fields } } : defaultSitePage(id));
      setVersion(doc?.version ?? 0);
    } catch (e) { setError(String(e)); }
  };
  const setField = (key: string, value: string) => setDraft((d) => ({ ...d, fields: { ...d.fields, [key]: value } }));
  const setBlock = (id: string, patch: Partial<SiteBlock>) => setDraft((d) => ({ ...d, blocks: d.blocks.map((b) => b.id === id ? { ...b, ...patch } : b) }));
  const save = async (publish: boolean) => {
    setBusy(true); setError(""); setMessage("");
    try {
      const data = publish
        ? await request<{ document: SiteDocument }>(`/site/admin/${pageId}/publish`, "POST", { version })
        : await request<{ document: SiteDocument }>(`/site/admin/${pageId}`, "PUT", { version, draft });
      const doc = data.document;
      setVersion(doc.version);
      setDocs((old) => [...old.filter((x) => x.id !== pageId), doc]);
      setDraft({ ...defaultSitePage(pageId), ...doc.draft, fields: { ...defaultSitePage(pageId).fields, ...doc.draft.fields } });
      setMessage(publish ? "Изменения опубликованы на сайте." : "Черновик сохранён. Посетители его не видят.");
    } catch (e) { setError(e instanceof Error ? e.message : "Не удалось сохранить изменения."); }
    finally { setBusy(false); }
  };
  const upload = async (id: string, file: File | undefined) => {
    if (!file) return;
    if (!["image/jpeg", "image/png", "image/webp"].includes(file.type) || file.size > 5 * 1024 * 1024) {
      setError("Выберите изображение JPG, PNG или WebP размером не более 5 МБ."); return;
    }
    setBusy(true); setError("");
    try {
      const signed = await request<{ uploadURL: string; objectPath: string; id: string }>("/site/admin/uploads", "POST", { name: file.name, size: file.size, contentType: file.type });
      const put = await fetch(signed.uploadURL, { method: "PUT", headers: { "content-type": file.type }, body: file });
      if (!put.ok) throw new Error("Не удалось загрузить файл в хранилище.");
      await request(`/site/admin/uploads/${signed.id}/complete`, "POST", {});
      setBlock(id, { image: signed.objectPath, imageAlt: file.name.replace(/\.[^.]+$/, "") });
      setPreviews((old) => ({ ...old, [id]: URL.createObjectURL(file) }));
      setMessage("Изображение загружено. Сохраните черновик и опубликуйте его.");
    } catch (e) { setError(e instanceof Error ? e.message : "Не удалось загрузить изображение."); }
    finally { setBusy(false); }
  };
  const uploadField = async (key: string, file: File | undefined) => {
    if (!file) return;
    if (!["image/jpeg", "image/png", "image/webp"].includes(file.type) || file.size > 5 * 1024 * 1024) {
      setError("Выберите изображение JPG, PNG или WebP размером не более 5 МБ."); return;
    }
    setBusy(true); setError("");
    try {
      const signed = await request<{ uploadURL: string; objectPath: string; id: string }>("/site/admin/uploads", "POST", { name: file.name, size: file.size, contentType: file.type });
      const put = await fetch(signed.uploadURL, { method: "PUT", headers: { "content-type": file.type }, body: file });
      if (!put.ok) throw new Error("Не удалось загрузить файл в хранилище.");
      await request(`/site/admin/uploads/${signed.id}/complete`, "POST", {});
      setField(key, signed.objectPath);
      setPreviews((old) => ({ ...old, [`field:${key}`]: URL.createObjectURL(file) }));
      setMessage("Изображение загружено. Сохраните черновик и опубликуйте его.");
    } catch (e) { setError(e instanceof Error ? e.message : "Не удалось загрузить изображение."); }
    finally { setBusy(false); }
  };
  const pageInfo = SITE_PAGE_INFO[pageId];
  const saveDraft = (e: FormEvent) => { e.preventDefault(); void save(false); };
  return <main className="site-cms" data-testid="site-content-admin">
    <header className="site-cms-head">
      <div><p className="site-cms-kicker">МОЛВА · УПРАВЛЕНИЕ САЙТОМ</p><h1>Содержимое сайта</h1><p>Черновики видны только администраторам. Публикация обновляет страницу для посетителей.</p></div>
      <a href="#/">Вернуться на сайт</a>
    </header>
    {IS_DEMO && <p className="lg-note">Это отдельное демо: изменения не затрагивают настоящий сайт и могут быть сброшены.</p>}
    {error && <p className="err" role="alert">{error}</p>}
    {message && <p className="lg-note" role="status">{message}</p>}
    <div className="site-cms-layout">
      <div className="site-cms-pages" role="navigation" aria-label="Публичные разделы">
        {SITE_PAGE_IDS.map((id) => <button type="button" key={id} className={id === pageId ? "active" : ""} onClick={() => void selectPage(id)}>{SITE_PAGE_INFO[id].title}</button>)}
      </div>
      <form className="site-cms-editor" onSubmit={saveDraft}>
        <div className="site-cms-section-head"><div><span>РАЗДЕЛ САЙТА</span><h2>{pageInfo.title}</h2></div><span>{docs.find((d) => d.id === pageId)?.publishedAt ? "Есть опубликованная версия" : version === 0 ? "Начальный вариант опубликован" : "Новые изменения ещё не опубликованы"}</span></div>
        <section className="site-cms-fields">
          <h3>Основные тексты</h3>
          {pageInfo.fields.map((field) => <div className="site-cms-field" key={field.key}>
            <label htmlFor={`site-field-${field.key}`}>{field.label}</label>{field.hint && <small>{field.hint}</small>}
            {field.multiline
              ? <textarea id={`site-field-${field.key}`} rows={4} value={draft.fields[field.key] ?? field.fallback} onChange={(e) => setField(field.key, e.target.value)} />
              : <input id={`site-field-${field.key}`} value={draft.fields[field.key] ?? field.fallback} onChange={(e) => setField(field.key, e.target.value)} />}
            {field.image && <>
              <label htmlFor={`site-upload-${field.key}`}>Загрузить изображение для этого поля</label>
              <input id={`site-upload-${field.key}`} type="file" accept="image/jpeg,image/png,image/webp" disabled={IS_DEMO} onChange={(e) => void uploadField(field.key, e.target.files?.[0])} />
              {IS_DEMO && <small>Загрузка изображений доступна только на основном сайте.</small>}
              {(draft.fields[field.key] || previews[`field:${field.key}`]) && <AdminImagePreview path={draft.fields[field.key] ?? ""} alt={draft.fields[`${field.key}Alt`] ?? field.label} localPreview={previews[`field:${field.key}`]} />}
            </>}
          </div>)}
        </section>
        {MANAGEMENT_LINKS[pageId] && <section className="site-cms-managed">
          <div><span>СУЩЕСТВУЮЩИЕ ПУБЛИКАЦИИ</span><h3>Заявки и материалы участников</h3><p>Эти записи продолжают управляться через проверенные инструменты лиги, чтобы не создавать копии заявок, событий и проектов.</p></div>
          <div>{MANAGEMENT_LINKS[pageId]!.map((link) => <a href={link.href} key={link.href + link.label}>{link.label} →</a>)}</div>
        </section>}
        <section className="site-cms-fields">
          <div className="site-cms-section-head"><div><span>КАРТОЧКИ И ИНФОРМАЦИОННЫЕ БЛОКИ</span><h3>Содержимое раздела</h3></div><button type="button" className="site-cms-add" onClick={() => setDraft((d) => ({ ...d, blocks: [...d.blocks, blankBlock()] }))}>Добавить блок</button></div>
          {draft.blocks.length === 0 && <p className="site-cms-empty">В этом разделе пока нет дополнительных блоков.</p>}
          {draft.blocks.map((block, index) => <fieldset className={`site-cms-block${block.hidden ? " is-hidden" : ""}`} key={block.id}>
            <legend>{block.title || `Блок ${index + 1}`}{block.hidden ? " · скрыт" : ""}</legend>
            <div className="site-cms-block-actions">
              <button type="button" disabled={index === 0} onClick={() => setDraft((d) => { const blocks = [...d.blocks]; [blocks[index - 1], blocks[index]] = [blocks[index]!, blocks[index - 1]!]; return { ...d, blocks }; })}>Выше</button>
              <button type="button" disabled={index === draft.blocks.length - 1} onClick={() => setDraft((d) => { const blocks = [...d.blocks]; [blocks[index], blocks[index + 1]] = [blocks[index + 1]!, blocks[index]!]; return { ...d, blocks }; })}>Ниже</button>
              <button type="button" onClick={() => setBlock(block.id, { hidden: !block.hidden })}>{block.hidden ? "Показать" : "Скрыть"}</button>
              <button type="button" onClick={() => { if (window.confirm("Удалить этот блок из черновика?")) setDraft((d) => ({ ...d, blocks: d.blocks.filter((b) => b.id !== block.id) })); }}>Удалить</button>
            </div>
            <div className="site-cms-fields">
              <label><span>Заголовок</span><input value={block.title} onChange={(e) => setBlock(block.id, { title: e.target.value })} maxLength={1000} /></label>
              <label><span>Подзаголовок или роль</span><input value={block.subtitle} onChange={(e) => setBlock(block.id, { subtitle: e.target.value })} maxLength={1000} /></label>
              <label><span>Описание</span><textarea rows={4} value={block.text} onChange={(e) => setBlock(block.id, { text: e.target.value })} maxLength={12000} /></label>
              <label><span>{block.id.startsWith("region-") ? "Координаты карты" : "Ссылка"}</span><input value={block.id.startsWith("region-") ? block.link.replace(/^geo:/, "") : block.link} placeholder={block.id.startsWith("region-") ? "Широта, долгота: 55.6988,37.347" : "https:// или #/раздел"} onChange={(e) => setBlock(block.id, { link: block.id.startsWith("region-") ? `geo:${e.target.value}` : e.target.value })} /></label>
              <label><span>Текст ссылки</span><input value={block.linkLabel} onChange={(e) => setBlock(block.id, { linkLabel: e.target.value })} /></label>
              <label><span>Текст для доступности изображения</span><input value={block.imageAlt} onChange={(e) => setBlock(block.id, { imageAlt: e.target.value })} /></label>
              <label><span>Изображение</span><input type="file" accept="image/jpeg,image/png,image/webp" disabled={IS_DEMO} onChange={(e) => void upload(block.id, e.target.files?.[0])} /></label>
              {IS_DEMO && <small>Загрузка изображений доступна только на основном сайте.</small>}
              {block.image && <AdminImagePreview path={block.image} alt={block.imageAlt || block.title} localPreview={previews[block.id]} />}
            </div>
          </fieldset>)}
        </section>
        <div className="site-cms-footer">
          <span>Сохранение создаёт черновик и не публикует его автоматически.</span>
          <div><button type="submit" disabled={busy}>Сохранить черновик</button><button type="button" disabled={busy} onClick={() => void save(true)}>Опубликовать</button></div>
        </div>
      </form>
    </div>
  </main>;
}

function AdminImagePreview({ path, alt, localPreview }: { path: string; alt: string; localPreview?: string }) {
  const [signedPreview, setSignedPreview] = useState("");
  useEffect(() => {
    let active = true;
    const id = /^\/site\/image\/([a-f0-9-]{36})$/.exec(path)?.[1];
    if (!id) { setSignedPreview(""); return () => { active = false; }; }
    setSignedPreview("");
    request<{ previewUrl: string }>(`/site/admin/uploads/${id}/preview`, "GET")
      .then((result) => { if (active) setSignedPreview(result.previewUrl); })
      .catch(() => { if (active) setSignedPreview(""); });
    return () => { active = false; };
  }, [path]);
  const src = localPreview || signedPreview || (!path.startsWith("/site/image/") ? imageSrc(path) : "");
  return src
    ? <img src={src} alt={alt} className="site-cms-image-preview" />
    : <p className="site-cms-empty">Предпросмотр изображения недоступен. Сохраните или загрузите файл повторно.</p>;
}
