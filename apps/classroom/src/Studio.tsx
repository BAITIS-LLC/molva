/**
 * Studio (#/studio): make → critique → revise, in the creative discipline of the course.
 *
 * What the screen must keep true (the server enforces all of it; the UI must not hint otherwise):
 *  - class only; no likes, no counts of approval, no ranking of works or people;
 *  - XP for sharing, critiquing and revising — never for the level a work received;
 *  - the author leads: they choose the lens they want eyes on and rate their own work first;
 *  - where classmates may not write to each other, a critique is made of lenses only.
 */
import { useCallback, useEffect, useMemo, useState, type ReactNode } from "react";
import {
  critiqueStudioWork, getStudio, getStudioWork, markCritiqueHelpful, moderateStudioWork, shareStudioWork,
  type CritiqueLens, type StudioBrief, type StudioError, type StudioHome, type StudioWork, type StudioWorkDetail,
} from "./api";
import { GameButton } from "./game";
import { Icon } from "./icons";
import "./studio.css";

type Tab = "make" | "crit" | "wall" | "mine";
type Compose = { kind: "brief"; brief: StudioBrief } | { kind: "free" } | { kind: "revise"; work: StudioWork };

const ERRORS: Record<string, string> = {
  TITLE_REQUIRED: "Укажите название работы.",
  WORK_REQUIRED: "Добавьте ссылку на работу или вставьте её текст.",
  BAD_LINK: "Ссылка должна начинаться с https://",
  PROCESS_NOTE_REQUIRED: "Добавьте заметку о процессе: что вы пробовали и что сделаете дальше.",
  CHANGE_NOTE_REQUIRED: "Опишите, что вы изменили после разбора.",
  ALREADY_SHARED: "Вы уже отправили работу по этому заданию. Вместо неё можно опубликовать новую версию.",
  BRIEF_CLOSED: "Срок задания закончился. Обновите страницу, чтобы увидеть актуальные задания.",
  NEEDS_CRITIQUE_FIRST: "Новая версия должна учитывать разбор. Дождитесь первого отзыва.",
  SKETCHBOOK_FULL_TODAY: "На сегодня лимит работ исчерпан. Возвращайтесь завтра.",
  TEXT_NOT_ALLOWED: "Текстовые комментарии между одноклассниками отключены. Используйте критерии разбора.",
  TEXT_FLAGGED: "Перепишите текст: доброжелательно опишите работу, не добавляя ссылок и личных данных.",
  STRONGEST_IS_FOCUS: "Выберите один критерий, который удался лучше всего, и другой — для дальнейшей работы.",
  STRONGEST_AND_FOCUS_REQUIRED: "Укажите, что удалось лучше всего и над чем стоит поработать.",
  LENS_REQUIRED: "Выберите уровень для каждого критерия.",
  SELF_LENS_REQUIRED: "Оцените работу по каждому критерию или очистите свою оценку.",
  ALREADY_CRITIQUED: "Вы уже разобрали эту версию.",
  NOT_ENROLLED: "Мастерская доступна участникам курса.",
};
const say = (e: unknown) => { const x = e as StudioError; return ERRORS[x?.code] ?? x?.hint ?? "Что-то пошло не так. Попробуйте ещё раз."; };
const ago = (t: number) => {
  const d = Math.floor((Date.now() - t) / 86_400_000);
  return d <= 0 ? "сегодня" : d === 1 ? "вчера" : `${d} дн. назад`;
};
const lensLabel = (lenses: CritiqueLens[], id: string | null) => lenses.find((l) => l.id === id)?.label ?? "";

export function Studio() {
  const [home, setHome] = useState<StudioHome | null>(null);
  const [failed, setFailed] = useState("");
  const [tab, setTab] = useState<Tab>("make");
  const [openId, setOpenId] = useState<string | null>(null);
  const [compose, setCompose] = useState<Compose | null>(null);
  const [notice, setNotice] = useState("");

  // #/studio?course=<id>&work=<id> — the teacher's overview links here to open one work of one course
  const [linked] = useState(() => { const q = new URLSearchParams(window.location.hash.split("?")[1] ?? ""); return { course: q.get("course") ?? undefined, work: q.get("work") }; });
  const load = useCallback(() => getStudio(linked.course).then((h) => { setHome(h); setFailed(""); }).catch((e) => setFailed(say(e))), [linked.course]);
  useEffect(() => { void load(); }, [load]);
  useEffect(() => { if (linked.work) setOpenId(linked.work); }, [linked.work]);

  if (failed) return <p className="err" role="alert">{failed}</p>;
  if (!home) return <p className="muted" role="status">Загружаем мастерскую…</p>;
  if (!home.discipline) return <section className="studio-empty card">
    <h1>Мастерская</h1>
    <p>Мастерская открыта для курсов по творческим направлениям: геймдизайну, игровым движкам, 3D-графике, анимации, визуальному дизайну, звуку или повествованию.</p>
    {home.role === "teacher"
      ? <p className="muted">Чтобы открыть мастерскую для курса, выберите его направление в разделе <a href="#/teacher?tab=studio">Преподаватель → Мастерская</a>.</p>
      : <p className="muted"><a href="#/catalog">Найдите творческий курс в каталоге</a>.</p>}
  </section>;

  const d = home.discipline, lenses = d.lenses;
  const done = (xp: number, text: string) => { setNotice(xp > 0 ? `${text} +${xp} ед. опыта` : text); void load(); };
  const tabs: { id: Tab; label: string; n?: number }[] = [
    { id: "make", label: "Создать работу" },
    { id: "crit", label: "Оставить разбор", n: home.critQueue.length },
    { id: "wall", label: "Работы класса", n: home.showcase.length },
    { id: "mine", label: home.role === "teacher" ? "На проверке" : "Мои работы", n: home.role === "teacher" ? home.held.length : home.myWorks.length },
  ];

  return <div className="studio" data-testid="studio">
    <header className="studio-head">
      <div>
        <p className="studio-eyebrow">Мастерская · {home.courseTitle}</p>
        <h1>{d.title}</h1>
        <p className="studio-tagline">{d.tagline}</p>
      </div>
      <dl className="studio-stats" aria-label="Ваша практика в мастерской">
        <div><dt>Работы</dt><dd>{home.stats.works}</dd></div>
        <div><dt>Вторые версии</dt><dd>{home.stats.revisions}</dd></div>
        <div><dt>Разборы</dt><dd>{home.stats.critiquesGiven}</dd></div>
        <div><dt>Отметили как полезное</dt><dd>{home.stats.helpfulMarks}</dd></div>
      </dl>
    </header>

    <ul className="studio-miles" aria-label="Достижения">
      {home.milestones.map((m) => <li key={m.id} className={m.done ? "done" : ""} title={m.how}>
        <Icon name={m.done ? "tick" : "star"} size={16} />
        <span><b>{m.title}</b><small>{m.done ? "Выполнено" : `${m.have}/${m.need} · ${m.how}`}</small></span>
      </li>)}
    </ul>

    {notice && <p className="studio-notice" role="status"><Icon name="sparkle" size={18} />{notice}
      <button type="button" className="link" onClick={() => setNotice("")}>Закрыть</button></p>}

    <div className="studio-tabs" role="tablist" aria-label="Мастерская">
      {tabs.map((x) => <button key={x.id} type="button" role="tab" aria-selected={tab === x.id} className={`chip ${tab === x.id ? "sel" : ""}`}
        data-testid={`studio-tab-${x.id}`} onClick={() => setTab(x.id)}>{x.label}{x.n ? <span className="studio-count">{x.n}</span> : null}</button>)}
    </div>

    {tab === "make" && <section className="studio-grid" aria-label="Задания">
      {home.briefs.map((b) => <BriefCard key={b.id} brief={b} xp={home.xp.work_shared} onShare={() => setCompose({ kind: "brief", brief: b })} onOpen={setOpenId} />)}
      <article className="studio-brief studio-free">
        <p className="studio-eyebrow">Личный блокнот · без опыта, так задумано</p>
        <h2>Создайте что-нибудь для себя</h2>
        <p>Без задания и награды. Чтобы расти, важно создавать и то, что интересно лично вам.</p>
        <GameButton variant="quiet" icon="sparkle" disabled={home.role === "teacher" || home.sketchbookLeftToday === 0}
          reason={home.role === "teacher" ? "Доступно участникам" : "Лимит на сегодня исчерпан"} onClick={() => setCompose({ kind: "free" })}>Добавить страницу</GameButton>
      </article>
    </section>}

    {tab === "crit" && <section aria-label="Работы, которые ждут разбора">
      <p className="studio-lead">В разборе укажите, что удалось и над чем стоит поработать. {home.critiqueXpLeftToday > 0
        ? <>За следующие {home.critiqueXpLeftToday} разбора сегодня начисляется по {home.xp.critique_given} ед. опыта.</>
        : <>Вы уже получили весь опыт за разборы сегодня, но можете продолжать помогать одноклассникам.</>} Когда вы разбираете чужие работы, ваша работа поднимается выше в очереди.</p>
      {home.critQueue.length === 0 ? <p className="muted studio-none">Пока работ нет. Они появятся здесь, когда одноклассники поделятся ими.</p>
        : <div className="studio-grid">{home.critQueue.map((w) => <WorkCard key={w.id} work={w} lenses={lenses} cta="Разобрать" onOpen={setOpenId} />)}</div>}
    </section>}

    {tab === "wall" && <section aria-label="Работы класса">
      <p className="studio-lead">Здесь показаны последние версии работ вашего класса. Их видят только одноклассники и преподаватель.</p>
      {home.showcase.length === 0 ? <p className="muted studio-none">Стена пока пуста. Поделитесь работой первым.</p>
        : <div className="studio-grid">{home.showcase.map((w) => <WorkCard key={w.id} work={w} lenses={lenses} cta="Открыть" onOpen={setOpenId} />)}</div>}
    </section>}

    {tab === "mine" && <section aria-label="Мои работы">
      {home.role === "teacher" && <>
        <h2>На проверке</h2>
        <p className="studio-lead">Фильтр отправил эти работы на проверку. До одобрения их видят только авторы.</p>
        {home.held.length === 0 ? <p className="muted studio-none">Работ на проверке нет.</p>
          : <div className="studio-grid">{home.held.map((w) => <WorkCard key={w.id} work={w} lenses={lenses} cta="Проверить" onOpen={setOpenId} />)}</div>}
      </>}
      {home.role !== "teacher" && (home.myWorks.length === 0 ? <p className="muted studio-none">Здесь будут собраны ваши работы и их версии — история того, как каждая из них становилась лучше.</p>
        : <div className="studio-grid">{home.myWorks.map((w) => <WorkCard key={w.id} work={w} lenses={lenses} cta={w.canRevise ? "Прочитать разбор" : "Открыть"} onOpen={setOpenId} />)}</div>)}
    </section>}

    {compose && <ComposeForm compose={compose} home={home} onClose={() => setCompose(null)}
      onDone={(xp, held) => { setCompose(null); setTab("mine"); done(xp, held ? "Работа отправлена на проверку. Преподаватель одобрит её перед публикацией для класса." : "Работа опубликована для класса."); }} />}
    {openId && <WorkPanel id={openId} home={home} onClose={() => setOpenId(null)} onChanged={done}
      onRevise={(w) => { setOpenId(null); setCompose({ kind: "revise", work: w }); }} onOpen={setOpenId} />}
  </div>;
}

function BriefCard({ brief, xp, onShare, onOpen }: { brief: StudioBrief; xp: number; onShare: () => void; onOpen: (id: string) => void }) {
  return <article className={`studio-brief kind-${brief.kind}`} data-testid={`studio-brief-${brief.kind}`}>
    <p className="studio-eyebrow">{brief.kind === "class"
      ? `От преподавателя · открыто до ${new Date(brief.closesAt ?? 0).toLocaleDateString("ru-RU", { day: "numeric", month: "short" })}`
      : `${brief.kind === "warmup" ? "Разминка на сегодня" : "Практика недели"} · примерно ${brief.minutes >= 60 ? `${Math.round(brief.minutes / 60)} ч` : `${brief.minutes} мин`}`}</p>
    <h2>{brief.title}</h2>
    <p className="studio-prompt">{brief.prompt}</p>
    {brief.constraint && brief.kind === "class" && <p className="muted"><b>Ограничение</b> {brief.constraint}</p>}
    {brief.twist && <p className="studio-twist"><b>Неожиданное условие</b> {brief.twist.replace(/[.!?]$/, "")}.</p>}
    <p className="muted"><b>Что сдать</b> {brief.deliverable}</p>
    {brief.mine
      ? <button type="button" className="studio-mine-link" onClick={() => onOpen(brief.mine!.id)}>
         <Icon name="tick" size={18} /><span><b>{brief.mine.title}</b><small>версия {brief.mine.version} · разборов: {brief.mine.critiqueCount}</small></span><Icon name="arrow" size={18} />
      </button>
       : <GameButton variant="primary" icon="arrow" onClick={onShare}>Опубликовать работу · +{xp} ед. опыта</GameButton>}
  </article>;
}

function WorkCard({ work, lenses, cta, onOpen }: { work: StudioWork; lenses: CritiqueLens[]; cta: string; onOpen: (id: string) => void }) {
  return <article className={`studio-work${work.spotlight ? " spot" : ""}`}>
    <div className="studio-work-top">
      <span className="badge">{work.brief.kind === "free" ? "Личный блокнот" : work.brief.kind === "jam" ? "Практика недели" : work.brief.kind === "class" ? "Задание преподавателя" : "Разминка"}</span>
      {work.version > 1 && <span className="badge green">версия {work.version}</span>}
      {work.spotlight && <span className="badge amber"><Icon name="star" size={14} />Работа отмечена преподавателем</span>}
      {work.held && <span className="badge red">Ждёт проверки преподавателя</span>}
      {work.hidden && <span className="badge">Снята с публикации</span>}
    </div>
    <h3>{work.title}</h3>
    <p className="muted">{work.mine ? "Вы" : work.author.name} · {ago(work.createdAt)}</p>
    {work.text && <p className="studio-excerpt">{work.text}</p>}
    {work.askLens && <p className="studio-ask"><Icon name="eye" size={16} />{work.mine ? "Вы просите обратить внимание на" : "Автор просит обратить внимание на"} <b>{lensLabel(lenses, work.askLens)}</b></p>}
    <button type="button" className="ghost" onClick={() => onOpen(work.id)}>{work.mine && work.canRevise ? "Прочитать разбор" : cta}</button>
  </article>;
}

/** One row per lens, four levels. Works as a radio group with the keyboard. */
function LensPicker({ lenses, levels, value, onChange, name }: {
  lenses: CritiqueLens[]; levels: { level: number; label: string }[]; value: Record<string, number>; onChange: (v: Record<string, number>) => void; name: string;
}) {
  return <div className="studio-lenses">
    {lenses.map((l) => <fieldset key={l.id} className="studio-lens">
      <legend><b>{l.label}</b><span>{l.ask}</span></legend>
      <div className="studio-levels">
        {levels.map((lv) => <label key={lv.level} className={value[l.id] === lv.level ? "on" : ""}>
          <input type="radio" name={`${name}-${l.id}`} checked={value[l.id] === lv.level} onChange={() => onChange({ ...value, [l.id]: lv.level })} />
          {lv.label}
        </label>)}
      </div>
    </fieldset>)}
  </div>;
}

function Modal({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);
  return <div className="studio-veil" onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}>
    <div className="studio-panel" role="dialog" aria-modal="true" aria-label={title}>
      <div className="studio-panel-head"><h2>{title}</h2><button type="button" className="ghost" onClick={onClose} aria-label="Закрыть"><Icon name="cross" size={18} /></button></div>
      {children}
    </div>
  </div>;
}

function ComposeForm({ compose, home, onClose, onDone }: { compose: Compose; home: StudioHome; onClose: () => void; onDone: (xp: number, held: boolean) => void }) {
  const lenses = home.discipline!.lenses;
  const prev = compose.kind === "revise" ? compose.work : null;
  const [title, setTitle] = useState(prev?.title ?? "");
  const [link, setLink] = useState(prev?.link ?? "");
  const [text, setText] = useState(prev?.text ?? "");
  const [processNote, setProcessNote] = useState("");
  const [changeNote, setChangeNote] = useState("");
  const [askLens, setAskLens] = useState<string>(prev?.askLens ?? "");
  const [askText, setAskText] = useState("");
  const [self, setSelf] = useState<Record<string, number>>({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const brief = compose.kind === "brief" ? compose.brief : null;
  const selfDone = lenses.every((l) => self[l.id]);

  const submit = async () => {
    setBusy(true); setError("");
    try {
      const out = await shareStudioWork({
        ...(prev ? { reviseOf: prev.id, changeNote } : { courseId: home.courseId, briefId: brief ? brief.id : "free" }),
        title, link: link.trim() || undefined, text, processNote,
        ...(askLens ? { askLens } : {}), ...(askText.trim() ? { askText } : {}), ...(selfDone ? { self } : {}),
      });
      onDone(out.xp, out.held);
    } catch (e) { setError(say(e)); } finally { setBusy(false); }
  };

  return <Modal title={prev ? `Новая версия работы «${prev.title}»` : brief ? brief.title : "Страница личного блокнота"} onClose={onClose}>
    {brief && <p className="studio-prompt">{brief.prompt}{brief.twist ? ` Неожиданное условие: ${brief.twist}.` : ""}</p>}
    {prev && <label>Что вы изменили после разбора?
      <textarea rows={2} maxLength={600} value={changeNote} onChange={(e) => setChangeNote(e.target.value)} data-testid="studio-change-note" /></label>}
    <label>Название<input value={title} maxLength={80} onChange={(e) => setTitle(e.target.value)} data-testid="studio-title" /></label>
    <label>Ссылка на работу <span className="muted">(видео, изображение, сборка или файл — только https)</span>
      <input value={link} inputMode="url" placeholder="https://" onChange={(e) => setLink(e.target.value)} /></label>
    <label>Или опишите работу текстом <span className="muted">(сцену, правила или идею)</span>
      <textarea rows={5} maxLength={6000} value={text} onChange={(e) => setText(e.target.value)} data-testid="studio-text" /></label>
    <label>Заметка о процессе <span className="muted">— что вы пробовали, что не получилось и что сделаете дальше</span>
      <textarea rows={2} maxLength={600} value={processNote} onChange={(e) => setProcessNote(e.target.value)} data-testid="studio-note" /></label>

    <fieldset className="studio-askset">
      <legend><b>На что обратить особое внимание?</b><span>С этого начнут разбор вашей работы.</span></legend>
      <div className="chips">{lenses.map((l) => <button key={l.id} type="button" className={`chip ${askLens === l.id ? "sel" : ""}`} aria-pressed={askLens === l.id}
        onClick={() => setAskLens(askLens === l.id ? "" : l.id)}>{l.label}</button>)}</div>
      {home.peerText && <input value={askText} maxLength={200} placeholder="Ваш вопрос для разбирающих работу (необязательно)" onChange={(e) => setAskText(e.target.value)} />}
    </fieldset>

    <details className="studio-self">
      <summary><b>Сначала оцените работу сами</b> <span className="muted">— эту оценку видите только вы и преподаватель. Позже сравните её с оценками одноклассников.</span></summary>
      <LensPicker lenses={lenses} levels={home.levels} value={self} onChange={setSelf} name="self" />
      {Object.keys(self).length > 0 && <button type="button" className="link" onClick={() => setSelf({})}>Сбросить мою оценку</button>}
    </details>

    {error && <p className="err" role="alert">{error}</p>}
    <div className="studio-actions">
      <GameButton variant="primary" icon="arrow" disabled={busy} onClick={() => void submit()}>{prev ? "Опубликовать новую версию" : "Поделиться с классом"}</GameButton>
      <button type="button" className="ghost" onClick={onClose}>Отмена</button>
    </div>
  </Modal>;
}

function WorkPanel({ id, home, onClose, onChanged, onRevise, onOpen }: {
  id: string; home: StudioHome; onClose: () => void; onChanged: (xp: number, text: string) => void; onRevise: (w: StudioWork) => void; onOpen: (id: string) => void;
}) {
  const [detail, setDetail] = useState<StudioWorkDetail | null>(null);
  const [error, setError] = useState("");
  const reload = useCallback(() => getStudioWork(id).then(setDetail).catch((e) => setError(say(e))), [id]);
  useEffect(() => { setDetail(null); setError(""); void reload(); }, [reload]);

  const w = detail?.work;
  const teacher = home.role === "teacher";
  const act = async (fn: () => Promise<unknown>, text: string) => {
    try { await fn(); await reload(); onChanged(0, text); } catch (e) { setError(say(e)); }
  };

  return <Modal title={w ? w.title : "Работа"} onClose={onClose}>
    {error && <p className="err" role="alert">{error}</p>}
    {!detail || !w ? (!error && <p className="muted" role="status">Загрузка…</p>) : <>
      <p className="muted">{w.mine ? "Вы" : w.author.name} · {ago(w.createdAt)} · {w.brief.kind === "free" ? "Личный блокнот" : w.brief.title}</p>
      {detail.versions.length > 1 && <div className="chips studio-versions" aria-label="Версии работы">
        {detail.versions.map((v) => <button key={v.id} type="button" className={`chip ${v.id === w.id ? "sel" : ""}`} onClick={() => onOpen(v.id)}>Версия {v.version}</button>)}
      </div>}
      {w.brief.kind !== "free" && <p className="studio-prompt">{w.brief.prompt}{w.brief.twist ? ` Неожиданное условие: ${w.brief.twist}.` : ""}</p>}
      {w.changeNote && <p className="studio-change"><b>Что изменилось в этой версии</b> {w.changeNote}</p>}
      {w.link && <p><a className="studio-link" href={w.link} target="_blank" rel="noopener noreferrer nofollow"><Icon name="arrow" size={16} />Открыть работу</a></p>}
      {w.text && <div className="studio-text">{w.text}</div>}
      <p className="studio-note"><b>Заметка о процессе</b> {w.processNote}</p>
      {(w.askLens || w.askText) && <p className="studio-ask"><Icon name="eye" size={16} />{w.mine ? "Вы просите обратить внимание на" : "Автор просит обратить внимание на"} <b>{lensLabel(detail.lenses, w.askLens)}</b>{w.askText ? ` — «${w.askText}»` : ""}</p>}

      {detail.summary && <Summary detail={detail} />}

      {!w.mine && !w.critiquedByMe && !w.held && !w.hidden && <CritiqueForm work={w} detail={detail} xpLeft={home.critiqueXpLeftToday} xp={home.xp.critique_given}
        onDone={(xp) => { void reload(); onChanged(xp, "Разбор опубликован."); }} />}

      {detail.critiques.length > 0 && <section className="studio-crits" aria-label="Разборы">
        <h3>{w.mine || teacher ? "Разборы" : "Ваш разбор"}</h3>
        {detail.critiques.map((c) => <article key={c.id} className="studio-crit">
          <p className="muted">{c.mine ? "Вы" : c.reviewer.name}{c.kind === "teacher" ? " · преподаватель" : ""} · {ago(c.createdAt)}</p>
          <p><b>Лучше всего получилось</b> {lensLabel(detail.lenses, c.strongest)} · <b>Дальше поработать над</b> {lensLabel(detail.lenses, c.focus)}</p>
          <ul className="studio-crit-lenses">{detail.lenses.map((l) => <li key={l.id}><span>{l.label}</span><b>{detail.levels.find((x) => x.level === c.lenses[l.id])?.label}</b></li>)}</ul>
          {c.like && <p><b>Мне понравилось</b> {c.like}</p>}
          {c.wish && <p><b>Хотелось бы</b> {c.wish}</p>}
          {c.whatIf && <p><b>А что, если…</b> {c.whatIf}</p>}
          {c.helpful ? <span className="badge green"><Icon name="tick" size={14} />Отмечено как полезное</span>
            : c.canMarkHelpful && <button type="button" className="ghost" onClick={() => void act(() => markCritiqueHelpful(c.id), "Спасибо отправлено автору разбора.")}>Это помогло</button>}
        </article>)}
      </section>}
      {w.mine && detail.critiques.length === 0 && !w.held && <p className="muted">Разборов пока нет. Пока ждёте, разберите работу одноклассника — ваша поднимется выше в его очереди.</p>}

      <div className="studio-actions">
        {w.canRevise && <GameButton variant="reward" icon="arrow" onClick={() => onRevise(w)}>Опубликовать новую версию{w.brief.kind !== "free" && w.version <= 2 ? ` · +${home.xp.work_revised} ед. опыта` : ""}</GameButton>}
        {w.mine && !w.hidden && <button type="button" className="ghost" onClick={() => void act(() => moderateStudioWork(w.id, "hide"), "Работа снята со стены.")}>Снять со стены</button>}
        {teacher && w.held && <GameButton variant="primary" icon="tick" onClick={() => void act(() => moderateStudioWork(w.id, "approve"), "Работа одобрена.")}>Одобрить для класса</GameButton>}
        {teacher && !w.held && !w.hidden && <button type="button" className="ghost" onClick={() => void act(() => moderateStudioWork(w.id, "spotlight", { on: !w.spotlight }), w.spotlight ? "Отметка снята." : "Работа отмечена.")}>{w.spotlight ? "Снять отметку" : "Отметить работу"}</button>}
        {teacher && <button type="button" className="ghost" onClick={() => void act(() => moderateStudioWork(w.id, "hide", { hidden: !w.hidden }), w.hidden ? "Работа снова доступна классу." : "Работа скрыта от класса.")}>{w.hidden ? "Вернуть" : "Скрыть от класса"}</button>}
      </div>
    </>}
  </Modal>;
}

/** For the author and the teacher: what the critics saw, next to what the author saw. */
function Summary({ detail }: { detail: StudioWorkDetail }) {
  const s = detail.summary!;
  const hasSelf = s.lenses.some((l) => l.self !== null);
  const gap = hasSelf ? [...s.lenses].filter((l) => l.self !== null).sort((a, b) => Math.abs(b.self! - b.avg) - Math.abs(a.self! - a.avg))[0] : null;
  return <section className="studio-summary" aria-label="Что отметили участники">
    <h3>{s.count === 1 ? "Что отметил участник" : `Что отметили участники (${s.count})`}</h3>
    <p><b>Лучше всего получилось</b> {lensLabel(detail.lenses, s.strongest)} · <b>Дальше поработать над</b> {lensLabel(detail.lenses, s.focus)}</p>
    <ul className="studio-bars">
      {s.lenses.map((l) => <li key={l.id}>
        <span>{l.label}</span>
        <span className="studio-bar" role="img" aria-label={`${l.label}: оценка участников ${l.avg} из 4${l.self !== null ? `, ваша оценка ${l.self} из 4` : ""}`}>
          <i style={{ width: `${(l.avg / 4) * 100}%` }} />
          {l.self !== null && <u style={{ left: `${(l.self / 4) * 100}%` }} />}
        </span>
        <b>{l.avg.toFixed(1)}</b>
      </li>)}
    </ul>
    {hasSelf && <p className="muted"><u className="studio-self-mark" /> ваша оценка. {gap && Math.abs(gap.self! - gap.avg) >= 1
      ? <>Наибольшее расхождение — по критерию «<b>{gap.label}</b>»: вы выбрали «{detail.levels.find((x) => x.level === gap.self)?.label.toLowerCase()}», участники оценили на {gap.avg.toFixed(1)} из 4. Начните с этого критерия.</>
      : <>Ваша оценка и оценки участников близки.</>}</p>}
  </section>;
}

function CritiqueForm({ work, detail, xpLeft, xp, onDone }: { work: StudioWork; detail: StudioWorkDetail; xpLeft: number; xp: number; onDone: (xp: number) => void }) {
  const [lenses, setLenses] = useState<Record<string, number>>({});
  const [strongest, setStrongest] = useState("");
  const [focus, setFocus] = useState("");
  const [like, setLike] = useState(""), [wish, setWish] = useState(""), [whatIf, setWhatIf] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  // the lens the author asked about comes first
  const ordered = useMemo(() => [...detail.lenses].sort((a, b) => Number(b.id === work.askLens) - Number(a.id === work.askLens)), [detail.lenses, work.askLens]);
  const ready = detail.lenses.every((l) => lenses[l.id]) && strongest && focus && strongest !== focus;
  const submit = async () => {
    setBusy(true); setError("");
    try { onDone((await critiqueStudioWork(work.id, { lenses, strongest, focus, like, wish, whatIf })).xp); }
    catch (e) { setError(say(e)); } finally { setBusy(false); }
  };
  const pick = (label: string, value: string, set: (v: string) => void, other: string) => <fieldset className="studio-pick">
    <legend><b>{label}</b></legend>
    <div className="chips">{detail.lenses.map((l) => <button key={l.id} type="button" disabled={l.id === other} className={`chip ${value === l.id ? "sel" : ""}`} aria-pressed={value === l.id} onClick={() => set(l.id)}>{l.label}</button>)}</div>
  </fieldset>;
  return <section className="studio-critform" aria-label="Ваш разбор" data-testid="studio-critform">
    <h3>Ваш разбор</h3>
    <p className="muted">Обсуждайте работу, а не её автора. {xpLeft > 0 ? `+${xp} ед. опыта.` : ""}</p>
    <LensPicker lenses={ordered} levels={detail.levels} value={lenses} onChange={setLenses} name="crit" />
    {pick("Что получилось лучше всего?", strongest, setStrongest, focus)}
    {pick("Над чем автору стоит поработать?", focus, setFocus, strongest)}
    {work.freeText ? <div className="studio-words">
      <label>Мне понравилось… <textarea rows={2} maxLength={400} value={like} onChange={(e) => setLike(e.target.value)} /></label>
      <label>Хотелось бы… <textarea rows={2} maxLength={400} value={wish} onChange={(e) => setWish(e.target.value)} /></label>
      <label>А что, если… <textarea rows={2} maxLength={400} value={whatIf} onChange={(e) => setWhatIf(e.target.value)} /></label>
    </div> : <p className="muted">В вашем классе разбор проводится по критериям. Текстовые комментарии между одноклассниками отключены.</p>}
    {error && <p className="err" role="alert">{error}</p>}
    <GameButton variant="primary" icon="tick" disabled={!ready || busy} reason="Выберите уровень для каждого критерия, а затем укажите, что удалось лучше всего и над чем стоит поработать." onClick={() => void submit()}>Отправить разбор</GameButton>
  </section>;
}
