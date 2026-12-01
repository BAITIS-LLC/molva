import { useEffect, useState } from "react";
import { get, post, put } from "./api";
import { useI18n } from "@saitory/i18n/react";

interface Child {
  userId: string;
  displayName: string;
  ageBand: number | null;
  ageMode: "under13" | "teen" | "adult";
  policy: { messaging: "off" | "teacher" | "class"; aiTutor: boolean; quietFrom: string; quietTo: string; screenMinutes: number | null; avatarsSocial: boolean };
}

/** Parent home: linked children, progress, and the limits the age mode allows. */
export function Family() {
  const { t } = useI18n();
  const [children, setChildren] = useState<Child[]>([]);
  const [code, setCode] = useState("");
  const [note, setNote] = useState("");
  const [open, setOpen] = useState<string | null>(null);
  const [progress, setProgress] = useState<{ courseTitle: string; state: string }[]>([]);
  const load = () => get<{ children: Child[] }>("/me/children").then((r) => setChildren(r.children)).catch((e) => setNote(String(e)));
  useEffect(() => { load(); }, []);
  return <div>
    <h1>{t("classroom.family.title")}</h1>
    <form onSubmit={async (e) => {
      e.preventDefault();
      try {
        await post("/me/guardian/redeem", { code: code.trim() });
        setCode("");
        setNote(t("classroom.family.linked"));
        load();
      } catch (err) { setNote((err as Error).message); }
    }}>
      <label>{t("classroom.family.redeem")}
        <input value={code} onChange={(e) => setCode(e.target.value)} aria-label={t("classroom.family.redeem")} />
      </label>
      <button type="submit">{t("classroom.family.redeem")}</button>
    </form>
    {note && <p className="muted">{note}</p>}
    {children.length === 0 && <p className="muted">{t("classroom.family.empty")}</p>}
    {children.map((c) => <article key={c.userId} className="card">
      <h2>{c.displayName} <span className="badge">{t(`classroom.family.age.${c.ageMode}`)}</span></h2>
      <p className="muted">{t("classroom.family.messaging")}: {c.policy.messaging}. {t("classroom.family.ai")}: {c.policy.aiTutor ? "on" : "off"}. {t("classroom.family.quiet")}: {c.policy.quietFrom}–{c.policy.quietTo}. {t("classroom.family.screen")}: {c.policy.screenMinutes ?? "—"}</p>
      <div className="row">
        <button type="button" onClick={async () => {
          const next = c.policy.messaging === "off" ? "teacher" : "off";
          await put(`/me/children/${c.userId}/controls`, { messaging: next, aiTutor: c.policy.aiTutor });
          load();
        }}>{t("classroom.family.messaging")}</button>
        <button type="button" onClick={async () => {
          await put(`/me/children/${c.userId}/controls`, { messaging: c.policy.messaging, aiTutor: !c.policy.aiTutor });
          load();
        }}>{t("classroom.family.ai")}</button>
        <button type="button" onClick={async () => {
          setOpen(c.userId);
          const r = await get<{ progress: { courseTitle: string; state: string }[] }>(`/me/children/${c.userId}/progress`);
          setProgress(r.progress);
        }}>{t("classroom.family.progress")}</button>
      </div>
      {open === c.userId && (progress.length === 0
        ? <p className="muted">{t("classroom.family.empty")}</p>
        : progress.map((p, i) => <p key={i}>{p.courseTitle} <span className="badge">{p.state}</span></p>))}
    </article>)}
  </div>;
}
