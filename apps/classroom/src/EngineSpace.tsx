/** SP-5 engine space (ADR-SP D6): status card for engine work.
 *  No engine runtime ships — the card shows the linked `engine://` URI and
 *  last reported status. A `divo-engine/v1` client owns the real protocol;
 *  the teacher can pin the URI via the space config meanwhile. */
import { useState } from "react";
import { put } from "./api";
import { useI18n } from "@saitory/i18n/react";
import { Hint } from "./Hint";

type Space = { id: string; title: string; config: { uri?: string; status?: string; spec?: string } };

export function EngineSpace({ space }: { space: Space }) {
  const { t } = useI18n();
  const [uri, setUri] = useState(space.config.uri ?? "");
  const [msg, setMsg] = useState("");
  const saveUri = async () => {
    try {
      await put(`/spaces/${space.id}`, { config: { ...space.config, uri } });
      setMsg(t("classroom.space.saved"));
    } catch (e) { setMsg((e as Error).message); }
  };
  return <>
    <h1>{space.title} <Hint text={t("classroom.engine.hint")} /></h1>
    <div className="card">
      <p><strong>{t("classroom.engine.uri")}:</strong> {space.config.uri ?? "—"}</p>
      <p><strong>{t("classroom.engine.status")}:</strong> {space.config.status ?? "idle"}</p>
      <div className="row">
        <input style={{ flex: 1 }} value={uri} onChange={(e) => setUri(e.target.value)} placeholder="engine://godot/project/scene" />
        <button className="ghost" onClick={() => void saveUri()}>{t("classroom.engine.link")}</button>
      </div>
      {msg && <p className="muted">{msg}</p>}
    </div>
  </>;
}
