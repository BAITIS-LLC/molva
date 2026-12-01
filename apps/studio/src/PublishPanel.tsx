/**
 * Publish the lesson to the Classroom.
 *
 * What it does and does not do is said on the panel: it sends the script with its
 * chapters, captions and quiz, signed with this browser's author key. It does not
 * render a video — that is attached in the Teacher cabinet.
 */
import { useCallback, useEffect, useState } from "react";
import type { DraftFinding, LessonDraft } from "@saitory/lesson-format";
import { useI18n } from "@saitory/i18n/react";
import { ApiError, client, publishLesson, type Published, type Target, type TeacherCourse } from "./publishing";

const KEY_API = "saitory-studio-api";
const KEY_TOKEN = "saitory-token";
/** The Classroom's own session, present when Studio is served from the same origin (/studio/). */
const CLASSROOM_TOKEN = "saitory_token";
const KEY_PUBLISHED = "saitory-studio-published";
const REGIONS = ["us", "eu", "ru", "in", "br", "jp"];

const read = (k: string) => { try { return localStorage.getItem(k) ?? ""; } catch { return ""; } };
const write = (k: string, v: string) => { try { if (v) localStorage.setItem(k, v); else localStorage.removeItem(k); } catch { /* private mode */ } };

export function PublishPanel({ draft, blockers }: { draft: LessonDraft; blockers: DraftFinding[] }) {
  const { t } = useI18n();
  const T = (k: string, p?: Record<string, string | number>) => t(`studio.ed.pub.${k}`, p);
  const [api, setApi] = useState(() => read(KEY_API) || "/api");
  const [token, setToken] = useState(() => read(CLASSROOM_TOKEN) || read(KEY_TOKEN));
  const [who, setWho] = useState<{ name: string; teacher: boolean } | null>(null);
  const [courses, setCourses] = useState<TeacherCourse[]>([]);
  const [published, setPublished] = useState<Published | null>(() => { try { return JSON.parse(read(KEY_PUBLISHED) || "null"); } catch { return null; } });
  const [choice, setChoice] = useState("");
  const [form, setForm] = useState({ region: "in", email: "", password: "" });
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<{ ok: boolean; text: string } | null>(null);

  const refresh = useCallback(async (tok: string) => {
    if (!tok) { setWho(null); setCourses([]); return; }
    const call = client(api, tok);
    try {
      const me = await call<{ user: { displayName?: string; email?: string }; roles: { kind: string }[] }>("GET", "/me");
      const teacher = me.roles.some((r) => r.kind === "teacher");
      setWho({ name: me.user.displayName || me.user.email || "", teacher });
      setCourses(teacher ? (await call<{ courses: TeacherCourse[] }>("GET", "/teacher/dashboard")).courses : []);
    } catch (e) {
      // an expired session is signed out; a network error leaves the form as it is
      if (e instanceof ApiError && e.status === 401) { setToken(""); write(KEY_TOKEN, ""); }
      setWho(null); setCourses([]);
    }
  }, [api]);
  useEffect(() => { void refresh(token); }, [token, refresh]);

  // the lesson published from this draft, if its course is still there
  const live = published && courses.some((c) => c.courseId === published.courseId) ? published : null;
  const value = choice || (live ? "update" : "new");
  const target: Target = value === "update" && live ? { kind: "update", published: live } : value === "new" || value === "update" ? { kind: "new" } : { kind: "course", courseId: value };

  const signIn = async () => {
    setBusy(true); setNote(null);
    try {
      const out = await client(api, "")<{ token: string }>("POST", "/auth/login", form);
      write(KEY_API, api); write(KEY_TOKEN, out.token);
      setToken(out.token); setForm({ ...form, password: "" });
    } catch (e) { setNote({ ok: false, text: e instanceof ApiError && e.status === 429 ? T("tooMany") : T("badLogin") }); }
    finally { setBusy(false); }
  };
  const signOut = () => { write(KEY_TOKEN, ""); setToken(""); setNote(null); };

  const publish = async () => {
    setBusy(true); setNote(null);
    try {
      const out = await publishLesson(api, token, draft, target);
      write(KEY_PUBLISHED, JSON.stringify(out));
      setPublished(out); setChoice("");
      setNote(out.missingFiles?.length
        ? { ok: false, text: T("missingFiles", { names: out.missingFiles.join(", ") }) }
        : { ok: true, text: T(target.kind === "update" ? "updated" : "done", { course: out.courseTitle }) });
      void refresh(token);
    } catch (e) { setNote({ ok: false, text: T("failed", { code: e instanceof ApiError ? e.code : (e as Error).message }) }); }
    finally { setBusy(false); }
  };

  return <section className="ed-card ed-publish" data-testid="ed-publish">
    <h3>{t("studio.editor.publish")}</h3>
    <p className="ed-help">{T("lead")}</p>

    {!who ? <form className="ed-signin" onSubmit={(e) => { e.preventDefault(); void signIn(); }}>
      <p><b>{T("signinH")}</b></p>
      <label className="ed-field ed-narrow">{T("region")}
        <select value={form.region} onChange={(e) => setForm({ ...form, region: e.target.value })}>{REGIONS.map((r) => <option key={r} value={r}>{r.toUpperCase()}</option>)}</select></label>
      <label className="ed-field">{T("email")}<input type="email" autoComplete="username" value={form.email} data-testid="ed-email" onChange={(e) => setForm({ ...form, email: e.target.value })} /></label>
      <label className="ed-field">{T("password")}<input type="password" autoComplete="current-password" value={form.password} data-testid="ed-password" onChange={(e) => setForm({ ...form, password: e.target.value })} /></label>
      <button type="submit" disabled={busy || !form.email || !form.password} data-testid="ed-signin">{T("signin")}</button>
    </form> : !who.teacher ? <p className="ed-warn">{T("notTeacher", { name: who.name })} <button type="button" className="link" onClick={signOut}>{T("signout")}</button></p> : <>
      <p className="ed-help">{T("signedIn", { name: who.name })} <button type="button" className="link" onClick={signOut}>{T("signout")}</button></p>
      <label className="ed-field">{T("where")}
        <select value={value} data-testid="ed-target" onChange={(e) => setChoice(e.target.value)}>
          {live && <option value="update">{T("optUpdate", { course: live.courseTitle })}</option>}
          <option value="new">{T("optNew")}</option>
          {courses.map((c) => <option key={c.courseId} value={c.courseId}>{T("optCourse", { course: c.title, n: c.lessons })}</option>)}
        </select></label>
      <div className="ed-inline">
        <button type="button" disabled={busy || blockers.length > 0} data-testid="ed-publish-btn" onClick={() => void publish()}>{t("studio.editor.publish")}</button>
        {blockers.length > 0 && <span className="ed-warn" data-testid="ed-blocked">{T("blocked", { n: blockers.length })}</span>}
      </div>
    </>}

    {note && <p className={note.ok ? "ed-ok" : "ed-warn"} role="status" data-testid="ed-publish-note">{note.text}</p>}
    <details className="ed-advanced">
      <summary>{T("advanced")}</summary>
      <label className="ed-field">{t("studio.editor.api")}<input value={api} onChange={(e) => setApi(e.target.value)} onBlur={() => { write(KEY_API, api); void refresh(token); }} /></label>
    </details>
  </section>;
}
