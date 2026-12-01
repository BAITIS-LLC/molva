import { apiUrl } from "./apiContext";
/**
 * V-6 Player — the main screen of the platform.
 *
 * Stage: the lesson video (or, until the Studio render exists, a silent
 * timeline). At the seconds set in Studio a MOMENT pauses the video — question,
 * keyword, clicker, creature — the student answers, gets the reward (≤400 ms
 * animation) and the video goes on. Seeking past an unfinished moment is
 * impossible: the server returns `seekLimitSec` and clamps positions itself.
 *
 * Under the stage — three panels: Hero (XP bar, cards to review, pets),
 * Squad (team-mates "in lesson / not", labelled AI companions) and the team
 * chat in quick phrases. The chat is folded while the video plays and opens
 * at moment pauses and after the lesson. On narrow
 * screens the panels become tabs.
 */
import { useEffect, useMemo, useRef, useState } from "react";
import { useI18n } from "@saitory/i18n/react";
import { get, post } from "./api";
import { BreathPause, TutorBox } from "./App";
import { GameButton, XPBar } from "./game";
import { Icon, type IconName } from "./icons";
import { HeroPortrait, type PortraitLook } from "./heroart";
import { LessonBattle } from "./LessonBattle";
import { BossFigure } from "./BossFigure";
import { MomentMechanicView, type PublicMomentMechanic } from "./MomentMechanics";
import { VrmCompanion } from "./VrmCompanion";
import { isSfxMuted, playSfx, toggleSfxMute } from "./sfx";
import { comboMultiplierFor, VictoryModal } from "./VictoryModal";
import { Hint } from "./Hint";

type MomentKind = "question" | "keyword" | "clicker" | "creature" | "matching" | "order" | "cloze" | "explorable";
type Moment = { id: string; atSec: number; kind: MomentKind; prompt: string; options: string[]; mechanic?: PublicMomentMechanic };
type Room = {
  team: { name: string } | null;
  mates: { name: string; inLesson: boolean }[];
  companions: { id: string; name: string; tag: string }[];
  phrases: string[]; reactions: string[];
  messages: { id: string; mine: boolean; who: string | null; companionId?: string; tag?: string; phraseId: string; at: number }[];
};
type Gamify = { xp: number; level: number; into: number; toNext: number; due: number };
type Feedback = { kind: "ok"; xp: number } | { kind: "wrong" } | { kind: "reveal"; answer: string };

const fmt = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`;
const playable = (uri: string | undefined) => !!uri && /^(https?:\/\/|\/)/.test(uri);
// README: no emoji in the interface — reactions use the icon set
const REACTION_ICON: Record<string, IconName> = { clap: "heart", star: "star", strong: "bolt" };
const KIND_ICON: Record<MomentKind, IconName> = {
  question: "compass",
  keyword: "eye",
  clicker: "bolt",
  creature: "swords",
  matching: "book",
  order: "flag",
  cloze: "insight",
  explorable: "compass",
};

export function Player({ cid, lid, a11y = false }: { cid: string; lid: string; a11y?: boolean }) {
  const { t } = useI18n();
  const [m, setM] = useState<any>(null); const [quiz, setQuiz] = useState<any>(null);
  const [answers, setAnswers] = useState<number[]>([]); const [result, setResult] = useState<any>(null); const [err, setErr] = useState("");
  const [breath, setBreath] = useState<"offered" | "done" | "skipped">("offered");
  const [audioOnly, setAudioOnly] = useState(false); const [saved, setSaved] = useState(false);
  const [useNudge, setUseNudge] = useState<"none" | "break" | "stop">("none"); const [useDismissed, setUseDismissed] = useState(false);
  // V-6 timeline + moments
  const [moments, setMoments] = useState<Moment[]>([]);
  const [done, setDone] = useState<Set<string>>(new Set());
  const [limit, setLimit] = useState(0);
  const [pos, setPos] = useState(0);
  // Captions of the spoken script. On by default: the lesson must work with the sound off.
  const [captions, setCaptions] = useState<{ startSec: number; endSec: number; text: string }[]>([]);
  // The script's on-screen column. While no video is attached, the stage shows it as slides.
  const [screens, setScreens] = useState<{ atSec: number; kind: string; text: string; url?: string; mime?: string }[]>([]);
  // The learner's own choice, if they made one. Without one the default depends on what is on
  // the stage (see ccOn below).
  const [ccPref, setCcPref] = useState<"on" | "off" | null>(() => { try { const v = localStorage.getItem("molva-captions"); return v === "on" || v === "off" ? v : null; } catch { return null; } });
  const [presenterRect, setPresenterRect] = useState<{ x: number; y: number; w: number; h: number } | null | "off">(null);
  const [playing, setPlaying] = useState(false);
  const [battle, setBattle] = useState(false);
  const [active, setActive] = useState<Moment | null>(null);
  const [fb, setFb] = useState<Feedback | null>(null);
  const [lockNote, setLockNote] = useState(false);
  const [ended, setEnded] = useState(false);
  // secret for attentive learners: when and where the server says it appears
  const [secret, setSecret] = useState<{ atSec: number; x: number; y: number; visibleSec: number } | null>(null);
  const [secretNote, setSecretNote] = useState<string | null>(null);
  useEffect(() => {
    setSecret(null); setSecretNote(null);
    get<{ secret: { atSec: number; x: number; y: number; visibleSec: number } | null }>(`/me/secret/${encodeURIComponent(cid)}/${encodeURIComponent(lid)}`)
      .then((r) => setSecret(r.secret)).catch(() => setSecret(null));
  }, [cid, lid]);
  // V-6f Camp: pausing is making camp — tutor, supplies, squad, rest; never XP, never a timer
  const [camp, setCamp] = useState(false);
  const [campTab, setCampTab] = useState<"tutor" | "supplies" | "rest" | null>(null);
  const [look, setLook] = useState<PortraitLook | null>(null);
  const [glossary, setGlossary] = useState<{ term: string; definition: string }[]>([]);
  const [stocked, setStocked] = useState(false);
  // Proposal #2: Game feel — SFX mute, combo multiplier, adaptive scaffolding, Victory modal
  const [sfxMuted, setSfxMutedState] = useState<boolean>(() => isSfxMuted());
  const [comboStreak, setComboStreak] = useState(0);
  const [maxCombo, setMaxCombo] = useState(0);
  const [missStreak, setMissStreak] = useState(0);
  const [sessionXp, setSessionXp] = useState(0);
  const [showVictory, setShowVictory] = useState(false);
  const video = useRef<HTMLVideoElement>(null);
  const posRef = useRef(0); posRef.current = pos;
  // full screen for the whole player (video, moments bar, controls)
  const rootRef = useRef<HTMLDivElement | null>(null);
  const [fs, setFs] = useState(false);
  useEffect(() => {
    const onFs = () => setFs(!!document.fullscreenElement);
    document.addEventListener("fullscreenchange", onFs);
    return () => document.removeEventListener("fullscreenchange", onFs);
  }, []);
  const toggleFs = () => {
    const el = rootRef.current;
    if (!el) return;
    if (document.fullscreenElement) void document.exitFullscreen();
    else void el.requestFullscreen?.().catch(() => { /* blocked (iframe without allow) */ });
  };

  useEffect(() => {
    get<{ manifest: any; quiz: any; moments: Moment[]; momentsDone: string[]; seekLimitSec: number; captions?: { startSec: number; endSec: number; text: string }[]; screens?: { atSec: number; kind: string; text: string; url?: string; mime?: string }[]; presenter?: { placement?: { layout?: string; rect?: { x: number; y: number; w: number; h: number } } } | null }>(`/courses/${cid}/lessons/${lid}/play`)
      .then((r) => {
        setCaptions(Array.isArray(r.captions) ? r.captions : []);
        setScreens(Array.isArray(r.screens) ? r.screens : []);
        // where the teacher placed the presenter for this lesson or course; "off" hides them
        const pl = r.presenter?.placement;
        setPresenterRect(pl?.layout === "off" || pl?.layout === "hidden" ? "off" : pl?.rect ?? null);
        setM(r.manifest); setQuiz(r.quiz); setAnswers(new Array(r.quiz?.questions?.length ?? 0).fill(-1));
        setMoments(r.moments ?? []); setDone(new Set(r.momentsDone ?? [])); setLimit(r.seekLimitSec ?? r.manifest.durationSec);
        const start = Math.min(r.manifest.resumeAtSec ?? 0, r.seekLimitSec ?? 0);
        setPos(start);
        if ((r.moments ?? []).length === 0 && (r.manifest.resumeAtSec ?? 0) >= r.manifest.durationSec) setEnded(true);
      })
      .catch((e) => setErr(e.message));
  }, [cid, lid]);
  useEffect(() => {
    get<{ hero: { look: PortraitLook } | null }>("/me/hero").then((r) => setLook(r.hero?.look ?? null)).catch(() => {});
    get<{ glossary: { term: string; definition: string }[] }>(`/courses/${cid}/glossary`).then((r) => setGlossary(r.glossary)).catch(() => {});
  }, [cid]);
  // IN-12 soft-use heartbeat + V-6 presence beat (same 60 s rhythm)
  useEffect(() => {
    const beat = () => {
      post<{ suggestBreak: boolean; suggestStop: boolean }>("/me/use/beat", { seconds: 60 })
        .then((r) => setUseNudge(r.suggestStop ? "stop" : r.suggestBreak ? "break" : "none")).catch(() => {});
      post("/me/room/beat", { courseId: cid, lessonId: lid }).catch(() => {});
    };
    post("/me/room/beat", { courseId: cid, lessonId: lid }).catch(() => {});
    const id = setInterval(beat, 60_000);
    return () => clearInterval(id);
  }, [cid, lid]);

  // the real video length wins over the course's planned minutes once the file is loaded
  const [videoDur, setVideoDur] = useState<number | null>(null);
  const duration = videoDur ?? m?.durationSec ?? 0;
  const pending = useMemo(() => moments.filter((x) => !done.has(x.id)), [moments, done]);
  const nextMoment = pending[0];
  // V-9d + external video URL / YouTube / Vimeo + VRM Avatar support
  const embedSrc: string | undefined = !audioOnly && m?.embedUrl ? String(m.embedUrl) : undefined;
  const directExtSrc: string | undefined = !embedSrc && m?.externalVideoUrl ? String(m.externalVideoUrl) : undefined;
  const videoSrc: string | undefined = m?.videoUrl
    ? apiUrl(m.videoUrl)
    : directExtSrc
      ? directExtSrc
      : !embedSrc && playable(m?.packageUri)
        ? m.packageUri
        : undefined;
  const hasVideo = !audioOnly && !!videoSrc;

  // reach a moment: pause exactly on it
  const arrive = (sec: number) => {
    if (nextMoment && sec >= nextMoment.atSec) {
      setPos(nextMoment.atSec); setPlaying(false); setActive(nextMoment); setFb(null);
      if (video.current) { video.current.pause(); video.current.currentTime = nextMoment.atSec; }
      return true;
    }
    return false;
  };
  // silent timeline (no picture yet): advance 1 s per second while playing
  useEffect(() => {
    if (!playing || hasVideo) return;
    const id = setInterval(() => {
      const nx = Math.min(posRef.current + 1, duration);
      if (arrive(nx)) return;
      setPos(nx);
      if (nx >= duration) { setPlaying(false); finish(); }
    }, 1000);
    return () => clearInterval(id);
  }, [playing, hasVideo, nextMoment?.id, duration]);
  // remember the position every 15 s (server clamps it to the seek limit)
  useEffect(() => {
    if (!playing) return;
    const id = setInterval(() => post("/progress", { courseId: cid, lessonId: lid, state: "started", positionSec: Math.floor(posRef.current) }).catch(() => {}), 15_000);
    return () => clearInterval(id);
  }, [playing, cid, lid]);

  const finish = () => {
    if (pending.length) return;
    post<{ xp: number }>("/progress", { courseId: cid, lessonId: lid, state: "watched", positionSec: duration })
      .then((r) => {
        setEnded(true);
        setSessionXp((x) => x + (r.xp ?? 0));
        if (!quiz?.questions?.length) {
          setShowVictory(true);
        } else {
          playSfx("loot");
        }
      })
      .catch((e) => setErr((e as Error).message));
  };
  const seek = (sec: number) => {
    const to = Math.max(0, Math.min(sec, limit, duration));
    if (sec > limit) { setLockNote(true); setTimeout(() => setLockNote(false), 2500); }
    if (to < posRef.current - 5) {
      post(`/courses/${cid}/lessons/${lid}/telemetry`, { kind: "rewind", atSec: Math.floor(posRef.current) }).catch(() => {});
    }
    setPos(to);
    if (video.current) video.current.currentTime = to;
    if (!arrive(to)) post("/progress", { courseId: cid, lessonId: lid, state: "started", positionSec: Math.floor(to) }).catch(() => {});
  };
  const toggle = () => {
    if (active || battle) return;
    if (pos >= duration && !pending.length) return;
    const p = !playing; setPlaying(p);
    if (!p && posRef.current > 0) {
      post(`/courses/${cid}/lessons/${lid}/telemetry`, { kind: "pause", atSec: Math.floor(posRef.current) }).catch(() => {});
    }
    // pause = make camp; going on = break camp
    setCamp(!p); if (p) setCampTab(null);
    if (video.current) { if (p) void video.current.play(); else video.current.pause(); }
  };
  const stockUp = async () => {
    try { await post("/review/cards", { courseId: cid, lessonId: lid }); setStocked(true); } catch { setStocked(true); }
  };
  const submitMomentPayload = async (body: { answer?: number; mechanicAnswer?: unknown }) => {
    if (!active) return;
    try {
      const r = await post<{ correct: boolean; done: boolean; attempts?: number; reveal: number | null; xp: number; seekLimitSec: number }>(
        `/courses/${cid}/lessons/${lid}/moments/${active.id}`, body);
      if (r.correct) {
        const firstTry = (r.attempts ?? 1) === 1;
        const nextStreak = firstTry ? comboStreak + 1 : 1;
        setComboStreak(nextStreak);
        setMaxCombo((prev) => Math.max(prev, nextStreak));
        setMissStreak(0);
        setSessionXp((x) => x + (r.xp ?? 0));
        setFb({ kind: "ok", xp: r.xp });
        if (nextStreak >= 3) playSfx("critical");
        else if (nextStreak >= 2) playSfx("combo", { combo: nextStreak });
        else playSfx("correct");
      } else {
        setComboStreak(0);
        setMissStreak((mCount) => mCount + 1);
        playSfx("wrong");
        if (active.options.length >= 2) {
          post("/mistakes", {
            courseId: cid,
            lessonId: lid,
            source: "moment",
            momentId: active.id,
            prompt: active.prompt,
            options: active.options,
            chosenIndex: typeof body.answer === "number" ? body.answer : 0,
            dedupeWindowMs: 2500,
            ...(r.reveal !== null ? { correctIndex: r.reveal } : {}),
          }).catch(() => {});
        }
        if (r.done && r.reveal !== null) setFb({ kind: "reveal", answer: active.options[r.reveal] ?? "" });
        else setFb({ kind: "wrong" });
      }
      if (r.done) { setDone((d) => new Set([...d, active.id])); setLimit(r.seekLimitSec); }
    } catch (e) { setErr((e as Error).message); }
  };
  const answer = (i: number) => submitMomentPayload({ answer: i });
  const answerMechanic = (mechanicAnswer: unknown) => submitMomentPayload({ mechanicAnswer });
  const resume = () => {
    setActive(null); setFb(null);
    if (pos >= duration) { finish(); return; }
    setPlaying(true);
    if (video.current) void video.current.play();
  };

  if (!m) return err ? <p className="err">{err}</p> : <p className="muted">{t("common.loading")}</p>;
  const audioSrc = m?.variants?.find((v: any) => v.kind === "audio")?.uri;
  const saveOffline = async () => {
    try {
      const urls = [apiUrl(`/courses/${cid}/lessons/${lid}/play`), m.packageUri, audioSrc].filter((u) => typeof u === "string" && !u.startsWith("pkg:")) as string[];
      const cache = await caches.open("saitory-lessons"); await cache.addAll(urls); setSaved(true);
    } catch { /* Cache API unsupported or asset missing — stay online */ }
  };
  const submit = async () => {
    try {
      const r = await post<{ score: number; passed: boolean; progress: any; xp: number }>(`/courses/${cid}/lessons/${lid}/quiz`, { answers });
      setResult(r);
      if (r.passed) {
        setSessionXp((x) => x + (r.xp ?? 0));
        setShowVictory(true);
      } else {
        playSfx("wrong");
      }
    }
    catch (e) { setErr((e as Error).message); }
  };
  const onToggleMute = () => {
    const next = toggleSfxMute();
    setSfxMutedState(next);
  };
  const comboMult = comboMultiplierFor(comboStreak);
  const chatOpen = !!active || ended || !!result || camp;
  // teacher's chapter starts (after 0) are the suggested camp spots — highlighted, never a forced stop
  const campSpots: { atSec: number; title: string }[] = (m.chapters ?? []).filter((c: any) => c.atSec > 0);
  // Slides have no captions of their own, so they are on. A rendered lesson video carries its
  // captions in the picture: drawing them a second time on top would only cover the first.
  const ccOn = ccPref ? ccPref === "on" : !hasVideo;
  const caption = ccOn ? captions.find((c) => pos >= c.startSec && pos < c.endSec) : undefined;
  const slide = [...screens].reverse().find((x) => pos >= x.atSec);
  const roadKey = (e: React.KeyboardEvent) => {
    if (e.key === "ArrowRight") { e.preventDefault(); seek(pos + 10); }
    if (e.key === "ArrowLeft") { e.preventDefault(); seek(pos - 10); }
    if (e.key === " " || e.key === "Enter") { e.preventDefault(); toggle(); }
  };
  const pct = (s: number) => (duration > 0 ? `${(s / duration) * 100}%` : "0%");

  return <div className="player" ref={rootRef}>
    <header className="pl-head">
      <div>
        <h1 className="pl-title">{m.title}</h1>
      </div>
      <div className="row" style={{ gap: 10, alignItems: "center", flexWrap: "wrap" }}>
        {comboMult > 1 && (
          <span className="combo-badge" data-testid="player-combo-badge">
            <Icon name="flame" size={16} /> {t("classroom.player.comboBadge", { mult: String(comboMult) })}
          </span>
        )}
        {moments.length > 0 && <div className="pl-moments" aria-label={t("classroom.player.momentsLeft", { done: done.size, n: moments.length })}>
          {moments.map((x) => <span key={x.id} className={`pl-kite ${done.has(x.id) ? "done" : x.id === nextMoment?.id ? "next" : ""}`} />)}
          <span className="pl-moments-txt">{t("classroom.player.momentsLeft", { done: done.size, n: moments.length })}</span>
        </div>}
      </div>
    </header>
    <div className="row pl-tools">
      {m.weightBytes > 0 && <span className="muted">{t("classroom.player.weightFmt", { mb: (m.weightBytes / 1048576).toFixed(1) })}</span>}
      <button
        type="button"
        className="ghost"
        data-testid="sfx-mute-toggle"
        aria-pressed={sfxMuted}
        onClick={onToggleMute}
      >
        <Icon name={sfxMuted ? "mute" : "volume"} size={16} />{" "}
        {sfxMuted ? t("classroom.player.sfxMuted") : t("classroom.player.sfxOn")}
      </button>
      {audioSrc && <button className="ghost" disabled={battle} onClick={() => setAudioOnly(!audioOnly)}>
        {audioOnly ? t("classroom.player.videoMode") : t("classroom.player.audioOnly")}</button>}
      <button className="ghost" onClick={toggleFs} aria-pressed={fs}>
        {fs ? t("classroom.player.fullscreenExit") : t("classroom.player.fullscreen")}</button>
      {"caches" in window && <button className="ghost" onClick={saveOffline} disabled={saved}>
        {saved ? t("classroom.player.savedOffline") : t("classroom.player.saveOffline")}</button>}
    </div>
    {(m.summary || m.gateTask || (Array.isArray(m.criteria) && m.criteria.length > 0)) && <div className="card pl-meta">
      {m.summary && <p><b>{t("classroom.player.summary")}:</b> {m.summary}</p>}
      {m.gateTask && <p><b>{t("classroom.player.gateTask")}:</b> {m.gateTask}</p>}
      {Array.isArray(m.criteria) && m.criteria.length > 0 && <div>
        <b>{t("classroom.player.criteria")}:</b>
        <ul>{m.criteria.map((c: string, i: number) => <li key={i}>{c}</li>)}</ul>
      </div>}
    </div>}

    <LessonBattle cid={cid} active={battle} disabled={!!active || audioOnly} onEnter={() => {
      setPlaying(false); video.current?.pause(); setCamp(false); setBattle(true);
    }} onLeave={() => { setBattle(false); setCamp(true); }} />
    <div hidden={battle}>
    {/* ---- stage ---- */}
    <div className="stage">
      {secret && !secretNote && pos >= secret.atSec && pos <= secret.atSec + secret.visibleSec && <button type="button" className="secret-mark" data-testid="secret-mark"
        style={{ left: `${secret.x * 100}%`, top: `${secret.y * 100}%` }} aria-label="Секрет! Нажмите, чтобы забрать"
        onClick={async () => {
          try { await post(`/me/secret/${encodeURIComponent(cid)}/${encodeURIComponent(lid)}/claim`); setSecretNote("found"); setSecret(null); }
          catch (e) { setSecretNote((e as Error).message === "TOO_EARLY" ? "early" : "error"); }
        }}><Icon name="sparkle" size={26} /></button>}
      {secretNote === "found" && <div className="secret-toast" role="status"><Icon name="sparkle" size={18} />Вы нашли секретную карточку! <a href="#/collection">Открыть альбом</a></div>}
      {secretNote === "early" && <div className="secret-toast" role="status">Продолжайте смотреть — секрет пока недоступен.</div>}
      {audioOnly && audioSrc
        ? <audio src={audioSrc} controls style={{ width: "100%" }} />
        : embedSrc
          ? <iframe
              src={embedSrc}
              title={m.title}
              data-testid="player-video-embed"
              className="stage-video"
              style={{ border: 0, width: "100%", minHeight: 340 }}
              allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
              allowFullScreen
            />
          : hasVideo
            ? <video ref={video} src={videoSrc} className="stage-video" playsInline
                onLoadedMetadata={(e) => { const d = e.currentTarget.duration; if (Number.isFinite(d) && d > 0) setVideoDur(d); }}
                onTimeUpdate={(e) => { const s = e.currentTarget.currentTime; if (!arrive(s)) setPos(s); }}
                onSeeking={(e) => { if (e.currentTarget.currentTime > limit + 0.5) { e.currentTarget.currentTime = limit; setLockNote(true); setTimeout(() => setLockNote(false), 2500); } }}
                onEnded={() => { setPlaying(false); setPos(duration); finish(); }} />
            : <div className="screen pl-sim">
                <div className="pl-stars" aria-hidden />
              {slide ? <>
                <p className="pl-slide-kind">{t(`classroom.player.slide.${slide.kind}`)}</p>
                {slide.url && (slide.mime?.startsWith("video/")
                  // a clip is an illustration: silent, looping, in step with the play button
                  ? <video key={slide.url} src={apiUrl(slide.url)} className="pl-slide-media" muted loop playsInline autoPlay={playing} data-testid="player-slide-media" />
                  : <img key={slide.url} src={apiUrl(slide.url)} alt={slide.text} className="pl-slide-media" data-testid="player-slide-media" />)}
                {slide.text && <p className={slide.url ? "pl-slide-cap" : "pl-slide"} data-testid="player-slide">{slide.text}</p>}
                <p className="pl-sim-note">{t("classroom.player.slidesNote")}</p>
              </> : <>
                <p className="pl-sim-title">{m.title}</p>
                <p className="pl-sim-time">{fmt(pos)} / {fmt(duration)}</p>
                <p className="pl-sim-note">{t("classroom.player.simulated")}</p>
              </>}
            </div>}
      {caption && <p className="pl-caption" data-testid="player-caption"><span>{caption.text}</span></p>}
      {m.vrmAvatar && presenterRect !== "off" && (
        <div className="pl-vrm-companion" data-testid="player-vrm-companion" style={{ left: `${presenterRect?.x ?? 76}%`, top: `${presenterRect?.y ?? 52}%`, width: `${presenterRect?.w ?? 20}%`, height: `${presenterRect?.h ?? 28}%`, right: "auto", bottom: "auto" }}>
          <VrmCompanion playing={playing} sariColor={m.vrmAvatar.sariColor} borderColor={m.vrmAvatar.borderColor} />
          <div className="pl-vrm-caption">
            <div style={{ fontWeight: 700, fontSize: 13 }}>{t("classroom.player.vrmTitle")}</div>
            <div style={{ fontSize: 13, opacity: 0.85 }}>{playing ? t("classroom.player.vrmSpeaking") : t("classroom.player.vrmReady")}</div>
          </div>
        </div>
      )}
      {active && <div className={`moment moment-${active.kind}`} role="dialog" aria-live="polite">
        <div className="row" style={{ justifyContent: "space-between", alignItems: "center" }}>
          <p className="moment-kind"><Icon name={KIND_ICON[active.kind] ?? "compass"} size={16} />{t(`classroom.player.moment.${active.kind}`)}</p>
          {comboStreak >= 3 && (
            <span className="combo-badge heroic" data-testid="heroic-streak-badge">
              <Icon name="bolt" size={14} /> {t("classroom.player.heroicStreak")}
            </span>
          )}
        </div>
        {active.kind === "creature" && <div className="moment-boss-art"><BossFigure creatureId="gate-guardian" size={136} defeated={fb?.kind === "ok"} /></div>}
        <p className="moment-prompt"><b>{active.prompt}</b></p>
        {!fb || fb.kind === "wrong"
          ? (active.mechanic
              ? <MomentMechanicView
                  mechanic={active.mechanic}
                  onSubmit={answerMechanic}
                  showHint={fb?.kind === "wrong" || missStreak >= 1}
                />
              : <div className="moment-opts">{active.options.map((o, i) => <button key={i} className="opt" onClick={() => answer(i)}>{o}</button>)}</div>)
          : null}
        {fb?.kind === "wrong" && <p className="muted">{t("classroom.player.moment.wrong")}</p>}
        {fb?.kind === "ok" && <p className="reward"><Icon name="gem" />{t("classroom.player.moment.correct", { xp: fb.xp })}</p>}
        {fb?.kind === "reveal" && <p>{t("classroom.player.moment.reveal", { a: fb.answer })}</p>}
        {fb && fb.kind !== "wrong" && <GameButton variant="primary" icon="arrow" onClick={resume}>{t("classroom.player.moment.continue")}</GameButton>}
      </div>}
      {camp && !active && <div className="camp" role="dialog" aria-label={t("classroom.camp.h")}>
        <div className="camp-fire" aria-hidden><Icon name="flame" size={40} /></div>
        <p className="camp-h">{t("classroom.camp.h")}</p>
        <p className="muted">{t("classroom.camp.sub", { t: fmt(pos) })}</p>
        <div className="camp-tiles">
          <button className={`camp-tile ${campTab === "tutor" ? "on" : ""}`} onClick={() => setCampTab(campTab === "tutor" ? null : "tutor")}><Icon name="bolt" />{t("classroom.camp.tutor")}</button>
          <button className={`camp-tile ${campTab === "supplies" ? "on" : ""}`} onClick={() => setCampTab(campTab === "supplies" ? null : "supplies")}><Icon name="book" />{t("classroom.camp.supplies")}</button>
          <button className="camp-tile" onClick={() => document.querySelector(".panels")?.scrollIntoView({ behavior: "smooth", block: "start" })}><Icon name="chat" />{t("classroom.camp.squad")}</button>
          <button className={`camp-tile ${campTab === "rest" ? "on" : ""}`} onClick={() => setCampTab(campTab === "rest" ? null : "rest")}><Icon name="heart" />{t("classroom.camp.rest")}</button>
        </div>
        {campTab === "tutor" && <div className="camp-body"><TutorBox courseId={cid} a11y={a11y} /></div>}
        {campTab === "supplies" && <div className="camp-body">
          {glossary.length ? <ul className="camp-terms">{glossary.slice(0, 8).map((g) => <li key={g.term}><b>{g.term}</b> — {g.definition}</li>)}</ul>
            : <p className="muted">{t("classroom.camp.noTerms")}</p>}
          {stocked ? <p className="tc-ok"><Icon name="tick" size={16} /> {t("classroom.camp.stocked")}</p>
            : <GameButton variant="quiet" icon="paw" onClick={stockUp}>{t("classroom.camp.stock")}</GameButton>}
        </div>}
        {campTab === "rest" && <div className="camp-body"><BreathPause title={t("classroom.breath.title")} onDone={() => { void post("/campfire/mindful-break", {}).catch(() => {}); setCampTab(null); }} onSkip={() => setCampTab(null)} /></div>}
        <GameButton variant="primary" icon="arrow" onClick={toggle}>{t("classroom.camp.go")}</GameButton>
      </div>}
    </div>
    {/* ---- V-6f the hero's road: walked part, hero token, moments, chapter milestones, camp spots, fog ahead ---- */}
    <div className="timeline road-bar">
      <button className={`pl-play ${playing ? "camp-btn" : "go-btn"}`} onClick={toggle} disabled={!!active || (audioOnly && !!audioSrc)}
        aria-label={playing ? t("classroom.camp.make") : t("classroom.camp.go")}>
        <Icon name={playing ? "flame" : "arrow"} size={22} /><span className="pl-play-txt">{playing ? t("classroom.camp.make") : t("classroom.camp.go")}</span></button>
      <div className="road" role="slider" tabIndex={0} aria-label={t("classroom.camp.road")} aria-valuemin={0} aria-valuemax={Math.round(duration)} aria-valuenow={Math.round(pos)} aria-valuetext={`${fmt(pos)} / ${fmt(duration)}`}
        onKeyDown={roadKey} onClick={(e) => { const r = e.currentTarget.getBoundingClientRect(); seek(((e.clientX - r.left) / r.width) * duration); }}>
        <div className="road-walked" style={{ width: pct(pos) }} />
        <div className="road-fog" style={{ left: pct(limit) }} />
        {campSpots.map((c) => <span key={`c${c.atSec}`} className="road-camp" style={{ left: pct(c.atSec) }} title={`${t("classroom.camp.spot")} · ${c.title}`}><Icon name="flame" size={14} /></span>)}
        {moments.map((x) => <span key={x.id} className={`marker ${done.has(x.id) ? "done" : ""} ${x.kind === "creature" ? "boss" : ""}`} style={{ left: pct(x.atSec) }} title={fmt(x.atSec)} />)}
        <span className="road-hero" style={{ left: pct(pos) }} aria-hidden>{look ? <HeroPortrait look={look} size={34} /> : <Icon name="kite" size={18} />}</span>
      </div>
      <span className="muted road-time">{fmt(pos)} / {fmt(duration)}</span>
    </div>
    {lockNote && <p className="muted">{t("classroom.player.seekLocked")}</p>}
    {ended && <p className="reward"><Icon name="tick" />{t("classroom.player.ended")}</p>}
    {(m.chapters?.length > 0 || captions.length > 0) && <div className="row">
      {captions.length > 0 && <button className={`ghost pl-cc${ccOn ? " on" : ""}`} aria-pressed={ccOn} data-testid="player-cc"
        onClick={() => { const next = ccOn ? "off" : "on"; setCcPref(next); try { localStorage.setItem("molva-captions", next); } catch { /* private mode */ } }}>CC · {t(ccOn ? "classroom.player.captionsOn" : "classroom.player.captionsOff")}</button>}
      {(m.chapters ?? []).map((ch: any) => <button key={ch.atSec} className="ghost" onClick={() => seek(ch.atSec)}>{fmt(ch.atSec)} — {ch.title}</button>)}</div>}
    </div>

    {useNudge !== "none" && !useDismissed && <div className="card banner">
      <p className="muted">{t(useNudge === "stop" ? "classroom.use.stop" : "classroom.use.break")}</p>
      {useNudge === "break" && <BreathPause title={t("classroom.breath.title")} onDone={() => { setUseDismissed(true); setUseNudge("none"); }} onSkip={() => setUseDismissed(true)} />}
      <button className="ghost" onClick={() => setUseDismissed(true)}>{t("common.dismiss")}</button>
    </div>}

    {/* Panels wait until the lesson is underway; while the boss battle is open
        the raid's own panels take over — two sets would duplicate. */}
    {(playing || pos > 0 || ended || !!result) && !battle && <Panels cid={cid} lid={lid} chatOpen={battle || chatOpen} tick={done.size + (ended ? 1 : 0)} />}

    {/* while the boss battle is open the raid's panels already include a tutor — no second one */}
    {!battle && <details className="card pl-tutor"><summary><Icon name="bolt" size={18} />{t("classroom.player.askTutor")}</summary><TutorBox courseId={cid} a11y={a11y} /></details>}

    {ended && quiz && !result && breath === "offered" && <BreathPause title={t("classroom.breath.beforeQuiz")} onDone={() => setBreath("done")} onSkip={() => setBreath("skipped")} />}
    {ended && quiz && !result && breath !== "offered" && <>
      <div><h2>{t("classroom.player.quizH")}</h2>
      <p className="muted">{t("classroom.player.quizHint", { n: quiz.questions.length, pass: Math.round(quiz.passScore * 100) })}</p></div>
      {quiz.questions.map((q: any, i: number) => <div className="card" key={q.id}>
        <p><b>{i + 1}. {q.prompt}</b></p>
        {q.options.map((o: string, j: number) =>
          <button key={j} className={`opt ${answers[i] === j ? "sel" : ""}`} onClick={() => setAnswers(answers.map((a, k) => (k === i ? j : a)))}>{o}</button>)}
      </div>)}
      <button disabled={answers.some((a) => a < 0)} onClick={submit}>{t("classroom.player.submit")}</button>
    </>}
    {result && <><div className="card"><h3>{result.passed ? t("classroom.player.passed") : t("classroom.player.notPassed")}</h3>
      <p>{t("classroom.player.score", { p: Math.round(result.score * 100) })}</p>
      <div className="row" style={{ gap: 8 }}>
        <a href={`#/course/${cid}`}><button className="ghost">{t("classroom.player.backToCourse")}</button></a>
        {result.passed && <button type="button" className="ghost" onClick={() => setShowVictory(true)}>{t("classroom.player.victoryTitle")}</button>}
      </div></div>
      {breath !== "done" && <BreathPause title={t("classroom.breath.afterLesson")} onDone={() => setBreath("done")} onSkip={() => setBreath("done")} />}</>}
    {ended && !quiz?.questions?.length && (
      <div className="row" style={{ marginTop: 8 }}>
        <GameButton variant="reward" icon="crown" onClick={() => setShowVictory(true)}>
          {t("classroom.player.victoryTitle")}
        </GameButton>
      </div>
    )}
    <VictoryModal
      open={showVictory}
      lessonTitle={m.title}
      xpEarned={sessionXp}
      maxCombo={maxCombo}
      quizScore={result?.score ?? null}
      onOpenRaid={() => { setShowVictory(false); window.location.hash = `#/course/${cid}`; }}
      onOpenHeroMap={() => { setShowVictory(false); window.location.hash = "#/map"; }}
      onClose={() => setShowVictory(false)}
    />
    {err && <p className="err">{err}</p>}
  </div>;
}

function Panels({ cid, lid, chatOpen, tick }: { cid: string; lid: string; chatOpen: boolean; tick: number }) {
  const { t } = useI18n();
  const [tab, setTab] = useState<"inv" | "squad" | "chat">("inv");
  const [g, setG] = useState<Gamify | null>(null); const [pets, setPets] = useState<any[]>([]);
  const [look, setLook] = useState<PortraitLook | null>(null);
  const [room, setRoom] = useState<Room | null>(null); const [note, setNote] = useState("");
  const [reported, setReported] = useState<Set<string>>(new Set());
  const loadRoom = () => get<Room>(`/me/room?courseId=${encodeURIComponent(cid)}&lessonId=${encodeURIComponent(lid)}`).then(setRoom).catch(() => {});
  useEffect(() => {
    get<Gamify>("/gamify").then(setG).catch(() => {});
    get<{ hero: { look: PortraitLook } | null }>("/me/hero").then((r) => setLook(r.hero?.look ?? null)).catch(() => {});
    get<{ pets: any[] }>("/me/pets").then((r) => setPets(r.pets.filter((p) => p.courseId === cid))).catch(() => {});
    loadRoom();
    const id = setInterval(() => { loadRoom(); get<Gamify>("/gamify").then(setG).catch(() => {}); }, 30_000);
    return () => clearInterval(id);
  }, [cid, lid]);
  // XP just changed (a moment solved / the lesson finished) — refresh the bar and the chat
  useEffect(() => { if (tick) { get<Gamify>("/gamify").then(setG).catch(() => {}); loadRoom(); } }, [tick]);
  const say = async (phraseId: string) => {
    try { await post("/me/room/chat", { courseId: cid, lessonId: lid, phraseId }); setNote(""); loadRoom(); }
    catch (e) { const c = (e as Error).message; setNote(c === "QUIET_HOURS" ? t("classroom.chat.quiet") : c === "RATE_LIMITED" ? t("classroom.chat.rate") : c); }
  };
  const report = async (id: string) => {
    try { await post(`/me/room/chat/${id}/report`, { courseId: cid, lessonId: lid }); setReported((r) => new Set([...r, id])); } catch { /* best effort */ }
  };
  const compName = (id?: string) => room?.companions.find((c) => c.id === id)?.name ?? "";
  const line = (pid: string) => REACTION_ICON[pid] ? <Icon name={REACTION_ICON[pid]!} size={18} label={pid} /> : t(`classroom.chat.p.${pid}`);

  return <div className="panels">
    <div className="panel-tabs" role="tablist">
      {(["inv", "squad", "chat"] as const).map((k) => <button key={k} role="tab" aria-selected={tab === k} className={`ghost ${tab === k ? "sel" : ""}`} onClick={() => setTab(k)}>
        {t(k === "inv" ? "classroom.panel.hero" : k === "squad" ? "classroom.panel.squad" : "classroom.panel.chat")}</button>)}
    </div>
    {/* Hero */}
    <section className={`panel ${tab === "inv" ? "on" : ""}`}>
      <h3><Icon name="gem" />{t("classroom.panel.hero")}</h3>
      {look && <div className="inv-hero"><HeroPortrait look={look} size={56} label={t("classroom.squad.you")} /></div>}
      {g && <>
        <XPBar level={g.level} xp={g.into} target={g.toNext} />
        <p className="inv-row"><Icon name="book" size={18} />{t("classroom.inv.cards", { n: g.due })}</p>
      </>}
      {pets.length ? pets.slice(0, 3).map((p) => <p key={p.id} className="inv-row"><Icon name="paw" size={18} />{p.name} <span className="muted">· {t(`classroom.pets.stage.${p.stage}`)}{p.resting ? ` · ${t("classroom.pets.resting")}` : ""}</span></p>)
        : <p className="muted">{t("classroom.inv.noPet")}</p>}
    </section>
    {/* Squad */}
    <section className={`panel ${tab === "squad" ? "on" : ""}`}>
      <h3><Icon name="compass" />{t("classroom.panel.squad")}</h3>
      {room?.team ? <p className="sq-team"><Icon name="flag" size={16} />{room.team.name}</p> : <p className="muted">{t("classroom.squad.noTeam")}</p>}
      {room?.mates.map((x, i) => <div key={i} className={`sq-mate ${x.inLesson ? "on" : ""}`}>
        <span className="sq-ava">{x.name.slice(0, 1)}</span>
        <span className="sq-name">{x.name}</span>
        <span className="sq-state">{x.inLesson ? t("classroom.squad.inLesson") : t("classroom.squad.notIn")}</span></div>)}
      {room?.companions.map((c) => <div key={c.id} className="sq-mate ai">
        <span className="sq-ava"><Icon name="star" size={16} /></span>
        <span className="sq-name">{c.name}</span><span className="tag">{c.tag}</span></div>)}
    </section>
    {/* Team chat — quick phrases only */}
    <section className={`panel ${tab === "chat" ? "on" : ""}`}>
      <h3><Icon name="chat" />{t("classroom.panel.chat")}</h3>
      {!room?.team ? <p className="muted">{t("classroom.squad.noTeam")}</p>
        : !chatOpen ? <p className="muted">{t("classroom.chat.collapsed")}</p>
        : <>
          <div className="chat-log">
            {room.messages.length === 0 && <p className="muted">{t("classroom.chat.empty")}</p>}
            {room.messages.map((x) => <p key={x.id} className={`bubble ${x.mine ? "mine" : ""} ${x.companionId ? "ai" : ""}`}>
              <b>{x.companionId ? compName(x.companionId) : x.mine ? t("classroom.squad.you") : x.who}</b>
              {x.tag && <span className="tag">{x.tag}</span>} {line(x.phraseId)}
              {!x.mine && !x.companionId && (reported.has(x.id)
                ? <span className="muted"> · {t("classroom.chat.reported")}</span>
                : <button className="link" onClick={() => report(x.id)}>{t("classroom.chat.report")}</button>)}
            </p>)}
          </div>
          <div className="chips">{room.phrases.map((p) => <button key={p} className="chip" onClick={() => say(p)}>{t(`classroom.chat.p.${p}`)}</button>)}
            {room.reactions.map((p) => <button key={p} className="chip icon" aria-label={p} onClick={() => say(p)}><Icon name={REACTION_ICON[p] ?? "star"} size={18} /></button>)}</div>
        </>}
      {note && <p className="muted">{note}</p>}
    </section>
  </div>;
}
