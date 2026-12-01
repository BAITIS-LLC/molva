/**
 * Practice / internship report: the intern's form, the curator's sign-or-return panel,
 * the printable document, and the public signature check.
 * Server rules: server/classroom/src/internship-reports.ts, docs/ADR-INTERNSHIPS.md.
 */
import { useEffect, useState } from "react";
import { get, post, put } from "./api";
import { GameButton } from "./game";
import { Icon } from "./icons";
import { Hint } from "./Hint";

const WHY: Record<string, string> = {
  UNKNOWN_FORM: "Сначала выберите форму.", LOCKED: "Отчёт уже у куратора, изменить его нельзя.", STAGES_NOT_DONE: "Завершите все этапы, прежде чем отправлять отчёт.",
  MISSING_SECTIONS: "Некоторые обязательные разделы заполнены слишком кратко.", TOO_LONG: "Один из разделов слишком длинный.", BAD_NUMBER: "Укажите число часов от 0 до 2000.", COMMENT_REQUIRED: "Напишите стажёру, что нужно изменить.", NOT_SUBMITTED: "Нет отправленного отчёта для проверки.",
};
const why = (e: unknown) => WHY[(e as Error).message] ?? (e as Error).message;
const date = (t: number) => new Date(t).toLocaleDateString("ru-RU", { day: "numeric", month: "long", year: "numeric" });

type Section = { id: string; title: string; hint?: string; kind: "text" | "number" | "auto_period" | "auto_tasks"; required?: boolean };
type Form = { id: string; title: string; description: string; sections: Section[] };
type SnapTask = { title: string; scope: string; state: string; versions: number; acceptedAt: number | null; link: string | null };
type Snap = { internship: { id: string; title: string; companyName: string }; intern: { name: string }; period: { from: number; to: number }; stages: { title: string; done: boolean; tasks: SnapTask[] }[]; stats: { accepted: number; total: number; percent: number }; defense: { passedAt: number | null; scorePct: number | null } };
type Sig = { keyId: string; signedByName: string; signedAt: number };
type Report = { id: string; formId: string; sections: Record<string, string>; snapshot: Snap | null; status: "draft" | "submitted" | "returned" | "signed"; version: number; returnComment: string | null; hash: string | null; signature: Sig | null; submittedAt: number | null };
const STATUS: Record<Report["status"], string> = { draft: "Черновик", submitted: "Ожидает подписи", returned: "Возвращён на доработку", signed: "Подписан" };

/** The facts block: period and tasks. Read-only everywhere. */
function Facts({ snap }: { snap: Snap }) {
  return <div className="rep-facts">
    <p><b>Принято заданий:</b> {snap.stats.accepted} из {snap.stats.total} ({snap.stats.percent}%){snap.defense.passedAt ? ` · Итоговая защита пройдена${snap.defense.scorePct !== null ? ` (${snap.defense.scorePct}%)` : ""}` : ""}</p>
    {snap.stages.map((s, i) => <div key={i}><h4>{s.title}{s.done ? " ✓" : ""}</h4>
      <ul>{s.tasks.map((t, k) => <li key={k}><span>{t.title}{t.scope === "private" ? " (личное)" : ""}</span> <span className="muted">— {t.state === "accepted" ? `принято${t.acceptedAt ? ` ${date(t.acceptedAt)}` : ""}${t.versions > 1 ? `, версий: ${t.versions}` : ""}` : t.state === "needs_changes" ? "нужны правки" : t.state}</span>{t.link && <> · <a href={t.link} target="_blank" rel="noopener noreferrer">ссылка</a></>}</li>)}</ul></div>)}
  </div>;
}

/* ------------------------------------------------------------------ intern: build the report ----- */
export function ReportCard({ enrollmentId, onStatus }: { enrollmentId: string; onStatus?: () => void }) {
  const [d, setD] = useState<{ forms: Form[]; report: Report | null; preview: Snap; canSubmit: boolean } | null>(null);
  const [formId, setFormId] = useState("practice_report"); const [vals, setVals] = useState<Record<string, string>>({});
  const [msg, setMsg] = useState(""); const [bad, setBad] = useState<string[]>([]); const [busy, setBusy] = useState(false);
  const load = () => get<NonNullable<typeof d>>(`/me/internships/${enrollmentId}/report`).then((r) => { setD(r); if (r.report) { setFormId(r.report.formId); setVals(r.report.sections); } }).catch((e) => setMsg(why(e)));
  useEffect(() => { void load(); }, [enrollmentId]);
  if (!d) return <p className="muted" role="status">{msg || "Загрузка…"}</p>;
  const rep = d.report; const form = d.forms.find((f) => f.id === formId) ?? d.forms[0]!;
  const locked = rep?.status === "submitted" || rep?.status === "signed";
  const save = async () => { setBusy(true); setMsg(""); try { await put(`/me/internships/${enrollmentId}/report`, { formId, sections: vals }); setMsg("Черновик сохранён."); await load(); return true; } catch (e) { setMsg(why(e)); return false; } finally { setBusy(false); } };
  const send = async () => {
    if (!(await save())) return; setBusy(true); setBad([]);
    try { await post(`/me/internships/${enrollmentId}/report/submit`); setMsg("Отчёт отправлен куратору."); await load(); onStatus?.(); }
    catch (e) { setMsg(why(e)); setBad(form.sections.filter((s) => s.kind === "text" && s.required && (vals[s.id] ?? "").length < 20).map((s) => s.id)); }
    finally { setBusy(false); }
  };
  return <div className="rep-card">
    <div className="rep-head"><span className={`intern-chip rep-${rep?.status ?? "draft"}`}>{STATUS[rep?.status ?? "draft"]}{rep && rep.version > 1 ? ` · v${rep.version}` : ""}</span>
      {rep?.status === "signed" && rep.signature && <span className="muted">Подписал(а): {rep.signature.signedByName}, {date(rep.signature.signedAt)}</span>}</div>
    {rep?.status === "returned" && rep.returnComment && <p className="intern-comment" role="note"><b>Комментарий куратора:</b> {rep.returnComment}</p>}
    {!locked && <div className="chips" role="radiogroup" aria-label="Форма отчёта">{d.forms.map((f) => <button key={f.id} type="button" role="radio" aria-checked={formId === f.id} className={`chip ${formId === f.id ? "sel" : ""}`} onClick={() => setFormId(f.id)}>{f.title}</button>)}</div>}
    <p className="muted">{form.description}</p>
    {form.sections.map((s) => <div key={s.id} className="rep-sec">
      <h4>{s.title}{s.required ? <span className="rep-req" title="Обязательно"> *</span> : null}</h4>
      {s.kind === "auto_period" && <p>{date(d.preview.period.from)} – {date(rep?.snapshot?.period.to ?? d.preview.period.to)} <span className="muted">(заполняется автоматически)</span></p>}
      {s.kind === "auto_tasks" && <Facts snap={rep?.snapshot ?? d.preview} />}
      {s.kind === "text" && <><textarea rows={4} disabled={locked} value={vals[s.id] ?? ""} maxLength={4000} aria-invalid={bad.includes(s.id)} onChange={(e) => setVals({ ...vals, [s.id]: e.target.value })} placeholder={s.hint} aria-label={s.title} />
        {!locked && <small className={bad.includes(s.id) ? "err" : "muted"}>{(vals[s.id] ?? "").length}/4000{s.required ? " · не менее 20 символов" : ""}</small>}</>}
      {s.kind === "number" && <><input inputMode="decimal" disabled={locked} value={vals[s.id] ?? ""} onChange={(e) => setVals({ ...vals, [s.id]: e.target.value.replace(/[^0-9.]/g, "") })} aria-label={s.title} />{s.hint && <small className="muted">{s.hint}</small>}</>}
    </div>)}
    {!locked && <div className="intern-actions"><GameButton variant="quiet" icon="tick" disabled={busy} onClick={() => void save()}>Сохранить черновик</GameButton>
      <GameButton variant="primary" icon="arrow" disabled={busy || !d.canSubmit} reason={!d.canSubmit ? "Сначала завершите все этапы" : undefined} onClick={() => void send()}>Отправить куратору</GameButton></div>}
    {!d.canSubmit && !locked && <p className="muted"><Icon name="lock" size={14} /> Отправить отчёт можно после завершения всех этапов. Заполнять его можно уже сейчас.</p>}
    {rep?.status === "signed" && <div className="intern-actions"><a className="gb gb-primary rep-link" href={`#/internship-report/${enrollmentId}`}><Icon name="book" size={16} /> Открыть отчёт для печати</a></div>}
    {msg && <p role="status" className={bad.length ? "err" : "muted"}>{msg}</p>}
  </div>;
}

/* ------------------------------------------------------------------ curator: sign or return ----- */
export function CuratorReport({ internshipId, enrollmentId, onDone }: { internshipId: string; enrollmentId: string; onDone: () => void }) {
  const [d, setD] = useState<{ report: Report | null; form: Form | null } | null>(null); const [comment, setComment] = useState(""); const [err, setErr] = useState("");
  const base = `/internships/${internshipId}/enrollments/${enrollmentId}/report`;
  const load = () => get<NonNullable<typeof d>>(base).then(setD).catch((e) => setErr(why(e)));
  useEffect(() => { void load(); }, [enrollmentId]);
  if (!d) return <p className="muted">{err || "Загрузка…"}</p>;
  const r = d.report;
  if (!r || !d.form) return <p className="muted">Стажёр ещё не отправил отчёт.</p>;
  const act = async (action: "sign" | "return") => { setErr(""); try { await post(`${base}/review`, { action, comment }); setComment(""); await load(); onDone(); } catch (e) { setErr(why(e)); } };
  return <div className="rep-card"><div className="rep-head"><span className={`intern-chip rep-${r.status}`}>{STATUS[r.status]} · версия {r.version}</span>{r.signature && <span className="muted">Подписал(а): {r.signature.signedByName}, {date(r.signature.signedAt)}</span>}</div>
    {d.form.sections.map((s) => <div key={s.id} className="rep-sec"><h4>{s.title}</h4>
      {s.kind === "auto_tasks" && r.snapshot ? <Facts snap={r.snapshot} /> : s.kind === "auto_period" && r.snapshot ? <p>{date(r.snapshot.period.from)} – {date(r.snapshot.period.to)}</p> : <p className="intern-content">{r.sections[s.id] || <span className="muted">—</span>}</p>}</div>)}
    {r.status === "submitted" && <>
      <textarea rows={2} value={comment} onChange={(e) => setComment(e.target.value)} placeholder="Комментарий (обязателен при возврате отчёта)" aria-label="Комментарий" />
      <div className="intern-actions"><GameButton variant="reward" icon="tick" onClick={() => void act("sign")}>Подписать отчёт</GameButton><GameButton variant="quiet" icon="cross" onClick={() => void act("return")}>Вернуть на доработку</GameButton></div>
      <p className="muted"><Hint text="Подпись фиксирует ваше имя, дату и контрольный отпечаток всего отчёта, созданный ключом платформы. Любое последующее изменение текста нарушит проверку." /> Подпись подтверждает, что сведения выше соответствуют работе стажёра.</p></>}
    {err && <p className="err" role="alert">{err}</p>}</div>;
}

/* ------------------------------------------------------------------ printable document ----- */
export function ReportDocument({ id }: { id: string }) {
  const [d, setD] = useState<{ forms: Form[]; report: Report | null } | null>(null); const [err, setErr] = useState("");
  useEffect(() => { get<NonNullable<typeof d>>(`/me/internships/${id}/report`).then(setD).catch((e) => setErr(why(e))); }, [id]);
  if (err) return <p className="err">{err}</p>;
  if (!d) return <p className="muted" role="status">Загрузка…</p>;
  const r = d.report; const form = r && d.forms.find((f) => f.id === r.formId);
  if (!r || !r.snapshot || !form) return <div className="intern-page"><p className="muted">Отчёт ещё не отправлен.</p><a href={`#/internship/${id}`}>Назад</a></div>;
  const url = `${location.origin}${location.pathname}#/report-check/${r.id}`;
  return <div className="intern-page rep-doc-wrap">
    <div className="rep-noprint intern-actions"><a className="intern-back" href={`#/internship/${id}`}><Icon name="back" size={16} /> Назад</a><GameButton variant="primary" icon="book" onClick={() => window.print()}>Распечатать или сохранить в PDF</GameButton></div>
    <article className="report-doc">
      <header><p className="rep-co">{r.snapshot.internship.companyName}</p><h1>{form.title}</h1><p><b>{r.snapshot.intern.name}</b> · {r.snapshot.internship.title}</p></header>
      {form.sections.map((s) => <section key={s.id}><h2>{s.title}</h2>
        {s.kind === "auto_period" ? <p>{date(r.snapshot!.period.from)} – {date(r.snapshot!.period.to)}</p> : s.kind === "auto_tasks" ? <Facts snap={r.snapshot!} /> : <p className="intern-content">{r.sections[s.id] || "—"}{s.kind === "number" && r.sections[s.id] ? " ч (указано стажёром)" : ""}</p>}</section>)}
      <footer className="rep-sign">{r.signature ? <>
         <p><b>Принял(а) и подписал(а): {r.signature.signedByName}</b>, {date(r.signature.signedAt)}</p>
         <p className="rep-mono">Отпечаток отчёта: {r.hash}</p><p className="rep-mono">Ключ подписи: {r.signature.keyId}</p>
         <p>Проверить отчёт: <a href={url}>{url}</a></p></> : <p className="muted">Отчёт ещё не подписан — это черновик для куратора.</p>}</footer>
    </article></div>;
}

/* ------------------------------------------------------------------ public signature check ----- */
export function ReportCheck({ id }: { id: string }) {
  const [v, setV] = useState<any>(null); const [err, setErr] = useState("");
  useEffect(() => { get<any>(`/verify/internship-report/${encodeURIComponent(id)}`).then(setV).catch((e) => setErr(e.message)); }, [id]);
  if (err) return <p className="err">{err}</p>;
  if (!v) return <p className="muted" role="status">Проверяем…</p>;
  return <div className="intern-page"><section className="card" role="status">
    <h1>Проверка отчёта</h1>
    {v.valid ? <><span className="intern-chip st-accepted">Подлинный</span>
      <p>Практический отчёт стажёра <b>{v.intern}</b> по программе «{v.internship}» в компании <b>{v.company}</b>.</p>
      <p>На момент отправки принято заданий: {v.tasksAccepted} из {v.tasksTotal}; итоговая защита {v.defensePassed ? "пройдена" : "ещё не пройдена"}.</p>
      <p>Отчёт подписан пользователем <b>{v.signedBy}</b> {date(v.signedAt)}; после подписания текст не менялся.</p>
      <p className="rep-mono">Отпечаток: {v.hash}</p><p className="rep-mono">Ключ подписи: {v.keyId}</p>
      <p className="muted">Текст отчёта здесь не показывается. Попросите документ у стажёра.</p></>
      : <><span className="intern-chip st-needs_changes">Не подлинный</span><p>{v.reason === "CONTENT_CHANGED" ? "После подписания отчёт изменили." : v.reason === "NOT_SIGNED" || v.reason === "NOT_FOUND" ? "По этой ссылке не найден подписанный отчёт." : "Не удалось проверить подпись."}</p></>}
  </section></div>;
}
