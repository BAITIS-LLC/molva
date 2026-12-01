import { useEffect, useState } from "react";
import { useI18n } from "@saitory/i18n/react";
import { get, post, put } from "./api";
type Space = { id: string; title: string; kind: string; config: { aiBudgetAcu?: number } };
type Session = { id: string; state: { prompts?: string[] } };

/** SP-4 AI space: prompt playground — ai_usage consent first, shared class budget, prompts private. */
export function AiSpace({ spaceId }: { spaceId: string }) {
  const { t } = useI18n();
  const [space, setSpace] = useState<Space | null>(null);
  const [prompt, setPrompt] = useState("");
  const [reply, setReply] = useState(""); const [left, setLeft] = useState<number | null>(null);
  const [consented, setConsented] = useState<boolean | null>(null);
  const [err, setErr] = useState("");
  useEffect(() => {
    get<{ space: Space }>(`/spaces/${spaceId}`).then((r) => setSpace(r.space)).catch((e) => setErr(e.message));
    get<{ session: Session }>(`/spaces/${spaceId}/session`).catch(() => {});
  }, [spaceId]);
  const consent = async () => { try { await post(`/spaces/${spaceId}/ai/consent`, {}); setConsented(true); } catch (e) { setErr((e as Error).message); } };
  const call = async () => {
    setErr("");
    try {
      const r = await post<{ reply: string; budgetLeft: number }>(`/spaces/${spaceId}/ai/call`, { prompt });
      setReply(r.reply); setLeft(r.budgetLeft); setConsented(true);
      await put(`/spaces/${spaceId}/session`, { state: { lastPromptLen: prompt.length } }).catch(() => {});
    } catch (e) {
      const msg = (e as Error).message;
      if (msg.includes("CONSENT") || msg === "403") setConsented(false); else setErr(msg);
    }
  };
  if (err && !space) return <p className="err">{err}</p>;
  if (!space) return <p className="muted">{t("common.loading")}</p>;
  return <>
    <h1>{space.title}</h1>
    <div className="card">
      {consented === false && <p className="err">{t("classroom.space.aiConsentNeeded")} <button onClick={consent}>{t("classroom.space.aiConsent")}</button></p>}
      <textarea rows={4} style={{ width: "100%" }} placeholder={t("classroom.space.aiPh")} value={prompt} onChange={(e) => setPrompt(e.target.value)} />
      <div className="row"><button onClick={call}>{t("classroom.space.aiSend")}</button>
        {left !== null && <span className="muted">{t("classroom.space.aiBudget", { left })}</span>}</div>
      {reply && <pre className="card" style={{ whiteSpace: "pre-wrap" }}>{reply}</pre>}
    </div>
  </>;
}
