/**
 * The GICI journal in the league (server: ludograms.ts). The journal itself lives at
 * gamedev.science and keeps review, DOI and issues; here members read it and prepare
 * ludograms for it: a draft with the journal's own fields, the module checked against
 * the journal's upload profile and played in an isolated preview, a review by a teacher
 * or a league moderator, and a package for the journal's form.
 * Journal words are not skinned: a scholarly record keeps its own names.
 */
import { useCallback, useEffect, useState } from "react";
import { getToken, rawCall } from "./api";
import { apiUrl } from "./apiContext";
import { useLeagueMe } from "./League";
import { rememberAfterLogin } from "./afterLogin";
import { JOURNAL_ISSUES, type JournalArticle, type JournalIssue } from "./journalIssues";

const JOURNAL = "https://gamedev.science";
const PROGRAMME = { title: "Людограмма как новый формат научной публикации в игровых исследованиях", doi: "https://doi.org/10.66523/20261", pages: "С. 8–13" };

type Me = { user: { id: string; displayName: string } } | null;
type Finding = { code: string; text: string; file?: string };
type Check = { ok: boolean; kind: "html" | "zip"; entry: string; errors: Finding[]; warnings: Finding[]; files: number; unpacked: number };
type Meta = {
  title: string; summary: string; claim: string; instructions: string; expectedResult: string; seed: string; license: string;
  changelog: string; compatibility: string; devices: "desktop" | "mobile" | "both"; durationMinutes: number; sourceUrl: string; article: string; supervisor: string;
};
type Lens = "claim" | "reproducibility" | "protocol" | "ethics";
export type Draft = {
  id: string; mine: boolean; owner: string; minor: boolean; meta: Meta;
  files: { rev: number; name: string; bytes: number; check: Check; at: number }[];
  reviewRequested: boolean; reviews: { id: string; by: string; lenses: Partial<Record<Lens, string>>; at: number }[];
  minorConfirm: { status: "not_needed" | "waiting" | "confirmed" | "declined"; supervisor: string };
  journal: { number: string; at: number } | null; problems: string[]; ready: boolean; updatedAt: number; mayConfirm?: boolean;
};
const LENS_LABEL: Record<Lens, [string, string]> = {
  claim: ["Тезис", "Ясно ли, какое утверждение статьи проверяет модуль?"],
  reproducibility: ["Воспроизводимость", "Получит ли другой человек то же, следуя протоколу и seed?"],
  protocol: ["Протокол", "Понятно ли, что делать и что наблюдать, без автора рядом?"],
  ethics: ["Этика", "Нет ли сбора данных, давления на игрока, чужих материалов без лицензии?"],
};
const ERR: Record<string, string> = {
  TITLE_REQUIRED: "Название — от 5 знаков.", CONTACTS_NOT_ALLOWED: "Контакты в тексте не нужны: журнал свяжется через свою форму.",
  TEXT_FLAGGED: "Текст не прошёл проверку.", TOO_MANY_DRAFTS: "Черновиков слишком много: удалите старые.", BAD_LINK: "Ссылка должна начинаться с https://.",
  TYPE_NOT_ALLOWED: "Нужен один HTML-файл или ZIP.", TOO_LARGE: "Файл слишком большой: HTML до 8 МБ, ZIP до 10 МБ.", NOT_READY: "Черновик ещё не готов: см. список ниже.",
  BAD_JOURNAL_NUMBER: "Номер выглядит как GICI-1A2B3C4D: он приходит после отправки рукописи.", REVIEW_EMPTY: "Напишите хотя бы по одной линзе.",
  PARENT_CONSENT_REQUIRED: "Отметьте, что согласие родителя получено.", SUPERVISOR_REQUIRED: "Сначала автор указывает научного руководителя.",
  NO_DRAFT: "Черновик не найден.", STORAGE_UPLOAD_FAILED: "Не удалось сохранить файл. Попробуйте ещё раз.",
};
const say = (e: unknown) => ERR[(e as Error)?.message] ?? "Не получилось. Попробуйте ещё раз.";
const api = {
  mine: () => rawCall<{ drafts: Draft[] }>("GET", "/league/ludograms"),
  get: (id: string) => rawCall<{ draft: Draft }>("GET", `/league/ludograms/${id}`),
  create: (m: Partial<Meta>) => rawCall<{ draft: Draft }>("POST", "/league/ludograms", m),
  save: (id: string, m: Partial<Meta>) => rawCall<{ draft: Draft }>("PUT", `/league/ludograms/${id}`, m),
  requestReview: (id: string, on: boolean) => rawCall<{ draft: Draft }>("POST", `/league/ludograms/${id}/review-request`, { on }),
  review: (id: string, lenses: Partial<Record<Lens, string>>) => rawCall<{ draft: Draft }>("POST", `/league/ludograms/${id}/review`, { lenses }),
  confirm: (id: string, ok: boolean, parentConsent: boolean) => rawCall<{ draft: Draft }>("POST", `/league/ludograms/${id}/confirm`, { ok, parentConsent }),
  sent: (id: string, number: string) => rawCall<{ draft: Draft }>("POST", `/league/ludograms/${id}/sent`, { number }),
  toReview: () => rawCall<{ drafts: Draft[] }>("GET", "/league/ludograms/to-review"),
  preview: (id: string, rev: number) => rawCall<{ url: string }>("GET", `/league/ludograms/${id}/preview?rev=${rev}`),
  upload: async (id: string, file: File) => {
    const r = await fetch(apiUrl(`/league/ludograms/${id}/file`), { method: "POST", headers: { "content-type": "application/octet-stream", "x-file-name": encodeURIComponent(file.name), ...(getToken() ? { authorization: `Bearer ${getToken()}` } : {}) }, body: file });
    const data = (await r.json().catch(() => ({}))) as { error?: string };
    if (!r.ok) throw new Error(data.error ?? `HTTP ${r.status}`);
  },
  package: async (id: string) => {
    const r = await fetch(apiUrl(`/league/ludograms/${id}/package`), { headers: getToken() ? { authorization: `Bearer ${getToken()}` } : {} });
    if (!r.ok) { const d = (await r.json().catch(() => ({}))) as { error?: string }; throw new Error(d.error ?? `HTTP ${r.status}`); }
    const a = document.createElement("a");
    a.href = URL.createObjectURL(await r.blob());
    a.download = /filename="([^"]+)"/.exec(r.headers.get("content-disposition") ?? "")?.[1] ?? "ludogram-gici.zip";
    document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  },
};

export function Journal({ me, route }: { me: Me; route: string }) {
  const m = /^\/league\/journal\/lab\/([^/?]+)/.exec(route);
  if (m) return me ? <DraftPage id={m[1]!} /> : <SignIn back={`#${route}`} />;
  if (route.startsWith("/league/journal/lab")) return me ? <Lab /> : <SignIn back="#/league/journal/lab" />;
  return <JournalHome me={me} />;
}

function SignIn({ back }: { back: string }) {
  return <div className="lg"><p className="lg-note"><a href="#/login" onClick={() => rememberAfterLogin(back)}>Войдите</a>, чтобы готовить людограммы.</p></div>;
}

function JournalHome({ me }: { me: Me }) {
  return <div className="lg jr" data-testid="journal-home">
    <div className="lg-head"><div>
      <p className="studio-eyebrow">Партнёр лиги · научный журнал</p>
      <h1 style={{ margin: 0 }}>Журнал ГИКИ</h1>
      <p className="muted" style={{ maxWidth: 760 }}>«Геймификация, игры, креативные индустрии» — международное сетевое научное рецензируемое издание. Статьи в открытом доступе по лицензии CC BY 4.0. Журнал первым вводит людограммы: статьи, в которых тезис можно проверить, сыграв в модуль.</p>
    </div></div>

    <section className="lg-grid jr-grid">
      <article className="lg-card">
        <h2>Читать</h2>
        {JOURNAL_ISSUES.map((i) => <div key={i.id} className="lg-block"><strong>{i.title} · {i.year}</strong><span className="lg-text">Статей: {i.articles.length}. Открытый доступ, CC BY 4.0.</span>
          <span className="lg-actions"><a href="#journal-articles" onClick={(e) => { e.preventDefault(); document.getElementById("journal-articles")?.scrollIntoView({ behavior: "smooth" }); }}>Статьи номера ↓</a>
          <a href={i.pdf} target="_blank" rel="noopener noreferrer" data-testid="journal-issue">Весь номер (PDF) ↗</a></span></div>)}
        <div className="lg-block"><strong>Программная статья</strong><span className="lg-text">{PROGRAMME.title}. {PROGRAMME.pages}</span>
          <a href={PROGRAMME.doi} target="_blank" rel="noopener noreferrer">DOI 10.66523/20261 ↗</a></div>
      </article>
      <article className="lg-card">
        <h2>Писать статью</h2>
        <p className="lg-text">Рукопись в формате DOCX отправляется на сайте журнала. Там же — требования к структуре, статус и замечания редакции.</p>
        <div className="lg-actions">
          <a className="btn" href={`${JOURNAL}/guidelines`} target="_blank" rel="noopener noreferrer">Требования к рукописи ↗</a>
          <a href={`${JOURNAL}/submit`} target="_blank" rel="noopener noreferrer">Отправить рукопись ↗</a>
        </div>
        <p className="muted" style={{ margin: 0 }}>Участник младше 18 лет публикуется только в соавторстве с научным руководителем и с согласия родителя.</p>
      </article>
      <article className="lg-card">
        <h2>Готовить людограмму</h2>
        <p className="lg-text">Людограмма — статья с играбельным модулем: читатель проверяет тезис действием. В лаборатории МОЛВЫ модуль проверяется по профилю журнала, запускается в изолированном окне и получает разбор наставника до отправки в редакцию.</p>
        <div className="lg-actions">
          {me ? <a className="btn" href="#/league/journal/lab" data-testid="journal-lab-link">Открыть лабораторию</a>
            : <a className="btn" href="#/login" onClick={() => rememberAfterLogin("#/league/journal/lab")}>Войти и начать</a>}
        </div>
      </article>
    </section>

    {JOURNAL_ISSUES.map((i) => <IssueArticles key={i.id} issue={i} />)}

    <section className="lg-block jr-levels">
      <strong>Три уровня людограммы (по программной статье)</strong>
      <ol>
        <li><b>Играбельная фигура</b> — объясняет механику внутри статьи, данные не собирает. С неё стоит начать.</li>
        <li><b>Статья с интерактивными фрагментами</b> — модуль подтверждает тезис автора игровым опытом.</li>
        <li><b>Экспериментальная статья</b> — сбор данных и проверка гипотезы. Требует согласия участников и этической оценки; в лаборатории МОЛВЫ не готовится.</li>
      </ol>
    </section>

    <section className="lg-block">
      <strong>Шаблоны под профиль журнала</strong>
      <span className="lg-text">Один HTML-файл без внешних ресурсов. Twine и PuzzleScript тоже экспортируют подходящий одиночный HTML.</span>
      <div className="lg-actions">
        <a href="/ludograms/coyote-time.html" download data-testid="journal-template-coyote">Пример: coyote time 0 / 80 / 150 мс</a>
        <a href="/ludograms/blank.html" download>Пустой шаблон</a>
      </div>
    </section>
  </div>;
}

const citation = (a: JournalArticle, issue: JournalIssue) =>
  `${a.authors} ${a.title} // Геймификация, игры, креативные индустрии. ${issue.year}. ${issue.title.replace("Том", "Т.")}. С. ${a.pages}. DOI: ${a.doi}`;

/** The articles of one issue: search, kind of article, abstract, keywords, the page in the PDF, DOI, a ready citation. */
function IssueArticles({ issue }: { issue: JournalIssue }) {
  const [q, setQ] = useState(""); const [kind, setKind] = useState(""); const [copied, setCopied] = useState(0);
  const kinds = [...new Set(issue.articles.map((a) => a.section))];
  const needle = q.trim().toLocaleLowerCase("ru");
  const list = issue.articles.filter((a) => (!kind || a.section === kind)
    && (!needle || `${a.title} ${a.authors} ${a.keywords.join(" ")} ${a.abstract}`.toLocaleLowerCase("ru").includes(needle)));
  const copy = async (a: JournalArticle) => { try { await navigator.clipboard.writeText(citation(a, issue)); setCopied(a.n); setTimeout(() => setCopied(0), 2000); } catch { /* the text is on screen anyway */ } };
  return <section id="journal-articles" className="lg" data-testid="journal-articles">
    <h2 style={{ margin: 0 }}>Статьи: {issue.title} · {issue.year}</h2>
    <div className="lg-filters">
      <input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Название, автор, ключевое слово" aria-label="Поиск по статьям" data-testid="journal-search" />
      <select value={kind} onChange={(e) => setKind(e.target.value)} aria-label="Тип статьи"><option value="">Все типы статей</option>{kinds.map((k) => <option key={k} value={k}>{k}</option>)}</select>
    </div>
    {list.length === 0 ? <p className="lg-none">Ничего не найдено.</p> : <div className="lg-list">{list.map((a) => <article key={a.n} className="lg-block jr-article" data-testid="journal-article">
      <small>{a.section} · с. {a.pages}</small>
      <strong className="jr-title">{a.title}</strong>
      <span className="lg-org">{a.authors}</span>
      <details><summary>Аннотация</summary><p className="lg-text">{a.abstract}</p>{a.note && <p className="muted"><small>{a.note}</small></p>}</details>
      {a.keywords.length > 0 && <div className="lg-tags">{a.keywords.slice(0, 8).map((k) => <button key={k} type="button" className="badge jr-kw" onClick={() => setQ(k)}>{k}</button>)}</div>}
      <div className="lg-actions">
        <a href={`${issue.pdf}#page=${a.pdfPage}`} target="_blank" rel="noopener noreferrer">Читать в PDF ↗</a>
        <a href={`https://doi.org/${a.doi}`} target="_blank" rel="noopener noreferrer">DOI {a.doi} ↗</a>
        <button type="button" className="ghost" onClick={() => void copy(a)}>{copied === a.n ? "Скопировано" : "Как сослаться"}</button>
      </div>
      {copied === a.n && <p className="muted" style={{ margin: 0 }}><small>{citation(a, issue)}</small></p>}
    </article>)}</div>}
    <p className="muted" style={{ margin: 0 }}><small>PDF на сайте журнала — английская версия номера; названия и аннотации здесь — из русской вёрстки.</small></p>
  </section>;
}

function Lab() {
  const [drafts, setDrafts] = useState<Draft[] | null>(null);
  const [title, setTitle] = useState(""); const [err, setErr] = useState(""); const [busy, setBusy] = useState(false);
  useEffect(() => { api.mine().then((r) => setDrafts(r.drafts)).catch((e) => setErr(say(e))); }, []);
  const create = async () => {
    setBusy(true); setErr("");
    try { const d = (await api.create({ title })).draft; location.hash = `#/league/journal/lab/${d.id}`; } catch (e) { setErr(say(e)); } finally { setBusy(false); }
  };
  return <div className="lg" data-testid="ludo-lab">
    <p style={{ margin: 0 }}><a href="#/league/journal">← Журнал ГИКИ</a></p>
    <h1 style={{ margin: 0 }}>Лаборатория людограмм</h1>
    <p className="muted" style={{ margin: 0, maxWidth: 760 }}>Черновик содержит те же поля, что форма журнала: при отправке ничего не придётся переписывать.</p>
    <form className="lg-actions" onSubmit={(e) => { e.preventDefault(); void create(); }}>
      <input value={title} maxLength={250} onChange={(e) => setTitle(e.target.value)} placeholder="Название людограммы" aria-label="Название людограммы" style={{ flex: "1 1 260px", margin: 0 }} data-testid="ludo-new-title" />
      <button type="submit" disabled={busy || title.trim().length < 5} data-testid="ludo-new">Создать черновик</button>
    </form>
    {err && <p className="err" role="alert">{err}</p>}
    {drafts === null ? <p className="muted" role="status">Загрузка…</p> : drafts.length === 0 ? <p className="lg-none">Черновиков пока нет.</p>
      : <div className="lg-list">{drafts.map((d) => <a key={d.id} className="lg-block" href={`#/league/journal/lab/${d.id}`} data-testid="ludo-draft-row">
        <strong>{d.meta.title}</strong>
        <small>{d.journal ? `Отправлено в журнал · ${d.journal.number}` : d.ready ? "Готово к отправке" : `Осталось: ${d.problems.length}`}{d.files.length ? ` · модуль v${d.files.at(-1)!.rev}` : ""}</small>
      </a>)}</div>}
  </div>;
}

const FIELDS: [keyof Meta, string, string, number][] = [
  ["article", "Статья", "Название вашей рукописи или её номер GICI-…, если она уже отправлена.", 300],
  ["summary", "Краткое описание", "Что читатель сможет проверить или пережить в модуле (от 30 знаков).", 2000],
  ["claim", "Тезис и проверяемая гипотеза", "Какое утверждение статьи проверяет модуль.", 3000],
  ["instructions", "Протокол действий", "Что делать читателю, по шагам.", 3000],
  ["expectedResult", "Ожидаемые наблюдения", "Что он должен заметить, если тезис верен.", 2000],
  ["changelog", "Изменения версии", "", 2000],
  ["compatibility", "Совместимость с прошлыми результатами", "", 2000],
];

function DraftPage({ id }: { id: string }) {
  const [d, setD] = useState<Draft | null>(null);
  const [f, setF] = useState<Meta | null>(null);
  const [err, setErr] = useState(""); const [note, setNote] = useState(""); const [busy, setBusy] = useState(false);
  const [preview, setPreview] = useState<string | null>(null);
  const [who] = useLeagueMe(true);
  const load = useCallback(() => { api.get(id).then((r) => { setD(r.draft); setF(r.draft.meta); }).catch((e) => setErr(say(e))); }, [id]);
  useEffect(load, [load]);
  const act = async (fn: () => Promise<unknown>, done = "") => {
    setBusy(true); setErr(""); setNote("");
    try { const r = await fn(); if (r && typeof r === "object" && "draft" in r) { setD((r as { draft: Draft }).draft); setF((r as { draft: Draft }).draft.meta); } setNote(done); } catch (e) { setErr(say(e)); } finally { setBusy(false); }
  };
  if (!d || !f) return <div className="lg">{err ? <p className="err" role="alert">{err}</p> : <p className="muted" role="status">Загрузка…</p>}</div>;
  const latest = d.files.at(-1);
  const set = (k: keyof Meta) => (e: { target: { value: string } }) => setF({ ...f, [k]: k === "durationMinutes" ? Number(e.target.value) : e.target.value });
  const play = async () => { if (!latest) return; try { setPreview(apiUrl((await api.preview(d.id, latest.rev)).url)); } catch (e) { setErr(say(e)); } };

  return <div className="lg jr-draft" data-testid="ludo-draft">
    <p style={{ margin: 0 }}><a href={d.mine ? "#/league/journal/lab" : "#/league/moderation"}>← {d.mine ? "Лаборатория" : "Модерация"}</a></p>
    <h1 style={{ margin: 0 }}>{d.meta.title}</h1>
    {!d.mine && <p className="muted" style={{ margin: 0 }}>Автор: {d.owner}{d.minor ? " · младше 18" : ""}</p>}
    {note && <p className="lg-note" role="status">{note}</p>}
    {err && <p className="err" role="alert">{err}</p>}

    <section className={`lg-block ${d.ready ? "jr-ready" : ""}`} data-testid="ludo-status">
      <strong>{d.journal ? `Отправлено в журнал · ${d.journal.number}` : d.ready ? "Готово к отправке в журнал" : "До отправки осталось"}</strong>
      {!d.ready && <ul>{d.problems.map((p) => <li key={p}>{p}</li>)}</ul>}
      {d.mine && d.ready && <div className="lg-actions">
        <button type="button" disabled={busy} onClick={() => void act(() => api.package(d.id), "Пакет скачан. Откройте README.txt — там шаги отправки.")} data-testid="ludo-package">Скачать пакет для журнала</button>
        <a href="https://gamedev.science/ludograms/new" target="_blank" rel="noopener noreferrer">Форма журнала ↗</a>
      </div>}
      {d.mine && d.ready && !d.journal && <SentForm onSend={(n) => void act(() => api.sent(d.id, n), "Номер сохранён.")} busy={busy} />}
    </section>

    <section className="lg-block">
      <strong>Игровой модуль</strong>
      <span className="lg-text">Один HTML-файл (до 8 МБ) или ZIP (до 10 МБ) с одним index.html и локальными ресурсами. Каждая загрузка — новая версия.</span>
      {d.mine && <div className="lg-actions">
        <input id={`ludo-file-${d.id}`} type="file" accept=".html,.htm,.zip" hidden onChange={(e) => { const file = e.target.files?.[0]; e.target.value = ""; if (file) void act(async () => { await api.upload(d.id, file); return api.get(d.id); }, "Версия загружена и проверена."); }} data-testid="ludo-upload" />
        <button type="button" className="ghost" disabled={busy} onClick={() => document.getElementById(`ludo-file-${d.id}`)?.click()}>{busy ? "Загружаем и проверяем…" : latest ? "Загрузить новую версию" : "Загрузить HTML или ZIP"}</button>
      </div>}
      {latest ? <>
        <p className="lg-meta" style={{ margin: 0 }}>v{latest.rev} · {latest.name} · {(latest.bytes / 1024).toFixed(0)} КБ · файлов: {latest.check.files}</p>
        <CheckReport check={latest.check} />
        <div className="lg-actions"><button type="button" onClick={() => void play()} data-testid="ludo-play">▶ Запустить v{latest.rev}</button></div>
        {preview && <div className="lg-demo" data-testid="ludo-preview">
          <iframe src={preview} title={`Людограмма: ${d.meta.title}`} sandbox="allow-scripts allow-pointer-lock" allow="fullscreen; gamepad" allowFullScreen referrerPolicy="no-referrer" />
        </div>}
      </> : <p className="lg-none">Модуль ещё не загружен.</p>}
    </section>

    {d.mine ? <form className="lg-form jr-form" onSubmit={(e) => { e.preventDefault(); void act(() => api.save(d.id, f), "Сохранено."); }}>
      <label className="wide">Название<input value={f.title} maxLength={250} onChange={set("title")} /></label>
      {FIELDS.map(([k, label, hint, max]) => <label key={k} className="wide">{label}<textarea rows={k === "article" ? 1 : 3} maxLength={max} value={String(f[k])} onChange={set(k)} data-testid={`ludo-${k}`} />{hint && <small className="muted">{hint}</small>}</label>)}
      <label className="third">Исходные условия или seed<input value={f.seed} maxLength={200} onChange={set("seed")} /></label>
      <label className="third">Время прохождения, мин<input type="number" min={1} max={180} value={f.durationMinutes} onChange={set("durationMinutes")} /></label>
      <label className="third">Устройства<select value={f.devices} onChange={set("devices")}><option value="desktop">Компьютер</option><option value="mobile">Телефон</option><option value="both">Оба</option></select></label>
      <label>Лицензия<input value={f.license} maxLength={300} onChange={set("license")} /></label>
      <label>Исходный код (https, необязательно)<input type="url" value={f.sourceUrl} onChange={set("sourceUrl")} placeholder="https://" /></label>
      <label className="wide">Научный руководитель{d.minor ? " (обязательно)" : " (если есть)"}<input value={f.supervisor} maxLength={160} onChange={set("supervisor")} placeholder="Фамилия, имя, отчество, должность" data-testid="ludo-supervisor" /></label>
      {d.minor && <p className="lg-note wide">Вам нет 18: публикация возможна в соавторстве с научным руководителем и с согласия родителя. Учитель вашей школы подтверждает и то и другое — попросите разбор, и он увидит черновик.</p>}
      <div className="lg-actions wide"><button type="submit" disabled={busy} data-testid="ludo-save">Сохранить</button>
        <button type="button" className="ghost" disabled={busy} onClick={() => void act(() => api.requestReview(d.id, !d.reviewRequested), d.reviewRequested ? "" : "Наставник увидит черновик на странице модерации.")} data-testid="ludo-request-review">{d.reviewRequested ? "Отозвать запрос разбора" : "Попросить разбор"}</button>
      </div>
    </form> : <MetaView meta={d.meta} />}

    <section className="lg-block">
      <strong>Разбор по линзам</strong>
      {d.reviews.length === 0 ? <span className="muted">Разборов пока нет.</span> : d.reviews.map((r) => <div key={r.id} className="jr-review">
        <small>{r.by} · {new Date(r.at).toLocaleDateString("ru-RU")}</small>
        {(Object.keys(LENS_LABEL) as Lens[]).filter((l) => r.lenses[l]).map((l) => <p key={l} style={{ margin: "2px 0" }}><b>{LENS_LABEL[l][0]}:</b> {r.lenses[l]}</p>)}
      </div>)}
      {!d.mine && <ReviewForm onSend={(lenses) => void act(() => api.review(d.id, lenses), "Разбор отправлен автору.")} busy={busy} />}
      {!d.mine && d.minor && who?.teacher && d.minorConfirm.status !== "confirmed" && <ConfirmMinor supervisor={d.meta.supervisor} busy={busy}
        onConfirm={(ok, consent) => void act(() => api.confirm(d.id, ok, consent), ok ? "Подтверждено." : "Отклонено.")} />}
    </section>
  </div>;
}

function CheckReport({ check }: { check: Check }) {
  return <div className={`jr-check ${check.ok ? "ok" : "bad"}`} data-testid="ludo-check">
    <b>{check.ok ? "✓ Проходит профиль журнала" : "✗ Не проходит профиль журнала"}</b>
    {check.errors.length > 0 && <ul>{check.errors.map((x, i) => <li key={i}>{x.text}{x.file ? <code> {x.file}</code> : null}</li>)}</ul>}
    {check.warnings.length > 0 && <><small>Предупреждения</small><ul>{check.warnings.map((x, i) => <li key={i}>{x.text}{x.file ? <code> {x.file}</code> : null}</li>)}</ul></>}
  </div>;
}

function MetaView({ meta }: { meta: Meta }) {
  return <section className="lg-block">{FIELDS.map(([k, label]) => <p key={k} style={{ margin: "2px 0" }}><b>{label}:</b> {String(meta[k]) || "—"}</p>)}
    <p style={{ margin: "2px 0" }}><b>Seed:</b> {meta.seed || "—"} · <b>Время:</b> {meta.durationMinutes} мин · <b>Лицензия:</b> {meta.license}</p>
    {meta.supervisor && <p style={{ margin: "2px 0" }}><b>Научный руководитель:</b> {meta.supervisor}</p>}
  </section>;
}

function ReviewForm({ onSend, busy }: { onSend: (l: Partial<Record<Lens, string>>) => void; busy: boolean }) {
  const [l, setL] = useState<Partial<Record<Lens, string>>>({});
  return <form className="lg-form" onSubmit={(e) => { e.preventDefault(); onSend(l); setL({}); }} data-testid="ludo-review-form">
    {(Object.keys(LENS_LABEL) as Lens[]).map((k) => <label key={k} className="wide">{LENS_LABEL[k][0]}<textarea rows={2} maxLength={1500} value={l[k] ?? ""} placeholder={LENS_LABEL[k][1]} onChange={(e) => setL({ ...l, [k]: e.target.value })} /></label>)}
    <div className="lg-actions wide"><button type="submit" disabled={busy || !Object.values(l).some((x) => x?.trim())}>Отправить разбор</button></div>
  </form>;
}

function ConfirmMinor({ supervisor, busy, onConfirm }: { supervisor: string; busy: boolean; onConfirm: (ok: boolean, consent: boolean) => void }) {
  const [consent, setConsent] = useState(false);
  return <div className="lg-block jr-confirm" data-testid="ludo-confirm">
    <strong>Подтверждение для ученика младше 18</strong>
    <span className="lg-text">Научный руководитель: {supervisor || "не указан"}</span>
    <label className="lg-check"><input type="checkbox" checked={consent} onChange={(e) => setConsent(e.target.checked)} /> Родитель дал согласие на публикацию в журнале</label>
    <div className="lg-actions"><button type="button" disabled={busy || !consent || !supervisor} onClick={() => onConfirm(true, true)}>Подтвердить</button>
      <button type="button" className="ghost" disabled={busy} onClick={() => onConfirm(false, false)}>Отклонить</button></div>
  </div>;
}

function SentForm({ onSend, busy }: { onSend: (n: string) => void; busy: boolean }) {
  const [n, setN] = useState("");
  return <form className="lg-actions" onSubmit={(e) => { e.preventDefault(); onSend(n); }}>
    <input value={n} onChange={(e) => setN(e.target.value)} placeholder="Номер рукописи: GICI-…" aria-label="Номер рукописи в журнале" style={{ margin: 0, flex: "1 1 200px" }} />
    <button type="submit" className="ghost" disabled={busy || !n.trim()}>Отметить: отправлено</button>
  </form>;
}

/** For the moderation page: drafts a teacher or a moderator was asked to look at. */
export function LudogramsToReview() {
  const [list, setList] = useState<Draft[] | null>(null);
  useEffect(() => { api.toReview().then((r) => setList(r.drafts)).catch(() => setList([])); }, []);
  if (!list || list.length === 0) return null;
  return <section className="lg" data-testid="ludo-to-review">
    <h2 style={{ margin: 0 }}>Людограммы на разбор</h2>
    {list.map((d) => <a key={d.id} className="lg-block" href={`#/league/journal/lab/${d.id}`}>
      <strong>{d.meta.title}</strong><small>{d.owner}{d.mayConfirm ? " · нужно подтверждение для младшего" : ""}</small>
    </a>)}
  </section>;
}
