/** SP-2 code space (ADR-SP D3): Monaco editor (MIT) + JS execution inside a
 *  sandboxed iframe (`allow-scripts`, no network/same-origin) with a 3s
 *  wall-clock timeout. Teacher attaches `config.spec` — JS source evaluated in
 *  the same sandbox after the student's code; it must call
 *  `report([{name,pass}...])` to emit autotest results. */
import { Icon } from "./icons";
import { useEffect, useRef, useState } from "react";
import { get, post, put } from "./api";
import { useI18n } from "@saitory/i18n/react";
import * as monaco from "monaco-editor";
import editorWorker from "monaco-editor/esm/vs/editor/editor.worker?worker";

(self as unknown as { MonacoEnvironment: object }).MonacoEnvironment = { getWorker: () => new editorWorker() };

type Space = { id: string; courseId: string; kind: string; title: string; config: { spec?: string } };
import { ThreeSpace } from "./ThreeSpace";
import { EngineSpace } from "./EngineSpace";
import { TextSpace } from "./TextSpace";
import { AiSpace } from "./AiSpace";
type Session = { id: string; state: { code?: string } };

/** The sandbox page: receives {code, spec} by postMessage, answers {logs, error?, results?}. */
// REV-77#5/#6: (a) CSP default-src 'none' — the sandbox can't fetch/XHR/
// websocket anywhere; (b) student code + spec run in ONE function scope so
// the spec sees student top-level consts (two separate `new Function`
// contexts made every spec blind); (c) a real timeout KILLS the run by
// navigating the iframe, it doesn't just report.
const SANDBOX = `<!doctype html><meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-eval'"><script>
const logs = [];
console.log = (...a) => logs.push(a.join(" "));
self.onmessage = (e) => {
  const { code, spec } = e.data;
  const out = { logs: [], error: null, results: null };
  // One shared scope: student's top-level names are visible to the spec's
  // closure — report() is the only injected capability.
  const body = code + "\\n;(" + "(report) => {" + (spec || "report([{name:'spec',pass:false,err:'no spec'}])") + "}" + ")(report);";
  const report = (results) => { out.results = results; };
  try { new Function("report", body)(report); }
  catch (err) { out.error = String(err); }
  out.logs = logs.splice(0);
  if (spec && !out.results) out.results = [{ name: "spec", pass: false, err: out.error ?? "spec never called report()" }];
  parent.postMessage(out, "*");
};
<\/script>`;

export function CodeSpace({ spaceId }: { spaceId: string }) {
  const { t } = useI18n();
  const [space, setSpace] = useState<Space | null>(null);
  const [err, setErr] = useState("");
  const [out, setOut] = useState<{ logs?: string[]; error?: string; results?: { name: string; pass: boolean; err?: string }[] } | null>(null);
  const box = useRef<HTMLDivElement>(null);
  const ed = useRef<monaco.editor.IStandaloneCodeEditor | null>(null);
  const frame = useRef<HTMLIFrameElement | null>(null);
  useEffect(() => {
    get<{ space: Space }>(`/spaces/${spaceId}`).then((r) => setSpace(r.space)).catch((e) => setErr(e.message));
    get<{ session: Session }>(`/spaces/${spaceId}/session`).then((r) => {
      if (ed.current && r.session.state.code) ed.current.setValue(r.session.state.code);
    }).catch(() => {});
  }, [spaceId]);
  useEffect(() => {
    if (box.current && !ed.current) {
      ed.current = monaco.editor.create(box.current, { language: "javascript", theme: "vs-dark", minimap: { enabled: false }, automaticLayout: true, value: "// your code\n" });
    }
  }, [space]);
  const run = (withSpec: boolean) => {
    setOut(null); setErr("");
    const win = frame.current?.contentWindow;
    if (!win || !ed.current) return;
    const timer = setTimeout(() => {
      // actually kill it: navigating the iframe destroys the JS context
      removeEventListener("message", onMsg);
      if (frame.current) frame.current.srcdoc = SANDBOX; // reloads → running script is destroyed
      setOut({ error: "TIMEOUT (3s) — infinite loop? The sandbox was stopped." });
    }, 3000);
    const onMsg = (e: MessageEvent) => {
      if (e.source !== win) return;
      clearTimeout(timer); removeEventListener("message", onMsg);
      setOut(e.data);
    };
    addEventListener("message", onMsg);
    win.postMessage({ code: ed.current.getValue(), spec: withSpec ? space?.config?.spec ?? "" : "" }, "*");
  };
  const save = async () => {
    try { await put(`/spaces/${spaceId}/session`, { state: { code: ed.current?.getValue() ?? "" } }); }
    catch (e) { setErr((e as Error).message); }
  };
  if (err && !space) return <p className="err">{err}</p>;
  if (!space) return <p className="muted">{t("common.loading")}</p>;
  if (space.kind === "3d") return <ThreeSpace spaceId={spaceId} />;
  if (space.kind === "engine") return <EngineSpace space={space} />;
  if (space.kind === "text") return <TextSpace spaceId={spaceId} />;
  if (space.kind === "ai") return <AiSpace spaceId={spaceId} />;
  if (space.kind !== "code") return <p className="muted">{space.kind} space — editor pending</p>;
  return <>
    <h1>{space.title}</h1>
    <div ref={box} style={{ height: 320, border: "1px solid var(--hairline)", borderRadius: 6, marginBottom: ".5rem" }} />
    <div className="row">
      <button onClick={() => run(false)}>{t("classroom.space.run")}</button>
      {space.config?.spec && <button onClick={() => run(true)}>{t("classroom.space.runTests")}</button>}
      <button className="ghost" onClick={save}>{t("classroom.space.save")}</button>
    </div>
    {err && <p className="err">{err}</p>}
    {out && <div className="card">
      {out.error && <p className="err">{out.error}</p>}
      {(out.logs ?? []).map((l, i) => <pre key={i} className="muted" style={{ margin: "2px 0" }}>{l}</pre>)}
      {out.results && out.results.map((r, i) =>
        <p key={i} className={r.pass ? "ok" : "err"} style={{ margin: "2px 0" }}>{r.pass ? <Icon name="tick" size={14} /> : <Icon name="cross" size={14} />} {r.name}{r.err ? ` — ${r.err}` : ""}</p>)}
    </div>}
    {/* sandboxed execution frame: scripts only, no same-origin, no network */}
    <iframe ref={frame} sandbox="allow-scripts" srcDoc={SANDBOX} style={{ display: "none" }} title="sandbox" />
  </>;
}
