import { useEffect, useRef, useState } from "react";
import { useI18n } from "@saitory/i18n/react";
import { get, post, setToken } from "./api";
import { IS_DEMO } from "./apiContext";
import { useLeagueText } from "./leagueText";
import { Hint } from "./Hint";
import { HeroFigure } from "./heroart";
import { BossFigure } from "./BossFigure";
import "./discover.css";

type Course = { id: string; title: string; description?: string; lessons?: unknown[]; curriculumTags?: Record<string, string> };

/* Showcase tiles for the partners-and-prizes carousel. The demo world is synthetic,
 * so these are lettermark placeholders tagged "demo", never real brands. */
type ShowcaseTile = { kind: "partner" | "prize"; name: string; blurb: string; sponsor?: string };
const SHOWCASE: ShowcaseTile[] = [
  { kind: "partner", name: "Книжный рассвет", blurb: "Наборы книг для школьных библиотек в демоверсии." },
  { kind: "partner", name: "Мастерская наборов", blurb: "Наборы электроники для школьных проектов." },
  { kind: "partner", name: "Мост наставников", blurb: "Индивидуальные встречи с опытными авторами." },
  { kind: "prize", name: "Большой набор", blurb: "Стартовый набор микроконтроллера за завершённый проект.", sponsor: "Мастерская наборов" },
  { kind: "prize", name: "Место в студии", blurb: "Возможность показать проект в подборке сообщества.", sponsor: "Мост наставников" },
  { kind: "prize", name: "Пропуск в лагерь", blurb: "Сезонный доступ к тренировочному лагерю.", sponsor: "Книжный рассвет" },
];
const initials = (name: string) => name.split(/\s+/).map((w) => w[0]).join("").slice(0, 2).toUpperCase();

/** Horizontally scrolling partners-and-prizes strip: drag, wheel, arrows, keyboard. */
function PartnerCarousel() {
  const rowRef = useRef<HTMLDivElement | null>(null);
  const [atStart, setAtStart] = useState(true);
  const [atEnd, setAtEnd] = useState(false);
  const sync = () => {
    const el = rowRef.current;
    if (!el) return;
    setAtStart(el.scrollLeft <= 4);
    setAtEnd(el.scrollLeft + el.clientWidth >= el.scrollWidth - 4);
  };
  useEffect(() => { sync(); }, []);
  const step = (dir: 1 | -1) => {
    const el = rowRef.current;
    if (!el) return;
    const card = el.querySelector<HTMLElement>(".dc-card");
    const dx = dir * ((card?.offsetWidth ?? 240) + 12);
    const smooth = !matchMedia("(prefers-reduced-motion: reduce)").matches;
    el.scrollBy({ left: dx, behavior: smooth ? "smooth" : "auto" });
  };
  return <div className="dc">
    <div className="dc-row" ref={rowRef} onScroll={sync} tabIndex={0} role="region" aria-label="Партнёры и призы (демо)"
      onKeyDown={(e) => { if (e.key === "ArrowLeft") { e.preventDefault(); step(-1); } if (e.key === "ArrowRight") { e.preventDefault(); step(1); } }}>
      {SHOWCASE.map((s) => <article className={`dc-card dc-${s.kind}`} key={s.name}>
        <span className="dc-logo" aria-hidden="true">{initials(s.name)}</span>
        <div className="dc-body">
          <p className="dc-name"><b>{s.name}</b> <span className="badge">{s.kind === "prize" ? "приз" : "партнёр"}</span></p>
          <p className="dc-blurb">{s.blurb}</p>
          {s.sponsor && <p className="dc-sponsor">от партнёра: {s.sponsor}</p>}
        </div>
      </article>)}
    </div>
    <div className="dc-nav">
      <button type="button" className="dc-btn" aria-label="Назад" disabled={atStart} onClick={() => step(-1)}>‹</button>
      <button type="button" className="dc-btn" aria-label="Вперёд" disabled={atEnd} onClick={() => step(1)}>›</button>
    </div>
  </div>;
}
const PRACTICE = [
  { prompt: "Какая дробь равна одной второй?", options: ["2/4", "1/4", "3/4"], answer: 0, why: "Разделите числитель и знаменатель дроби 2/4 на два: получится 1/2." },
  { prompt: "Что нужно растению, чтобы вырабатывать…", options: ["Почву", "Питательные вещества", "Камни"], answer: 1, why: "Растения используют свет для фотосинтеза и выработки питательных веществ." },
  { prompt: "Книга стоит 200 баллов, на неё действует скидка 10%. Сколько нужно заплатить?", options: ["190 баллов", "180 баллов", "160 баллов"], answer: 1, why: "10% от 200 — это 20. Вычтите 20 из 200." },
];

export function reviewDraft(text: string, criteria: string) {
  const words = text.trim().split(/\s+/u).filter(Boolean).length;
  const paragraphs = text.trim().split(/\n\s*\n/u).filter(Boolean).length;
  const checklist = criteria.split(/\n/u).map((line) => line.trim()).filter(Boolean);
  return { words, paragraphs, checklist };
}

type DemoPersona = { email: string; name: string; role: string };

/** Passwordless demo personas from GET/POST /auth/demo. Visible to signed-out visitors. */
export function DemoSignIn({ onLogin }: { onLogin: (me: any) => void }) {
  const { t } = useI18n();
  const { L } = useLeagueText();
  const [personas, setPersonas] = useState<DemoPersona[] | null>(null);
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);
  useEffect(() => {
    get<{ enabled: boolean; personas?: DemoPersona[] }>("/auth/demo")
      .then((r) => setPersonas(r.enabled ? r.personas ?? [] : null))
      .catch(() => { setPersonas(null); if (IS_DEMO) setErr(L("demo.loadError")); })
      .finally(() => setLoading(false));
  }, []);
  const demoLogin = async (email: string, role = "") => {
    setErr("");
    setBusy(true);
    try {
      const r = await post<{ token: string }>("/auth/demo", { email });
      setToken(r.token);
      const me = await get<{ roles?: { kind: string }[] }>("/me");
      onLogin(me);
      const staff = (me.roles ?? []).some((x) => x.kind === "teacher" || x.kind === "school_admin");
      // a league persona lands where its work is
      location.hash = role === "partner" ? "#/partners" : role === "moderator" ? "#/league/moderation" : role === "expert" ? "#/league/help" : role === "member" ? "#/league/jobs" : staff ? "#/teacher" : "#/dashboard";
    } catch (e) { setErr((e as Error).message); } finally { setBusy(false); }
  };
  if (!personas?.length) return IS_DEMO
    ? <div className="card" role="status">{loading ? L("demo.loading") : err || L("demo.loadError")}{!loading && <p><button onClick={() => location.reload()}>{L("demo.retry")}</button></p>}</div>
    : null;
  return <div className="card discover-demo" data-testid="demo-sign-in" style={{ width: "100%", display: "flex", flexDirection: "column", gap: "0.5rem" }}>
    <h3>{t("classroom.auth.demoTitle")}</h3>
    <p className="muted" style={{ margin: 0 }}>{t("classroom.auth.demoHint")}</p>
    {personas.map((p) => <button key={p.email} type="button" disabled={busy} className="ghost" style={{ width: "100%", textAlign: "left" }} onClick={() => demoLogin(p.email, p.role)}>
      {t(`classroom.auth.demoRole.${p.role}`)} — {p.name}
    </button>)}
    {err && <p className="err">{err}</p>}
  </div>;
}

export function Discover({ signedIn = false, onLogin }: { signedIn?: boolean; onLogin?: (me: any) => void }) {
  const [courses, setCourses] = useState<Course[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const [query, setQuery] = useState("");
  const [subject, setSubject] = useState("");
  const [tab, setTab] = useState("Projects");
  const [work, setWork] = useState("");
  const [criteria, setCriteria] = useState("");
  const [report, setReport] = useState<ReturnType<typeof reviewDraft> | null>(null);
  const [fileError, setFileError] = useState("");
  const [quizOpen, setQuizOpen] = useState(false);
  const [answers, setAnswers] = useState<number[]>([]);
  const [selection, setSelection] = useState<number | null>(null);
  const [hint, setHint] = useState(false);
  const load = () => {
    setLoading(true); setError(false);
    get<{ courses: Course[] }>("/courses").then((r) => setCourses(r.courses))
      .catch(() => setError(true)).finally(() => setLoading(false));
  };
  useEffect(load, []);
  const filtered = courses.filter((c) => `${c.title} ${c.description ?? ""}`.toLowerCase().includes(query.toLowerCase()) && (!subject || c.curriculumTags?.subject === subject));
  const subjects = [...new Set(courses.map((c) => c.curriculumTags?.subject).filter((s): s is string => !!s))];
  const question = PRACTICE[answers.length];
  const score = answers.filter((answer, i) => answer === PRACTICE[i].answer).length;
  const scrollTo = (id: string) => { document.getElementById(id)?.scrollIntoView({ behavior: "instant", block: "start" }); document.getElementById(id)?.focus(); };

  return <div className="discover" lang="ru">
    <header className="discover-hero">
      <div>
        <h1>Найдите курс</h1>
        <div className="row"><button onClick={() => scrollTo("discover-courses")}>Найти курс</button>
          <button className="ghost" onClick={() => scrollTo("discover-review")}>Проверить работу</button>
          <button className="ghost" data-testid="discover-tutorial-btn" onClick={() => { location.hash = "#/tutorial"; }}>🎓 О платформе</button></div>
        {signedIn && <span className="row"><a className="discover-resume" href="#/dashboard">Продолжить</a></span>}
        {!signedIn && onLogin && <DemoSignIn onLogin={onLogin} />}
      </div>
      <div className="discover-hero-art" aria-hidden="true"><div className="discover-orbit" />
        <HeroFigure size={310} look={{ body: "slim", hair: "braid", color: "teal", outfit: "explorer", expression: "happy" }} gear={{ main: "book:teal", off: "compass:gold" }} />
      </div>
    </header>

    <section id="discover-courses" tabIndex={-1} className="discover-section">
      <div className="discover-section-head"><div><h2>Курсы</h2></div><a href="#/catalog">Каталог</a></div>
      <div className="discover-filters"><label>Найти курс<input type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Поиск по теме" /></label>
        <label>Предмет<select value={subject} onChange={(e) => setSubject(e.target.value)}><option value="">Все предметы</option>{subjects.map((s) => <option key={s}>{s}</option>)}</select></label></div>
      {loading ? <p role="status">Загружаем курсы…</p> : error ? <div role="alert"><p>Не удалось загрузить курсы.</p><button onClick={load}>Повторить загрузку</button></div> : !filtered.length ? <p>Подходящих курсов нет. Попробуйте другую тему или предмет.</p> :
        <div className="discover-courses">{filtered.slice(0, 6).map((c, i) => <article className="discover-course" key={c.id}>
          <div className={`discover-cover cover-${i % 3}`} aria-hidden="true"><span>{String(i + 1).padStart(2, "0")}</span><BossFigure creatureId={i % 2 ? "inkspinner" : "dustmoth"} size={130} /></div>
          <div className="discover-course-copy"><p className="discover-kicker">{c.curriculumTags?.subject ?? "Обзор"} · уроков: {c.lessons?.length ?? 0}</p><h3>{c.title}</h3>
            {c.description && <p>{c.description.slice(0, 170)}</p>}<a href={signedIn ? `#/course/${c.id}` : "#/login"}>{signedIn ? "Открыть курс" : "Войти и записаться"}</a></div>
        </article>)}</div>}
    </section>

    <section id="discover-review" tabIndex={-1} className="discover-review discover-section">
      <div><h2>Проверьте черновик</h2>
        <p className="muted">Вставьте свой текст и критерии учителя. Проверка выполняется только в этом браузере и не заменяет оценку учителя.</p></div>
      <form onSubmit={(e) => { e.preventDefault(); setReport(reviewDraft(work, criteria)); }}>
        <label>Ваша работа<textarea required maxLength={20000} rows={7} value={work} onChange={(e) => { setWork(e.target.value); setReport(null); }} placeholder="Вставьте текст черновика" /></label>
        <label>Или выберите текстовый файл<input type="file" accept=".txt,text/plain" onChange={async (e) => {
          const file = e.target.files?.[0]; setFileError(""); if (!file) return;
          if (!/\.txt$/i.test(file.name) || file.size > 80000) { setFileError("Выберите файл .txt размером до 80 КБ."); return; }
          try { const text = await file.text(); if (text.length > 20000) { setFileError("Текст должен содержать не более 20 000 символов."); return; } setWork(text); setReport(null); }
          catch { setFileError("Не удалось прочитать файл. Вместо этого вставьте текст."); }
        }} /></label>
        {fileError && <p role="alert" className="err">{fileError}</p>}
        <label>Критерии учителя, по одному в строке<textarea rows={3} maxLength={4000} value={criteria} onChange={(e) => { setCriteria(e.target.value); setReport(null); }} placeholder="Объясните ход рассуждений&#10;Приведите пример" /></label>
        <button disabled={!work.trim()}>Проверить черновик</button>
        {report && <div className="discover-feedback" role="status"><h3>Список проверки</h3><p>Слов: {report.words} · абзацев: {report.paragraphs}</p>
          <p>{report.paragraphs < 2 ? "Попробуйте разделить основные мысли на абзацы." : "Проверьте, раскрывает ли каждый абзац одну главную мысль."}</p>
          {(report.checklist.length ? report.checklist : ["Сформулируйте главную мысль.", "Подкрепите её примером.", "Проверьте источники и расчёты."]).map((item, i) => <label className="discover-check" key={`${work}-${i}`}><input type="checkbox" />{item}</label>)}
          <p>Отмечайте пункты, которые проверили самостоятельно.</p></div>}
      </form>
    </section>

    <section className="discover-section"><h2>Достижения</h2>
      <div className="discover-honours"><div><h3>Участники недели</h3><div className="row" aria-label="Категория достижения">{[["Projects", "Проекты"], ["Progress", "Прогресс"], ["Teamwork", "Командная работа"]].map(([name, label]) => <button key={name} className="ghost" aria-pressed={tab === name} onClick={() => setTab(name)}>{label}</button>)}</div>
        <table><caption>Достижения: {({Projects:"проекты",Progress:"прогресс",Teamwork:"командная работа"} as Record<string,string>)[tab] ?? tab}</caption><thead><tr><th>Участник</th><th>Достижение</th><th>Работа</th></tr></thead><tbody><tr><td colSpan={3}>Пока нет опубликованных номинаций. С согласия автора здесь появятся выбранные работы.</td></tr></tbody></table></div>
        <div><h3>Школы месяца</h3><table><caption>Достижения сообщества</caption><thead><tr><th>Школа</th><th>Номинация</th><th>Результат</th></tr></thead><tbody><tr><td colSpan={3}>Первые итоги для школ ещё не объявлены.</td></tr></tbody></table>
          <Hint text="Номинации отмечают достижения, а не ранжируют детей. В этой версии профили участников и личные оценки не публикуются." /></div></div>
    </section>

    <section className="discover-show discover-section"><div><h2>Практика</h2>
      <button onClick={() => { setQuizOpen(!quizOpen); setAnswers([]); setSelection(null); setHint(false); }}>{quizOpen ? "Закрыть" : "Попробовать 3 вопроса"}</button>
      <p className="muted" style={{ margin: ".4rem 0 0" }}>Это тренировочный режим: результаты не влияют на отбор и не дают призов.</p></div>
      <ol className="discover-rounds"><li><span>01</span><div><b>Начните с простого</b><p>Опирайтесь на то, что уже знаете.</p></div></li><li><span>02</span><div><b>Обсудите с командой</b><p>Другой взгляд может помочь.</p></div></li><li><span>03</span><div><b>Объясните ответ</b><p>Рассуждение — часть решения.</p></div></li></ol>
      {quizOpen && <div className="discover-practice">{question ? <><p>Вопрос {answers.length + 1} из {PRACTICE.length}</p><h3>{question.prompt}</h3>
        <div className="row">{question.options.map((option, i) => <button className="ghost" disabled={selection !== null} key={option} onClick={() => setSelection(i)}>{option}</button>)}</div>
        {selection === null ? <><button className="ghost" onClick={() => setHint(!hint)}>{hint ? "Скрыть подсказку" : "Подсказка"}</button>{hint && <p>Прочитайте вопрос вслух и объясните, что означает каждое число или слово.</p>}</> : <div role="status"><p><b>{selection === question.answer ? "Верно." : "Попробуйте ещё."}</b> {question.why}</p><button onClick={() => { setAnswers([...answers, selection]); setSelection(null); setHint(false); }}>Дальше</button></div>}</> : <div role="status"><h3>Тренировка завершена</h3><p>Правильных ответов: {score} из {PRACTICE.length}. Посмотрите разбор и попробуйте ещё раз.</p><button onClick={() => { setAnswers([]); setSelection(null); }}>Повторить</button></div>}</div>}
    </section>

    <section className="discover-section" aria-labelledby="discover-partners-h">
      <div className="discover-section-head"><h2 id="discover-partners-h">Партнёры и призы</h2><span className="badge">демо</span></div>
      <PartnerCarousel />
      <p className="muted">Демонстрационные карточки. В реальных предложениях указываются организатор, условия участия, сроки, правила отбора и способ получения. Школы и наставники появятся после подтверждения.</p>
    </section>
    <footer className="discover-footer"><b>МОЛВА</b><span>Учись. Создавай. Помогай.</span><a href={signedIn ? "#/dashboard" : "#/login"}>{signedIn ? "Моё обучение" : "Войти"}</a></footer>
  </div>;
}
