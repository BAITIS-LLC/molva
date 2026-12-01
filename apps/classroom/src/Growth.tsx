/**
 * Ratings and skill cards in the Classroom.
 *  - MyGrowth: a learner sees only themselves ("you vs you"), their place among
 *    learners who started at a similar level, missions and team ranks.
 *  - MySkills: skill cards with the ladder of who confirmed them.
 *  - TeacherRatings: the course owner's full view + recording mission results,
 *    defining skills and recording standard-task measurements.
 *  - SponsorRatings: aggregates; names only for adults who opted in.
 */
import { useEffect, useState } from "react";
import { get, post, put } from "./api";
import { Hint } from "./Hint";

type Growth = {
  growth: { status: "collecting" | "ready"; baseline: number | null; current: number | null; growth: number | null; percentileAmongSimilarStart: number | null; validAnswers: number; reliable: boolean; hint: string | null };
  missions: { score: number; missionsCounted: number; percentile: number | null };
  teams: { teamKey: string; score: number; rank: number; of: number; missions: number }[];
};
type SkillView = {
  cardId: string; skill: { id: string; courseId: string; title: string; metric: string; direction: "lower" | "higher"; standardTask: string; environment: string };
  valid: boolean; revoked: boolean; highestTier: Tier | null; bestValue: number | null; medal: "gold" | "silver" | "bronze" | null;
  freshness: "fresh" | "stale" | "none"; ageDays: number | null; percentileOnSameHardware: number | null;
  attestations: { tier: Tier; issuer: string; at: number; value: number | null; hardwareClass: string | null; videoSha256: string | null; valid: boolean; reason: string | null }[];
};
type Tier = "measured" | "school_verified" | "examiner" | "author";
const TIERS: { id: Tier; label: string; hint: string }[] = [
  { id: "measured", label: "Измерено", hint: "Зафиксировано на стандартном задании платформой." },
  { id: "school_verified", label: "Учебное заведение", hint: "Подтверждено очно в сертифицированном учебном заведении. Видео остаётся в учебном заведении." },
  { id: "examiner", label: "Экзаменатор", hint: "Подтверждено очно экзаменатором, сертифицированным автором курса." },
  { id: "author", label: "Автор курса", hint: "Подтверждено автором курса при личной встрече." },
];
const fmtValue = (metric: string, v: number | null) => v === null ? "—"
  : metric === "time_ms" ? `${(v / 1000).toFixed(1)} с` : metric === "wpm" ? `${v} слов/мин` : metric === "error_count" ? `${v} ошибок` : `${v} баллов`;
const growthWord = (g: number) => g >= 1 ? "Уверенный рост" : g >= 0.25 ? "Есть рост" : g > -0.25 ? "Без изменений" : "Ниже стартового уровня — стоит повторить материал";

export function MyGrowth({ courseId }: { courseId: string }) {
  const [g, setG] = useState<Growth | null>(null);
  const [note, setNote] = useState("");
  useEffect(() => { get<Growth>(`/ratings/${courseId}/me`).then(setG).catch(() => setG(null)); }, [courseId]);
  if (!g) return null;
  const optIn = async (on: boolean) => {
    try { await put("/me/talent-pool", { optIn: on }); setNote(on ? "Вы в кадровом резерве. Партнёры смогут видеть ваше имя и прогресс." : "Вы вышли из кадрового резерва."); }
    catch (e) { setNote((e as Error).message === "MINOR_NOT_ALLOWED" ? "В кадровый резерв могут вступить только совершеннолетние участники." : (e as Error).message); }
  };
  const gr = g.growth;
  return <div className="card" data-testid="my-growth">
    <h3>Мой прогресс <Hint text="Сравнение вас с вами, а не с другими. Учитываются только вопросы, на которые вы ответили самостоятельно и в своём темпе." /></h3>
    {gr.status === "collecting" ? <p className="muted">{gr.hint}</p> : <>
      <p><b>{growthWord(gr.growth!)}</b> <span className="muted">({gr.growth! >= 0 ? "+" : ""}{gr.growth} с момента начала)</span></p>
      {gr.percentileAmongSimilarStart !== null && <p className="muted">Вы показали результат выше, чем {gr.percentileAmongSimilarStart}% участников с похожим стартовым уровнем.</p>}
      {gr.hint && <p className="muted">{gr.hint}</p>}
    </>}
    <p className="muted">Задания: {g.missions.score} баллов за {g.missions.missionsCounted} заданий{g.missions.percentile !== null ? ` · результат выше, чем у ${g.missions.percentile}% участников курса` : ""}</p>
    {g.teams.map((t) => <p key={t.teamKey} className="muted">Ваша команда: место {t.rank} из {t.of} (счёт {t.score}, учитывается результат самого слабого участника — поддерживайте друг друга)</p>)}
    <div className="row" style={{ gap: 8 }}>
      <button className="ghost" onClick={() => optIn(true)}>Войти в кадровый резерв (18+)</button>
      <button className="ghost" onClick={() => optIn(false)}>Выйти из резерва</button>
    </div>
    {note && <p className="muted">{note}</p>}
  </div>;
}

export function SkillCardView({ c }: { c: SkillView }) {
  const top = c.highestTier ? TIERS.findIndex((t) => t.id === c.highestTier) : -1;
  return <div className="card" data-testid="skill-card">
    <h3>{c.skill.title} {c.medal && <span className={`badge ${c.medal === "gold" ? "amber" : "green"}`}>{c.medal}</span>}
      {c.revoked && <span className="badge red">отозвана</span>}
      {c.freshness === "stale" && <span className="badge amber">подтверждена {c.ageDays} дн. назад</span>}</h3>
    <p className="muted">{c.skill.standardTask} <span className="badge">{c.skill.environment}</span></p>
    <p>Лучший результат: <b>{fmtValue(c.skill.metric, c.bestValue)}</b>
      {c.percentileOnSameHardware !== null && <span className="muted"> · выше, чем у {c.percentileOnSameHardware}% участников на таких же компьютерах</span>}</p>
    <div className="row" style={{ gap: 6, flexWrap: "wrap" }}>
      {TIERS.map((t, i) => <span key={t.id} className={`badge ${i <= top && !c.revoked ? "green" : ""}`} title={t.hint}>{i <= top ? "✓" : "○"} {t.label}</span>)}
    </div>
    <details><summary className="muted">Кто подтвердил результат</summary>
      {c.attestations.map((a, i) => <p key={i} className="muted" style={{ fontSize: 13 }}>
        {a.valid ? "✓" : "✗"} {TIERS.find((t) => t.id === a.tier)?.label} · {a.issuer} · {new Date(a.at).toLocaleDateString("ru-RU")} · {fmtValue(c.skill.metric, a.value)}
        {a.hardwareClass ? ` · ${a.hardwareClass}` : ""}{a.videoSha256 ? " · видео хранится в учебном заведении" : ""}{a.reason ? ` · ${a.reason}` : ""}</p>)}
      <p className="muted" style={{ fontSize: 13 }}>Проверить подлинность: <code>/api/verify/skill/{c.cardId}</code></p>
    </details>
  </div>;
}

export function MySkills({ courseId }: { courseId?: string }) {
  const [cards, setCards] = useState<SkillView[]>([]);
  useEffect(() => { get<{ cards: SkillView[] }>("/me/skills").then((r) => setCards(r.cards)).catch(() => setCards([])); }, []);
  const shown = courseId ? cards.filter((c) => c.skill.courseId === courseId) : cards;
  if (!shown.length) return null;
  return <div><h2>Мои навыки</h2>{shown.map((c) => <SkillCardView key={c.cardId} c={c} />)}</div>;
}

type TeacherRows = {
  learners: { userId: string; name: string; growth: number | null; status: string; reliable: boolean; rapidGuessRate: number; flags: string[]; percentileAmongSimilarStart: number | null; missionScore: number }[];
  teams: { teamKey: string; memberNames: string[]; score: number; rank: number; missions: number }[];
};
const FLAG_TEXT: Record<string, string> = {
  frequent_rapid_guessing: "много слишком быстрых ответов",
  baseline_rapid_guessing: "спешил в начале — стартовый уровень может быть занижен",
  baseline_raised_by_hard_correct: "стартовый уровень повышен: сложные задания решены с самого начала",
};

export function TeacherRatings({ courses }: { courses: { courseId: string; title: string }[] }) {
  const [courseId, setCourseId] = useState(courses[0]?.courseId ?? "");
  const [rows, setRows] = useState<TeacherRows | null>(null);
  const [roster, setRoster] = useState<{ userId: string; displayName: string }[]>([]);
  const [err, setErr] = useState("");
  useEffect(() => { if (!courseId && courses[0]) setCourseId(courses[0].courseId); }, [courses, courseId]);
  const load = () => {
    if (!courseId) return;
    get<TeacherRows>(`/ratings/${courseId}/teacher`).then(setRows).catch((e) => setErr(e.message));
    get<{ learners: { userId: string; displayName: string }[] }>(`/courses/${courseId}/roster`).then((r) => setRoster(r.learners)).catch(() => setRoster([]));
  };
  useEffect(load, [courseId]);
  return <div data-testid="teacher-ratings">
    <p className="muted">Видно только вам. Участники видят свой прогресс; партнёрам доступны общие результаты и данные совершеннолетних, которые дали согласие.</p>
    <select value={courseId} onChange={(e) => setCourseId(e.target.value)}>
      {courses.map((c) => <option key={c.courseId} value={c.courseId}>{c.title}</option>)}
    </select>
    {err && <p className="err">{err}</p>}
    {rows && <div className="card" style={{ overflowX: "auto" }}>
      <h3>Индивидуальный прогресс</h3>
      {rows.learners.length === 0 ? <p className="muted">Пока нет самостоятельных ответов.</p> :
        <table><thead><tr><th>Участник</th><th>Прогресс</th><th>Среди участников с похожим стартом</th><th>Задания</th><th>Примечания</th></tr></thead>
          <tbody>{rows.learners.map((l) => <tr key={l.userId}>
            <td>{l.name}</td>
            <td>{l.status === "ready" ? `${l.growth! >= 0 ? "+" : ""}${l.growth}` : "собираем данные"}{!l.reliable && l.status === "ready" ? " *" : ""}</td>
            <td>{l.percentileAmongSimilarStart ?? "—"}{l.percentileAmongSimilarStart !== null ? "%" : ""}</td>
            <td>{l.missionScore}</td>
            <td className="muted" style={{ fontSize: 13 }}>{l.flags.map((f) => FLAG_TEXT[f] ?? f).join("; ")}</td>
          </tr>)}</tbody></table>}
      <h3>Команды <Hint text="В каждом задании учитывается результат участника с наименьшим баллом — вклад каждого важен." /></h3>
      {rows.teams.map((t) => <p key={t.teamKey}>{t.rank}. {t.memberNames.join(", ")} — {t.score} ({t.missions} заданий)</p>)}
    </div>}
    {courseId && <MissionForm courseId={courseId} roster={roster} onSaved={load} />}
    {courseId && <SkillsAdmin courseId={courseId} roster={roster} />}
  </div>;
}

function MissionForm({ courseId, roster, onSaved }: { courseId: string; roster: { userId: string; displayName: string }[]; onSaved: () => void }) {
  const [userId, setUserId] = useState(""); const [missionId, setMissionId] = useState(""); const [quality, setQuality] = useState(80); const [teamKey, setTeamKey] = useState("");
  const [note, setNote] = useState("");
  const save = async () => {
    try { await post(`/ratings/${courseId}/missions`, { userId, missionId, quality, ...(teamKey ? { teamKey } : {}) }); setNote("Сохранено."); onSaved(); }
    catch (e) { setNote((e as Error).message); }
  };
  return <div className="card"><h3>Записать результат задания <Hint text="Для работы вне рейда: проекта, устной защиты или практического задания." /></h3>
    <div className="row" style={{ gap: 8, flexWrap: "wrap" }}>
      <select value={userId} onChange={(e) => setUserId(e.target.value)}><option value="">Участник…</option>{roster.map((r) => <option key={r.userId} value={r.userId}>{r.displayName}</option>)}</select>
      <input placeholder="Задание (например, защита освещения)" value={missionId} onChange={(e) => setMissionId(e.target.value)} />
      <label>Качество <input type="number" min={0} max={100} value={quality} onChange={(e) => setQuality(Number(e.target.value))} style={{ width: 80 }} /></label>
      <input placeholder="Команда (необязательно)" value={teamKey} onChange={(e) => setTeamKey(e.target.value)} />
      <button onClick={save} disabled={!userId || !missionId}>Сохранить</button>
    </div>{note && <p className="muted">{note}</p>}</div>;
}

type SkillDef = { id: string; title: string; metric: string; direction: string; standardTask: string; environment: string; thresholds: { bronze: number; silver: number; gold: number } };
function SkillsAdmin({ courseId, roster }: { courseId: string; roster: { userId: string; displayName: string }[] }) {
  const [defs, setDefs] = useState<SkillDef[]>([]);
  const [f, setF] = useState({ title: "", kind: "engine_action", metric: "time_ms", direction: "lower", standardTask: "", environment: "", bronze: 9000, silver: 6000, gold: 4000 });
  const [m, setM] = useState({ skillId: "", userId: "", value: 0, hardwareClass: "" });
  const [note, setNote] = useState("");
  const load = () => get<{ skills: SkillDef[] }>(`/courses/${courseId}/skills`).then((r) => setDefs(r.skills)).catch(() => setDefs([]));
  useEffect(() => { load(); }, [courseId]);
  const create = async () => {
    try {
      await post("/skills", { courseId, title: f.title, kind: f.kind, metric: f.metric, direction: f.direction, standardTask: f.standardTask, environment: f.environment, thresholds: { bronze: f.bronze, silver: f.silver, gold: f.gold } });
      setNote("Навык создан."); load();
    } catch (e) { setNote((e as Error).message); }
  };
  const measure = async () => {
    try { await post(`/skills/${m.skillId}/measure`, { userId: m.userId, value: m.value, hardwareClass: m.hardwareClass }); setNote("Измерение подписано и сохранено."); }
    catch (e) { setNote((e as Error).message); }
  };
  return <div className="card" data-testid="skills-admin"><h3>Карточки навыков <Hint text="Навык измеряется на одном стандартном задании для всех. Учебные заведения и экзаменаторы смогут подтвердить результат инструментом автономной подписи." /></h3>
    {defs.map((d) => <p key={d.id}><b>{d.title}</b> <span className="muted">— {d.standardTask} · золото {d.thresholds.gold} / серебро {d.thresholds.silver} / бронза {d.thresholds.bronze}</span></p>)}
    <details><summary>Новый навык</summary>
      <div className="row" style={{ gap: 8, flexWrap: "wrap" }}>
        <input placeholder="Название" value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} />
        <select value={f.kind} onChange={(e) => setF({ ...f, kind: e.target.value })}>
          <option value="engine_action">Действие в движке</option><option value="code_accuracy">Точность кода</option><option value="typing">Скорость печати</option><option value="creative">Креативность</option><option value="other">Другое</option></select>
        <select value={f.metric} onChange={(e) => setF({ ...f, metric: e.target.value, direction: e.target.value === "wpm" || e.target.value === "rubric_score" ? "higher" : "lower" })}>
          <option value="time_ms">Время (мс)</option><option value="error_count">Количество ошибок</option><option value="wpm">Слов в минуту</option><option value="rubric_score">Оценка по критериям</option></select>
        <input placeholder="Среда (например, Unreal 5.4, шаблон A)" value={f.environment} onChange={(e) => setF({ ...f, environment: e.target.value })} />
      </div>
      <textarea placeholder="Стандартное задание в точной формулировке для всех участников" value={f.standardTask} onChange={(e) => setF({ ...f, standardTask: e.target.value })} />
      <div className="row" style={{ gap: 8 }}>
        {(["gold", "silver", "bronze"] as const).map((k) => <label key={k}>{k} <input type="number" value={f[k]} onChange={(e) => setF({ ...f, [k]: Number(e.target.value) })} style={{ width: 90 }} /></label>)}
        <button onClick={create}>Создать</button>
      </div>
    </details>
    {defs.length > 0 && <details><summary>Записать измерение</summary>
      <div className="row" style={{ gap: 8, flexWrap: "wrap" }}>
        <select value={m.skillId} onChange={(e) => setM({ ...m, skillId: e.target.value })}><option value="">Навык…</option>{defs.map((d) => <option key={d.id} value={d.id}>{d.title}</option>)}</select>
        <select value={m.userId} onChange={(e) => setM({ ...m, userId: e.target.value })}><option value="">Участник…</option>{roster.map((r) => <option key={r.userId} value={r.userId}>{r.displayName}</option>)}</select>
        <input type="number" placeholder="Значение" value={m.value} onChange={(e) => setM({ ...m, value: Number(e.target.value) })} style={{ width: 110 }} />
        <input placeholder="Класс компьютера (например, lab-i3)" value={m.hardwareClass} onChange={(e) => setM({ ...m, hardwareClass: e.target.value })} />
        <button onClick={measure} disabled={!m.skillId || !m.userId || !m.hardwareClass}>Подписать и сохранить</button>
      </div></details>}
    {note && <p className="muted">{note}</p>}
  </div>;
}

type SponsorData = {
  learnersWithReliableGrowth: number; medianGrowth: number | null;
  growthDistribution: { declined: number; steady: number; grew: number; grewStrongly: number };
  teams: { rank: number; score: number; size: number; missions: number }[];
  talentPool: { name: string; growth: number | null; missionScore: number }[]; note: string;
};
export function SponsorRatings() {
  const [courseId, setCourseId] = useState(new URLSearchParams(location.hash.split("?")[1] ?? "").get("course") ?? "");
  const [d, setD] = useState<SponsorData | null>(null); const [err, setErr] = useState("");
  const load = () => { setErr(""); get<SponsorData>(`/ratings/${encodeURIComponent(courseId)}/sponsor`).then(setD).catch((e) => setErr(e.message)); };
  return <div data-testid="sponsor-ratings"><h1>Обзор для партнёра</h1>
    <p className="muted">Общие результаты курса. Имена несовершеннолетних не показываются; по именам отображаются только совершеннолетние участники, согласившиеся войти в кадровый резерв.</p>
    <div className="row" style={{ gap: 8 }}><input placeholder="ID курса" value={courseId} onChange={(e) => setCourseId(e.target.value)} /><button onClick={load} disabled={!courseId}>Показать</button></div>
    {err && <p className="err">{err}</p>}
    {d && <>
      <div className="card"><h3>Прогресс</h3>
        <p>{d.learnersWithReliableGrowth} участников с достоверным измерением · медианный прогресс {d.medianGrowth ?? "—"}</p>
        <p className="muted">Значительный рост: {d.growthDistribution.grewStrongly} · рост: {d.growthDistribution.grew} · без изменений: {d.growthDistribution.steady} · ниже стартового уровня: {d.growthDistribution.declined}</p></div>
      <div className="card"><h3>Команды</h3>{d.teams.map((t) => <p key={t.rank}>{t.rank}. Участников: {t.size} — {t.score} баллов ({t.missions} заданий)</p>)}</div>
      <div className="card"><h3>Кадровый резерв</h3>{d.talentPool.length === 0 ? <p className="muted">Пока никто не дал согласие.</p>
        : d.talentPool.map((p) => <p key={p.name}>{p.name} — прогресс {p.growth ?? "—"}, задания: {p.missionScore}</p>)}</div>
    </>}
  </div>;
}
