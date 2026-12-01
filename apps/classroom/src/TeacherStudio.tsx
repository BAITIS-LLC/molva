/**
 * Teacher cabinet → Studio: the class's creative practice in one course.
 *
 * A working list for the teacher, not a ranking: what needs a decision first
 * (held work, work nobody has critiqued, learners who went quiet), then where the
 * class stands on the skills of the discipline. Rows are in name order.
 */
import { useCallback, useEffect, useState } from "react";
import {
  closeClassBrief, createClassBrief, getDisciplines, getStudioOverview, moderateStudioWork, setCourseDiscipline,
  type DisciplineInfo, type OverviewWork, type StudioOverview,
} from "./api";
import { Icon } from "./icons";
import "./studio.css";

interface CourseRow { courseId: string; title: string; discipline?: string | null }
const ago = (t: number | null) => {
  if (!t) return "нет данных";
  const d = Math.floor((Date.now() - t) / 86_400_000);
  return d <= 0 ? "сегодня" : d === 1 ? "вчера" : `${d} дн. назад`;
};

export function TeacherStudio({ courses, reload }: { courses: CourseRow[]; reload: () => void }) {
  const [courseId, setCourseId] = useState(() => courses.find((c) => c.discipline)?.courseId ?? courses[0]?.courseId ?? "");
  const [disciplines, setDisciplines] = useState<DisciplineInfo[]>([]);
  const [ov, setOv] = useState<StudioOverview | null>(null);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const EMPTY_BRIEF = { title: "", prompt: "", constraint: "", twist: "", deliverable: "", days: 7 };
  const [brief, setBrief] = useState(EMPTY_BRIEF);
  const course = courses.find((c) => c.courseId === courseId);

  useEffect(() => { getDisciplines().then((r) => setDisciplines(r.disciplines)).catch(() => setMsg({ ok: false, text: "Не удалось загрузить список направлений." })); }, []);
  useEffect(() => { if (!courseId && courses[0]) setCourseId(courses.find((c) => c.discipline)?.courseId ?? courses[0].courseId); }, [courses, courseId]);
  const load = useCallback(() => {
    if (!courseId) return;
    setOv(null);
    getStudioOverview(courseId).then(setOv).catch(() => setMsg({ ok: false, text: "Не удалось загрузить сводку. Она доступна только для курсов, которые вы ведёте." }));
  }, [courseId]);
  useEffect(() => { load(); }, [load, course?.discipline]);

  const pick = async (value: string) => {
    setMsg(null);
    try {
      await setCourseDiscipline(courseId, value || null);
      setMsg({ ok: true, text: value ? "Сохранено. Мастерская, тренировочный лагерь и карта навыков курса теперь используют это направление." : "Направление удалено. Курс снова использует общие практические материалы." });
      reload();
    } catch { setMsg({ ok: false, text: "Изменить направление курса может только его владелец." }); }
  };
  const restore = async (w: OverviewWork) => {
    try { await moderateStudioWork(w.id, "hide", { hidden: false }); setMsg({ ok: true, text: `Работа «${w.title}» снова доступна классу.` }); load(); }
    catch { setMsg({ ok: false, text: "Не удалось вернуть работу." }); }
  };

  const BRIEF_ERRORS: Record<string, string> = {
    TITLE_REQUIRED: "Укажите название задания.", PROMPT_REQUIRED: "Опишите, что нужно сделать участникам.",
    BAD_DAYS: "Выберите срок от 1 до 30 дней.", TOO_MANY_OPEN_BRIEFS: "Уже открыто три задания. Сначала закройте одно из них.",
  };
  const postBrief = async () => {
    setMsg(null);
    try {
      await createClassBrief({ courseId, title: brief.title, prompt: brief.prompt, constraint: brief.constraint, twist: brief.twist, deliverable: brief.deliverable, days: brief.days });
      setBrief(EMPTY_BRIEF);
      setMsg({ ok: true, text: "Задание опубликовано и отображается вверху мастерской участников." });
      load();
    } catch (e) { setMsg({ ok: false, text: BRIEF_ERRORS[(e as { code?: string }).code ?? ""] ?? "Не удалось сохранить задание." }); }
  };
  const endBrief = async (id: string) => {
    try { await closeClassBrief(id); setMsg({ ok: true, text: "Задание закрыто. Уже опубликованные работы останутся на стене." }); load(); }
    catch { setMsg({ ok: false, text: "Не удалось закрыть задание." }); }
  };
  const until = (t: number) => new Date(t).toLocaleDateString("ru-RU", { day: "numeric", month: "short" });

  if (!courses.length) return <p className="muted">Сначала создайте курс. Мастерская привязана к курсу.</p>;
  const open = (w: OverviewWork) => `#/studio?course=${courseId}&work=${w.id}`;
  const list = (items: OverviewWork[], cta: string, extra?: (w: OverviewWork) => React.ReactNode) => <ul className="ts-list">
    {items.map((w) => <li key={w.id}>
      <span><b>{w.title}</b>{w.version > 1 ? ` · версия ${w.version}` : ""}<small>{w.author.name} · {ago(w.createdAt)}{w.flags.length ? ` · на проверке: ${w.flags.join(", ")}` : ""}</small></span>
      <span className="ts-actions"><a className="chip" href={open(w)}>{cta}</a>{extra?.(w)}</span>
    </li>)}
  </ul>;

  return <div className="ts" data-testid="teacher-studio">
    <div className="tc-form ts-pick">
      <label>Курс
        <select value={courseId} data-testid="ts-course" onChange={(e) => { setCourseId(e.target.value); setMsg(null); }}>{courses.map((c) => <option key={c.courseId} value={c.courseId}>{c.title}</option>)}</select></label>
      <label>Творческое направление
        <select value={disciplines.some((d) => d.id === course?.discipline) ? course!.discipline! : ""} data-testid="ts-discipline" onChange={(e) => void pick(e.target.value)}>
          <option value="">— не выбрано —</option>
          {disciplines.map((d) => <option key={d.id} value={d.id}>{d.title}</option>)}
        </select></label>
      <p className="muted">Направление определяет практику класса: задания и критерии разбора в мастерской, упражнения в тренировочном лагере, восемь навыков на карте и инструменты тренажёра.</p>
    </div>
    {msg && <p className={msg.ok ? "tc-ok" : "err"} role="status">{msg.text}</p>}

    {!ov ? <p className="muted" role="status">Загрузка…</p> : !ov.discipline ? <p className="muted ts-none">Выберите направление, чтобы открыть мастерскую курса.</p> : <>
      <dl className="ts-totals" aria-label="Этот курс">
        <div><dt>Участники</dt><dd>{ov.totals.learners}</dd></div>
        <div><dt>Опубликовали за неделю</dt><dd>{ov.totals.sharedThisWeek}<small> из {ov.totals.learners}</small></dd></div>
        <div><dt>Работы на стене</dt><dd>{ov.totals.works}</dd></div>
        <div><dt>Разборы</dt><dd>{ov.totals.critiques}</dd></div>
        <div><dt>Вторые версии</dt><dd>{ov.totals.revisions}</dd></div>
      </dl>

      <section className="tc-sec ts-sec">
        <h3><Icon name="flag" size={18} />Требуют внимания</h3>
        {ov.attention.held.length + ov.attention.waiting.length + ov.attention.hidden.length + ov.attention.quiet.length === 0 && <p className="muted">Пока ничего не требует внимания.</p>}
        {ov.attention.held.length > 0 && <><h4>На проверке фильтра <span className="badge red">{ov.attention.held.length}</span></h4>
          <p className="muted">До одобрения работу видит только её автор.</p>{list(ov.attention.held, "Проверить")}</>}
        {ov.attention.waiting.length > 0 && <><h4>Ждут разбора <span className="badge amber">{ov.attention.waiting.length}</span></h4>
          <p className="muted">Сначала показаны самые давние. Без разбора нельзя создать вторую версию.</p>{list(ov.attention.waiting, "Оставить первый разбор")}</>}
        {ov.attention.hidden.length > 0 && <><h4>Скрыты от класса <span className="badge">{ov.attention.hidden.length}</span></h4>
          {list(ov.attention.hidden, "Открыть", (w) => <button type="button" className="chip" onClick={() => void restore(w)}>Вернуть</button>)}</>}
        {ov.attention.quiet.length > 0 && <><h4>Без активности неделю и больше <span className="badge">{ov.attention.quiet.length}</span></h4>
          <p className="ts-quiet">{ov.attention.quiet.map((l) => <span key={l.id} className="badge">{l.name} · {ago(l.lastActiveAt)}</span>)}</p></>}
      </section>

      <section className="tc-sec ts-sec" data-testid="ts-briefs">
        <h3><Icon name="sparkle" size={18} />Задание для класса</h3>
        <p className="muted">Свяжите практику с темой недели. Задание будет показано перед подготовительными упражнениями; одновременно можно открыть не больше трёх.</p>
        {ov.briefs.length > 0 && <ul className="ts-list">{ov.briefs.map((b) => <li key={b.id}>
          <span><b>{b.title}</b><small>{b.prompt}</small>
            <small>{b.open ? `открыто до ${until(b.closesAt)}` : "закрыто"} · опубликовано: {b.shared} из {ov.totals.learners}</small>
            {b.open && b.notYet.length > 0 && <span className="ts-notyet">Ещё не сдали: {b.notYet.map((n) => <span key={n} className="badge">{n}</span>)}</span>}
          </span>
          {b.open && <span className="ts-actions"><button type="button" className="chip" onClick={() => void endBrief(b.id)}>Закрыть</button></span>}
        </li>)}</ul>}
        <form className="ts-brief-form" onSubmit={(e) => { e.preventDefault(); void postBrief(); }}>
          <label>Название<input value={brief.title} maxLength={80} data-testid="ts-brief-title" onChange={(e) => setBrief({ ...brief, title: e.target.value })} /></label>
          <label className="narrow">Срок сдачи
            <select value={brief.days} onChange={(e) => setBrief({ ...brief, days: Number(e.target.value) })}>{[1, 2, 3, 5, 7, 14, 21, 30].map((d) => <option key={d} value={d}>{d} {d === 1 ? "день" : d < 5 ? "дня" : "дней"}</option>)}</select></label>
          <label className="wide">Что нужно сделать?<textarea rows={2} maxLength={400} value={brief.prompt} data-testid="ts-brief-prompt" onChange={(e) => setBrief({ ...brief, prompt: e.target.value })} /></label>
          <label>Ограничение <span className="muted">(необязательно)</span><input value={brief.constraint} maxLength={200} placeholder="Не больше 500 треугольников" onChange={(e) => setBrief({ ...brief, constraint: e.target.value })} /></label>
          <label>Неожиданное условие <span className="muted">(необязательно)</span><input value={brief.twist} maxLength={200} placeholder="Одна деталь явно новее остальных" onChange={(e) => setBrief({ ...brief, twist: e.target.value })} /></label>
          <label className="wide">Что нужно сдать <span className="muted">(необязательно)</span><input value={brief.deliverable} maxLength={300} placeholder="Один освещённый рендер и каркасная модель" onChange={(e) => setBrief({ ...brief, deliverable: e.target.value })} /></label>
          <span className="ts-actions"><button type="submit" data-testid="ts-brief-post" disabled={!brief.title.trim() || !brief.prompt.trim()}>Опубликовать задание</button></span>
        </form>
      </section>

      <section className="tc-sec ts-sec">
        <h3><Icon name="star" size={18} />Навыки класса · {ov.discipline.title}</h3>
        <p className="muted">Сколько участников освоили каждый навык. <span className="ts-key"><i className="k-m" />освоен <i className="k-d" />пора повторить <i className="k-s" />начат <i className="k-n" />не начат</span></p>
        <ol className="ts-skills">
          {ov.skills.map((s) => {
            const n = Math.max(1, ov.totals.learners), w = (x: number) => `${(x / n) * 100}%`;
            return <li key={s.id} className={ov.reteach === s.id ? "next" : ""} title={s.summary}>
              <span className="ts-skill-name">{s.title}{ov.reteach === s.id && <em className="badge amber">следующая тема</em>}</span>
              <span className="ts-stack" role="img" aria-label={`${s.title}: освоено — ${s.mastered}, пора повторить — ${s.due}, начато — ${s.started}, не начато — ${s.notStarted}`}>
                <i className="k-m" style={{ width: w(s.mastered) }} /><i className="k-d" style={{ width: w(s.due) }} /><i className="k-s" style={{ width: w(s.started) }} /><i className="k-n" style={{ width: w(s.notStarted) }} />
              </span>
              <span className="ts-skill-n">{s.mastered + s.due}/{ov.totals.learners}</span>
            </li>;
          })}
        </ol>
        {ov.reteach && <p className="muted"><b>Следующая тема</b> — навык, освоенный менее чем половиной класса. На него опираются последующие темы.</p>}
      </section>

      {ov.workbench.length > 0 && <section className="tc-sec ts-sec">
        <h3><Icon name="eye" size={18} />Тренажёр наблюдательности</h3>
        <ul className="ts-list">{ov.workbench.map((x) => <li key={x.id}>
          <span><b>{x.title}</b><small>{x.trains}</small></span>
          <span className="muted">Попробовали: {x.tried} из {ov.totals.learners}{x.medianBest !== null ? ` · средний лучший результат ${x.medianBest}` : ""}</span>
        </li>)}</ul>
      </section>}

      <section className="tc-sec ts-sec">
        <h3><Icon name="book" size={18} />Участники</h3>
        <p className="muted">Список отсортирован по имени. Таблицу видит только преподаватель; участники не видят показатели друг друга.</p>
        <div className="ts-table-wrap"><table className="ts-table">
          <thead><tr><th scope="col">Участник</th><th scope="col">Работы</th><th scope="col">Вторые версии</th><th scope="col">Оставил разборов</th><th scope="col">Получил разборов</th><th scope="col">В ожидании</th><th scope="col">Освоенные навыки</th><th scope="col">Раунды тренажёра</th><th scope="col">Последняя активность</th></tr></thead>
          <tbody>{ov.learners.map((l) => <tr key={l.id} className={l.quiet ? "quiet" : ""}>
            <th scope="row">{l.name}</th><td>{l.works}</td><td>{l.revisions}</td><td>{l.critiquesGiven}</td><td>{l.critiquesReceived}</td>
            <td>{l.waiting > 0 ? <span className="badge amber">{l.waiting}</span> : "—"}</td>
            <td>{l.skillsMastered + l.skillsDue}/{ov.skills.length}{l.skillsDue > 0 ? ` · повторить: ${l.skillsDue}` : ""}</td><td>{l.workbenchRounds}</td><td>{ago(l.lastActiveAt)}</td>
          </tr>)}</tbody>
        </table></div>
      </section>
    </>}
  </div>;
}
