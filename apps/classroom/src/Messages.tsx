// C-8 messaging UI (PLAN-C8): thread list + composer + report/block.
// Bodies live only on the class server; sender never sees safety flags.
import { useEffect, useState } from "react";
import { get, post, put } from "./api";
import { useI18n } from "@saitory/i18n/react";

type Thread = { id: string; kind: "lesson_thread" | "ts_dm"; courseId?: string; lessonId?: string; members: { userId: string; role: string }[] };
type Msg = { id: string; authorUserId: string; authorName?: string; body: string; status: string; deliverAfter: number | null; createdAt: number };
const REASONS = ["grooming", "sexual", "bullying", "other"] as const;

export function Messages({ me }: { me: { user: { id: string }; roles: { kind: string }[] } }) {
  const { t } = useI18n();
  const [threads, setThreads] = useState<Thread[]>([]);
  const [open, setOpen] = useState<Thread | null>(null);
  const [err, setErr] = useState("");
  useEffect(() => { get<{ threads: Thread[] }>("/msg/threads").then((r) => setThreads(r.threads)).catch((e) => setErr(String(e))); }, []);
  if (open) return <ThreadView t0={open} me={me} onBack={() => { setOpen(null); get<{ threads: Thread[] }>("/msg/threads").then((r) => setThreads(r.threads)).catch(() => {}); }} />;
  return <>
    <h1>{t("classroom.msg.h")}</h1>
    {err && <p className="err">{err}</p>}
    {threads.length === 0 && !err && <p className="muted">{t("classroom.msg.empty")}</p>}
    <MessagingSetup me={me} onStarted={() => get<{ threads: Thread[] }>("/msg/threads").then((r) => setThreads(r.threads)).catch(() => {})} />
    {threads.map((th) => (
      <div key={th.id} className="card row" style={{ justifyContent: "space-between" }}>
        <span>{th.kind === "ts_dm" ? t("classroom.msg.dm") : t("classroom.msg.lesson")}{th.lessonId ? ` · ${th.lessonId}` : ""}</span>
        <button onClick={() => setOpen(th)}>{t("classroom.msg.h")}</button>
      </div>
    ))}
  </>;
}

function MessagingSetup({ me, onStarted }: { me: { user: { id: string }; roles: { kind: string }[] }; onStarted: () => void }) {
  const admin = me.roles.some((r) => r.kind === "school_admin" || r.kind === "platform_admin");
  const teacher = me.roles.some((r) => r.kind === "teacher" || admin);
  const [schoolId, setSchoolId] = useState("");
  const [on, setOn] = useState<boolean | null>(null);
  const [students, setStudents] = useState<{ userId: string; alias: string | null }[]>([]);
  const [to, setTo] = useState("");
  const [note, setNote] = useState("");
  useEffect(() => {
    if (!teacher) return;
    get<{ classes: { schoolId: string; messaging?: boolean }[] }>("/me/classes").then(async (r) => {
      const school = r.classes[0];
      if (!school) { setOn(false); return; }
      setSchoolId(school.schoolId);
      setOn(school.messaging === true);
      if (school.messaging) {
        const roster = await get<{ students: { userId: string; alias: string | null }[] }>(`/schools/${school.schoolId}/roster`);
        setStudents(roster.students);
      }
    }).catch(() => setOn(false));
  }, [teacher]);
  if (!teacher || on === null) return null;
  return <div className="card" style={{ marginTop: 12 }}>
    {!on && <p>Сообщения в этой школе выключены. Их может включить администратор школы.</p>}
    {!on && admin && schoolId && <button type="button" onClick={async () => {
      await put(`/schools/${schoolId}/flags`, { flags: { messaging: true } });
      setOn(true);
      const roster = await get<{ students: { userId: string; alias: string | null }[] }>(`/schools/${schoolId}/roster`);
      setStudents(roster.students);
    }}>Включить сообщения для школы</button>}
    {on && <>
      <label>Новое сообщение
        <select aria-label="Ученик" value={to} onChange={(e) => setTo(e.target.value)}>
          <option value="">Выберите ученика</option>
          {students.map((s) => <option key={s.userId} value={s.userId}>{s.alias || s.userId}</option>)}
        </select>
      </label>
      <button type="button" disabled={!to} onClick={async () => {
        try {
          await post("/msg/dm", { userId: to });
          setNote("Переписка открыта.");
          onStarted();
        } catch (e) { setNote((e as Error).message); }
      }}>Начать переписку</button>
    </>}
    {note && <p className="muted">{note}</p>}
  </div>;
}

function ThreadView({ t0, me, onBack }: { t0: Thread; me: { user: { id: string }; roles: { kind: string }[] }; onBack: () => void }) {
  const { t } = useI18n();
  const [msgs, setMsgs] = useState<Msg[]>([]);
  const [body, setBody] = useState("");
  const [err, setErr] = useState("");
  const [note, setNote] = useState("");
  const [reported, setReported] = useState<Record<string, string>>({}); // msgId -> reportId
  const [pendingReport, setPendingReport] = useState<{ m: Msg; reason: string } | null>(null);
  const isStudent = me.roles.some((r) => r.kind === "student");
  const load = () => get<{ messages: Msg[] }>(`/msg/threads/${t0.id}/messages`).then((r) => setMsgs(r.messages)).catch((e) => setErr(String(e)));
  useEffect(() => { load(); }, [t0.id]);
  const send = async () => {
    if (!body.trim()) return;
    try {
      await post(`/msg/threads/${t0.id}/messages`, { body });
      setBody(""); setErr(""); load();
    } catch (e) { setErr(String(e)); }
  };
  const report = async (m: Msg, reason: string, confirm = false) => {
    try {
      const r = await post<{ report: { id: string } }>(`/msg/messages/${m.id}/report`, { reason, ...(confirm ? { confirm: true } : {}) });
      setReported((p) => ({ ...p, [m.id]: r.report.id }));
      setNote(confirm ? t("classroom.msg.freezeSent") : t("classroom.msg.reportDone"));
      setPendingReport(null);
    } catch (e) { setErr(String(e)); }
  };
  const pickReason = (m: Msg, reason: string) => {
    if (reason === "grooming" || reason === "sexual") setPendingReport({ m, reason });
    else void report(m, reason);
  };
  const block = async (teacherId: string) => {
    const rid = Object.values(reported)[0];
    if (!rid) { setErr("report first"); return; }
    try { await post(`/msg/teachers/${teacherId}/block`, { reportId: rid }); setNote(t("classroom.msg.blocked")); }
    catch (e) { setErr(String(e)); }
  };
  const teachers = t0.members.filter((m) => m.role === "teacher");
  return <>
    <p><a href="#/messages" onClick={(e) => { e.preventDefault(); onBack(); }}>{t("classroom.msg.back")}</a></p>
    <div className="card">
      {msgs.map((m) => (
        <div key={m.id} className="row" style={{ justifyContent: "space-between", borderBottom: "1px solid var(--hairline)", padding: "6px 0" }}>
          <span>
            <b className="muted">{m.authorUserId === me.user.id ? "я" : (m.authorName || "Преподаватель")}</b> {m.body}{" "}
            {m.status === "held" && <i className="muted">({t("classroom.msg.held")})</i>}
            {m.status === "held_quiet" && <i className="muted">({t("classroom.msg.quiet")})</i>}
          </span>
          {m.authorUserId !== me.user.id && !reported[m.id] && (
            <select aria-label={t("classroom.msg.report")} defaultValue="" onChange={(e) => { if (e.target.value) pickReason(m, e.target.value); e.target.value = ""; }} title={t("classroom.msg.report")}>
              <option value="" disabled>{t("classroom.msg.pickReason")}</option>
              {REASONS.map((r) => <option key={r} value={r}>{t(`classroom.msg.reason.${r}`)}</option>)}
            </select>
          )}
        </div>
      ))}
      <div className="row" style={{ marginTop: 8 }}>
        <input value={body} onChange={(e) => setBody(e.target.value)} placeholder={t("classroom.msg.placeholder")}
          onKeyDown={(e) => e.key === "Enter" && send()} style={{ flex: 1 }} />
        <button onClick={send}>{t("classroom.msg.send")}</button>
      </div>
    </div>
    {pendingReport && (
      <div className="card" role="alertdialog" aria-labelledby="report-freeze-title">
        <h2 id="report-freeze-title">{t("classroom.msg.freezeTitle")}</h2>
        <p>{pendingReport.reason === "sexual" ? t("classroom.msg.freezeSexual") : t("classroom.msg.freezeGrooming")}</p>
        <div className="row">
          <button type="button" onClick={() => report(pendingReport.m, pendingReport.reason, true)}>{t("classroom.msg.freezeConfirm")}</button>
          <button type="button" className="ghost" onClick={() => setPendingReport(null)}>{t("classroom.msg.freezeCancel")}</button>
        </div>
      </div>
    )}
    {note && <p className="muted">{note}</p>}
    {err && <p className="err">{err}</p>}
    {isStudent && t0.kind === "ts_dm" && teachers[0] && reported && Object.keys(reported).length > 0 && (
      <button className="ghost" onClick={() => block(teachers[0]!.userId)}>{t("classroom.msg.block")}</button>
    )}
    {isStudent && t0.kind === "lesson_thread" && teachers[0] && (
      <button className="ghost" onClick={async () => {
        try { const r = await post<{ thread: Thread }>("/msg/dm", { userId: teachers[0]!.userId }); location.hash = "#/messages"; setNote(""); }
        catch (e) { setErr(String(e)); }
      }}>{t("classroom.msg.dmTeacher")}</button>
    )}
  </>;
}
