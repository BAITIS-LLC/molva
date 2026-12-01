import { apiUrl } from "./apiContext";
import { BRAND } from "./brand";
import { TeacherStudio } from "./TeacherStudio";
import { CrawlerLevelEditor } from './CrawlerLevelEditor';
import { DEFAULT_CRAWLER_LEVEL, validateCrawlerLevel } from '@saitory/lesson-format';
/**
 * V-7 Teacher cabinet for the current brand. Human forms instead of raw ids
 * and JSON: courses are picked from lists, publishing is a 3-step wizard
 * (course → lessons → check), a signed lesson package is chosen as a file.
 * Classes: courses of the class, students with prologue results, teams,
 * team quests, coop dungeons, QR cards with an A4 print sheet, and the
 * lesson-room chat of the class. Bestiary per course with list pickers.
 * All data comes from existing endpoints; nothing here ranks students.
 */
import { useEffect, useMemo, useState } from "react";
import QRCode from "qrcode";
import { useI18n } from "@saitory/i18n/react";
import { get, post, put, getToken } from "./api";
import { GameButton } from "./game";
import { Icon, type IconName } from "./icons";
import { Hint } from "./Hint";
import { CreatureArt } from "./creatureart";
import { BattleCardStudio } from "./BattleCardStudio";
import { BOSS_BATTLE_MODES, type BossBattleMode } from '@saitory/lesson-format';
import { TeacherRatings } from "./Growth";
import { SpotBuilder } from "./SpotDifference";

type Dash = { courses: { courseId: string; title: string; status: string; lessons: number; enrollments: number; presenterPreset?: string; discipline?: string | null }[]; published: number; drafts: number };
type CourseFull = { id: string; title: string; status: string; lessons: { id: string; ordinal: number; title: string; durationSec: number; summary?: string; gateTask?: string; criteria?: string[] }[] };
type Cls = { id: string; schoolId: string; name: string; courseIds: string[]; teacherIds: string[] };

const REGIONS = ["in", "us", "eu", "ru", "br", "jp"];
const METRICS = ["complete_lesson", "pass_quiz", "review_cards", "submit_project"] as const;
const fmtMin = (s: number) => `${Math.round(s / 60)} min`;

/** Small section card with an icon heading. */
function useEscape(onClose: () => void) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") { e.preventDefault(); onClose(); } };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);
}

function Section({ icon, title, children, right, id }: { icon: IconName; title: string; children: React.ReactNode; right?: React.ReactNode; id?: string }) {
  return <section className="tc-sec" id={id}>
    <header className="tc-sec-head"><h3><Icon name={icon} />{title}</h3>{right}</header>
    {children}
  </section>;
}

/** Labelled field — label above the control (no placeholder-only inputs). */
function Field({ label, children, hint }: { label: string; children: React.ReactNode; hint?: string }) {
  return <label className="tc-field"><span className="tc-label">{label}{hint && <Hint text={hint} />}</span>{children}</label>;
}

export function Teacher({ me }: { me: any }) {
  const { t } = useI18n();
  // #/teacher?tab=studio opens a tab directly (the Studio's empty state links here)
  const [tab, setTab] = useState<"courses" | "classes" | "studio" | "bestiary" | "cards" | "games" | "ratings" | "gamemaster">(() => (new URLSearchParams(window.location.hash.split("?")[1] ?? "").get("tab") === "studio" ? "studio" : "courses"));
  const [d, setD] = useState<Dash | null>(null); const [err, setErr] = useState("");
  const schoolId: string | undefined = me?.roles?.find((r: any) => r.kind === "teacher" || r.kind === "school_admin")?.scope?.schoolId;
  const load = () => get<Dash>("/teacher/dashboard").then(setD).catch((e) => setErr(e.message));
  useEffect(() => { load(); }, []);
  const tabs: { id: typeof tab; icon: IconName; label: string }[] = [
    { id: "courses", icon: "book", label: t("classroom.tc.tabCourses") },
    { id: "classes", icon: "flag", label: t("classroom.tc.tabClasses") },
    { id: "studio", icon: "eye", label: "Мастерская" },
    { id: "bestiary", icon: "swords", label: t("classroom.tc.tabBestiary") },
    { id: "cards", icon: "cards", label: "Боевые карточки" },
    { id: "games", icon: "sparkle", label: "Мини-игры" },
    { id: "ratings", icon: "insight", label: "Развитие и навыки" },
    { id: "gamemaster", icon: "bolt", label: t("classroom.gm.tabTitle") },
  ];
  return <div className="tc">
    <h1 className="pl-title">{t("classroom.teacher.h1")}</h1>
    <div className="panel" style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12, flexWrap: "wrap", marginBottom: "0.9rem", padding: "0.85rem 1.1rem", border: "1px solid rgba(99,102,241,0.35)", background: "rgba(79,70,229,0.06)" }}>
      <div>
        <b>Импорт курсов <Hint text="Stepik, OpenEdX JSON, SCORM 2004, Moodle XML или план курса. Из материалов формируются ведущий, интерактивные задания, карточки и сражение с боссом." /></b>
      </div>
      <div className="row" style={{ gap: "0.5rem", flexWrap: "wrap" }}>
        <a href="#/world-forge" className="primary" style={{ textDecoration: "none", padding: "0.45rem 0.85rem", borderRadius: 8 }}>
          Создать мир
        </a>
        <a href="#/campaign-architect" className="primary" style={{ textDecoration: "none", padding: "0.45rem 0.85rem", borderRadius: 8 }}>
          Карта
        </a>
        <a href="#/course-import" className="primary" style={{ textDecoration: "none", padding: "0.45rem 0.85rem", borderRadius: 8 }}>
          Импортировать
        </a>
      </div>
    </div>
    {d && <div className="row tc-stats">
      <span className="badge green">{t("classroom.teacher.publishedN", { n: d.published })}</span>
      <span className="badge amber">{t("classroom.teacher.draftsN", { n: d.drafts })}</span></div>}
    <div className="tc-tabs" role="tablist">
      {tabs.map((x) => <button key={x.id} role="tab" aria-selected={tab === x.id} className={`tc-tab ${tab === x.id ? "on" : ""}`} onClick={() => setTab(x.id)}>
        <Icon name={x.icon} size={18} />{x.label}</button>)}
    </div>
    {err && <p className="err">{err}</p>}
    {tab === "courses" && <CoursesTab d={d} reload={load} />}
    {tab === "classes" && (schoolId ? <ClassesTab schoolId={schoolId} d={d} /> : <p className="muted">{t("classroom.tc.noSchool")}</p>)}
    {tab === "studio" && <TeacherStudio courses={d?.courses ?? []} reload={load} />}
    {tab === "bestiary" && <BestiaryTab d={d} schoolId={schoolId} />}
    {tab === "cards" && <BattleCardStudio courses={(d?.courses ?? []).map((course) => ({ courseId: course.courseId, title: course.title }))} />}
    {tab === "games" && <SpotBuilder courses={(d?.courses ?? []).map((course) => ({ courseId: course.courseId, title: course.title }))} />}
    {tab === "ratings" && <TeacherRatings courses={(d?.courses ?? []).map((course) => ({ courseId: course.courseId, title: course.title }))} />}
    {tab === "gamemaster" && <GameMasterTab schoolId={schoolId} d={d} />}
  </div>;
}

/* ============================== Courses ============================== */
function CoursesTab({ d, reload }: { d: Dash | null; reload: () => void }) {
  const { t } = useI18n();
  const [presets, setPresets] = useState<{ id: string; name: string }[]>([]);
  const [wizardFor, setWizardFor] = useState<string>("");
  const [pkgFor, setPkgFor] = useState<string>("");
  const [videoFor, setVideoFor] = useState<string>("");
  const [metaFor, setMetaFor] = useState<string>("");
  const [err, setErr] = useState("");
  useEffect(() => { get<{ presets: any[] }>("/presenter-presets").then((r) => setPresets(r.presets)).catch(() => {}); }, []);
  const setPreset = async (courseId: string, presetId: string) => {
    try { await put(`/courses/${courseId}/presenter`, { presetId }); reload(); } catch (e) { setErr((e as Error).message); }
  };
  return <>
    {err && <p className="err">{err}</p>}
    <div className="tc-grid">
      {d?.courses.map((c) => <article key={c.courseId} className="tc-course">
        <header>
          <span className={`badge ${c.status === "published" ? "green" : "amber"}`}>{c.status === "published" ? t("classroom.tc.statusPublished") : t("classroom.tc.statusDraft")}</span>
          <h4><a href={`#/course/${c.courseId}`}>{c.title}</a></h4>
        </header>
        <p className="tc-meta"><Icon name="book" size={16} />{t("common.lessonsBadge", { n: c.lessons })}<span className="tc-dot" /><Icon name="star" size={16} />{t("classroom.tc.enrolledN", { n: c.enrollments })}</p>
        <Field label={t("classroom.teacher.colPresenter")}>
          <select value={c.presenterPreset ?? "neutral"} onChange={(e) => setPreset(c.courseId, e.target.value)}>
            {presets.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select>
        </Field>
        <div className="row">
          {c.status !== "published" && <GameButton variant="primary" icon="arrow" onClick={() => { setWizardFor(c.courseId); setPkgFor(""); setVideoFor(""); setMetaFor(""); }}>{t("classroom.tc.publishBtn")}</GameButton>}
          {c.status === "published" && c.lessons > 0 && <GameButton variant="quiet" icon="book" onClick={() => { setPkgFor(c.courseId); setWizardFor(""); setVideoFor(""); setMetaFor(""); }}>{t("classroom.tc.uploadBtn")}</GameButton>}
          {c.lessons > 0 && <GameButton variant="quiet" icon="play" onClick={() => { setVideoFor(c.courseId); setPkgFor(""); setWizardFor(""); setMetaFor(""); }}>{t("classroom.tc.videosBtn")}</GameButton>}
          {c.lessons > 0 && <GameButton variant="quiet" icon="compass" onClick={() => { setMetaFor(c.courseId); setVideoFor(""); setPkgFor(""); setWizardFor(""); }}>{t("classroom.tc.lessonsMetaBtn")}</GameButton>}
        </div>
      </article>)}
      <NewCourse onCreated={(id) => { reload(); setWizardFor(id); }} />
    </div>
    {wizardFor && <PublishWizard courseId={wizardFor} drafts={d?.courses.filter((c) => c.status !== "published") ?? []}
      onPick={setWizardFor} onDone={() => { setWizardFor(""); reload(); }} />}
    {pkgFor && <PackageUpload courseId={pkgFor} published={d?.courses.filter((c) => c.status === "published" && c.lessons > 0) ?? []}
      onPick={setPkgFor} onClose={() => setPkgFor("")} />}
    {videoFor && <LessonVideos courseId={videoFor} onClose={() => setVideoFor("")} />}
    {metaFor && <LessonMetaEditor courseId={metaFor} onClose={() => setMetaFor("")} />}
  </>;
}

/** V-9d + Video URL & 3D VRM Avatar Studio: upload any video file OR attach any video URL + create a 3D VRM avatar presenter. */
function LessonVideos({ courseId, onClose }: { courseId: string; onClose: () => void }) {
  const { t } = useI18n();
  useEscape(onClose);
  const [course, setCourse] = useState<CourseFull | null>(null);
  const [videos, setVideos] = useState<Record<string, {
    bytes: number;
    uploadedAt: number;
    externalUrl?: string;
    videoKind?: string;
    embedUrl?: string;
    vrmAvatar?: { outfit: "sari" | "base"; hairStyle: "plait" | "bun"; bindi: boolean; sariColor: string; borderColor: string; blouseColor: string };
    vrmSummary?: { framesAnalyzed: number; fps: number; visemes: unknown[]; blinks: number[]; gestures: { kind: string }[]; synthetic?: boolean };
  }>>({});
  const [busy, setBusy] = useState<{ lessonId: string; pct: number } | null>(null);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  // Video URL & VRM Avatar Studio state
  const [targetLessonId, setTargetLessonId] = useState("");
  const [videoUrl, setVideoUrl] = useState("https://www.youtube.com/watch?v=M7lc1UVf-VE");
  const [outfit, setOutfit] = useState<"sari" | "base">("sari");
  const [hairStyle, setHairStyle] = useState<"plait" | "bun">("plait");
  const [bindi, setBindi] = useState(true);
  const [sariColor, setSariColor] = useState("#b83250");
  const [borderColor, setBorderColor] = useState("#e8b84b");
  const [blouseColor, setBlouseColor] = useState("#2a5c45");
  const [vrmBusy, setVrmBusy] = useState(false);

  const load = () => {
    get<{ course: CourseFull }>(`/courses/${courseId}`).then((r) => {
      setCourse(r.course);
      setTargetLessonId((prev) => prev || r.course.lessons[0]?.id || "");
    }).catch(() => {});
    get<{ videos: { lessonId: string; bytes: number; uploadedAt: number; externalUrl?: string; videoKind?: string; embedUrl?: string; vrmAvatar?: any; vrmSummary?: any }[] }>(`/courses/${courseId}/videos`)
      .then((r) => setVideos(Object.fromEntries(r.videos.map((v) => [v.lessonId, v])))).catch(() => {});
  };
  useEffect(load, [courseId]);
  useEffect(() => {
    const saved = videos[targetLessonId]?.vrmAvatar;
    if (!saved) return;
    setOutfit(saved.outfit);
    setHairStyle(saved.hairStyle);
    setBindi(saved.bindi);
    setSariColor(saved.sariColor);
    setBorderColor(saved.borderColor);
    setBlouseColor(saved.blouseColor);
    const url = videos[targetLessonId]?.externalUrl;
    if (url) setVideoUrl(url);
  }, [videos, targetLessonId]);
  useEffect(() => { document.getElementById("tc-videos")?.scrollIntoView({ block: "start", behavior: "smooth" }); }, [courseId]);

  // raw upload with progress (XHR) — accepts any video container (.mp4, .webm, .mov, .ogg, .mkv, .avi)
  const upload = (lessonId: string, f: File | undefined) => {
    if (!f) return;
    setMsg(null); setBusy({ lessonId, pct: 0 });
    const x = new XMLHttpRequest();
    x.open("POST", apiUrl(`/courses/${courseId}/lessons/${lessonId}/video`));
    x.setRequestHeader("authorization", `Bearer ${getToken()}`);
    x.setRequestHeader("content-type", f.type || "application/octet-stream");
    x.upload.onprogress = (e) => e.lengthComputable && setBusy({ lessonId, pct: Math.round((e.loaded / e.total) * 100) });
    x.onload = () => {
      setBusy(null);
      let code = ""; try { code = JSON.parse(x.responseText).error ?? ""; } catch { /* empty */ }
      if (x.status === 201) { setMsg({ ok: true, text: t("classroom.tc.videoUploaded") }); load(); }
      else setMsg({ ok: false, text: code === "NOT_A_VIDEO" ? t("classroom.tc.videoNotVideo") : code === "TOO_LARGE" ? t("classroom.tc.videoTooLarge") : code || `HTTP ${x.status}` });
    };
    x.onerror = () => { setBusy(null); setMsg({ ok: false, text: t("classroom.tc.videoFailed") }); };
    x.send(f);
  };
  const attachSidecar = async (lessonId: string, f: File | undefined) => {
    if (!f) return;
    setMsg(null);
    try {
      const parsed = JSON.parse(await f.text()) as { chapters?: unknown; captions?: unknown; quiz?: unknown };
      await post(`/courses/${courseId}/lessons/${lessonId}/sidecar`, parsed);
      setMsg({ ok: true, text: "Chapters and captions now follow the video's timings." });
    } catch (e) { setMsg({ ok: false, text: (e as Error).message }); }
  };

  const attachVideoUrlAndVrm = async () => {
    if (!targetLessonId || !videoUrl.trim()) return;
    setMsg(null);
    setVrmBusy(true);
    try {
      await post(`/courses/${courseId}/lessons/${targetLessonId}/video-url`, {
        videoUrl: videoUrl.trim(),
        generateVrm: true,
        avatar: { outfit, hairStyle, bindi, sariColor, borderColor, blouseColor },
      });
      setMsg({ ok: true, text: t("classroom.tc.videoUrlAttached") });
      load();
    } catch (e) {
      setMsg({ ok: false, text: (e as Error).message });
    } finally {
      setVrmBusy(false);
    }
  };

  const remove = async (lessonId: string) => {
    try {
      const r = await fetch(apiUrl(`/courses/${courseId}/lessons/${lessonId}/video`), { method: "DELETE", headers: { authorization: `Bearer ${getToken()}` } });
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      load();
    } catch (e) { setMsg({ ok: false, text: (e as Error).message }); }
  };

  const mb = (b: number) => (b / 1048576).toFixed(1);
  const activeV = targetLessonId ? videos[targetLessonId] : undefined;

  return <Section id="tc-videos" icon="play" title={t("classroom.tc.videosH", { course: course?.title ?? "" })}
    right={<button className="tc-x" aria-label={t("common.dismiss")} onClick={onClose}><Icon name="cross" size={16} /></button>}>
    <Hint text={t("classroom.tc.videosHint")} />
    <ul className="tc-videos">
      {course?.lessons.map((l) => {
        const v = videos[l.id];
        return <li key={l.id}>
          <span className={`tc-vstate ${v ? "on" : ""}`}><Icon name={v ? "tick" : "play"} size={16} /></span>
          <span className="tc-vtitle">{l.ordinal}. {l.title}</span>
          <span className="tc-vmeta">
            {busy?.lessonId === l.id
              ? t("classroom.tc.videoUploading", { pct: busy.pct })
              : v?.externalUrl && v.bytes > 0
                ? `${t("classroom.tc.videoMeta", { mb: mb(v.bytes) })} + ${(v.videoKind ?? "url").toUpperCase()}: ${v.externalUrl.slice(0, 30)}${v.externalUrl.length > 30 ? "…" : ""}`
                : v?.externalUrl
                  ? `${(v.videoKind ?? "url").toUpperCase()}: ${v.externalUrl.slice(0, 42)}${v.externalUrl.length > 42 ? "…" : ""}`
                  : v
                    ? t("classroom.tc.videoMeta", { mb: mb(v.bytes) })
                    : t("classroom.tc.videoNone")}
          </span>
          {v?.vrmSummary && (
            <span className="badge green" data-testid={`tc-vrm-badge-${l.id}`}>
              <Icon name="sparkle" size={12} /> Presenter · generated motion
            </span>
          )}
          <label className="chip tc-vpick">
            <Icon name="arrow" size={14} />{v ? t("classroom.tc.videoReplace") : t("classroom.tc.videoPick")}
            <input type="file" accept="video/*,video/webm,video/mp4,video/quicktime,video/ogg,.webm,.mp4,.mov,.ogg,.ogv,.mkv,.avi" disabled={!!busy} onChange={(e) => upload(l.id, e.target.files?.[0])} />
          </label>
          {/* the renderer writes sidecar.json next to the MP4: chapters and captions at the video's real timings */}
          <label className="chip tc-vpick" title="sidecar.json written by the renderer next to the MP4. It sets the chapters and captions to the video's real timings.">
            <Icon name="compass" size={14} />Timings (sidecar.json)
            <input type="file" accept=".json,application/json" aria-label="Chapters and captions at the video's timings (sidecar.json)" data-testid={`tc-sidecar-${l.id}`} onChange={(e) => { void attachSidecar(l.id, e.target.files?.[0]); e.target.value = ""; }} />
          </label>
          <button type="button" className="chip" onClick={() => setTargetLessonId(l.id)}>
            <Icon name="sparkle" size={14} /> {t("classroom.tc.videoUrlBtn")}
          </button>
          {v && <button className="link" onClick={() => remove(l.id)}>{t("classroom.tc.videoDelete")}</button>}
        </li>;
      })}
    </ul>

    {/* Video URL / Link + 3D VRM Avatar Studio Panel */}
    <div className="tc-vrm-box" data-testid="tc-video-vrm-panel">
      <div className="row" style={{ justifyContent: "space-between", alignItems: "center" }}>
        <h4 className="tc-sub" style={{ margin: 0 }}><Icon name="sparkle" size={16} /> Видео</h4>
        <a href="/studio/" className="chip" data-testid="tc-open-studio-link"><Icon name="play" size={14} /> {t("classroom.tc.openStudioVrm")}</a>
      </div>
      <Hint text={t("classroom.tc.videoUrlHint")} />
      <div className="tc-two">
        <Field label={t("classroom.tc.lesson")}>
          <select data-testid="tc-vrm-lesson-select" value={targetLessonId} onChange={(e) => setTargetLessonId(e.target.value)}>
            {course?.lessons.map((l) => <option key={l.id} value={l.id}>{l.ordinal}. {l.title}</option>)}
          </select>
        </Field>
        <Field label={t("classroom.tc.videoUrlLabel")}>
          <input
            data-testid="tc-video-url-input"
            type="url"
            value={videoUrl}
            onChange={(e) => setVideoUrl(e.target.value)}
            placeholder="https://www.youtube.com/watch?v=... | https://vimeo.com/... | https://.../lesson.mp4"
          />
        </Field>
      </div>
      <div className="chips" style={{ marginBottom: 10 }}>
        <button type="button" className="chip" onClick={() => setVideoUrl("https://www.youtube.com/watch?v=M7lc1UVf-VE")}>Демонстрация YouTube</button>
        <button type="button" className="chip" onClick={() => setVideoUrl("https://vimeo.com/76979871")}>Демонстрация Vimeo</button>
        <button type="button" className="chip" onClick={() => setVideoUrl("https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/ForBiggerBlazes.mp4")}>Direct MP4 Demo</button>
      </div>
      <div className="row" style={{ flexWrap: "wrap", gap: 12, marginBottom: 10 }}>
        <label className="tc-inline-ctl">
          <span>{t("studio.avatar.outfit")}:</span>
          <select data-testid="tc-vrm-outfit" value={outfit} onChange={(e) => setOutfit(e.target.value as "sari" | "base")}>
            <option value="sari">{t("studio.avatar.outfitSari")}</option>
            <option value="base">{t("studio.avatar.outfitBase")}</option>
          </select>
        </label>
        <label className="tc-inline-ctl">
          <span>{t("studio.avatar.hair")}:</span>
          <select data-testid="tc-vrm-hair" value={hairStyle} onChange={(e) => setHairStyle(e.target.value as "plait" | "bun")}>
            <option value="plait">{t("studio.avatar.hairPlait")}</option>
            <option value="bun">{t("studio.avatar.hairBun")}</option>
          </select>
        </label>
        <label className="tc-inline-ctl">
          <span>Sari:</span>
          <input type="color" value={sariColor} onChange={(e) => setSariColor(e.target.value)} aria-label="Цвет одежды" />
        </label>
        <label className="tc-inline-ctl">
          <span>Border:</span>
          <input type="color" value={borderColor} onChange={(e) => setBorderColor(e.target.value)} aria-label="Цвет окантовки" />
        </label>
        <label className="tc-inline-ctl">
          <span>Blouse:</span>
          <input type="color" value={blouseColor} onChange={(e) => setBlouseColor(e.target.value)} aria-label="Цвет верхней одежды" />
        </label>
        <label className="tc-inline-ctl">
          <input type="checkbox" checked={bindi} onChange={(e) => setBindi(e.target.checked)} />
          <span>{t("studio.avatar.bindi")}</span>
        </label>
      </div>
      <div className="row" style={{ alignItems: "center", gap: 12, flexWrap: "wrap" }}>
        <GameButton
          variant="reward"
          icon="sparkle"
          data-testid="tc-attach-video-url-btn"
          disabled={!targetLessonId || !videoUrl.trim() || vrmBusy}
          onClick={attachVideoUrlAndVrm}
        >
          {vrmBusy ? "…" : t("classroom.tc.attachVideoVrmBtn")}
        </GameButton>
        {activeV?.vrmSummary && (
          <div className="tc-vrm-preview-card" data-testid="tc-vrm-preview-card">
            <svg width="46" height="46" viewBox="0 0 64 64" aria-hidden="true" style={{ borderRadius: 10, background: "#1b2234", flexShrink: 0 }}>
              <circle cx="32" cy="22" r="11" fill="#e8b89a" />
              <path d="M21 20 C21 10, 43 10, 43 20 Z" fill="#1a1410" />
              { (activeV.vrmAvatar?.bindi ?? bindi) && <circle cx="32" cy="18" r="1.8" fill={activeV.vrmAvatar?.sariColor ?? sariColor} /> }
              <ellipse cx="32" cy="26" rx="3" ry="1.8" fill="#8b2635" />
              <path d="M16 58 C16 38, 48 38, 48 58 Z" fill={activeV.vrmAvatar?.blouseColor ?? blouseColor} />
              <path d="M18 58 L38 38 L48 58 Z" fill={activeV.vrmAvatar?.sariColor ?? sariColor} stroke={activeV.vrmAvatar?.borderColor ?? borderColor} strokeWidth="2.5" />
            </svg>
            <div>
              <div><strong>Ведущий VRM активен</strong> · {(activeV.videoKind ?? "URL").toUpperCase()}</div>
              <div className="muted" style={{ fontSize: 12 }}>
                The presenter's motion is generated; it does not copy the person in the video. For real lip-sync, record with the webcam in Studio.
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
    {msg && <p className={msg.ok ? "tc-ok" : "err"}>{msg.text}</p>}
  </Section>;
}

function NewCourse({ onCreated }: { onCreated: (id: string) => void }) {
  const { t } = useI18n();
  const [f, setF] = useState({ title: "", description: "", region: BRAND.defaultRegion }); const [err, setErr] = useState("");
  const create = async () => {
    try { const r = await post<{ course: { id: string } }>("/courses", f); setF({ title: "", description: "", region: f.region }); setErr(""); onCreated(r.course.id); }
    catch (e) { setErr((e as Error).message); }
  };
  return <article className="tc-course tc-new">
    <header><h4><Icon name="kite" />{t("classroom.teacher.newCourse")}</h4></header>
    <Field label={t("classroom.teacher.titlePh")}><input value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} /></Field>
    <Field label={t("classroom.teacher.descPh")}><textarea rows={2} value={f.description} onChange={(e) => setF({ ...f, description: e.target.value })} /></Field>
    <Field label={t("classroom.tc.region")}>
      <select value={f.region} onChange={(e) => setF({ ...f, region: e.target.value })}>
        {REGIONS.map((r) => <option key={r} value={r}>{t(`classroom.tc.region.${r}`)}</option>)}</select>
    </Field>
    <GameButton variant="primary" icon="arrow" disabled={!f.title.trim()} onClick={create}>{t("classroom.teacher.createDraft")}</GameButton>
    {err && <p className="err">{err}</p>}
  </article>;
}

/** 3 steps: course → lessons → check & publish. Lessons are rows, not JSON. */
function PublishWizard({ courseId, drafts, onPick, onDone }: { courseId: string; drafts: Dash["courses"]; onPick: (id: string) => void; onDone: () => void }) {
  useEscape(onDone);
  const { t } = useI18n();
  const [step, setStep] = useState(1);
  const [rows, setRows] = useState([{ title: "", minutes: "8", packageUri: "", summary: "", gateTask: "", criteria: "" }]);
  const [err, setErr] = useState("");
  const valid = rows.length > 0 && rows.every((r) => r.title.trim() && Number(r.minutes) > 0);
  const total = rows.reduce((a, r) => a + (Number(r.minutes) || 0), 0);
  const publish = async () => {
    try {
      await post(`/courses/${courseId}/publish`, {
        lessons: rows.map((r) => {
          const criteria = r.criteria.split(/\r?\n/).map((s) => s.trim()).filter(Boolean);
          return {
            title: r.title.trim(),
            durationSec: Math.round(Number(r.minutes) * 60),
            packageUri: r.packageUri.trim() || "pkg://pending",
            ...(r.summary.trim() ? { summary: r.summary.trim() } : {}),
            ...(r.gateTask.trim() ? { gateTask: r.gateTask.trim() } : {}),
            ...(criteria.length ? { criteria } : {}),
          };
        }),
      });
      onDone();
    } catch (e) { setErr((e as Error).message); }
  };
  const set = (i: number, k: "title" | "minutes" | "packageUri" | "summary" | "gateTask" | "criteria", v: string) =>
    setRows(rows.map((r, j) => (j === i ? { ...r, [k]: v } : r)));
  const title = drafts.find((c) => c.courseId === courseId)?.title ?? "";
  useEffect(() => { document.getElementById("tc-wizard")?.scrollIntoView({ block: "start", behavior: "smooth" }); }, [courseId]);
  return <Section id="tc-wizard" icon="arrow" title={t("classroom.teacher.publishCourse")}>
    <ol className="tc-steps">{[1, 2, 3].map((n) => <li key={n} className={step === n ? "on" : step > n ? "done" : ""}>
      <span className="tc-step-n">{step > n ? <Icon name="tick" size={14} /> : n}</span>{t(`classroom.tc.step${n}`)}</li>)}</ol>
    {step === 1 && <>
      <Field label={t("classroom.tc.pickCourse")}>
        <select value={courseId} onChange={(e) => onPick(e.target.value)}>
          {drafts.map((c) => <option key={c.courseId} value={c.courseId}>{c.title}</option>)}</select>
      </Field>
      <GameButton variant="primary" icon="arrow" onClick={() => setStep(2)}>{t("classroom.tc.next")}</GameButton>
    </>}
    {step === 2 && <>
      <p className="muted">{t("classroom.tc.lessonsHint")}</p>
      {rows.map((r, i) => <div key={i} className="tc-lesson-row">
        <span className="tc-ord"><span>{i + 1}</span></span>
        <Field label={t("classroom.tc.lessonTitle")}><input value={r.title} onChange={(e) => set(i, "title", e.target.value)} /></Field>
        <Field label={t("classroom.tc.minutes")}><input type="number" min={1} max={60} value={r.minutes} onChange={(e) => set(i, "minutes", e.target.value)} /></Field>
        <Field label={t("classroom.tc.videoLink")} hint={t("classroom.tc.videoLinkHint")}><input value={r.packageUri} onChange={(e) => set(i, "packageUri", e.target.value)} /></Field>
        <Field label={t("classroom.tc.lessonSummary")}><input value={r.summary} onChange={(e) => set(i, "summary", e.target.value)} /></Field>
        <Field label={t("classroom.tc.gateTask")}><input value={r.gateTask} onChange={(e) => set(i, "gateTask", e.target.value)} /></Field>
        <Field label={t("classroom.tc.criteria")}><textarea rows={2} value={r.criteria} onChange={(e) => set(i, "criteria", e.target.value)} /></Field>
        <button className="tc-x" aria-label={t("classroom.tc.remove")} onClick={() => setRows(rows.filter((_, j) => j !== i))} disabled={rows.length === 1}><Icon name="cross" size={16} /></button>
      </div>)}
      <div className="row">
        <GameButton variant="quiet" icon="kite" onClick={() => setRows([...rows, { title: "", minutes: "8", packageUri: "", summary: "", gateTask: "", criteria: "" }])}>{t("classroom.tc.addLesson")}</GameButton>
        <GameButton variant="primary" icon="arrow" disabled={!valid} reason={valid ? undefined : t("classroom.tc.fillLessons")} onClick={() => setStep(3)}>{t("classroom.tc.next")}</GameButton>
      </div>
    </>}
    {step === 3 && <>
      <p><b>{title}</b> — {t("common.lessonsBadge", { n: rows.length })} · {fmtMin(total * 60)}</p>
      <ol className="tc-review">{rows.map((r, i) => <li key={i}>
        <div>{r.title} <span className="muted">· {r.minutes} min{r.packageUri ? "" : ` · ${t("classroom.tc.videoLater")}`}</span></div>
        {r.summary.trim() && <div className="muted">{r.summary.trim()}</div>}
        {r.gateTask.trim() && <div className="muted"><b>{t("classroom.player.gateTask")}:</b> {r.gateTask.trim()}</div>}
      </li>)}</ol>
      <div className="row">
        <GameButton variant="quiet" onClick={() => setStep(2)}>{t("classroom.tc.back")}</GameButton>
        <GameButton variant="reward" icon="star" onClick={publish}>{t("classroom.teacher.publish")}</GameButton>
      </div>
    </>}
    {err && <p className="err">{err}</p>}
  </Section>;
}

/** View and edit lesson summary, checkpoint task, and acceptance criteria on existing lessons. */
function LessonMetaEditor({ courseId, onClose }: { courseId: string; onClose: () => void }) {
  const { t } = useI18n();
  useEscape(onClose);
  const [course, setCourse] = useState<CourseFull | null>(null);
  const [lessonId, setLessonId] = useState("");
  const [title, setTitle] = useState("");
  const [summary, setSummary] = useState("");
  const [gateTask, setGateTask] = useState("");
  const [criteriaText, setCriteriaText] = useState("");
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const pickLesson = (c: CourseFull | null, id: string) => {
    setLessonId(id);
    const l = c?.lessons.find((x) => x.id === id);
    setTitle(l?.title ?? "");
    setSummary(l?.summary ?? "");
    setGateTask(l?.gateTask ?? "");
    setCriteriaText((l?.criteria ?? []).join("\n"));
  };
  useEffect(() => {
    setCourse(null); setLessonId(""); setMsg(null);
    get<{ course: CourseFull }>(`/courses/${courseId}`).then((r) => {
      setCourse(r.course);
      pickLesson(r.course, r.course.lessons[0]?.id ?? "");
    }).catch(() => {});
  }, [courseId]);
  useEffect(() => { document.getElementById("tc-lesson-meta")?.scrollIntoView({ block: "start", behavior: "smooth" }); }, [courseId]);
  const save = async () => {
    if (!lessonId) return;
    setMsg(null);
    try {
      const criteria = criteriaText.split(/\r?\n/).map((s) => s.trim()).filter(Boolean);
      const r = await put<{ lesson: CourseFull["lessons"][number] }>(`/courses/${courseId}/lessons/${lessonId}`, {
        title: title.trim() || undefined,
        summary: summary.trim() || null,
        gateTask: gateTask.trim() || null,
        criteria,
      });
      const next = course ? { ...course, lessons: course.lessons.map((l) => (l.id === lessonId ? { ...l, ...r.lesson } : l)) } : null;
      setCourse(next);
      setMsg({ ok: true, text: t("classroom.tc.saved") });
    } catch (e) { setMsg({ ok: false, text: (e as Error).message }); }
  };
  const gamifyLesson = async () => {
    if (!lessonId) return;
    setMsg(null);
    try {
      const r = await post<{ summary: string; gateTask: string; criteria: string[]; momentsGenerated: number; cardsGenerated: number }>(
        `/courses/${courseId}/lessons/${lessonId}/gamify`, {}
      );
      setSummary(r.summary);
      setGateTask(r.gateTask);
      setCriteriaText((r.criteria ?? []).join("\n"));
      const next = course ? {
        ...course,
        lessons: course.lessons.map((l) => (l.id === lessonId ? { ...l, summary: r.summary, gateTask: r.gateTask, criteria: r.criteria } : l)),
      } : null;
      setCourse(next);
      setMsg({ ok: true, text: t("classroom.gm.gamifyDone", { moments: r.momentsGenerated, cards: r.cardsGenerated }) });
    } catch (e) { setMsg({ ok: false, text: (e as Error).message }); }
  };
  return <Section id="tc-lesson-meta" icon="compass" title={t("classroom.tc.lessonsMetaH", { course: course?.title ?? "" })}
    right={<button className="tc-x" aria-label={t("common.dismiss")} onClick={onClose}><Icon name="cross" size={16} /></button>}>
    <Hint text={t("classroom.tc.lessonsMetaHint")} />
    <Field label={t("classroom.tc.lesson")}>
      <select value={lessonId} onChange={(e) => { setMsg(null); pickLesson(course, e.target.value); }}>
        {course?.lessons.map((l) => <option key={l.id} value={l.id}>{l.ordinal}. {l.title}</option>)}
      </select>
    </Field>
    {lessonId && <>
      <Field label={t("classroom.tc.lessonTitle")}><input value={title} onChange={(e) => setTitle(e.target.value)} /></Field>
      <Field label={t("classroom.tc.lessonSummary")}><textarea rows={2} value={summary} onChange={(e) => setSummary(e.target.value)} /></Field>
      <Field label={t("classroom.tc.gateTask")}><input value={gateTask} onChange={(e) => setGateTask(e.target.value)} /></Field>
      <Field label={t("classroom.tc.criteria")}><textarea rows={3} value={criteriaText} onChange={(e) => setCriteriaText(e.target.value)} /></Field>
      <div className="row">
        <GameButton variant="primary" icon="tick" disabled={!title.trim()} onClick={save}>{t("classroom.tc.save")}</GameButton>
        <GameButton variant="reward" icon="bolt" onClick={gamifyLesson}>{t("classroom.gm.gamifyBtn")}</GameButton>
      </div>
      <LessonHeatmapView courseId={courseId} lessonId={lessonId} />
    </>}
    {msg && <p className={msg.ok ? "tc-ok" : "err"}>{msg.text}</p>}
  </Section>;
}

/** Signed package = the JSON file Studio exports ({packageUri, manifest, keyId, signature}). */
function PackageUpload({ courseId, published, onPick, onClose }: { courseId: string; published: Dash["courses"]; onPick: (id: string) => void; onClose: () => void }) {
  useEscape(onClose);
  const { t } = useI18n();
  const [course, setCourse] = useState<CourseFull | null>(null); const [lessonId, setLessonId] = useState("");
  const [pkg, setPkg] = useState<any>(null); const [fileName, setFileName] = useState("");
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  useEffect(() => {
    setCourse(null); setLessonId("");
    get<{ course: CourseFull }>(`/courses/${courseId}`).then((r) => { setCourse(r.course); setLessonId(r.course.lessons[0]?.id ?? ""); }).catch(() => {});
  }, [courseId]);
  const onFile = async (f: File | undefined) => {
    setMsg(null); setPkg(null); setFileName(f?.name ?? "");
    if (!f) return;
    try {
      const j = JSON.parse(await f.text());
      if (!j.packageUri || !j.manifest || !j.keyId || !j.signature) throw new Error("shape");
      setPkg(j);
    } catch { setMsg({ ok: false, text: t("classroom.tc.badFile") }); }
  };
  const upload = async () => {
    try {
      const r = await post<{ warnings?: string[] }>(`/courses/${courseId}/packages`, { ...pkg, lessonId });
      setMsg({ ok: true, text: r.warnings?.includes("MOMENTS_DENSE") ? t("classroom.tc.uploadedDense") : t("classroom.tc.uploaded") });
    } catch (e) { setMsg({ ok: false, text: (e as Error).message === "BAD_SIGNATURE" ? t("classroom.tc.badSignature") : (e as Error).message }); }
  };
  useEffect(() => { document.getElementById("tc-upload")?.scrollIntoView({ block: "start", behavior: "smooth" }); }, [courseId]);
  return <Section id="tc-upload" icon="book" title={t("classroom.teacher.uploadPkg")} right={<button className="tc-x" aria-label={t("common.dismiss")} onClick={onClose}><Icon name="cross" size={16} /></button>}>
    <div className="tc-two">
      <Field label={t("classroom.teacher.colCourse")}>
        <select value={courseId} onChange={(e) => onPick(e.target.value)}>{published.map((c) => <option key={c.courseId} value={c.courseId}>{c.title}</option>)}</select>
      </Field>
      <Field label={t("classroom.tc.lesson")}>
        <select value={lessonId} onChange={(e) => setLessonId(e.target.value)}>
          {course?.lessons.map((l) => <option key={l.id} value={l.id}>{l.ordinal}. {l.title}</option>)}</select>
      </Field>
    </div>
    <label className="tc-file">
      <Icon name="book" /><span>{fileName || t("classroom.tc.pickFile")}</span>
      <input type="file" accept=".json,application/json" onChange={(e) => onFile(e.target.files?.[0])} />
    </label>
    <Hint text={t("classroom.tc.fileHint")} />
    {pkg && <p className="muted"><Icon name="tick" size={14} /> {t("classroom.tc.fileOk", { key: String(pkg.keyId).slice(0, 8), moments: Array.isArray(pkg.manifest?.moments) ? pkg.manifest.moments.length : 0 })}</p>}
    <GameButton variant="primary" icon="arrow" disabled={!pkg || !lessonId} onClick={upload}>{t("classroom.teacher.upload")}</GameButton>
    {msg && <p className={msg.ok ? "tc-ok" : "err"}>{msg.text}</p>}
  </Section>;
}

/* ============================== Classes ============================== */
function ClassesTab({ schoolId, d }: { schoolId: string; d: Dash | null }) {
  const { t } = useI18n();
  const [classes, setClasses] = useState<Cls[]>([]); const [cur, setCur] = useState<Cls | null>(null);
  const reloadClasses = () => get<{ classes: Cls[] }>(`/schools/${schoolId}`).then((r) => {
    setClasses(r.classes); setCur((c) => r.classes.find((x) => x.id === c?.id) ?? r.classes[0] ?? null);
  }).catch(() => {});
  useEffect(() => { reloadClasses(); }, [schoolId]);
  if (!classes.length) return <p className="muted">{t("classroom.tc.noClasses")}</p>;
  return <>
    <div className="chips tc-classes">{classes.map((c) => <button key={c.id} className={`chip ${cur?.id === c.id ? "on" : ""}`} onClick={() => setCur(c)}>{c.name}</button>)}</div>
    {cur && <ClassView key={cur.id} schoolId={schoolId} cls={cur} d={d} onChanged={reloadClasses} />}
  </>;
}

function ClassView({ schoolId, cls, d, onChanged }: { schoolId: string; cls: Cls; d: Dash | null; onChanged: () => void }) {
  const { t } = useI18n();
  const base = `/schools/${schoolId}/classes/${cls.id}`;
  const [roster, setRoster] = useState<any[]>([]); const [prologue, setPrologue] = useState<any[]>([]);
  const [boards, setBoards] = useState<{ id: string; label: string }[]>([]); const [schoolProgs, setSchoolProgs] = useState<string[]>([]);
  const [courses, setCourses] = useState<CourseFull[]>([]);
  const [err, setErr] = useState("");
  useEffect(() => {
    get<{ students: any[] }>(`/schools/${schoolId}/roster`).then((r) => setRoster(r.students.filter((s) => s.classId === cls.id))).catch((e) => setErr(e.message));
    get<{ students: any[] }>(`${base}/prologue`).then((r) => setPrologue(r.students)).catch(() => {});
    get<{ boards: { id: string; label: string }[] }>("/boards").then((r) => setBoards(r.boards)).catch(() => {});
    get<{ school: any }>(`/schools/${schoolId}`).then((r) => setSchoolProgs(r.school.programs ?? [])).catch(() => {});
    Promise.all(cls.courseIds.map((id) => get<{ course: CourseFull }>(`/courses/${id}`).then((r) => r.course).catch(() => null)))
      .then((xs) => setCourses(xs.filter(Boolean) as CourseFull[]));
  }, [cls.id, cls.courseIds.join(",")]);
  const nameOf = (uid: string) => roster.find((s) => s.userId === uid)?.alias ?? prologue.find((p) => p.userId === uid)?.displayName ?? "—";
  return <div className="tc-class">
    {err && <p className="err">{err}</p>}
    <ClassCourses base={base} cls={cls} d={d} onChanged={onChanged} />
    <Section icon="eye" title={t("classroom.tc.students", { n: roster.length })}>
      <div className="tc-list">
        {prologue.map((r) => {
          const st = roster.find((s) => s.userId === r.userId);
          return <div key={r.userId} className="tc-student">
            <span className="sq-ava">{(r.displayName ?? "?").slice(0, 1)}</span>
            <div className="tc-student-main">
              <b>{r.displayName ?? "—"}</b>
              <div className="chips">
                {(r.levels as { subject: string; level: number }[]).map((l) => <span key={l.subject} className="badge">{l.subject} {l.level}/5</span>)}
                {!r.levels?.length && <span className="muted">{t("classroom.tc.noPrologue")}</span>}
                {Object.entries(r.conveniences ?? {}).filter(([, v]) => v === true).map(([k]) => <span key={k} className="badge green">{t(`classroom.tc.conv.${k}`)}</span>)}
              </div>
              {r.teacherNote && <p className="muted">{r.teacherNote}</p>}
            </div>
            <Field label={t("classroom.teacher.colProgram")}>
              <select value={st?.program ?? ""} onChange={async (e) => {
                const program = e.target.value || null;
                try { await put(`/schools/${schoolId}/students/${r.userId}/program`, { program }); setRoster((rs) => rs.map((s) => (s.userId === r.userId ? { ...s, program } : s))); }
                catch (er) { setErr((er as Error).message); }
              }}>
                <option value="">{t("classroom.teacher.anyProgram")}</option>
                {(schoolProgs.length ? boards.filter((b) => schoolProgs.includes(b.id)) : boards).map((b) => <option key={b.id} value={b.id}>{b.label}</option>)}
              </select>
            </Field>
          </div>;
        })}
        {!prologue.length && <p className="muted">{t("classroom.tc.noStudents")}</p>}
      </div>
    </Section>
    <Homework base={base} courses={courses} />
    <GameMasterClassPanel classId={cls.id} courses={courses} />
    <Teams base={base} roster={roster} nameOf={nameOf} />
    <Raids base={base} courses={courses} />
    <Dungeons base={base} />
    <QrCards base={base} courses={courses} />
    <RoomChat base={base} />
  </div>;
}

function ClassCourses({ base, cls, d, onChanged }: { base: string; cls: Cls; d: Dash | null; onChanged: () => void }) {
  const { t } = useI18n();
  const mine = (d?.courses ?? []).filter((c) => c.status === "published");
  const [sel, setSel] = useState<string[]>(cls.courseIds); const [msg, setMsg] = useState("");
  const dirty = sel.slice().sort().join() !== cls.courseIds.slice().sort().join();
  const save = async () => {
    try { await put(`${base}/courses`, { courseIds: sel }); setMsg(t("classroom.tc.saved")); onChanged(); } catch (e) { setMsg((e as Error).message); }
  };
  return <Section icon="book" title={t("classroom.tc.classCourses")}>
    <p className="muted">{t("classroom.tc.classCoursesHint")}</p>
    <div className="chips">{mine.map((c) => {
      const on = sel.includes(c.courseId);
      return <button key={c.courseId} className={`chip ${on ? "on" : ""}`} aria-pressed={on} onClick={() => setSel(on ? sel.filter((x) => x !== c.courseId) : [...sel, c.courseId])}>
        {on && <Icon name="tick" size={14} />}{c.title}</button>;
    })}
      {cls.courseIds.filter((id) => !mine.some((c) => c.courseId === id)).map((id) => <span key={id} className="badge">{t("classroom.tc.otherTeacherCourse")}</span>)}
    </div>
    {dirty && <GameButton variant="primary" icon="tick" onClick={save}>{t("classroom.tc.save")}</GameButton>}
    {msg && <p className="muted">{msg}</p>}
  </Section>;
}

function Teams({ base, roster, nameOf }: { base: string; roster: any[]; nameOf: (u: string) => string }) {
  const { t } = useI18n();
  const [teams, setTeams] = useState<any[]>([]); const [quests, setQuests] = useState<any[]>([]);
  const [sel, setSel] = useState<string[]>([]); const [name, setName] = useState("");
  const [q, setQ] = useState({ title: "", metric: "review_cards", goal: 10 }); const [err, setErr] = useState("");
  const load = () => {
    get<{ teams: any[] }>(`${base}/teams`).then((r) => setTeams(r.teams)).catch((e) => setErr(e.message));
    get<{ quests: any[] }>(`${base}/team-quests`).then((r) => setQuests(r.quests)).catch(() => {});
  };
  useEffect(load, [base]);
  const inTeam = (uid: string) => teams.find((tm) => tm.memberUserIds.includes(uid))?.name;
  const createTeam = async () => { try { await post(`${base}/teams`, { name, memberUserIds: sel }); setSel([]); setName(""); setErr(""); load(); } catch (e) { setErr((e as Error).message); } };
  const createQuest = async () => { try { await post(`${base}/team-quests`, { title: q.title, metric: q.metric, goal: q.goal }); setQ({ ...q, title: "" }); setErr(""); load(); } catch (e) { setErr((e as Error).message); } };
  return <>
    <Section icon="flag" title={t("classroom.teams.list")}>
      <div className="tc-grid tc-grid-sm">
        {teams.map((tm) => <div key={tm.id} className="tc-team"><b><Icon name="flag" size={16} />{tm.name}</b>
          <div className="chips">{tm.memberUserIds.map((u: string) => <span key={u} className="badge">{nameOf(u)}</span>)}</div></div>)}
        {!teams.length && <p className="muted">{t("classroom.teams.none")}</p>}
      </div>
      <h4 className="tc-sub">{t("classroom.teams.new")}</h4>
      <Field label={t("classroom.tc.teamName")}><input value={name} onChange={(e) => setName(e.target.value)} /></Field>
      <span className="tc-label">{t("classroom.tc.pickMembers")}</span>
      <div className="chips">{roster.map((s) => {
        const on = sel.includes(s.userId);
        return <button key={s.userId} className={`chip ${on ? "on" : ""}`} aria-pressed={on} onClick={() => setSel(on ? sel.filter((x) => x !== s.userId) : [...sel, s.userId])}>
          {on && <Icon name="tick" size={14} />}{s.alias ?? "—"}{inTeam(s.userId) && <span className="tag">{inTeam(s.userId)}</span>}</button>;
      })}</div>
      <GameButton variant="primary" icon="flag" disabled={!sel.length || !name.trim()} onClick={createTeam}>{t("classroom.teams.create")}</GameButton>
    </Section>
    <Section icon="star" title={t("classroom.teams.quests")}>
      {quests.map((qu) => <div key={qu.id} className="tc-quest">
        <b>{qu.title}</b> <span className="muted">· {t(`classroom.tc.metric.${qu.metric}`)} · {t("classroom.teams.goalFmt", { n: qu.goal })}</span>
        {qu.teams?.map((tt: any) => {
          const pct = Math.min(100, Math.round((tt.total / Math.max(1, qu.goal)) * 100));
          return <div key={tt.teamId} className="tc-qbar"><span>{teams.find((x) => x.id === tt.teamId)?.name ?? "—"}</span>
            <div className="track"><div className="track-fill" style={{ width: `${pct}%` }} /></div><b>{tt.total}/{qu.goal}</b></div>;
        })}
      </div>)}
      {!quests.length && <p className="muted">{t("classroom.tc.noQuests")}</p>}
      <h4 className="tc-sub">{t("classroom.tc.newQuest")}</h4>
      <div className="tc-two">
        <Field label={t("classroom.tc.questTitle")}><input value={q.title} onChange={(e) => setQ({ ...q, title: e.target.value })} /></Field>
        <Field label={t("classroom.tc.metric")}>
          <select value={q.metric} onChange={(e) => setQ({ ...q, metric: e.target.value })}>
            {METRICS.map((m) => <option key={m} value={m}>{t(`classroom.tc.metric.${m}`)}</option>)}</select>
        </Field>
        <Field label={t("classroom.tc.goal")}>
          <div className="tc-stepper">
            <button aria-label="-" onClick={() => setQ({ ...q, goal: Math.max(1, q.goal - 1) })}>−</button>
            <span>{q.goal}</span>
            <button aria-label="+" onClick={() => setQ({ ...q, goal: Math.min(500, q.goal + 1) })}>+</button>
          </div>
        </Field>
      </div>
      <GameButton variant="primary" icon="star" disabled={!q.title.trim()} onClick={createQuest}>{t("classroom.teams.createQuest")}</GameButton>
    </Section>
    {err && <p className="err">{err}</p>}
  </>;
}

/** V-10: course boss battles — each class team fights its own boss over a window of days. */
type RaidQ = { prompt: string; options: string[]; correct: number; hard: boolean };
const emptyQ = (): RaidQ => ({ prompt: "", options: ["", "", ""], correct: 0, hard: false });
function Raids({ base, courses }: { base: string; courses: CourseFull[] }) {
  const { t } = useI18n();
  const [list, setList] = useState<any[]>([]); const [creatures, setCreatures] = useState<{ id: string; name: string }[]>([]);
  const [open, setOpen] = useState(false); const [err, setErr] = useState("");
  const [f, setF] = useState({ courseId: "", creatureId: "", title: "", days: 7, usePool: true, battleMode: 'jrpg' as BossBattleMode, crawlerLevel:structuredClone(DEFAULT_CRAWLER_LEVEL) });
  const [modeSaving,setModeSaving]=useState(false);
  const [qs, setQs] = useState<RaidQ[]>([]);
  const load = () => get<{ raids: any[] }>(`${base}/raids`).then((r) => setList(r.raids)).catch(() => {});
  useEffect(() => { load(); get<{ creatures: any[] }>(`${base}/dungeons/creatures`).then((r) => setCreatures(r.creatures)).catch(() => {}); }, [base]);
  useEffect(() => { if (!f.courseId && courses[0]) setF((x) => ({ ...x, courseId: courses[0]!.id })); }, [courses.length]);
  const qOk = (q: RaidQ) => q.prompt.trim() && q.options.filter((o) => o.trim()).length >= 2 && q.options[q.correct]?.trim();
  const valid = (f.battleMode!=='dungeon-crawler'||validateCrawlerLevel(f.crawlerLevel)) && f.courseId && f.creatureId && qs.every(qOk) && (f.usePool || qs.length > 0);
  const create = async () => {
    try {
      const now = Date.now();
      await post(`${base}/raids`, { courseId: f.courseId, creatureId: f.creatureId, title: f.title, opensAt: now, closesAt: now + f.days * 86400e3, usePool: f.usePool, battleMode:f.battleMode, ...(f.battleMode==='dungeon-crawler'?{crawlerLevel:f.crawlerLevel}:{}),
        questions: qs.map((q) => { const opts = q.options.map((o, i) => ({ o: o.trim(), i })).filter((x) => x.o); return { prompt: q.prompt, options: opts.map((x) => x.o), correct: opts.findIndex((x) => x.i === q.correct), hard: q.hard }; }) });
      setOpen(false); setQs([]); setErr(""); load();
    } catch (e) { const c = (e as Error).message; setErr(c === "NO_QUESTIONS" ? t("classroom.tc.raidNoQuestions") : c === "BANNED_MONSTER" ? t("classroom.tc.banned") : c); }
  };
  const reopen = async (id: string) => { try { await post(`${base}/raids/${id}/reopen`, { closesAt: Date.now() + 3 * 86400e3 }); load(); } catch (e) { setErr((e as Error).message); } };
  const setMode = async(id:string,battleMode:string)=>{setModeSaving(true);try{await put(`${base}/raids/${id}/mode`,{battleMode});setErr('');await load();}catch(e){const code=(e as Error).message;setErr(code==='BATTLE_MODE_LOCKED'?'A team has entered. Create a new battle to choose a different view.':code);await load();}finally{setModeSaving(false);}};
  const signal = async (id: string, kind: "hint" | "ward" | "challenge") => { try { await post(`${base}/raids/${id}/signal`, { kind }); setErr(""); load(); } catch (e) { setErr((e as Error).message); } };
  const setQ = (i: number, q: Partial<RaidQ>) => setQs(qs.map((x, j) => (j === i ? { ...x, ...q } : x)));
  const fmtD = (ms: number) => new Date(ms).toLocaleDateString(undefined, { day: "numeric", month: "short" });
  return <Section icon="swords" title={t("classroom.tc.raids")} right={!open && <GameButton variant="hero" icon="swords" onClick={() => setOpen(true)}>{t("classroom.tc.newRaid")}</GameButton>}>
    <Hint text={t("classroom.tc.raidsHint")} />
    {list.map((r) => <div key={r.id} className="tc-quest">
      <b>{r.title}</b> <span className="muted">· {r.bossName} · {r.open ? t("classroom.tc.raidUntil", { d: fmtD(r.closesAt) }) : t("classroom.tc.raidClosed")} · {t("classroom.tc.raidQuestionsN", { n: r.questions })}</span>
      <Field label={`Режим боя: ${r.title}`}><select value={r.battleMode??'fighting'} disabled={r.parties.length>0||modeSaving} aria-busy={modeSaving} onChange={e=>void setMode(r.id,e.target.value)}>{BOSS_BATTLE_MODES.map(mode=><option key={mode.id} value={mode.id}>{mode.label}</option>)}</select></Field>
      {r.parties.length>0&&<small>Режим боя нельзя изменить после входа команды.</small>}
      {r.parties.map((p: any, i: number) => <div key={i} className="tc-qbar"><span>{p.team ?? t("classroom.tc.raidSolo")}</span>
        <div className="track"><div className="track-fill" style={{ width: `${Math.round(((p.hpMax - p.hpLeft) / Math.max(1, p.hpMax)) * 100)}%` }} /></div>
        <b>{p.won ? t("classroom.tc.raidWon") : t("classroom.raid.hpLeft", { hp: p.hpLeft, max: p.hpMax })}</b></div>)}
      {!r.parties.length && <p className="muted">{t("classroom.tc.raidNobody")}</p>}
      <div className="row"><GameButton variant="quiet" icon="insight" onClick={() => signal(r.id, "hint")}>{t("classroom.raid.useInsight")}</GameButton><GameButton variant="quiet" icon="shield" onClick={() => signal(r.id, "ward")}>{t("classroom.raid.item.shield")}</GameButton><GameButton variant="hero" icon="swords" onClick={() => signal(r.id, "challenge")}>Вызов</GameButton></div>
      {!r.open && <GameButton variant="quiet" icon="arrow" onClick={() => reopen(r.id)}>{t("classroom.tc.raidReopen")}</GameButton>}
    </div>)}
    {!list.length && !open && <p className="muted">{t("classroom.tc.noRaids")}</p>}
    {open && <div className="tc-form">
      <Field label="Режим сражения с боссом"><select value={f.battleMode} onChange={e=>setF({...f,battleMode:e.target.value as BossBattleMode})}>{BOSS_BATTLE_MODES.map((mode,i)=><option key={mode.id} value={mode.id}>{i+1}. {mode.label}</option>)}</select></Field>
      {f.battleMode==='dungeon-crawler'&&<CrawlerLevelEditor value={f.crawlerLevel} onChange={crawlerLevel=>setF({...f,crawlerLevel})}/>}
      <p className="muted">{BOSS_BATTLE_MODES.find(mode=>mode.id===f.battleMode)?.description} Этот режим будет использоваться для всех команд в сражении.</p>
      <div className="tc-two">
        <Field label={t("classroom.teacher.colCourse")}><select value={f.courseId} onChange={(e) => setF({ ...f, courseId: e.target.value })}>
          {courses.map((c) => <option key={c.id} value={c.id}>{c.title}</option>)}</select></Field>
        <Field label={t("classroom.tc.boss")}><select value={f.creatureId} onChange={(e) => setF({ ...f, creatureId: e.target.value })}>
          <option value="">—</option>{creatures.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select></Field>
      </div>
      <div className="tc-two">
        <Field label={t("classroom.tc.raidTitle")}><input value={f.title} placeholder={creatures.find((c) => c.id === f.creatureId)?.name ?? ""} onChange={(e) => setF({ ...f, title: e.target.value })} /></Field>
        <Field label={t("classroom.tc.raidDays")}><div className="tc-stepper">
          <button className="ghost" onClick={() => setF({ ...f, days: Math.max(1, f.days - 1) })}>−</button><span>{f.days}</span>
          <button className="ghost" onClick={() => setF({ ...f, days: Math.min(30, f.days + 1) })}>+</button></div></Field>
      </div>
      <label className="tc-check"><input type="checkbox" checked={f.usePool} onChange={(e) => setF({ ...f, usePool: e.target.checked })} /> {t("classroom.tc.raidPool")}</label>
      {qs.map((q, i) => <div key={i} className="tc-raidq">
        <Field label={t("classroom.tc.raidQ", { n: i + 1 })}><input value={q.prompt} onChange={(e) => setQ(i, { prompt: e.target.value })} /></Field>
        <div className="tc-raidopts">{q.options.map((o, k) => <label key={k} className={`tc-raidopt ${q.correct === k ? "on" : ""}`}>
          <input type="radio" name={`rq${i}`} checked={q.correct === k} onChange={() => setQ(i, { correct: k })} aria-label={t("classroom.tc.raidCorrect")} />
          <input value={o} placeholder={t("classroom.tc.raidOpt", { n: k + 1 })} onChange={(e) => setQ(i, { options: q.options.map((x, j) => (j === k ? e.target.value : x)) })} /></label>)}
          {q.options.length < 4 && <button className="link" onClick={() => setQ(i, { options: [...q.options, ""] })}>{t("classroom.tc.raidAddOpt")}</button>}</div>
        <label className="tc-check"><input type="checkbox" checked={q.hard} onChange={(e) => setQ(i, { hard: e.target.checked })} /> {t("classroom.tc.raidHard")}</label>
        <button className="tc-x" aria-label={t("classroom.tc.remove")} onClick={() => setQs(qs.filter((_, j) => j !== i))}><Icon name="cross" size={16} /></button>
      </div>)}
      <GameButton variant="quiet" icon="swords" onClick={() => setQs([...qs, emptyQ()])}>{t("classroom.tc.raidAddQ")}</GameButton>
      <div className="row">
        <GameButton variant="quiet" onClick={() => setOpen(false)}>{t("common.dismiss")}</GameButton>
        <GameButton variant="hero" icon="swords" disabled={!valid} onClick={create}>{t("classroom.tc.raidCreate")}</GameButton>
      </div>
    </div>}
    {err && <p className="err">{err}</p>}
  </Section>;
}

function Dungeons({ base }: { base: string }) {
  const { t } = useI18n();
  const [list, setList] = useState<any[]>([]); const [creatures, setCreatures] = useState<{ id: string; name: string }[]>([]);
  const [open, setOpen] = useState(false); const [err, setErr] = useState("");
  const [f, setF] = useState({ title: "", bossId: "", bossPrompt: "", bossAnswer: "" });
  const [rooms, setRooms] = useState([{ title: "", prompt: "", answer: "" }]);
  const load = () => get<{ dungeons: any[] }>(`${base}/dungeons`).then((r) => setList(r.dungeons)).catch(() => {});
  useEffect(() => { load(); get<{ creatures: any[] }>(`${base}/dungeons/creatures`).then((r) => setCreatures(r.creatures)).catch(() => {}); }, [base]);
  const valid = f.title.trim() && f.bossId && f.bossPrompt.trim() && f.bossAnswer.trim() && rooms.every((r) => r.title.trim() && r.prompt.trim() && r.answer.trim());
  const create = async () => {
    try {
      await post(`${base}/dungeons`, { title: f.title, rooms, boss: { creatureId: f.bossId, prompt: f.bossPrompt, answer: f.bossAnswer } });
      setF({ title: "", bossId: "", bossPrompt: "", bossAnswer: "" }); setRooms([{ title: "", prompt: "", answer: "" }]); setOpen(false); setErr(""); load();
    } catch (e) { setErr((e as Error).message); }
  };
  const setRoom = (i: number, k: "title" | "prompt" | "answer", v: string) => setRooms(rooms.map((r, j) => (j === i ? { ...r, [k]: v } : r)));
  return <Section icon="door" title={t("classroom.tc.dungeons")} right={!open && <GameButton variant="quiet" icon="door" onClick={() => setOpen(true)}>{t("classroom.tc.newDungeon")}</GameButton>}>
    {list.map((dg) => <div key={dg.id} className="tc-quest">
      <b>{dg.title}</b> <span className="muted">· {t("classroom.tc.roomsN", { n: dg.rooms })} · {t("classroom.tc.boss")}: {dg.boss}</span>
      <div className="tc-qbar"><span>{t("classroom.tc.cleared")}</span>
        <div className="track"><div className="track-fill" style={{ width: `${Math.round((dg.progress.clearedRoomIds.length / Math.max(1, dg.rooms)) * 100)}%` }} /></div>
        <b>{dg.progress.clearedRoomIds.length}/{dg.rooms}{dg.progress.bossCleared ? " + boss" : ""}</b></div>
    </div>)}
    {!list.length && !open && <p className="muted">{t("classroom.tc.noDungeons")}</p>}
    {open && <div className="tc-form">
      <Field label={t("classroom.tc.dungeonTitle")}><input value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} /></Field>
      {rooms.map((r, i) => <div key={i} className="tc-lesson-row">
        <span className="tc-ord"><span>{i + 1}</span></span>
        <Field label={t("classroom.tc.roomTitle")}><input value={r.title} onChange={(e) => setRoom(i, "title", e.target.value)} /></Field>
        <Field label={t("classroom.tc.task")}><input value={r.prompt} onChange={(e) => setRoom(i, "prompt", e.target.value)} /></Field>
        <Field label={t("classroom.tc.answer")}><input value={r.answer} onChange={(e) => setRoom(i, "answer", e.target.value)} /></Field>
        <button className="tc-x" aria-label={t("classroom.tc.remove")} disabled={rooms.length === 1} onClick={() => setRooms(rooms.filter((_, j) => j !== i))}><Icon name="cross" size={16} /></button>
      </div>)}
      <GameButton variant="quiet" icon="door" onClick={() => setRooms([...rooms, { title: "", prompt: "", answer: "" }])}>{t("classroom.tc.addRoom")}</GameButton>
      <div className="tc-two">
        <Field label={t("classroom.tc.boss")}>
          <select value={f.bossId} onChange={(e) => setF({ ...f, bossId: e.target.value })}>
            <option value="">—</option>{creatures.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select>
        </Field>
        <Field label={t("classroom.tc.bossTask")}><input value={f.bossPrompt} onChange={(e) => setF({ ...f, bossPrompt: e.target.value })} /></Field>
        <Field label={t("classroom.tc.answer")}><input value={f.bossAnswer} onChange={(e) => setF({ ...f, bossAnswer: e.target.value })} /></Field>
      </div>
      <div className="row">
        <GameButton variant="quiet" onClick={() => setOpen(false)}>{t("common.dismiss")}</GameButton>
        <GameButton variant="hero" icon="swords" disabled={!valid} onClick={create}>{t("classroom.tc.createDungeon")}</GameButton>
      </div>
    </div>}
    {err && <p className="err">{err === "BANNED_MONSTER" ? t("classroom.tc.banned") : err}</p>}
  </Section>;
}

function QrCards({ base, courses }: { base: string; courses: CourseFull[] }) {
  const { t } = useI18n();
  const [cards, setCards] = useState<any[]>([]); const [quests, setQuests] = useState<any[]>([]); const [err, setErr] = useState("");
  const [f, setF] = useState({ title: "", prompt: "", answer: "", lessonId: "", questId: "" });
  const [sheet, setSheet] = useState<{ title: string; prompt: string; img: string }[] | null>(null);
  const load = () => {
    get<{ cards: any[] }>(`${base}/qr-cards`).then((r) => setCards(r.cards)).catch((e) => setErr(e.message));
    get<{ quests: any[] }>(`${base}/team-quests`).then((r) => setQuests(r.quests)).catch(() => {});
  };
  useEffect(load, [base]);
  const lessons = useMemo(() => courses.flatMap((c) => c.lessons.map((l) => ({ id: l.id, label: `${c.title} · ${l.ordinal}. ${l.title}` }))), [courses]);
  const lessonLabel = (id: string | null) => lessons.find((l) => l.id === id)?.label;
  const create = async () => {
    try {
      const body: any = { title: f.title, prompt: f.prompt, answer: f.answer };
      if (f.lessonId) body.lessonId = f.lessonId;
      if (f.questId) body.questId = f.questId;
      await post(`${base}/qr-cards`, body);
      setF({ ...f, title: "", prompt: "", answer: "" }); setErr(""); load();
    } catch (e) { setErr((e as Error).message); }
  };
  const makeSheet = async () => {
    const rows = await Promise.all(cards.filter((c) => c.payload).map(async (c) => ({ title: c.title, prompt: c.prompt, img: await QRCode.toDataURL(c.payload, { width: 300, margin: 1 }) })));
    setSheet(rows);
    setTimeout(() => window.print(), 300);
  };
  return <Section icon="eye" title={t("classroom.qr.h")} right={cards.length > 0 && <GameButton variant="quiet" icon="book" onClick={makeSheet}>{t("classroom.tc.printSheet")}</GameButton>}>
    <div className="tc-list">{cards.map((c) => <div key={c.id} className="tc-qr">
      <b>{c.title}</b>
      <span className="muted">{c.lessonId ? lessonLabel(c.lessonId) ?? t("classroom.tc.lesson") : quests.find((q) => q.id === c.questId)?.title ?? ""}</span>
      <span className="badge green">{t("classroom.qr.solvesN", { n: c.solves })}</span>
    </div>)}
      {!cards.length && <p className="muted">{t("classroom.qr.none")}</p>}</div>
    <h4 className="tc-sub">{t("classroom.tc.newCard")}</h4>
    <div className="tc-two">
      <Field label={t("classroom.tc.cardTitle")}><input value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} /></Field>
      <Field label={t("classroom.tc.lesson")}>
        <select value={f.lessonId} onChange={(e) => setF({ ...f, lessonId: e.target.value })}>
          <option value="">—</option>{lessons.map((l) => <option key={l.id} value={l.id}>{l.label}</option>)}</select>
      </Field>
      <Field label={t("classroom.tc.orQuest")}>
        <select value={f.questId} onChange={(e) => setF({ ...f, questId: e.target.value })}>
          <option value="">{t("classroom.qr.noQuest")}</option>{quests.map((q) => <option key={q.id} value={q.id}>{q.title}</option>)}</select>
      </Field>
    </div>
    <Field label={t("classroom.tc.task")}><textarea rows={2} value={f.prompt} onChange={(e) => setF({ ...f, prompt: e.target.value })} /></Field>
    <Field label={t("classroom.tc.answer")} hint={t("classroom.tc.answerHint")}><input value={f.answer} onChange={(e) => setF({ ...f, answer: e.target.value })} /></Field>
    <GameButton variant="primary" icon="tick" disabled={!f.title.trim() || !f.prompt.trim() || !f.answer.trim() || (!f.lessonId && !f.questId)}
      reason={!f.lessonId && !f.questId ? t("classroom.tc.needBind") : undefined} onClick={create}>{t("classroom.qr.create")}</GameButton>
    {err && <p className="err">{err}</p>}
    {sheet && <div className="qr-sheet" aria-hidden>
      {sheet.map((c, i) => <div key={i} className="qr-sheet-card"><img src={c.img} alt="" /><b>{c.title}</b><p>{c.prompt}</p></div>)}
    </div>}
  </Section>;
}

/** V-6 lesson-room chat of the class — reported messages first (teacher-only view). */
function RoomChat({ base }: { base: string }) {
  const { t } = useI18n();
  const [msgs, setMsgs] = useState<any[]>([]);
  useEffect(() => { get<{ messages: any[] }>(`${base}/room-chat`).then((r) => setMsgs(r.messages)).catch(() => {}); }, [base]);
  const line = (pid: string) => (["clap", "star", "strong"].includes(pid) ? `[${pid}]` : t(`classroom.chat.p.${pid}`));
  return <Section icon="chat" title={t("classroom.tc.roomChat")}>
    {!msgs.length && <p className="muted">{t("classroom.chat.empty")}</p>}
    <div className="tc-list">{msgs.slice(0, 30).map((m) => <p key={m.id} className={`tc-msg ${m.reported ? "reported" : ""}`}>
      {m.reported && <span className="badge red"><Icon name="flag" size={12} /> {t("classroom.tc.reported")}</span>}
      <b>{m.author ?? m.companionId}</b>{m.tag && <span className="tag">{m.tag}</span>} {line(m.phraseId)} <span className="muted">· {m.team ?? ""}</span></p>)}</div>
  </Section>;
}

/* ============================== Bestiary ============================== */
function BestiaryTab({ d, schoolId }: { d: Dash | null; schoolId: string | undefined }) {
  const { t } = useI18n();
  const mine = d?.courses ?? [];
  const [courseId, setCourseId] = useState(""); const [course, setCourse] = useState<CourseFull | null>(null);
  const [defs, setDefs] = useState<any[]>([]); const [cards, setCards] = useState<any[]>([]); const [bindings, setBindings] = useState<any[]>([]);
  const [dungeons, setDungeons] = useState<{ id: string; title: string }[]>([]);
  const [mode, setMode] = useState<"named" | "original">("named");
  const [f, setF] = useState({ creatureId: "", attack: "", level: 1, spec: "", body: "", head: "", tail: "" });
  const [bind, setBind] = useState<{ cardId: string; targetType: string; targetId: string } | null>(null);
  const [note, setNote] = useState("");
  useEffect(() => { if (!courseId && mine[0]) setCourseId(mine[0].courseId); }, [mine.length]);
  useEffect(() => { get<{ creatures: any[] }>("/bestiary/creatures").then((r) => setDefs(r.creatures)).catch(() => {}); }, []);
  useEffect(() => {
    if (!schoolId) return;
    get<{ classes: Cls[] }>(`/schools/${schoolId}`).then(async (r) => {
      const all = await Promise.all(r.classes.map((c) => get<{ dungeons: any[] }>(`/schools/${schoolId}/classes/${c.id}/dungeons`).then((x) => x.dungeons.map((dg) => ({ id: dg.id, title: `${c.name} · ${dg.title}` }))).catch(() => [])));
      setDungeons(all.flat());
    }).catch(() => {});
  }, [schoolId]);
  const reload = () => {
    if (!courseId) return;
    get<{ course: CourseFull }>(`/courses/${courseId}`).then((r) => setCourse(r.course)).catch(() => {});
    get<{ cards: any[]; bindings: any[] }>(`/courses/${courseId}/bestiary`).then((r) => { setCards(r.cards); setBindings(r.bindings); }).catch(() => {});
  };
  useEffect(reload, [courseId]);
  const create = async () => {
    try {
      const payload: any = mode === "named"
        ? { creatureId: f.creatureId, attack: f.attack, level: f.level, ...(f.spec ? { specialization: f.spec } : {}) }
        : { parts: { body: f.body, head: f.head, tail: f.tail }, attack: f.attack, level: f.level, ...(f.spec ? { specialization: f.spec } : {}) };
      await post(`/courses/${courseId}/bestiary`, payload);
      setNote(""); setF({ ...f, attack: "", spec: "" }); reload();
    } catch (e) { setNote((e as Error).message); }
  };
  const doBind = async () => {
    if (!bind) return;
    try { await post(`/courses/${courseId}/bestiary/${bind.cardId}/bind`, { targetType: bind.targetType, targetId: bind.targetId }); setBind(null); setNote(""); reload(); }
    catch (e) { setNote((e as Error).message); }
  };
  const targets = bind?.targetType === "dungeon" ? dungeons : (course?.lessons ?? []).map((l) => ({ id: l.id, title: `${l.ordinal}. ${l.title}` }));
  const targetName = (b: any) => (b.targetType === "dungeon" ? dungeons.find((x) => x.id === b.targetId)?.title : course?.lessons.find((l) => l.id === b.targetId)?.title) ?? "—";
  if (!mine.length) return <p className="muted">{t("classroom.tc.noCourses")}</p>;
  return <>
    <Field label={t("classroom.teacher.colCourse")}>
      <select value={courseId} onChange={(e) => setCourseId(e.target.value)}>{mine.map((c) => <option key={c.courseId} value={c.courseId}>{c.title}</option>)}</select>
    </Field>
    <Section icon="swords" title={t("classroom.bestiary.h")}>
      <div className="tc-grid tc-grid-sm">
        {cards.map((c) => <div key={c.id} className={`tc-creature ${c.kind}`}>
          <CreatureArt creatureId={c.creatureId ?? c.id} name={c.name} size={160} label={c.name} className="tc-creature-art" />
          <header><b>{c.name}</b></header>
          <p className="muted">{c.kind === "named" ? t("classroom.bestiary.named") : t("classroom.bestiary.original")} · {t("classroom.tc.levelN", { n: c.level })}</p>
          <p>{c.attack}</p>
          <div className="chips">{bindings.filter((b) => b.cardId === c.id).map((b) => <span key={b.id} className="badge green">{t(`classroom.tc.target.${b.targetType}`)}: {targetName(b)}</span>)}</div>
          <GameButton variant="quiet" icon="swords" onClick={() => setBind({ cardId: c.id, targetType: "exam", targetId: "" })}>{t("classroom.bestiary.bind")}</GameButton>
        </div>)}
        {!cards.length && <p className="muted">{t("classroom.bestiary.empty")}</p>}
      </div>
      {bind && <div className="tc-form">
        <h4 className="tc-sub">{t("classroom.bestiary.bindTo")}: {cards.find((c) => c.id === bind.cardId)?.name}</h4>
        <div className="tc-two">
          <Field label={t("classroom.tc.targetType")}>
            <select value={bind.targetType} onChange={(e) => setBind({ ...bind, targetType: e.target.value, targetId: "" })}>
              {["exam", "quiz", "final", "dungeon"].map((x) => <option key={x} value={x}>{t(`classroom.tc.target.${x}`)}</option>)}</select>
          </Field>
          <Field label={t("classroom.tc.target")}>
            <select value={bind.targetId} onChange={(e) => setBind({ ...bind, targetId: e.target.value })}>
              <option value="">—</option>{targets.map((x) => <option key={x.id} value={x.id}>{x.title}</option>)}</select>
          </Field>
        </div>
        <Hint text={t("classroom.tc.loreHint")} />
        <div className="row">
          <GameButton variant="quiet" onClick={() => setBind(null)}>{t("common.dismiss")}</GameButton>
          <GameButton variant="hero" icon="swords" disabled={!bind.targetId} onClick={doBind}>{t("classroom.bestiary.bind")}</GameButton>
        </div>
      </div>}
      <h4 className="tc-sub">{t("classroom.tc.newCreature")}</h4>
      <div className="chips">
        <button className={`chip ${mode === "named" ? "on" : ""}`} onClick={() => setMode("named")}>{t("classroom.bestiary.named")}</button>
        <button className={`chip ${mode === "original" ? "on" : ""}`} onClick={() => setMode("original")}>{t("classroom.bestiary.original")}</button>
      </div>
      {mode === "named"
        ? <Field label={t("classroom.tc.creature")} hint={defs.find((x) => x.id === f.creatureId)?.mechanics}>
            <select value={f.creatureId} onChange={(e) => setF({ ...f, creatureId: e.target.value })}>
              <option value="">—</option>{defs.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</select>
          </Field>
        : <div className="tc-two">
            <Field label={t("classroom.tc.partBody")}><input value={f.body} onChange={(e) => setF({ ...f, body: e.target.value })} /></Field>
            <Field label={t("classroom.tc.partHead")}><input value={f.head} onChange={(e) => setF({ ...f, head: e.target.value })} /></Field>
            <Field label={t("classroom.tc.partTail")}><input value={f.tail} onChange={(e) => setF({ ...f, tail: e.target.value })} /></Field>
          </div>}
      <Field label={t("classroom.tc.attack")} hint={t("classroom.tc.attackHint")}><input value={f.attack} onChange={(e) => setF({ ...f, attack: e.target.value })} /></Field>
      <div className="tc-two">
        <Field label={t("classroom.tc.level")}>
          <select value={f.level} onChange={(e) => setF({ ...f, level: Number(e.target.value) })}>{Array.from({ length: 10 }, (_, i) => i + 1).map((n) => <option key={n} value={n}>{n}</option>)}</select>
        </Field>
        <Field label={t("classroom.tc.spec")}><input value={f.spec} onChange={(e) => setF({ ...f, spec: e.target.value })} /></Field>
      </div>
      <GameButton variant="primary" icon="swords" disabled={!f.attack.trim() || (mode === "named" ? !f.creatureId : !(f.body && f.head && f.tail))} onClick={create}>{t("classroom.bestiary.create")}</GameButton>
      {note && <p className="err">{note}</p>}
    </Section>
  </>;
}

/* ---------- V-11 Homework (class teacher) ---------- */
type HwA = { id: string; kind: "lesson" | "quiz" | "review" | "custom"; title: string; courseId: string | null; lessonId: string | null; lessonTitle: string | null;
  cards: number | null; text: string | null; dueAt: string; reward: string | null; done: number; toReview: number; of: number };
const HW_KINDS = ["lesson", "quiz", "review", "custom"] as const;
const REWARDS = ["", "potion", "shield", "insight"] as const;
const inDays = (n: number) => new Date(Date.now() + n * 86_400_000).toISOString().slice(0, 10);

function Homework({ base, courses }: { base: string; courses: CourseFull[] }) {
  const { t } = useI18n();
  const [list, setList] = useState<HwA[]>([]); const [open, setOpen] = useState<string | null>(null);
  const [kind, setKind] = useState<HwA["kind"]>("lesson"); const [title, setTitle] = useState("");
  const [courseId, setCourseId] = useState(""); const [lessonId, setLessonId] = useState("");
  const [cards, setCards] = useState(10); const [text, setText] = useState("");
  const [dueAt, setDueAt] = useState(inDays(7)); const [reward, setReward] = useState<string>("potion");
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const load = () => get<{ assignments: HwA[] }>(`${base}/homework`).then((r) => setList(r.assignments)).catch(() => {});
  useEffect(() => { load(); }, [base]);
  useEffect(() => { if (!courseId && courses[0]) { setCourseId(courses[0].id); setLessonId(courses[0].lessons[0]?.id ?? ""); } }, [courses]);
  const course = courses.find((c) => c.id === courseId);
  const create = async () => {
    try {
      await post(`${base}/homework`, { kind, title, courseId, lessonId, cards, text, dueAt, reward: reward || null });
      setMsg({ ok: true, text: t("classroom.hw.tc.created") }); setTitle(""); setText(""); load();
    } catch (e) {
      const c = (e as Error).message;
      setMsg({ ok: false, text: ["BAD_KIND", "BAD_DUE", "BAD_REWARD", "BAD_LESSON", "BAD_CARDS", "BAD_TEXT", "BAD_TITLE"].includes(c) ? t(`classroom.hw.tc.err.${c}`) : c });
    }
  };
  const del = async (id: string) => {
    try { await fetch(apiUrl(`${base}/homework/${id}`), { method: "DELETE", headers: { authorization: `Bearer ${getToken()}` } }); load(); } catch { /* keep */ }
  };
  const kindLabel = (a: HwA) => a.title || (a.kind === "review" ? t("classroom.hw.reviewN", { n: a.cards ?? 1 }) : a.lessonTitle ?? t(`classroom.hw.kind.${a.kind}`));
  return <Section icon="flag" title={t("classroom.hw.tc.h")}>
    <div className="hw-tc-list">
      {!list.length && <p className="muted">{t("classroom.hw.tc.none")}</p>}
      {list.map((a) => <div key={a.id} className="hw-tc-item">
        <div className="hw-tc-row">
          <span className="badge">{t(`classroom.hw.kind.${a.kind}`)}</span>
          <b className="hw-tc-title">{kindLabel(a)}</b>
          <span className="muted">{t("classroom.hw.due", { d: new Date(`${a.dueAt}T12:00:00`).toLocaleDateString(undefined, { day: "numeric", month: "short" }) })}</span>
          {a.reward && <span className="hw-reward"><Icon name={a.reward} size={14} />{t(`classroom.hw.reward.${a.reward}`)}</span>}
          <span className="hw-tc-prog">{t("classroom.hw.tc.doneOf", { done: a.done, of: a.of })}</span>
          {a.toReview > 0 && <span className="badge amber">{t("classroom.hw.tc.toReview", { n: a.toReview })}</span>}
          <button className="link" onClick={() => setOpen(open === a.id ? null : a.id)}>{open === a.id ? t("classroom.hw.tc.hide") : t("classroom.hw.tc.open")}</button>
          <button className="link" onClick={() => del(a.id)}>{t("classroom.hw.tc.delete")}</button>
        </div>
        <div className="xpbar-track hw-tc-bar"><div className="xpbar-fill" style={{ width: `${a.of ? (a.done / a.of) * 100 : 0}%` }} /></div>
        {open === a.id && <HwStudents base={base} id={a.id} onChanged={load} />}
      </div>)}
    </div>
    <h4 className="tc-sub">{t("classroom.hw.tc.new")}</h4>
    <div className="tc-two">
      <Field label={t("classroom.hw.tc.kind")}>
        <select value={kind} onChange={(e) => setKind(e.target.value as HwA["kind"])}>{HW_KINDS.map((k) => <option key={k} value={k}>{t(`classroom.hw.kind.${k}`)}</option>)}</select>
      </Field>
      <Field label={t("classroom.hw.tc.title")} hint={kind === "custom" ? undefined : t("classroom.hw.tc.titleHint")}>
        <input value={title} maxLength={120} onChange={(e) => setTitle(e.target.value)} />
      </Field>
      <Field label={t("classroom.teacher.colCourse")}>
        <select value={courseId} onChange={(e) => { setCourseId(e.target.value); setLessonId(courses.find((c) => c.id === e.target.value)?.lessons[0]?.id ?? ""); }}>
          {courses.map((c) => <option key={c.id} value={c.id}>{c.title}</option>)}</select>
      </Field>
      {(kind === "lesson" || kind === "quiz") && <Field label={t("classroom.tc.lesson")}>
        <select value={lessonId} onChange={(e) => setLessonId(e.target.value)}>{course?.lessons.map((l) => <option key={l.id} value={l.id}>{l.ordinal}. {l.title}</option>)}</select>
      </Field>}
      {kind === "review" && <Field label={t("classroom.hw.tc.cards")}>
        <div className="tc-stepper">
          <button className="ghost" onClick={() => setCards(Math.max(1, cards - 1))} aria-label="−">−</button>
          <input type="number" min={1} max={50} value={cards} onChange={(e) => setCards(Math.max(1, Math.min(50, Number(e.target.value) || 1)))} />
          <button className="ghost" onClick={() => setCards(Math.min(50, cards + 1))} aria-label="+">+</button>
        </div>
      </Field>}
      <Field label={t("classroom.hw.tc.dueAt")}><input type="date" value={dueAt} onChange={(e) => setDueAt(e.target.value)} /></Field>
      <Field label={t("classroom.hw.tc.reward")} hint={t("classroom.hw.tc.rewardHint")}>
        <select value={reward} onChange={(e) => setReward(e.target.value)}>{REWARDS.map((r) => <option key={r} value={r}>{r ? t(`classroom.hw.reward.${r}`) : t("classroom.hw.tc.noReward")}</option>)}</select>
      </Field>
    </div>
    {kind === "custom" && <Field label={t("classroom.hw.tc.text")}><textarea rows={3} maxLength={4000} value={text} onChange={(e) => setText(e.target.value)} /></Field>}
    <GameButton variant="primary" icon="flag" disabled={!dueAt || (kind === "custom" && (!title.trim() || !text.trim()))} onClick={create}>{t("classroom.hw.tc.create")}</GameButton>
    {msg && <p className={msg.ok ? "tc-ok" : "err"}>{msg.text}</p>}
  </Section>;
}

function HwStudents({ base, id, onChanged }: { base: string; id: string; onChanged: () => void }) {
  const { t } = useI18n();
  const [v, setV] = useState<{ assignment: HwA; students: { userId: string; name: string; status: string; late: boolean; answer?: string; flagged?: boolean; comment?: string | null }[] } | null>(null);
  const [comment, setComment] = useState<Record<string, string>>({});
  const load = () => get<any>(`${base}/homework/${id}`).then(setV).catch(() => {});
  useEffect(() => { load(); }, [id]);
  const review = async (userId: string, decision: "accept" | "return") => {
    try { await post(`${base}/homework/${id}/review`, { userId, decision, comment: comment[userId] ?? "" }); load(); onChanged(); } catch { /* keep */ }
  };
  if (!v) return null;
  return <ul className="hw-tc-students">
    {v.students.map((s) => <li key={s.userId}>
      <div className="hw-tc-row">
        <span className="sq-ava">{s.name.slice(0, 1)}</span><b>{s.name}</b>
        <span className={`hw-status s-${s.status}`}>{t(`classroom.hw.status.${s.status}`)}</span>
        {s.late && <span className="badge amber">{t("classroom.hw.tc.late")}</span>}
        {s.flagged && <span className="badge red">{t("classroom.hw.tc.flagged")}</span>}
      </div>
      {s.answer && <p className="hw-tc-answer">{s.answer}</p>}
      {v.assignment.kind === "custom" && s.status === "submitted" && <div className="row">
        <input placeholder={t("classroom.hw.tc.commentPh")} value={comment[s.userId] ?? ""} onChange={(e) => setComment({ ...comment, [s.userId]: e.target.value })} />
        <GameButton variant="primary" icon="tick" onClick={() => review(s.userId, "accept")}>{t("classroom.hw.tc.accept")}</GameButton>
        <GameButton variant="quiet" icon="arrow" onClick={() => review(s.userId, "return")}>{t("classroom.hw.tc.return")}</GameButton>
      </div>}
      {s.comment && <p className="muted"><Icon name="chat" size={14} /> {s.comment}</p>}
    </li>)}
  </ul>;
}

/* ============================== Game Master Console ============================== */
function GameMasterTab({ schoolId, d }: { schoolId: string | undefined; d: Dash | null }) {
  const { t } = useI18n();
  const [classes, setClasses] = useState<Cls[]>([]);
  const [classId, setClassId] = useState<string>("7A");
  const [courses, setCourses] = useState<CourseFull[]>([]);
  const [courseId, setCourseId] = useState<string>("");
  const [lessonId, setLessonId] = useState<string>("");
  const [gamifyResult, setGamifyResult] = useState<any>(null);
  const [gmMsg, setGmMsg] = useState<{ ok: boolean; text: string } | null>(null);

  useEffect(() => {
    if (schoolId) {
      get<{ classes: Cls[] }>(`/schools/${schoolId}`).then((r) => {
        setClasses(r.classes);
        if (r.classes[0]?.id) setClassId(r.classes[0].id);
      }).catch(() => {});
    }
  }, [schoolId]);

  useEffect(() => {
    const ids = (d?.courses ?? []).map((c) => c.courseId);
    if (!ids.length) return;
    Promise.all(ids.map((id) => get<{ course: CourseFull }>(`/courses/${id}`).then((r) => r.course).catch(() => null)))
      .then((xs) => {
        const list = xs.filter(Boolean) as CourseFull[];
        setCourses(list);
        const c0 = list[0];
        if (c0) {
          setCourseId(c0.id);
          setLessonId(c0.lessons[0]?.id ?? "");
        }
      });
  }, [(d?.courses ?? []).map((c) => c.courseId).join(",")]);

  const activeCourse = courses.find((c) => c.id === courseId) ?? courses[0] ?? null;

  const runOneClickGamify = async () => {
    if (!courseId || !lessonId) return;
    setGmMsg(null);
    try {
      const r = await post<any>(`/courses/${courseId}/lessons/${lessonId}/gamify`, {});
      setGamifyResult(r);
      setGmMsg({ ok: true, text: t("classroom.gm.gamifyDone", { moments: r.momentsGenerated, cards: r.cardsGenerated }) });
    } catch (e) {
      setGmMsg({ ok: false, text: (e as Error).message });
    }
  };

  return <div className="tc-class gm-console">
    {classes.length > 0 && (
      <div className="chips tc-classes">
        {classes.map((c) => (
          <button key={c.id} className={`chip ${classId === c.id ? "on" : ""}`} onClick={() => setClassId(c.id)}>
            {c.name}
          </button>
        ))}
      </div>
    )}
    <GameMasterClassPanel classId={classId} courses={courses} />
    <Section icon="bolt" title={t("classroom.gm.gamifyH")}>
      <p className="muted">{t("classroom.gm.gamifyHint")}</p>
      <div className="tc-two">
        <Field label={t("classroom.teacher.colCourse")}>
          <select value={courseId} onChange={(e) => {
            const cid = e.target.value;
            setCourseId(cid);
            const c = courses.find((x) => x.id === cid);
            setLessonId(c?.lessons[0]?.id ?? "");
            setGamifyResult(null);
          }}>
            {courses.map((c) => <option key={c.id} value={c.id}>{c.title}</option>)}
          </select>
        </Field>
        <Field label={t("classroom.tc.lesson")}>
          <select value={lessonId} onChange={(e) => { setLessonId(e.target.value); setGamifyResult(null); }}>
            {activeCourse?.lessons.map((l) => <option key={l.id} value={l.id}>{l.ordinal}. {l.title}</option>)}
          </select>
        </Field>
      </div>
      <div className="row">
        <GameButton variant="reward" icon="bolt" disabled={!courseId || !lessonId} onClick={runOneClickGamify}>
          {t("classroom.gm.gamifyBtn")}
        </GameButton>
      </div>
      {gmMsg && <p className={gmMsg.ok ? "tc-ok" : "err"}>{gmMsg.text}</p>}
      {gamifyResult && (
        <div className="gm-gamify-preview">
          <p><b>{t("classroom.tc.lessonSummary")}:</b> {gamifyResult.summary}</p>
          <p><b>{t("classroom.tc.gateTask")}:</b> {gamifyResult.gateTask}</p>
          <div className="chips">
            {(gamifyResult.moments ?? []).map((m: any) => (
              <span key={m.id} className="badge green"><Icon name="play" size={12} /> {Math.floor(m.atSec / 60)}:{String(m.atSec % 60).padStart(2, "0")} · {m.kind}</span>
            ))}
            {(gamifyResult.cards ?? []).map((c: any) => (
              <span key={c.id} className="badge amber"><Icon name="book" size={12} /> {c.front}</span>
            ))}
          </div>
        </div>
      )}
      {courseId && lessonId && <LessonHeatmapView courseId={courseId} lessonId={lessonId} />}
    </Section>
  </div>;
}

function GameMasterClassPanel({ classId, courses }: { classId: string; courses: CourseFull[] }) {
  const { t } = useI18n();
  const [liveEvent, setLiveEvent] = useState<any>(null);
  const [presets, setPresets] = useState<{ kind: string; title: string; description: string; bonusXp: number }[]>([]);
  const [arena, setArena] = useState<any>(null);
  const [arenaCourseId, setArenaCourseId] = useState<string>(courses[0]?.id ?? "");
  const [err, setErr] = useState("");

  useEffect(() => {
    if (courses[0]?.id && !arenaCourseId) setArenaCourseId(courses[0].id);
  }, [courses.map((c) => c.id).join(",")]);

  const loadGm = () => {
    if (!classId) return;
    get<{ event: any; presets: any[] }>(`/classes/${encodeURIComponent(classId)}/live-event`)
      .then((r) => { setLiveEvent(r.event); if (r.presets) setPresets(r.presets); }).catch(() => {});
    get<{ arena: any }>(`/classes/${encodeURIComponent(classId)}/arena`)
      .then((r) => setArena(r.arena)).catch(() => {});
  };
  useEffect(() => { loadGm(); }, [classId]);

  const spinEvent = async (eventKind?: string) => {
    setErr("");
    try {
      const r = await post<{ event: any; presets: any[] }>(`/classes/${encodeURIComponent(classId)}/live-event`, eventKind ? { eventKind } : {});
      setLiveEvent(r.event);
      if (r.presets) setPresets(r.presets);
    } catch (e) { setErr((e as Error).message); }
  };

  const startArena = async () => {
    setErr("");
    try {
      const r = await post<{ arena: any }>(`/classes/${encodeURIComponent(classId)}/arena/start`, {
        courseId: arenaCourseId || courses[0]?.id,
      });
      setArena(r.arena);
    } catch (e) { setErr((e as Error).message); }
  };

  const advanceArena = async (action: "next" | "end") => {
    setErr("");
    try {
      const r = await post<{ arena: any }>(`/classes/${encodeURIComponent(classId)}/arena/advance`, { action });
      setArena(r.arena);
    } catch (e) { setErr((e as Error).message); }
  };

  const hpPct = arena ? Math.max(0, Math.min(100, Math.round((arena.bossHp / Math.max(1, arena.bossMaxHp)) * 100))) : 100;

  return <>
    {err && <p className="err">{err}</p>}
    <Section icon="compass" title={t("classroom.gm.wheelH")}>
      <p className="muted">{t("classroom.gm.wheelHint")}</p>
      <div className="row">
        <GameButton variant="reward" icon="star" onClick={() => spinEvent()}>
          {t("classroom.gm.spinBtn")}
        </GameButton>
        {presets.map((p) => (
          <button key={p.kind} className={`chip ${liveEvent?.eventKind === p.kind ? "on" : ""}`} onClick={() => spinEvent(p.kind)}>
            <Icon name="bolt" size={14} /> {p.title} (+{p.bonusXp} XP)
          </button>
        ))}
      </div>
      {liveEvent ? (
        <div className="gm-event-banner">
          <div className="gm-event-head">
            <span className="badge green"><Icon name="bolt" size={14} />{t("classroom.gm.activeEvent")}</span>
            <strong>{liveEvent.title}</strong>
            <span className="badge amber">{t("classroom.gm.bonusXp", { xp: liveEvent.bonusXp })}</span>
          </div>
          <p className="muted">{liveEvent.description}</p>
        </div>
      ) : (
        <p className="muted">{t("classroom.gm.noEvent")}</p>
      )}
    </Section>

    <Section icon="swords" title={t("classroom.gm.arenaH")}>
      <Hint text={t("classroom.gm.arenaHint")} />
      <div className="row">
        {courses.length > 0 && (
          <select aria-label={t("classroom.teacher.colCourse")} value={arenaCourseId} onChange={(e) => setArenaCourseId(e.target.value)}>
            {courses.map((c) => <option key={c.id} value={c.id}>{c.title}</option>)}
          </select>
        )}
        <GameButton variant="primary" icon="swords" onClick={startArena}>
          {t("classroom.gm.startArenaBtn")}
        </GameButton>
        {arena && arena.status === "active" && (
          <>
            <GameButton variant="quiet" icon="arrow" onClick={() => advanceArena("next")}>
              {t("classroom.gm.nextRoundBtn")}
            </GameButton>
            <GameButton variant="quiet" icon="cross" onClick={() => advanceArena("end")}>
              {t("classroom.gm.endArenaBtn")}
            </GameButton>
          </>
        )}
      </div>
      {arena && (
        <div className="gm-arena-projector">
          <div className="home-map-head">
            <h4><Icon name="flame" size={18} /> {arena.bossName}</h4>
            <div className="chips">
              <span className="badge amber">{t("classroom.gm.roundOf", { round: arena.roundIndex + 1, total: arena.totalRounds })}</span>
              <span className="badge">{t("classroom.gm.participants", { n: arena.participantCount })}</span>
              <span className={`badge ${arena.status === "victory" ? "green" : "amber"}`}>{arena.status}</span>
            </div>
          </div>
          <div className="gm-boss-bar">
            <div className="gm-boss-bar-label">
              <span>{t("classroom.gm.bossHp", { hp: arena.bossHp, max: arena.bossMaxHp })}</span>
              <span>{hpPct}%</span>
            </div>
            <div className="track gm-hp-track" role="progressbar" aria-valuemin={0} aria-valuemax={arena.bossMaxHp} aria-valuenow={arena.bossHp}>
              <div className="track-fill gm-hp-fill" style={{ width: `${hpPct}%` }} />
            </div>
          </div>
          {arena.status === "victory" ? (
            <p className="tc-ok gm-victory"><Icon name="crown" size={18} /> {t("classroom.gm.victoryBanner", { boss: arena.bossName })}</p>
          ) : arena.currentQuestion ? (
            <div className="gm-arena-q">
              <p className="gm-q-prompt"><b>{arena.currentQuestion.prompt}</b></p>
              <div className="chips">
                {arena.currentQuestion.options.map((opt: string, idx: number) => (
                  <span key={idx} className={`badge ${arena.currentQuestion.correctIndex === idx ? "green" : ""}`}>
                    {opt}
                  </span>
                ))}
              </div>
            </div>
          ) : null}
          <div className="gm-feed">
            <p className="tc-label">{t("classroom.gm.damageFeed")}</p>
            {(!arena.damageLog || arena.damageLog.length === 0) ? (
              <p className="muted">{t("classroom.gm.noHits")}</p>
            ) : (
              <ul className="gm-feed-list">
                {arena.damageLog.slice(0, 6).map((h: any, idx: number) => (
                  <li key={idx} className={h.correct ? "hit" : "miss"}>
                    <Icon name={h.correct ? "bolt" : "shield"} size={14} />
                    <span>{h.correct ? t("classroom.gm.hitLog", { name: h.userName, dmg: h.damage, xp: h.xpAwarded }) : t("classroom.gm.missLog", { name: h.userName })}</span>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      )}
    </Section>
  </>;
}

function LessonHeatmapView({ courseId, lessonId }: { courseId: string; lessonId: string }) {
  const { t } = useI18n();
  const [hm, setHm] = useState<{
    lessonId: string;
    durationSec: number;
    buckets: { bucketSec: number; label: string; pauses: number; rewinds: number; momentFails: number; momentPasses: number; frictionScore: number; severity: "low" | "medium" | "high" }[];
    hotspots: { bucketSec: number; label: string; frictionScore: number; rewinds: number; momentFails: number; pauses: number; recommendation: string }[];
  } | null>(null);

  useEffect(() => {
    if (!courseId || !lessonId) return;
    get<any>(`/courses/${courseId}/lessons/${lessonId}/heatmap`).then(setHm).catch(() => {});
  }, [courseId, lessonId]);

  if (!hm) return null;
  return <div className="gm-heatmap" aria-label={t("classroom.gm.heatmapH")}>
    <h4 className="tc-sub"><Icon name="flame" size={16} /> {t("classroom.gm.heatmapH")}</h4>
    <Hint text={t("classroom.gm.heatmapHint")} />
    <div className="gm-heatmap-bar" role="list">
      {hm.buckets.map((b) => (
        <div
          key={b.bucketSec}
          role="listitem"
          className={`gm-heat-cell sev-${b.severity}`}
          title={t("classroom.gm.bucketMeta", { time: b.label, score: b.frictionScore, rewinds: b.rewinds, fails: b.momentFails, pauses: b.pauses })}
        >
          <span className="gm-heat-time">{b.label}</span>
          <span className="gm-heat-score">{b.frictionScore}</span>
        </div>
      ))}
    </div>
    <div className="gm-hotspots">
      <p className="tc-label">{t("classroom.gm.hotspotsH")}</p>
      {hm.hotspots.length === 0 ? (
        <p className="muted">{t("classroom.gm.noHotspots")}</p>
      ) : (
        <ul className="gm-hotspot-list">
          {hm.hotspots.map((h) => (
            <li key={h.bucketSec}>
              <span className="badge red"><Icon name="flame" size={12} /> {h.label}</span>
              <span>{h.recommendation}</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  </div>;
}

