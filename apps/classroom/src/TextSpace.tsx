import { useEffect, useState } from "react";
import { useI18n } from "@saitory/i18n/react";
import { get, put } from "./api";
type Space = { id: string; title: string; kind: string; config: { prompt?: string } };
type Session = { id: string; state: { text?: string; advice?: string } };

/** SP-1 text space: writing editor + script-doctor + mentor hints. */
export function TextSpace({ spaceId }: { spaceId: string }) {
  const { t } = useI18n();
  const [space, setSpace] = useState<Space | null>(null);
  const [text, setText] = useState("");
  const [advice, setAdvice] = useState(""); const [err, setErr] = useState("");
  useEffect(() => {
    get<{ space: Space }>(`/spaces/${spaceId}`).then((r) => setSpace(r.space)).catch((e) => setErr(e.message));
    get<{ session: Session }>(`/spaces/${spaceId}/session`).then((r) => { setText(r.session.state.text ?? ""); setAdvice(r.session.state.advice ?? ""); }).catch(() => {});
  }, [spaceId]);
  const save = async () => { try { await put(`/spaces/${spaceId}/session`, { state: { text, advice } }); } catch (e) { setErr((e as Error).message); } };
  const doctor = () => {
    // local heuristic pass — the mentor/AI review is the AI space's job
    const tips: string[] = [];
    if (!text.trim()) tips.push("Start writing — even a rough draft.");
    if (text.length > 0 && text.length < 200) tips.push("Для сценария слишком коротко — напишите хотя бы несколько абзацев.");
    if (text.split("\n").filter((l) => l.startsWith("#")).length === 0) tips.push("Add '#' section headers so chapters can be generated.");
    if (/!{2,}|\?\?/.test(text)) tips.push("Tone check: multiple !? reads unprofessional in narration.");
    setAdvice(tips.join("\n"));
  };
  if (err && !space) return <p className="err">{err}</p>;
  if (!space) return <p className="muted">{t("common.loading")}</p>;
  return <>
    <h1>{space.title}</h1>
    <div className="card">
      <textarea rows={14} style={{ width: "100%" }} placeholder={space.config.prompt ?? t("classroom.space.textPh")} value={text} onChange={(e) => setText(e.target.value)} />
      <div className="row"><button onClick={save}>{t("common.save")}</button><button className="ghost" onClick={doctor}>{t("classroom.space.doctor")}</button></div>
      {advice && <pre className="card" style={{ whiteSpace: "pre-wrap" }}>{advice}</pre>}
    </div>
  </>;
}
