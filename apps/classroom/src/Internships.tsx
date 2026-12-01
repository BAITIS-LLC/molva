/**
 * Company internships: the learner's path (stages, tasks, submissions, defense boss),
 * the catalogue, and the company/curator screens (builder, review queue).
 * Server rules and the plan: docs/ADR-INTERNSHIPS.md.
 */
import { useEffect, useState } from "react";
import { get, post, answerQuiz, finishQuiz, startQuiz, openInternshipFile, uploadInternshipFile, type QuizRun } from "./api";
import { BossFigure } from "./BossFigure";
import { GameButton } from "./game";
import { Icon } from "./icons";
import { Hint } from "./Hint";
import { CuratorReport, ReportCard } from "./InternshipReport";
import { AssistantCard, AssistantLog, DraftHelper, Nudges } from "./InternshipAssistant";

const WHY: Record<string, string> = {
  ADULTS_ONLY: "Стажировка доступна участникам от 18 лет.", WRONG_SCHOOL: "Эта стажировка доступна только участникам указанного учебного заведения.", TOO_YOUNG: "Вы пока не достигли возраста для этой стажировки.",
  STAGE_LOCKED: "Сначала завершите предыдущий этап.", WAITING_FOR_REVIEW: "Куратор проверяет вашу последнюю версию.", ALREADY_ACCEPTED: "Это задание уже принято.",
  BAD_KIND: "Для этого задания такой формат ответа не подходит.", EMPTY: "Сначала добавьте ответ.", TOO_LONG: "Ответ слишком длинный.", BAD_LINK: "Ссылка должна начинаться с http:// или https://.",
  TYPE_NOT_ALLOWED: "Этот тип файла не поддерживается. Используйте PDF, изображение, архив, документ Office или текстовый файл.", TYPE_MISMATCH: "Тип файла не совпадает с его расширением. Сохраните файл в правильном формате.", EMPTY_FILE: "Файл пуст.", TOO_LARGE: "Файл слишком большой (максимум 10 МБ). Объедините несколько файлов в архив или отправьте ссылку.", QUOTA_EXCEEDED: "Для этой стажировки закончился лимит места для файлов.", UPLOAD_IN_PROGRESS: "Другой файл ещё загружается. Дождитесь завершения.", BAD_NAME: "Укажите имя файла с расширением.", UPLOAD_FAILED: "Загрузка прервалась. Попробуйте ещё раз.", NETWORK: "Нет подключения. Попробуйте ещё раз.", STORAGE_UPLOAD_FAILED: "Не удалось сохранить файл. Попробуйте ещё раз.", AI_QUOTA: "Вы использовали все вопросы помощнику на сегодня. Напишите куратору в чате.",
  CHAT_NOT_AVAILABLE: "Чат для этой стажировки недоступен.", RATE_LIMITED: "Вы отправляете сообщения слишком часто. Попробуйте позже.", CLOSED: "Стажировка завершена, чат закрыт.",
  COMMENT_REQUIRED: "Напишите участнику, что нужно изменить.", ALREADY_REVIEWED: "Эта версия уже проверена.", NOT_LATEST: "Появилась более новая версия.", COOLDOWN: "Босс отдыхает. Проверьте свою работу и возвращайтесь через несколько минут.",
  STAGES_NOT_DONE: "Завершите все этапы, чтобы встретиться с боссом.", WAITING_FOR_ACCEPTANCE: "Вы победили босса. Куратор должен принять результат.", COMPLETED: "Завершено.",
  DEFENSE_QUESTIONS_REQUIRED: "Перед публикацией добавьте хотя бы один вопрос для защиты.", STAGES_1_TO_12: "Добавьте от 1 до 12 этапов.", TASKS_1_TO_20_PER_STAGE: "В каждом этапе должно быть от 1 до 20 заданий.",
  SCHOOL_CONSENT_REQUIRED: "Создать стажировку для учебного заведения может только его администратор или администратор платформы.", NOT_ACTIVE: "Участник уже завершил задания, его результат зафиксирован.",
  TITLE_AND_COMPANY_REQUIRED: "Укажите название стажировки и компанию.", BAD_DEFENSE_QUESTION: "Для каждого вопроса защиты укажите формулировку и не менее двух вариантов ответа; правильный вариант должен быть среди них.", FORBIDDEN: "У вас нет доступа.",
};
const why = (e: unknown) => WHY[(e as Error).message] ?? (e as Error).message;
const STATE_LABEL: Record<string, string> = { todo: "К выполнению", submitted: "На проверке", needs_changes: "Нужны правки", accepted: "Принято" };
const ENROLLMENT_LABEL: Record<string, string> = { in_progress: "В процессе", defense_passed: "Защита пройдена", completed: "Завершена" };
const INTERNSHIP_LABEL: Record<string, string> = { draft: "Черновик", open: "Открыта", closed: "Закрыта" };
const day = (t: number) => new Date(t).toLocaleDateString("ru-RU", { day: "numeric", month: "short" });

type Task = { id: string; title: string; description: string; scope: "common" | "private"; required: boolean; criteria: { id: string; text: string }[]; submit: ("link" | "text" | "file")[]; state: string; versions: number; review: { comment: string } | null };
type Stage = { id: string; title: string; prize: string | null; dueAt: number | null; overdue: boolean; open: boolean; done: boolean; tasks: Task[] };
type Summary = { id: string; companyName: string; title: string; brief: string; rewards: { cardTitle: string; prizes: string[] }; defense: { bossName: string; passPct: number; questions: number } };
type Sub = { id: string; taskId: string; version: number; kind: "link" | "text" | "file"; content: string; file?: { name: string; family: string; bytes: number } };
type View = { submissions: Sub[]; internship: Summary; enrollment: { id: string; status: string; ai?: { log: { at: number; q: string; a: string; source: "rules" | "model" }[] }; defense: { attempts: number; scorePct: number | null } }; progress: { stages: Stage[]; percent: number }; defense: { open: boolean; reason: string | null; retryInSec: number } };

/* ------------------------------------------------------------------ learner: catalogue ----- */
export function Internships({ isCompany }: { isCompany: boolean }) {
  const [data, setData] = useState<{ open: any[]; managed: any[] } | null>(null);
  const [mine, setMine] = useState<any[]>([]);
  const [err, setErr] = useState("");
  const load = () => { get<any>("/internships").then(setData).catch((e) => setErr(why(e))); get<any>("/me/internships").then((r) => setMine(r.enrollments)).catch(() => {}); };
  useEffect(load, []);
  const join = async (id: string) => { try { const r = await post<any>(`/internships/${id}/enroll`); location.hash = `#/internship/${r.enrollment.id}`; } catch (e) { setErr(why(e)); } };
  return <div className="intern-page">
    <h1>Стажировки <Hint text="Реальные задачи от компании. Пройдите этапы, отправьте работу, победите босса — и куратор примет результат." /></h1>
    {err && <p className="err" role="alert">{err}</p>}
    {mine.length > 0 && <section className="card"><h2>Мои стажировки</h2><div className="intern-list">{mine.map((m) => <a key={m.enrollmentId} className="intern-row" href={`#/internship/${m.enrollmentId}`}>
       <span><b>{m.title}</b><small>{m.companyName}</small></span><span className="intern-pct" aria-label={`Выполнено ${m.percent}%`}><i style={{ width: `${m.percent}%` }} /></span><span className={`intern-chip st-${m.status}`}>{m.status === "completed" ? "Завершена" : m.status === "defense_passed" ? "Ожидает принятия" : `${m.percent}%`}</span></a>)}</div></section>}
    <section className="card"><h2>Открытые стажировки</h2>
      {!data ? <p className="muted" role="status">Загрузка…</p> : data.open.length === 0 ? <p className="muted">Сейчас нет открытых стажировок.</p>
        : <div className="intern-cards">{data.open.map((i) => <article key={i.id} className="intern-card">
          <p className="intern-co">{i.companyName}</p><h3>{i.title}</h3><p className="muted">{i.brief}</p>
           <p className="intern-meta">Этапов: {i.stages.length} · босс «{i.defense.bossName}»{i.rewards.prizes.length ? ` · награды: ${i.rewards.prizes.join(", ")}` : ""}</p>
           {i.enrolled ? <GameButton variant="quiet" icon="arrow" onClick={() => { const m = mine.find((x) => x.internshipId === i.id); if (m) location.hash = `#/internship/${m.enrollmentId}`; }}>Продолжить</GameButton>
             : i.eligibility.ok ? <GameButton variant="primary" icon="swords" onClick={() => void join(i.id)}>Записаться</GameButton>
              : <p className="muted" role="status"><Icon name="lock" size={14} /> {WHY[i.eligibility.reason]}</p>}
        </article>)}</div>}
    </section>
    {isCompany && <Moderation />}
    {isCompany && <section className="card"><h2>Управление стажировками</h2>
      <div className="intern-list">{(data?.managed ?? []).map((i) => <a key={i.id} className="intern-row" href={`#/internship-manage/${i.id}`}><span><b>{i.title}</b><small>{i.companyName}</small></span><span className={`intern-chip st-${i.status}`}>{INTERNSHIP_LABEL[i.status] ?? i.status}</span></a>)}</div>
      <GameButton variant="primary" icon="star" onClick={() => { location.hash = "#/internship-new"; }}>Создать стажировку</GameButton></section>}
  </div>;
}

/* ------------------------------------------------------------------ learner: the path ----- */
export function InternshipPath({ id }: { id: string }) {
  const [v, setV] = useState<View | null>(null);
  const [err, setErr] = useState("");
  const load = () => get<View>(`/me/internships/${id}`).then(setV).catch((e) => setErr(why(e)));
  useEffect(() => { void load(); }, [id]);
  if (err && !v) return <div className="intern-page"><p className="err" role="alert">{err}</p><a href="#/internships">Назад</a></div>;
  if (!v) return <div className="intern-page"><p className="muted" role="status">Загрузка…</p></div>;
  const done = v.enrollment.status === "completed";
  return <div className="intern-page">
    <a className="intern-back" href="#/internships"><Icon name="back" size={16} /> Стажировки</a>
    <header className="intern-head"><p className="intern-co">{v.internship.companyName}</p><h1>{v.internship.title}</h1><p className="muted">{v.internship.brief}</p>
      <div className="intern-pct big" role="progressbar" aria-valuenow={v.progress.percent} aria-valuemin={0} aria-valuemax={100}><i style={{ width: `${v.progress.percent}%` }} /></div><small>Принято заданий: {v.progress.percent}%</small></header>
    {err && <p className="err" role="alert">{err}</p>}
    {!done && <Nudges enrollmentId={id} refreshKey={v.submissions.length + v.enrollment.status} />}
    <ol className="intern-stages">{v.progress.stages.map((s, n) => <li key={s.id} className={`intern-stage ${s.open ? "" : "locked"} ${s.done ? "done" : ""}`}>
      <div className="intern-stage-head"><span className="intern-num">{s.done ? <Icon name="tick" size={16} /> : s.open ? n + 1 : <Icon name="lock" size={14} />}</span>
        <div><h2>{s.title}</h2><p className="intern-meta">{s.dueAt ? <span className={s.overdue ? "overdue" : ""}>Срок: {day(s.dueAt)}{s.overdue ? " · просрочен" : ""}</span> : "Без срока"}{s.prize ? ` · Награда: ${s.prize}` : ""}</p></div></div>
      {!s.open && <p className="muted">Откроется после завершения предыдущего этапа.</p>}
      {s.tasks.map((t) => <TaskCard key={t.id} enrollmentId={id} t={t} last={v.submissions.filter((x) => x.taskId === t.id).sort((a, b) => b.version - a.version)[0]} onSent={load} />)}
    </li>)}</ol>
    <Defense v={v} enrollmentId={id} onChanged={load} />
    <details className="card intern-chat-card" data-testid="report-card"><summary><Icon name="book" size={18} /> Отчёт о практике</summary><ReportCard enrollmentId={id} onStatus={load} /></details>
    {!done && <AssistantCard enrollmentId={id} tasks={v.progress.stages.filter((x) => x.open).flatMap((x) => x.tasks.map((t) => ({ id: t.id, title: t.title })))} history={v.enrollment.ai?.log ?? []} />}
    <Fold className="card intern-chat-card" summary={<><Icon name="chat" size={18} /> Сообщения куратору</>}>{() => <Chat base={`/me/internships/${id}/messages`} other="куратор" />}</Fold>
    {done && <section className="card intern-done" role="status"><h2><Icon name="crown" /> Стажировка завершена</h2><p>Куратор принял результат. Подписанная карточка появилась в вашей коллекции.</p>{v.internship.rewards.prizes.length > 0 && <p><b>Награды:</b> {v.internship.rewards.prizes.join(", ")}</p>}</section>}
  </div>;
}

function TaskCard({ enrollmentId, t, last, onSent }: { enrollmentId: string; t: Task; last?: Sub; onSent: () => void }) {
  const [kind, setKind] = useState<"link" | "text" | "file">(t.submit[0] ?? "text");
  const [content, setContent] = useState(""); const [note, setNote] = useState(""); const [err, setErr] = useState(""); const [busy, setBusy] = useState(false);
  const [file, setFile] = useState<File | null>(null); const [pct, setPct] = useState(0);
  const canSend = t.state === "todo" || t.state === "needs_changes";
  const send = async () => {
    setBusy(true); setErr(""); setPct(0);
    try {
      if (kind === "file") { if (!file) return; await uploadInternshipFile(enrollmentId, t.id, file, note, setPct); setFile(null); }
      else { await post(`/me/internships/${enrollmentId}/tasks/${t.id}/submit`, { kind, content, note }); setContent(""); }
      setNote(""); onSent();
    } catch (e) { setErr(why(e)); } finally { setBusy(false); }
  };
  const ready = kind === "file" ? !!file : !!content.trim();
  return <article className={`intern-task st-${t.state}`}>
    <div className="intern-task-head"><h3>{t.title}</h3>
       {t.scope === "private" && <span className="intern-chip priv" title="Это задание видите только вы">Личное</span>}{!t.required && <span className="intern-chip">Необязательное</span>}
      <span className={`intern-chip st-${t.state}`}>{STATE_LABEL[t.state]}{t.versions > 1 ? ` · v${t.versions}` : ""}</span></div>
    {t.description && <p>{t.description}</p>}
    {t.criteria.length > 0 && <ul className="intern-crit">{t.criteria.map((c) => <li key={c.id}>{c.text}</li>)}</ul>}
    {last && <p className="intern-last"><b>Ваша версия {last.version}:</b> {last.kind === "link" ? <a href={last.content} target="_blank" rel="noopener noreferrer">{last.content}</a> : last.kind === "file" ? <FileLink s={last} /> : <span className="intern-content">{last.content}</span>}</p>}
    {t.review?.comment && <p className="intern-comment" role="note"><b>Комментарий куратора:</b> {t.review.comment}</p>}
    {canSend && <form className="intern-form" onSubmit={(e) => { e.preventDefault(); if (!busy && ready) void send(); }}>
      {t.submit.length > 1 && <div className="chips" role="radiogroup" aria-label="Формат ответа">{t.submit.map((k) => <button key={k} type="button" role="radio" aria-checked={kind === k} className={`chip ${kind === k ? "sel" : ""}`} onClick={() => setKind(k)}>{k === "link" ? "Ссылка" : k === "file" ? "Файл" : "Текст"}</button>)}</div>}
      {kind === "file" ? <div className="intern-file">
         <label className="intern-file-pick"><input type="file" accept=".pdf,.png,.jpg,.jpeg,.webp,.zip,.docx,.xlsx,.pptx,.odt,.ods,.txt,.md,.csv,.json" aria-label="Выберите файл" onChange={(e) => setFile(e.target.files?.[0] ?? null)} /></label>
         <small className="muted">PDF, изображение, архив, документ Word / Excel / PowerPoint или текстовый файл. До 10 МБ. Несколько файлов можно объединить в архив.</small>
        {file && <small>{file.name} · {size(file.size)}</small>}
        {busy && <div className="intern-pct" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100}><i style={{ width: `${pct}%` }} /></div>}
      </div> : kind === "link" ? <input value={content} onChange={(e) => setContent(e.target.value)} placeholder="https://…" aria-label="Ссылка на вашу работу" /> : <textarea rows={4} value={content} onChange={(e) => setContent(e.target.value)} placeholder="Опишите работу или вставьте её сюда" aria-label="Ваша работа" />}
      <input value={note} onChange={(e) => setNote(e.target.value)} placeholder="Комментарий куратору (необязательно)" aria-label="Комментарий" />
      <GameButton variant="primary" icon="arrow" disabled={busy || !ready}>{t.state === "needs_changes" ? "Отправить новую версию" : "Отправить"}</GameButton>
      {err && <p className="err" role="alert">{err}</p>}
    </form>}
  </article>;
}

  const size = (n: number) => (n < 1024 * 1024 ? `${Math.max(1, Math.round(n / 1024))} КБ` : `${(n / 1024 / 1024).toFixed(1)} МБ`);
/** A file result: shows the name, downloads through a short-lived signed link. */
function FileLink({ s }: { s: { id: string; content: string; file?: { bytes: number } } }) {
  const [err, setErr] = useState("");
  return <span className="intern-content"><button type="button" className="link" onClick={() => { setErr(""); openInternshipFile(s.id).catch((e) => setErr(why(e))); }}><Icon name="book" size={14} /> {s.content}</button>{s.file ? <small className="muted"> · {size(s.file.bytes)}</small> : null}{err && <small className="err" role="alert"> {err}</small>}</span>;
}

function Defense({ v, enrollmentId, onChanged }: { v: View; enrollmentId: string; onChanged: () => void }) {
  const [run, setRun] = useState<QuizRun | null>(null); const [step, setStep] = useState(0); const [note, setNote] = useState<string | null>(null);
  const [result, setResult] = useState<{ passed: boolean; scorePct: number; message: string } | null>(null); const [busy, setBusy] = useState(false); const [err, setErr] = useState("");
  const d = v.defense; const status = v.enrollment.status;
  const begin = async () => { setErr(""); setResult(null); try { setRun(await startQuiz("internship_defense", enrollmentId)); setStep(0); setNote(null); } catch (e) { setErr(why(e)); } };
  const pick = async (i: number) => {
    const q = run?.questions[step]; if (!run || !q || busy) return; setBusy(true);
    try {
      const o = await answerQuiz(run, q.id, i);
      // the defense is an exam: the server says nothing about right or wrong until the end
       setNote(`Сохранён ответ ${o.answered} из ${o.total}.`);
      if (o.answered < o.total) { setStep(step + 1); return; }
      const r = await finishQuiz<{ passed: boolean; scorePct: number; message: string }>(run);
      setRun(null); setResult(r); onChanged();
    } catch (e) { setErr(why(e)); } finally { setBusy(false); }
  };
  const phase = Math.min(3, 1 + Math.floor(v.progress.percent / 40));
  return <section className="card intern-boss" aria-label="Итоговая защита">
    <div className="intern-boss-art"><BossFigure creatureId="gate-guardian" label={v.internship.defense.bossName} phase={phase} defeated={status === "defense_passed" || status === "completed"} facing="left" size={200} /></div>
    <div><h2>{v.internship.defense.bossName}</h2>
      <p className="muted">Итоговая защита: {v.internship.defense.questions} {v.internship.defense.questions === 1 ? "вопрос" : "вопросов"} о вашей работе. Для прохождения нужно набрать {v.internship.defense.passPct}%. После боя куратор примет результат.</p>
      {!run && d.open && <GameButton variant="hero" icon="swords" disabled={busy} onClick={() => void begin()}>Встретиться с боссом</GameButton>}
      {!run && !d.open && d.reason && d.reason !== "COMPLETED" && <p className="muted" role="status"><Icon name="lock" size={14} /> {d.reason === "COOLDOWN" ? `${WHY.COOLDOWN} (${Math.ceil(d.retryInSec / 60)} мин.)` : WHY[d.reason] ?? d.reason}</p>}
      {run && run.questions[step] && <div className="intern-q"><p className="muted">Вопрос {step + 1} из {run.total}</p><p><b>{run.questions[step]!.prompt}</b></p>
        <div className="moment-opts">{run.questions[step]!.options.map((o, i) => <button key={i} type="button" className="opt" disabled={busy} onClick={() => void pick(i)}>{o}</button>)}</div>
        {note && <p role="status" className="muted">{note}</p>}</div>}
       {result && <p role="status" className={result.passed ? "reward" : "raid-sub"}><b>{result.passed ? `Пройдено (${result.scorePct}%).` : `Не пройдено (${result.scorePct}%).`}</b> {result.message}</p>}
       {run && <p className="muted"><small>Результат появится в конце. Если вы покинете бой после ответа, попытка будет засчитана.</small></p>}
      {err && <p className="err" role="alert">{err}</p>}
    </div></section>;
}

/* ------------------------------------------------------------------ curator: manage ----- */
export function InternshipManage({ id }: { id: string }) {
  const [it, setIt] = useState<any>(null); const [q, setQ] = useState<any>(null); const [err, setErr] = useState("");
  const load = () => { get<any>(`/internships/${id}`).then((r) => setIt(r.internship)).catch((e) => setErr(why(e))); get<any>(`/internships/${id}/review`).then(setQ).catch(() => {}); };
  useEffect(load, [id]);
  const act = async (fn: () => Promise<unknown>) => { setErr(""); try { await fn(); load(); } catch (e) { setErr(why(e)); } };
   if (!it) return <div className="intern-page">{err ? <p className="err" role="alert">{err}</p> : <p className="muted" role="status">Загрузка…</p>}</div>;
  const taskOf = (taskId: string) => it.stages.flatMap((s: any) => s.tasks).find((t: any) => t.id === taskId);
  return <div className="intern-page">
     <a className="intern-back" href="#/internships"><Icon name="back" size={16} /> Стажировки</a>
    <header className="intern-head"><p className="intern-co">{it.companyName}</p><h1>{it.title}</h1>
        <p><span className={`intern-chip st-${it.status}`}>{INTERNSHIP_LABEL[it.status] ?? it.status}</span> Этапов: {it.stages.length} · вопросов для защиты: {it.defense.questions.length}</p>
      <div className="intern-actions">
         {it.status === "draft" && <GameButton variant="primary" icon="tick" onClick={() => void act(() => post(`/internships/${id}/publish`))}>Опубликовать</GameButton>}
         {it.status === "open" && <GameButton variant="quiet" icon="lock" onClick={() => void act(() => post(`/internships/${id}/close`))}>Закрыть набор</GameButton>}
      </div></header>
    {err && <p className="err" role="alert">{err}</p>}
     <section className="card"><h2>Участники <Hint text="Проверяйте работы, добавляйте личные задания и принимайте результат после победы над боссом." /></h2>
       {!q ? <p className="muted">Загрузка…</p> : q.interns.length === 0 ? <p className="muted">Пока никто не записался.</p>
        : q.interns.map((i: any) => <div key={i.enrollmentId} className="intern-intern">
            <div className="intern-intern-head"><b>{i.name}</b><span className="intern-pct"><i style={{ width: `${i.percent}%` }} /></span><span className={`intern-chip st-${i.status}`}>{ENROLLMENT_LABEL[i.status] ?? i.status}</span>{i.overdue && <span className="intern-chip overdue">просрочено</span>}</div>
          <AssistantLog turns={i.assistantLog ?? []} />
          {i.pending.map((s: any) => <ReviewCard key={s.id} s={s} task={taskOf(s.taskId)} onDone={load} internshipId={id} />)}
           {i.status === "defense_passed" && <GameButton variant="reward" icon="crown" onClick={() => void act(() => post(`/internships/${id}/enrollments/${i.enrollmentId}/accept`))}>Принять результат</GameButton>}
           <details className="intern-chat-card"><summary><Icon name="book" size={16} /> Отчёт: {i.name}</summary><CuratorReport internshipId={id} enrollmentId={i.enrollmentId} onDone={load} /></details>
           <Fold className="intern-chat-card" summary={<><Icon name="chat" size={16} /> Сообщения с {i.name}</>}>{() => <Chat base={`/internships/${id}/enrollments/${i.enrollmentId}/messages`} other={i.name} />}</Fold>
          <PrivateTask internshipId={id} userId={i.userId} stages={it.stages} onDone={load} />
        </div>)}
    </section>
  </div>;
}

function ReviewCard({ s, task, internshipId, onDone }: { s: any; task: any; internshipId: string; onDone: () => void }) {
  const [comment, setComment] = useState(""); const [crit, setCrit] = useState<Record<string, boolean>>({}); const [err, setErr] = useState("");
  const send = async (status: "accepted" | "needs_changes") => { setErr(""); try { await post(`/internships/${internshipId}/submissions/${s.id}/review`, { status, comment, criteria: crit }); onDone(); } catch (e) { setErr(why(e)); } };
  return <article className="intern-review"><p><b>{s.taskTitle}</b> · версия {s.version}</p>
    <p className="intern-content">{s.kind === "link" ? <a href={s.content} target="_blank" rel="noopener noreferrer">{s.content}</a> : s.kind === "file" ? <FileLink s={s} /> : s.content}</p>
    {s.kind === "file" && <small className="muted">Файлы не проверяются на вирусы. Открывайте их с той же осторожностью, что и вложения от незнакомых людей.</small>}
    {s.note && <p className="muted">Комментарий: {s.note}</p>}
    <DraftHelper internshipId={internshipId} submissionId={s.id} criteria={task?.criteria ?? []} onUse={(text, met) => { setComment(text); setCrit(met); }} />
    {(task?.criteria ?? []).map((c: any) => <label key={c.id} className="intern-check"><input type="checkbox" checked={!!crit[c.id]} onChange={(e) => setCrit({ ...crit, [c.id]: e.target.checked })} /> {c.text}</label>)}
    <textarea rows={2} value={comment} onChange={(e) => setComment(e.target.value)} placeholder="Комментарий (обязателен, если нужны правки)" aria-label="Комментарий" />
    <div className="intern-actions"><GameButton variant="primary" icon="tick" onClick={() => void send("accepted")}>Принять</GameButton><GameButton variant="quiet" icon="cross" onClick={() => void send("needs_changes")}>Запросить правки</GameButton></div>
    {err && <p className="err" role="alert">{err}</p>}</article>;
}

function PrivateTask({ internshipId, userId, stages, onDone }: { internshipId: string; userId: string; stages: any[]; onDone: () => void }) {
  const [open, setOpen] = useState(false); const [title, setTitle] = useState(""); const [desc, setDesc] = useState(""); const [stageId, setStageId] = useState(stages[0]?.id ?? ""); const [err, setErr] = useState("");
  if (!open) return <button type="button" className="link" onClick={() => setOpen(true)}>+ Личное задание</button>;
  const add = async () => { setErr(""); try { await post(`/internships/${internshipId}/private-tasks`, { userId, stageId, title, description: desc }); setOpen(false); setTitle(""); setDesc(""); onDone(); } catch (e) { setErr(why(e)); } };
  return <div className="intern-private"><select value={stageId} onChange={(e) => setStageId(e.target.value)} aria-label="Этап">{stages.map((s) => <option key={s.id} value={s.id}>{s.title}</option>)}</select>
    <input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Название задания" aria-label="Название задания" /><textarea rows={2} value={desc} onChange={(e) => setDesc(e.target.value)} placeholder="Что нужно сделать?" aria-label="Описание задания" />
    <div className="intern-actions"><GameButton variant="primary" icon="tick" disabled={!title.trim()} onClick={() => void add()}>Добавить</GameButton><GameButton variant="quiet" onClick={() => setOpen(false)}>Отмена</GameButton></div>{err && <p className="err" role="alert">{err}</p>}</div>;
}

/* ------------------------------------------------------------------ chat (intern ↔ curators) ----- */
/** A <details> whose body is mounted only while it is open: a closed chat neither loads nor polls. */
function Fold({ className, summary, children }: { className: string; summary: React.ReactNode; children: () => React.ReactNode }) {
  const [open, setOpen] = useState(false);
  return <details className={className} onToggle={(e) => setOpen((e.currentTarget as HTMLDetailsElement).open)}><summary>{summary}</summary>{open && children()}</details>;
}
type Msg = { id: string; mine: boolean; body: string; at: number; held: boolean };
/** Polling, not a stream: it only runs while the panel is open and the tab is visible. */
function Chat({ base, other }: { base: string; other: string }) {
  const [msgs, setMsgs] = useState<Msg[]>([]); const [closed, setClosed] = useState(false); const [text, setText] = useState(""); const [err, setErr] = useState(""); const [busy, setBusy] = useState(false); const [off, setOff] = useState(false);
  const load = () => get<{ messages: Msg[]; closed: boolean }>(base).then((r) => { setMsgs(r.messages); setClosed(r.closed); }).catch((e) => { setErr(why(e)); if ((e as Error).message === "CHAT_NOT_AVAILABLE") setOff(true); });
  useEffect(() => {
    void load();
    const t = window.setInterval(() => { if (!document.hidden) void load(); }, 15000);
    return () => window.clearInterval(t);
  }, [base]);
  const send = async () => { setBusy(true); setErr(""); try { const r = await post<{ held: boolean }>(base, { body: text }); setText(""); if (r.held) setErr("Сообщение отправлено на проверку модератору и пока не видно собеседнику."); await load(); } catch (e) { setErr(why(e)); } finally { setBusy(false); } };
  const report = async (id: string) => { try { await post(`${base}/${id}/report`); setErr("Жалоба отправлена модератору."); } catch (e) { setErr(why(e)); } };
  if (off) return <p className="muted" role="status">{WHY.CHAT_NOT_AVAILABLE}</p>;
  return <div className="intern-chat">
    <ul className="intern-msgs" aria-live="polite">{msgs.length === 0 && <li className="muted">Сообщений пока нет. Напишите первым: {other}.</li>}
      {msgs.map((m) => <li key={m.id} className={`intern-msg ${m.mine ? "mine" : ""} ${m.held ? "held" : ""}`}><span>{m.body}</span><small>{new Date(m.at).toLocaleString("ru-RU", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}{m.held ? " · на проверке" : ""}
        {!m.mine && <button type="button" className="link" onClick={() => void report(m.id)}>Пожаловаться</button>}</small></li>)}</ul>
    {closed ? <p className="muted">Стажировка завершена, чат закрыт.</p> : <form className="intern-chat-form" onSubmit={(e) => { e.preventDefault(); if (!busy && text.trim()) void send(); }}>
      <textarea rows={2} maxLength={1000} value={text} onChange={(e) => setText(e.target.value)} placeholder={`Сообщение для: ${other}`} aria-label="Сообщение" />
      <GameButton variant="primary" icon="arrow" disabled={busy || !text.trim()}>Отправить</GameButton></form>}
    {err && <p className="err" role="alert">{err}</p>}
  </div>;
}

/** Messages the admin should look at: held ones, reported ones, and self-harm flags. */
function Moderation() {
  const [list, setList] = useState<any[]>([]);
  const load = () => get<{ messages: any[] }>("/internships/messages/attention").then((r) => setList(r.messages)).catch(() => setList([]));
  useEffect(() => { void load(); }, []);
  if (!list.length) return null;
  const act = async (id: string, action: "release" | "reject") => { await post(`/internships/messages/${id}/moderate`, { action }).catch(() => {}); void load(); };
  return <section className="card"><h2>Сообщения на проверку <Hint text="Сообщения, скрытые из-за нежелательных слов, отмеченные пользователями или содержащие упоминания самоповреждения. Сообщения о самоповреждении доставляются — свяжитесь с автором." /></h2>
    {list.map((m) => <div key={m.id} className="intern-review"><p className="muted">{m.internship} · {m.status}{m.reported ? " · есть жалоба" : ""}{m.flags.length ? ` · ${m.flags.join(", ")}` : ""}</p><p className="intern-content">{m.body}</p>
      {m.status === "held" && <div className="intern-actions"><GameButton variant="primary" icon="tick" onClick={() => void act(m.id, "release")}>Показать</GameButton><GameButton variant="quiet" icon="cross" onClick={() => void act(m.id, "reject")}>Отклонить</GameButton></div>}</div>)}</section>;
}

/* ------------------------------------------------------------------ company: builder ----- */
type BTask = { title: string; description: string; required: boolean; criteria: string; link: boolean; text: boolean; file: boolean };
type BStage = { title: string; dueDays: string; prize: string; tasks: BTask[] };
type BQ = { prompt: string; options: string[]; correctIndex: number };
const newTask = (): BTask => ({ title: "", description: "", required: true, criteria: "", link: true, text: true, file: false });
const newStage = (n: number): BStage => ({ title: `Этап ${n}`, dueDays: "", prize: "", tasks: [newTask()] });
const newQ = (): BQ => ({ prompt: "", options: ["", "", ""], correctIndex: 0 });

export function InternshipBuilder() {
  const [title, setTitle] = useState(""); const [company, setCompany] = useState(""); const [brief, setBrief] = useState("");
  const [stages, setStages] = useState<BStage[]>([newStage(1)]); const [qs, setQs] = useState<BQ[]>([newQ()]);
  const [boss, setBoss] = useState("Босс защиты"); const [pass, setPass] = useState("70"); const [prizes, setPrizes] = useState(""); const [card, setCard] = useState("");
  const [err, setErr] = useState(""); const [busy, setBusy] = useState(false);
  const setStage = (i: number, f: (s: BStage) => BStage) => setStages(stages.map((s, k) => (k === i ? f(s) : s)));
  const save = async () => {
    setBusy(true); setErr("");
    const body = {
      title, companyName: company, brief,
      stages: stages.map((s) => ({ title: s.title, dueDays: s.dueDays ? Number(s.dueDays) : null, prize: s.prize, tasks: s.tasks.map((t) => ({ title: t.title, description: t.description, required: t.required,
        criteria: t.criteria.split("\n").map((x) => x.trim()).filter(Boolean).map((text) => ({ text })), submit: [...(t.link ? ["link"] : []), ...(t.text ? ["text"] : []), ...(t.file ? ["file"] : [])] })) })),
      // empty options are dropped, so the right answer is re-counted among the kept ones
      defense: { bossName: boss, passPct: Number(pass), questions: qs.filter((q) => q.prompt.trim()).map((q) => ({ prompt: q.prompt, options: q.options.filter((o) => o.trim()),
        correctIndex: q.options[q.correctIndex]?.trim() ? q.options.slice(0, q.correctIndex).filter((o) => o.trim()).length : -1 })) },
      rewards: { cardTitle: card, prizes: prizes.split("\n").map((x) => x.trim()).filter(Boolean) },
    };
    try { const r = await post<any>("/internships", body); location.hash = `#/internship-manage/${r.internship.id}`; } catch (e) { setErr(why(e)); } finally { setBusy(false); }
  };
  return <div className="intern-page">
    <a className="intern-back" href="#/internships"><Icon name="back" size={16} /> Стажировки</a>
    <h1>Новая стажировка</h1>
    <section className="card intern-form-grid"><label>Название<input value={title} onChange={(e) => setTitle(e.target.value)} /></label><label>Компания<input value={company} onChange={(e) => setCompany(e.target.value)} /></label>
      <label className="wide">Чем будут заниматься стажёры?<textarea rows={3} value={brief} onChange={(e) => setBrief(e.target.value)} /></label></section>
    {stages.map((s, i) => <section key={i} className="card"><h2>Этап {i + 1}</h2>
      <div className="intern-form-grid"><label>Название<input value={s.title} onChange={(e) => setStage(i, (x) => ({ ...x, title: e.target.value }))} /></label>
        <label>Срок (дней с начала)<input inputMode="numeric" value={s.dueDays} onChange={(e) => setStage(i, (x) => ({ ...x, dueDays: e.target.value.replace(/\D/g, "") }))} /></label>
        <label>Награда за этап<input value={s.prize} onChange={(e) => setStage(i, (x) => ({ ...x, prize: e.target.value }))} /></label></div>
      {s.tasks.map((t, k) => <div key={k} className="intern-btask"><div className="intern-form-grid">
        <label>Задание<input value={t.title} onChange={(e) => setStage(i, (x) => ({ ...x, tasks: x.tasks.map((y, z) => (z === k ? { ...y, title: e.target.value } : y)) }))} /></label>
        <label className="wide">Описание<textarea rows={2} value={t.description} onChange={(e) => setStage(i, (x) => ({ ...x, tasks: x.tasks.map((y, z) => (z === k ? { ...y, description: e.target.value } : y)) }))} /></label>
        <label className="wide">Критерии приёмки (по одному в строке)<textarea rows={2} value={t.criteria} onChange={(e) => setStage(i, (x) => ({ ...x, tasks: x.tasks.map((y, z) => (z === k ? { ...y, criteria: e.target.value } : y)) }))} /></label></div>
        <div className="intern-inline"><label><input type="checkbox" checked={t.required} onChange={(e) => setStage(i, (x) => ({ ...x, tasks: x.tasks.map((y, z) => (z === k ? { ...y, required: e.target.checked } : y)) }))} /> Обязательное</label>
          <label><input type="checkbox" checked={t.link} onChange={(e) => setStage(i, (x) => ({ ...x, tasks: x.tasks.map((y, z) => (z === k ? { ...y, link: e.target.checked } : y)) }))} /> Ссылка</label>
          <label><input type="checkbox" checked={t.text} onChange={(e) => setStage(i, (x) => ({ ...x, tasks: x.tasks.map((y, z) => (z === k ? { ...y, text: e.target.checked } : y)) }))} /> Текст</label>
          <label><input type="checkbox" checked={t.file} onChange={(e) => setStage(i, (x) => ({ ...x, tasks: x.tasks.map((y, z) => (z === k ? { ...y, file: e.target.checked } : y)) }))} /> Файл (до 10 МБ)</label>
          {s.tasks.length > 1 && <button type="button" className="link" onClick={() => setStage(i, (x) => ({ ...x, tasks: x.tasks.filter((_, z) => z !== k) }))}>Удалить задание</button>}</div></div>)}
      <div className="intern-actions"><GameButton variant="quiet" icon="star" onClick={() => setStage(i, (x) => ({ ...x, tasks: [...x.tasks, newTask()] }))}>Добавить задание</GameButton>
        {stages.length > 1 && <GameButton variant="quiet" icon="cross" onClick={() => setStages(stages.filter((_, k) => k !== i))}>Удалить этап</GameButton>}</div></section>)}
    <GameButton variant="quiet" icon="star" onClick={() => setStages([...stages, newStage(stages.length + 1)])}>Добавить этап</GameButton>
    <section className="card"><h2>Босс итоговой защиты <Hint text="Вопросы о работе стажёров. Правильные ответы хранятся на сервере." /></h2>
      <div className="intern-form-grid"><label>Имя босса<input value={boss} onChange={(e) => setBoss(e.target.value)} /></label><label>Проходной балл, %<input inputMode="numeric" value={pass} onChange={(e) => setPass(e.target.value.replace(/\D/g, ""))} /></label></div>
      {qs.map((q, i) => <div key={i} className="intern-btask"><label>Вопрос<input value={q.prompt} onChange={(e) => setQs(qs.map((x, k) => (k === i ? { ...x, prompt: e.target.value } : x)))} /></label>
        {q.options.map((o, k) => <label key={k} className="intern-opt"><input type="radio" name={`q${i}`} checked={q.correctIndex === k} onChange={() => setQs(qs.map((x, z) => (z === i ? { ...x, correctIndex: k } : x)))} aria-label="Правильный ответ" /><input value={o} onChange={(e) => setQs(qs.map((x, z) => (z === i ? { ...x, options: x.options.map((y, w) => (w === k ? e.target.value : y)) } : x)))} placeholder={`Вариант ${k + 1}`} /></label>)}
        {qs.length > 1 && <button type="button" className="link" onClick={() => setQs(qs.filter((_, k) => k !== i))}>Удалить вопрос</button>}</div>)}
      <GameButton variant="quiet" icon="star" onClick={() => setQs([...qs, newQ()])}>Добавить вопрос</GameButton></section>
    <section className="card intern-form-grid"><h2 className="wide">Награды</h2><label>Название карточки<input value={card} onChange={(e) => setCard(e.target.value)} placeholder="будет указано на подписанной карточке участника" /></label>
      <label className="wide">Награды (по одной в строке)<textarea rows={2} value={prizes} onChange={(e) => setPrizes(e.target.value)} /></label></section>
    {err && <p className="err" role="alert">{err}</p>}
    <GameButton variant="primary" icon="tick" disabled={busy} onClick={() => void save()}>Сохранить черновик</GameButton>
  </div>;
}
