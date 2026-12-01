/**
 * Saitory Studio — lesson authoring & presenter recording workbench (V-8 / V-9).
 *
 * Interactive workspace exercising every shipped Studio lane piece:
 *   §1 lesson-format — parses & lints the Fountain «Урок» script in the browser
 *   §2 render & moments (L2/L4, V-6) — built MP4 + viseme/blink/gesture timeline + momentsFromManifest (2-min gap & repeat rules)
 *   §3 infographics — chart/scheme/steps cards rendered live
 *   §4 quiz — interactive card from the .quiz.json sidecar
 *   §5 SCORM/xAPI — packaged statements + signed lesson package / zip download
 *   §6 student avatar — L6 constructor with reward cosmetics
 *   §7 avatar recorder (V-9b/V-9c) — in-browser MediaPipe Face+Pose mocap → 3D VRM presenter in procedural sari → .webm recording
 *
 * Recorded .webm/.mp4 videos, lesson summaries, gate tasks, and criteria are uploaded
 * and published into courses via the Classroom Teacher cabinet (apps/classroom/src/Teacher.tsx).
 */
import { useEffect, useMemo, useState } from "react";
import { Hint } from "./Hint";
import { lintLesson } from "@saitory/lesson-format";
import { ChartCard, SchemeCard, StepsCard, type InfographicMap } from "@saitory/infographics";
import {
  AvatarSvg,
  DEFAULT_SPEC,
  COSMETICS,
  applyCosmetic,
  unlockedCosmetics,
  specToJson,
  type AvatarSpec,
} from "@saitory/avatar";
import { useI18n } from "@saitory/i18n/react";
import { momentsFromManifest, MIN_MOMENT_GAP_SEC, type LessonMomentOut } from "@saitory/lesson-package";
import { AvatarRecorder } from "./AvatarRecorder";
import { Editor } from "./Editor";
import { PresenterEditor } from "./PresenterEditor";
import { applyTheme, getTheme, setTheme, type Theme } from "./theme";

const HINT = { color: "var(--neel-muted)", fontSize: 13 };

interface Manifest {
  fps: number; durationFrames: number; title: string;
  visemes?: { frame: number; v: string }[]; blinks?: number[];
  gestures?: { frame: number; g: string }[]; chapters: { title: string }[];
  segments?: { startFrame: number; screen?: { kind: string; args: string } | null }[];
  quizzes?: Record<string, { question: string; options: { id: string; text: string }[]; correct: string; explanation: string }>;
}

function useJson<T>(url: string): T | null {
  const [v, setV] = useState<T | null>(null);
  useEffect(() => { fetch(url).then((r) => r.json()).then(setV).catch(() => {}); }, [url]);
  return v;
}
function useText(url: string): string | null {
  const [v, setV] = useState<string | null>(null);
  useEffect(() => { fetch(url).then((r) => r.text()).then(setV).catch(() => {}); }, [url]);
  return v;
}

/* ---------- §1 lesson format ---------- */
function LessonFormatSection() {
  const { t } = useI18n();
  const src = useText(`${import.meta.env.BASE_URL}lesson-smoke.fountain`);
  const linted = useMemo(() => (src ? lintLesson(src) : null), [src]);
  if (!linted) return <p style={HINT}>{t("studio.loadingLesson")}</p>;
  const { doc, findings } = linted;
  return (
    <div>
      <p style={HINT}>
        {t("studio.metaFmt", { title: doc.meta.title ?? "—", objective: doc.meta.objective ?? "—", beats: doc.beats.length, findings: findings.length })}
      </p>
      <table style={{ width: "100%", fontSize: 13, borderCollapse: "collapse" }}>
        <thead>
          <tr style={{ color: "var(--neel)", textAlign: "start" }}>
            <th style={{ padding: 4 }}>{t("studio.colBeat")}</th><th>{t("studio.colSays")}</th><th>{t("studio.colDirectives")}</th>
          </tr>
        </thead>
        <tbody>
          {doc.beats.map((b) => (
            <tr key={b.line} style={{ borderTop: "1px solid var(--hairline)" }}>
              <td style={{ padding: 4 }}>{b.name}</td>
              <td>{b.says.length}</td>
              <td style={{ color: "var(--neel-muted)" }}>
                {b.directives.map((d) => `[${d.kind}${("args" in d && d.args) ? " " + d.args : ""}]`).join(" ")}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      {findings.length > 0 && (
        <ul className="warn">
          {findings.map((f, i) => <li key={i}>[{f.severity}] {f.code}{f.line ? ` @line ${f.line}` : ""} — {f.message}</li>)}
        </ul>
      )}
    </div>
  );
}

/* ---------- §2 render: video + timeline ---------- */
function TimelineStrip({ m, moments = [] }: { m: Manifest; moments?: LessonMomentOut[] }) {
  const W = 900, H = 72, total = m.durationFrames;
  const X = (f: number) => (f / total) * W;
  return (
    <svg viewBox={`0 0 ${W} ${H}`} width="100%" style={{ background: "var(--night-sky)", borderRadius: 8 }}>
      {m.chapters.map((c, i) => {
        const f = (i / m.chapters.length) * total;
        return <text key={i} x={X(f) + 2} y={16} fontSize={13} fill="var(--on-night)">{c.title}</text>;
      })}
      {(m.visemes ?? []).map((e, i) => (
        <rect key={`v${i}`} x={X(e.frame)} y={24} width={Math.max(1, X((m.visemes![i + 1]?.frame) ?? total) - X(e.frame))}
          height={8} fill={e.v === "X" ? "var(--hairline)" : "var(--mor)"} />
      ))}
      {(m.blinks ?? []).map((f, i) => <rect key={`b${i}`} x={X(f)} y={36} width={2} height={8} fill="var(--on-night)" />)}
      {(m.gestures ?? []).map((e, i) => (
        <g key={`g${i}`}><rect x={X(e.frame)} y={48} width={X(m.fps * 1.6)} height={6} fill="var(--rani)" opacity={0.8} />
          <text x={X(e.frame)} y={68} fontSize={13} fill="var(--on-night)">{e.g}</text></g>
      ))}
      {/* V-6d: moments — the classroom player pauses here */}
      {moments.map((mo) => <g key={mo.id}><rect x={X(mo.atSec * m.fps) - 1.5} y={0} width={3} height={H} fill="var(--genda)" />
        <text x={X(mo.atSec * m.fps) + 4} y={68} fontSize={13} fill="var(--on-night)">{mo.id}</text></g>)}
    </svg>
  );
}
function RenderSection() {
  const { t } = useI18n();
  const m = useJson<Manifest>(`${import.meta.env.BASE_URL}lesson-manifest.json`);
  const mo = useMemo(() => (m?.segments ? momentsFromManifest({ fps: m.fps, durationFrames: m.durationFrames, segments: m.segments, quizzes: m.quizzes ?? {} }) : null), [m]);
  return (
    <div>
      <video src={`${import.meta.env.BASE_URL}smoke.mp4`} controls style={{ width: "100%", maxWidth: 860, borderRadius: 16, background: "var(--night-sky)" }} />
      {m && (
        <>
          <p style={HINT}>
            {t("studio.renderMetaFmt", { title: m.title, sec: (m.durationFrames / m.fps).toFixed(1), fps: m.fps, visemes: m.visemes?.length ?? 0, blinks: m.blinks?.length ?? 0, gestures: m.gestures?.length ?? 0, chapters: m.chapters.map((c) => c.title).join(" → ") })}
          </p>
          <p style={HINT}>{t("studio.animHint")}</p>
          <TimelineStrip m={m} moments={mo?.moments ?? []} />
          {mo && <MomentsPanel mo={mo} />}
        </>
      )}
    </div>
  );
}

/** V-6d: moments of the lesson as the classroom player will see them, with the 2-minute rule. */
function MomentsPanel({ mo }: { mo: ReturnType<typeof momentsFromManifest> }) {
  const { t } = useI18n();
  const fmt = (s: number) => `${Math.floor(s / 60)}:${String(Math.round(s % 60)).padStart(2, "0")}`;
  return (
    <div style={{ marginTop: 10 }}>
      <h3 style={{ fontSize: 17, margin: "8px 0" }}>{t("studio.moments.h", { n: mo.moments.length })}</h3>
      <p style={HINT}>{t("studio.moments.hint", { min: MIN_MOMENT_GAP_SEC / 60 })}</p>
      {mo.moments.length === 0 && <p style={HINT}>{t("studio.moments.none")}</p>}
      <ul style={{ fontSize: 14, margin: 0 }}>
        {mo.moments.map((x) => <li key={x.id}>{fmt(x.atSec)} — <b>{t(`studio.moments.kind.${x.kind}`)}</b>: {x.prompt} <span style={HINT}>({x.options.length} {t("studio.moments.options")})</span></li>)}
      </ul>
      {mo.warnings.map((w, i) => <p key={i} className="warn">⚠ {w.code === "MOMENTS_DENSE"
        ? t("studio.moments.dense", { a: fmt(w.prevAtSec ?? 0), b: fmt(w.atSec ?? 0), min: MIN_MOMENT_GAP_SEC / 60 })
        : w.code === "QUIZ_REPEATED" ? t("studio.moments.repeated", { name: w.name ?? "", at: fmt(w.atSec ?? 0) })
        : t("studio.moments.tooMany")}</p>)}
      {mo.errors.map((e, i) => <p key={i} className="err">✖ {e.code === "MOMENTS_TOO_MANY" ? t("studio.moments.tooMany") : t(`studio.moments.err.${e.code}`, { name: e.name ?? "" })}</p>)}
    </div>
  );
}

/* ---------- §3 infographics ---------- */
function InfographicsSection() {
  const { t } = useI18n();
  const g = useJson<InfographicMap>(`${import.meta.env.BASE_URL}lesson-smoke.graphics.json`);
  if (!g) return <p style={HINT}>{t("studio.loadingGraphics")}</p>;
  return (
    <div style={{ display: "flex", flexWrap: "wrap", gap: 20 }}>
      <SchemeCard data={g.sunlight_scatter as never} width={560} height={300} />
      <ChartCard data={g.scatter_by_color as never} width={560} height={300} />
      <StepsCard data={g.try_it as never} width={560} height={300} />
    </div>
  );
}

/* ---------- §4 quiz ---------- */
type QuizData = { question: string; options: { id: string; text: string }[]; correct: string; explanation: string };
function QuizSection() {
  const { t } = useI18n();
  const map = useJson<Record<string, QuizData>>(`${import.meta.env.BASE_URL}lesson-smoke.quiz.json`);
  const [picked, setPicked] = useState<string | null>(null);
  const key = map ? Object.keys(map)[0] : undefined;
  if (!map || !key) return <p style={HINT}>{t("studio.loadingQuiz")}</p>;
  const quiz = map[key]!;
  return (
    <div className="card" style={{ maxWidth: 560 }}>
      <h3 style={{ margin: 0 }}>{quiz.question}</h3>
      {quiz.options.map((o) => {
        const revealed = picked !== null;
        const isCorrect = o.id === quiz.correct;
        const cls = !revealed ? "" : isCorrect ? " right" : picked === o.id ? " wrong" : "";
        return (
          <button key={o.id} onClick={() => setPicked(o.id)} disabled={revealed} className={`quiz-opt${cls}`}
            style={{ opacity: revealed && !isCorrect && picked !== o.id ? 0.6 : 1 }}>
            {o.id}. {o.text} {revealed && isCorrect ? "✓" : ""}
          </button>
        );
      })}
      {picked && (
        <p className="hint">
          {picked === quiz.correct ? t("studio.quizCorrect") : t("studio.quizWrong")} {quiz.explanation}
        </p>
      )}
    </div>
  );
}

/* ---------- §5 SCORM/xAPI ---------- */
function XapiSection() {
  const { t } = useI18n();
  const stmts = useJson<{ verb?: { id: string } }[]>(`${import.meta.env.BASE_URL}lesson-xapi.json`);
  return (
    <div>
      <p style={HINT}>
        <a href={`${import.meta.env.BASE_URL}lesson-scorm.zip`} >lesson-scorm.zip</a> {t("studio.scormText")}
      </p>
      {stmts && (
        <ol style={{ fontSize: 13 }}>
          {stmts.map((s, i) => <li key={i}>{s.verb?.id?.split("/").pop()}</li>)}
        </ol>
      )}
    </div>
  );
}

/* ---------- §6 avatar ---------- */
function AvatarSection() {
  const { t } = useI18n();
  const [spec, setSpec] = useState<AvatarSpec>({ ...DEFAULT_SPEC });
  const [lessonsDone, setLessonsDone] = useState(3);
  const unlocked = useMemo(() => unlockedCosmetics(lessonsDone), [lessonsDone]);
  return (
    <div className="columns">
      <div className="columns__pane" style={{ alignItems: "center", display: "flex", flexDirection: "column" }}>
        <AvatarSvg spec={spec} size={180} />
        <h3 style={{ marginTop: 8 }}>{spec.name}</h3>
        <code className="mono">{specToJson(spec)}</code>
        <label style={{ marginTop: 14, fontSize: 14 }}>
          {t("studio.lessonsCompleted", { n: lessonsDone })}
          <input type="range" min={0} max={10} value={lessonsDone}
            onChange={(e) => setLessonsDone(Number(e.target.value))} style={{ display: "block", width: 200 }} />
        </label>
      </div>
      <div className="columns__pane">
        <p style={HINT}>{t("studio.cosmeticsHint")}</p>
        <div style={{ display: "flex", flexWrap: "wrap", gap: 8, marginTop: 8 }}>
          {COSMETICS.map((item) => {
            const locked = item.unlockAt > lessonsDone;
            return (
              <button key={item.id} disabled={locked}
                title={locked ? t("studio.unlocksAt", { n: item.unlockAt }) : item.kind}
                onClick={() => { const n = applyCosmetic(spec, item, lessonsDone); if (n) setSpec(n); }} className="chip">
                {item.label}{locked ? ` · ${t("studio.unlocksAt", { n: item.unlockAt })}` : ""}
              </button>
            );
          })}
        </div>
        <p className="hint" style={{ marginTop: 10 }}>{t("studio.unlockedFmt", { a: unlocked.length, b: COSMETICS.length })}</p>
      </div>
    </div>
  );
}

/** V-8: kit top bar — brand, «Studio» tag, Day / Night / Auto (shared with Classroom). */
function StudioBar() {
  const { t } = useI18n();
  const [th, setTh] = useState<Theme | null>(getTheme());
  useEffect(() => { applyTheme(); }, [th]);
  const next: Record<string, Theme | null> = { auto: "day", day: "night", night: null };
  const cur = th ?? "auto";
  return (
    <div className="studio-bar">
      <span className="brand">{t("classroom.brand")}</span><span className="tag">{t("studio.tag")}</span>
      <span className="spacer" />
      <button className="ghost" onClick={() => { const n = next[cur] ?? null; setTheme(n); setTh(getTheme()); }}>
        {t(`classroom.theme.${cur}`)}
      </button>
    </div>
  );
}

export function App() {
  const { t } = useI18n();
  const [mode, setMode] = useState<"edit" | "presenter" | "preview">("edit");
  return (
    <>
    <StudioBar />
    <main className="shell" style={{ maxWidth: 980, margin: "0 auto" }}>
      <header className="shell__header">
        <h1>{t("studio.title")} <Hint text={t("studio.status")} /></h1>
        <div className="row">
          <button type="button" className={mode === "edit" ? "" : "ghost"} onClick={() => setMode("edit")}>{t("studio.editor.tab")}</button>
          <button type="button" className={mode === "presenter" ? "" : "ghost"} onClick={() => setMode("presenter")}>{t("studio.presenter.title")}</button>
          <button type="button" className={mode === "preview" ? "" : "ghost"} onClick={() => setMode("preview")}>{t("studio.editor.previewTab")}</button>
        </div>
      </header>
      {mode === "presenter" ? <PresenterEditor /> : mode === "edit" ? <Editor /> : <>

      <h2 className="sec">{t("studio.s1")} <Hint text={t("studio.s1hint")} /></h2>
      <LessonFormatSection />

      <h2 className="sec">{t("studio.s2")} <Hint text={t("studio.s2hint")} /></h2>
      <RenderSection />

      <h2 className="sec">{t("studio.s3")} <Hint text={t("studio.s3hint")} /></h2>
      <InfographicsSection />

      <h2 className="sec">{t("studio.s4")} <Hint text={t("studio.s4hint")} /></h2>
      <QuizSection />

      <h2 className="sec">{t("studio.s5")} <Hint text={t("studio.s5hint")} /></h2>
      <XapiSection />

      <h2 className="sec">{t("studio.s6")} <Hint text={t("studio.s6hint")} /></h2>
      <AvatarSection />

      <h2 className="sec">{t("studio.s7")} <Hint text={t("studio.s7hint")} /></h2>
      <AvatarRecorder />
      </>}
    </main>
    </>
  );
}
