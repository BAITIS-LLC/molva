import { useEffect, useState } from "react";
import { get, post, put } from "./api";
import { useI18n } from "@saitory/i18n/react";
import { BRAND } from "./brand";

interface School { id: string; name: string; region: string; contractFlags: { messaging?: boolean; peerMessaging?: boolean } }
interface RosterRow { userId: string; alias: string | null; ageBand: number; classId: string; hasCode: boolean }
interface AuditRow { id: string; action: string; actorId: string; at: number }

/**
 * School admin screens over the existing API.
 * Messaging policy: teacher↔student inside a class when the school flag is on;
 * classmates only if peerMessaging is on and the age mode (set by a parent) allows it.
 */
export function Admin() {
  const { t, fmtDate } = useI18n();
  const [schools, setSchools] = useState<School[]>([]);
  const [schoolId, setSchoolId] = useState("");
  const [name, setName] = useState("");
  const [className, setClassName] = useState("");
  const [csv, setCsv] = useState("alias,ageBand,classId\n");
  const [roster, setRoster] = useState<RosterRow[]>([]);
  const [audit, setAudit] = useState<AuditRow[]>([]);
  const [note, setNote] = useState("");
  const school = schools.find((s) => s.id === schoolId);
  const load = () => get<{ schools: School[] }>("/schools").then((r) => {
    setSchools(r.schools);
    setSchoolId((id) => id || r.schools[0]?.id || "");
  }).catch((e) => setNote(String(e)));
  useEffect(() => { load(); }, []);
  useEffect(() => {
    if (!schoolId) return;
    get<{ students: RosterRow[] }>(`/schools/${schoolId}/roster`).then((r) => setRoster(r.students)).catch(() => setRoster([]));
    get<{ entries: AuditRow[] }>("/admin/audit").then((r) => setAudit(r.entries)).catch(() => setAudit([]));
  }, [schoolId]);

  return <div>
    <h1>{t("classroom.admin.title")}</h1>
    <p className="muted">{t("classroom.admin.policy")}</p>
    {note && <p className="err">{note}</p>}
    <section className="card">
      <h2>{t("classroom.admin.schools")}</h2>
      <select aria-label={t("classroom.admin.schools")} value={schoolId} onChange={(e) => setSchoolId(e.target.value)}>
        {schools.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
      </select>
      <form onSubmit={async (e) => {
        e.preventDefault();
        const created = await post<{ school: School }>("/schools", { name, region: BRAND.defaultRegion });
        setName("");
        setSchoolId(created.school.id);
        load();
      }}>
        <input aria-label={t("classroom.admin.schoolName")} value={name} onChange={(e) => setName(e.target.value)} />
        <button type="submit">{t("classroom.admin.createSchool")}</button>
      </form>
    </section>
    {school && <>
      <section className="card">
        <h2>{t("classroom.admin.messaging")}</h2>
        <label><input type="checkbox" checked={school.contractFlags.messaging === true} onChange={async (e) => {
          await put(`/schools/${school.id}/flags`, { flags: { messaging: e.target.checked } });
          load();
        }} /> {t("classroom.admin.teacherStudent")}</label>
        <label><input type="checkbox" checked={school.contractFlags.peerMessaging === true} onChange={async (e) => {
          await put(`/schools/${school.id}/flags`, { flags: { peerMessaging: e.target.checked } });
          load();
        }} /> {t("classroom.admin.peers")}</label>
      </section>
      <section className="card">
        <h2>{t("classroom.admin.classes")}</h2>
        <form onSubmit={async (e) => {
          e.preventDefault();
          await post(`/schools/${school.id}/classes`, { name: className });
          setClassName("");
          setNote(t("classroom.admin.saved"));
        }}>
          <input aria-label={t("classroom.admin.classes")} value={className} onChange={(e) => setClassName(e.target.value)} />
          <button type="submit">{t("classroom.admin.addClass")}</button>
        </form>
      </section>
      <section className="card">
        <h2>{t("classroom.admin.roster")}</h2>
        <textarea aria-label={t("classroom.admin.roster")} value={csv} rows={5} onChange={(e) => setCsv(e.target.value)} />
        <button type="button" onClick={async () => {
          const [head, ...rows] = csv.trim().split(/\n/);
          const cols = (head ?? "").split(",").map((s) => s.trim());
          const students = rows.filter(Boolean).map((row) => {
            const cells = row.split(",").map((s) => s.trim());
            const rec: Record<string, string> = {};
            cols.forEach((c, i) => { rec[c] = cells[i] ?? ""; });
            return { alias: rec.alias, ageBand: Number(rec.ageBand), classId: rec.classId, parentEmail: rec.parentEmail || undefined, locale: rec.locale || undefined };
          });
          const out = await post<{ students: { code?: string; parentInvite?: string }[] }>(`/schools/${school.id}/roster`, { students });
          setNote(out.students.map((s) => [s.code, s.parentInvite].filter(Boolean).join(" / ")).join(", "));
          const listed = await get<{ students: RosterRow[] }>(`/schools/${school.id}/roster`);
          setRoster(listed.students);
        }}>{t("classroom.admin.import")}</button>
        {roster.map((s) => <p key={s.userId}>{s.alias} <span className="badge">{s.ageBand}</span>
          <button type="button" onClick={async () => {
            const r = await post<{ code: string }>(`/schools/${school.id}/roster/${s.userId}/reset-code`, {});
            setNote(r.code);
          }}>{t("classroom.admin.code")}</button>
          <button type="button" onClick={async () => {
            await post(`/schools/${school.id}/consents`, { studentId: s.userId, kind: "base", formReceived: true });
            setNote(t("classroom.admin.saved"));
          }}>{t("classroom.admin.consent")}</button>
        </p>)}
      </section>
      <section className="card">
        <h2>{t("classroom.admin.audit")}</h2>
        {audit.slice(0, 20).map((a) => <p key={a.id} className="muted">{fmtDate(a.at)} {a.action}</p>)}
      </section>
    </>}
  </div>;
}
