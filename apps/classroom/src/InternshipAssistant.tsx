/**
 * AI curator for internships: reminders, a small ask panel for the intern, and a draft
 * helper for the human curator. It explains and reminds; it never accepts or rejects.
 * Server rules: server/classroom/src/internship-ai.ts, docs/ADR-INTERNSHIPS.md.
 */
import { useEffect, useState } from "react";
import { get, post } from "./api";
import { GameButton } from "./game";
import { Icon } from "./icons";

type Nudge = { kind: string; text: string; taskId?: string };
type Turn = { at: number; q: string; a: string; source: "rules" | "model" };
const NUDGE_LABEL: Record<string, string> = { overdue: "Просрочено", due_soon: "Скоро срок", needs_changes: "Нужны правки", waiting_review: "Ждёт проверки", defense_ready: "Защита", report_ready: "Отчёт", next_step: "Дальше" };
const why = (e: unknown) => ((e as Error).message === "AI_CONSENT_REQUIRED" ? "Школа пока не включила для вас помощь ИИ." : (e as Error).message === "AI_QUOTA" ? "Вопросы ассистенту на сегодня закончились. Спросите куратора в чате." : (e as Error).message === "TOO_LONG" ? "Вопрос должен быть короче 500 символов." : (e as Error).message);

/** Reminders for the top of the path. Quiet when there is nothing to say. */
export function Nudges({ enrollmentId, refreshKey }: { enrollmentId: string; refreshKey: unknown }) {
  const [n, setN] = useState<Nudge[]>([]);
  useEffect(() => { get<{ nudges: Nudge[] }>(`/me/internships/${enrollmentId}/ai/nudges`).then((r) => setN(r.nudges)).catch(() => setN([])); }, [enrollmentId, refreshKey]);
  if (!n.length) return null;
  return <section className="card intern-nudges" aria-label="Напоминания"><h2><Icon name="flag" size={18} /> Напоминания</h2>
    <ul>{n.map((x, i) => <li key={i} className={`nudge-${x.kind}`}><span className="intern-chip">{NUDGE_LABEL[x.kind] ?? "Заметка"}</span> {x.text}</li>)}</ul></section>;
}

/** Ask panel. `tasks` are the tasks of stages that are open for this intern. */
export function AssistantCard({ enrollmentId, tasks, history }: { enrollmentId: string; tasks: { id: string; title: string }[]; history: Turn[] }) {
  const [q, setQ] = useState(""); const [taskId, setTaskId] = useState(""); const [busy, setBusy] = useState(false); const [err, setErr] = useState("");
  const [turns, setTurns] = useState<Turn[]>(history);
  const [model, setModel] = useState<{ available: boolean; consent: boolean; schoolConsentMissing?: boolean } | null>(null);
  useEffect(() => { get<{ model: { available: boolean; consent: boolean; schoolConsentMissing?: boolean } }>(`/me/internships/${enrollmentId}/ai/nudges`).then((r) => setModel(r.model)).catch(() => {}); }, [enrollmentId]);
  const ask = async () => {
    setBusy(true); setErr("");
    try {
      const r = await post<{ answer: string; source: "rules" | "model" }>(`/me/internships/${enrollmentId}/ai/ask`, { question: q, ...(taskId ? { taskId } : {}) });
      setTurns([...turns, { at: Date.now(), q, a: r.answer, source: r.source }].slice(-10)); setQ("");
    } catch (e) { setErr(why(e)); } finally { setBusy(false); }
  };
  const consent = async (allow: boolean) => {
    setModel((m) => (m ? { ...m, consent: allow } : m)); // shown at once, undone if the server says no
    try { await post(`/me/internships/${enrollmentId}/ai/consent`, { allow }); } catch (e) { setModel((m) => (m ? { ...m, consent: !allow } : m)); setErr(why(e)); }
  };
  return <details className="card intern-chat-card intern-ai" data-testid="assistant-card"><summary><Icon name="bot" size={18} /> Ассистент</summary>
    <p className="muted">Спрашивайте о задании, критериях, форматах и сроках. Ассистент помогает думать, но не делает работу и не принимает её. Решает только куратор.</p>
    {model?.available && <label className="intern-check"><input type="checkbox" checked={model.consent} onChange={(e) => void consent(e.target.checked)} /> Разрешить ИИ-модели писать ответы. Она видит текст задания и ваш вопрос, но не ваше имя и не других стажёров. Куратор может читать эту переписку.</label>}
    {model && !model.available && <p className="muted"><small>{model.schoolConsentMissing
      ? "Только простые ответы: школа не включила для вас помощь ИИ. Куратор может читать эту переписку."
      : "Только простые ответы: ИИ-модель не подключена. Куратор может читать эту переписку."}</small></p>}
    <ul className="intern-ai-log" aria-live="polite">{turns.map((t, i) => <li key={i}><p className="q"><b>Вы:</b> {t.q}</p><p className="a"><b>Ассистент{t.source === "model" ? " (ИИ)" : ""}:</b> <span className="intern-content">{t.a}</span></p></li>)}</ul>
    <form className="intern-form" onSubmit={(e) => { e.preventDefault(); if (!busy && q.trim()) void ask(); }}>
      <select value={taskId} onChange={(e) => setTaskId(e.target.value)} aria-label="О каком задании"><option value="">О стажировке в целом</option>{tasks.map((t) => <option key={t.id} value={t.id}>{t.title}</option>)}</select>
      <textarea rows={2} maxLength={500} value={q} onChange={(e) => setQ(e.target.value)} placeholder="Например: на что смотрит куратор?" aria-label="Ваш вопрос" />
      <GameButton variant="primary" icon="arrow" disabled={busy || !q.trim()}>Спросить</GameButton>
      {err && <p className="err" role="alert">{err}</p>}
    </form></details>;
}

type Draft = { criteria: Record<string, "likely_met" | "unclear" | "likely_missing">; hints: string[]; comment: string; source: "rules" | "model" };
const MARK: Record<string, string> = { likely_met: "похоже, выполнено", unclear: "проверьте", likely_missing: "похоже, не выполнено" };
/** For the curator: a draft of notes. Nothing is sent to the intern and no status is set. */
export function DraftHelper({ internshipId, submissionId, criteria, onUse }: { internshipId: string; submissionId: string; criteria: { id: string; text: string }[]; onUse: (comment: string, met: Record<string, boolean>) => void }) {
  const [d, setD] = useState<{ draft: Draft; note: string | null } | null>(null); const [busy, setBusy] = useState(false); const [err, setErr] = useState("");
  const run = async () => { setBusy(true); setErr(""); try { setD(await post(`/internships/${internshipId}/submissions/${submissionId}/ai/draft`)); } catch (e) { setErr(why(e)); } finally { setBusy(false); } };
  return <div className="intern-draft">
    <GameButton variant="quiet" icon="spark" disabled={busy} onClick={() => void run()}>{busy ? "Думаю…" : "Черновик с ассистентом"}</GameButton>
    {err && <p className="err" role="alert">{err}</p>}
    {d && <div className="card" role="note"><p><b>Предложение{d.draft.source === "model" ? " (ИИ)" : ""}</b> <small className="muted">Решаете вы. Это не вердикт.</small></p>
      {d.note && <small className="muted">{d.note}</small>}
      <ul>{criteria.map((c) => <li key={c.id}>{c.text} — <i>{MARK[d.draft.criteria[c.id] ?? "unclear"]}</i></li>)}</ul>
      {d.draft.hints.length > 0 && <ul>{d.draft.hints.map((h, i) => <li key={i}>{h}</li>)}</ul>}
      <p className="intern-content">{d.draft.comment}</p>
      <div className="intern-actions"><GameButton variant="primary" icon="tick" onClick={() => onUse(d.draft.comment, Object.fromEntries(criteria.map((c) => [c.id, d.draft.criteria[c.id] === "likely_met"])))}>Взять в комментарий</GameButton></div></div>}
  </div>;
}

/** For the curator: what the intern asked the assistant. */
export function AssistantLog({ turns }: { turns: Turn[] }) {
  if (!turns.length) return null;
  return <details className="intern-chat-card"><summary><Icon name="bot" size={16} /> Переписка с ассистентом ({turns.length})</summary>
    <ul className="intern-ai-log">{turns.map((t, i) => <li key={i}><p className="q"><b>Стажёр:</b> {t.q}</p><p className="a"><b>Ассистент{t.source === "model" ? " (ИИ)" : ""}:</b> <span className="intern-content">{t.a}</span></p></li>)}</ul></details>;
}
