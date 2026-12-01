import { useEffect, useMemo, useRef, useState } from "react";
import { Player } from "@remotion/player";
import {
  DRAFT_KEY, overlapWarnings, presetPlacement, safeAreas, snapRect,
  type PresenterPlacement, type PresenterRect,
} from "@saitory/lesson-format";
import {
  APPEARANCE_PALETTES, EXPERT_MATERIAL_SLOTS, randomizeAppearance, voicePreviewRequest,
  type AppearanceCategory,
} from "@saitory/presenter3d";
import { previewManifest } from "@saitory/render/src/preview-manifest";
import { LessonVideo } from "@saitory/render/src/remotion/LessonVideo";
import { visemeTimeline } from "@saitory/render/src/visemes";
import { useI18n } from "@saitory/i18n/react";

const PRESETS = ["corner-br", "corner-bl", "corner-tr", "corner-tl", "side-left", "side-right", "full", "circle", "hidden"] as const;
const KEY = "saitory-presenter-editor";
const CATEGORIES = ["skin", "hair", "eyes", "outfit", "accessory"] as const;

interface Look {
  sariColor: string;
  borderColor: string;
  blouseColor: string;
  bindi: boolean;
  skin: string;
  hair: string;
  eyes: string;
  outfit: string;
  accessory: string;
  slots: Record<string, string>;
}

const DEFAULT_LOOK: Look = {
  sariColor: "#b83250",
  borderColor: "#e8b84b",
  blouseColor: "#2a5c45",
  bindi: true,
  skin: "#f4cbb2",
  hair: "#2b1d1c",
  eyes: "#2563eb",
  outfit: "#b83250",
  accessory: "#e8b84b",
  slots: {},
};

const SLOT_CATEGORY: Record<string, AppearanceCategory> = {
  skin: "skin",
  hair: "hair",
  eyes: "eyes",
  outfit_top: "outfit",
  accessory: "accessory",
  costume: "outfit",
};

function load(): { placement: PresenterPlacement; look: Look } {
  const placement = presetPlacement("corner")!;
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as { placement?: PresenterPlacement; look?: Partial<Look> };
      return {
        placement: parsed.placement ?? placement,
        look: { ...DEFAULT_LOOK, ...parsed.look, slots: { ...parsed.look?.slots } },
      };
    }
  } catch { /* ignore */ }
  return { placement, look: DEFAULT_LOOK };
}

function lessonLine(): string {
  try {
    const raw = localStorage.getItem(DRAFT_KEY);
    if (!raw) return "";
    const draft = JSON.parse(raw) as { objective?: string; beats?: { says?: string }[] };
    return draft.beats?.map((b) => b.says?.trim() ?? "").filter(Boolean).join(" ") || draft.objective?.trim() || "";
  } catch {
    return "";
  }
}

function paint(look: Look, category: AppearanceCategory, hex: string): Look {
  const slots = { ...look.slots };
  for (const slot of EXPERT_MATERIAL_SLOTS) {
    if (SLOT_CATEGORY[slot.category] === category) slots[slot.materialName] = hex;
  }
  const next: Look = { ...look, [category]: hex, slots };
  if (category === "outfit") next.sariColor = hex;
  if (category === "accessory") next.borderColor = hex;
  return next;
}

const PROFILE_KEY = "saitory-studio-presenter-id";
const NAME_KEY = "saitory-studio-presenter-name";

/** One screen to place the presenter. The preview is the Remotion composition the MP4 renders. */
export function PresenterEditor() {
  const { t, locale } = useI18n();
  const initial = load();
  const [placement, setPlacement] = useState<PresenterPlacement>(initial.placement);
  const [look, setLook] = useState<Look>(initial.look);
  const [lock, setLock] = useState(true);
  const [past, setPast] = useState<PresenterPlacement[]>([]);
  const [future, setFuture] = useState<PresenterPlacement[]>([]);
  const [note, setNote] = useState("");
  const [name, setName] = useState(() => { try { return localStorage.getItem(NAME_KEY) ?? ""; } catch { return ""; } });
  const [profileId, setProfileId] = useState(() => { try { return localStorage.getItem(PROFILE_KEY) ?? ""; } catch { return ""; } });
  const [courses, setCourses] = useState<{ courseId: string; title: string }[]>([]);
  const [courseId, setCourseId] = useState("");
  const [line, setLine] = useState(lessonLine);
  const frame = useRef<HTMLDivElement>(null);
  const drag = useRef<{ mode: "move" | "resize"; x: number; y: number; rect: PresenterRect } | null>(null);
  const latest = useRef<PresenterPlacement | null>(null);

  const commit = (next: PresenterPlacement) => {
    setPast((p) => [...p.slice(-40), placement]);
    setFuture([]);
    setPlacement(next);
  };

  useEffect(() => {
    const id = setTimeout(() => {
      try { localStorage.setItem(KEY, JSON.stringify({ placement, look })); } catch { /* ignore */ }
    }, 400);
    return () => clearTimeout(id);
  }, [placement, look]);

  const rect = placement.rect;
  const warnings = overlapWarnings(placement, 2);
  const zones = safeAreas(2);
  const spoken = line.trim() || t("studio.presenter.voiceSample");
  const visemes = useMemo(
    () => visemeTimeline(spoken, 0, Math.max(1.2, spoken.length * 0.05), 30),
    [spoken],
  );
  const manifest = useMemo(() => previewManifest({
    rect,
    vrm: `${import.meta.env.BASE_URL}presenter/animebase_v4_neutral.vrm`,
    look: {
      skin: look.skin,
      hair: look.hair,
      eyes: look.eyes,
      outfit: look.outfit,
      accessory: look.accessory,
      slots: look.slots,
    },
    presenterName: t("studio.presenter.title"),
    visemes,
  }), [rect, look, t, visemes]);

  const pointer = (clientX: number, clientY: number) => {
    const box = frame.current?.getBoundingClientRect();
    if (!box) return { x: 0, y: 0 };
    return { x: ((clientX - box.left) / box.width) * 100, y: ((clientY - box.top) / box.height) * 100 };
  };

  const onPointer = (e: React.PointerEvent, mode: "move" | "resize") => {
    if (!rect) return;
    (e.target as HTMLElement).setPointerCapture(e.pointerId);
    drag.current = { mode, ...pointer(e.clientX, e.clientY), rect: { ...rect } };
  };
  const move = (e: React.PointerEvent) => {
    const d = drag.current;
    if (!d) return;
    const p = pointer(e.clientX, e.clientY);
    const dx = p.x - d.x;
    const dy = p.y - d.y;
    let next = d.mode === "move"
      ? { ...d.rect, x: d.rect.x + dx, y: d.rect.y + dy }
      : { ...d.rect, w: Math.max(8, d.rect.w + dx), h: lock ? Math.max(8, d.rect.w + dx) * (d.rect.h / d.rect.w) : Math.max(8, d.rect.h + dy) };
    next = snapRect(next, [zones.captions, zones.infographic, zones.titleSafe]);
    const placed: PresenterPlacement = { layout: "custom", rect: next };
    latest.current = placed;
    setPlacement(placed);
  };

  const nudge = (e: React.KeyboardEvent) => {
    if (!rect) return;
    const step = e.shiftKey ? 5 : 1;
    const map: Record<string, [number, number]> = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] };
    const delta = map[e.key];
    if (!delta) return;
    e.preventDefault();
    commit({ layout: "custom", rect: snapRect({ ...rect, x: rect.x + delta[0], y: rect.y + delta[1] }, [zones.captions]) });
  };

  // The Classroom session when Studio is served from the same origin, else the sign-in on the Editor tab.
  const token = () => localStorage.getItem("saitory_token") || localStorage.getItem("saitory-token") || "";
  const api = (localStorage.getItem("saitory-studio-api") || "/api").replace(/\/$/, "");
  const send = (method: string, path: string, body?: unknown) => fetch(api + path, {
    method, headers: { "content-type": "application/json", authorization: `Bearer ${token()}` }, ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
  });
  useEffect(() => {
    if (!token()) return;
    send("GET", "/teacher/dashboard").then((r) => (r.ok ? r.json() : { courses: [] })).then((d: { courses?: { courseId: string; title: string }[] }) => {
      setCourses(d.courses ?? []);
      setCourseId((cur) => cur || d.courses?.[0]?.courseId || "");
    }).catch(() => { /* offline: the profile still saves locally */ });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  /** One profile per presenter: the first save creates it, later saves update it. The whole look goes with it. */
  const save = async (): Promise<string | null> => {
    if (!token()) { setNote(t("studio.avatar.needToken")); return null; }
    const body = {
      name: name.trim() || t("studio.presenter.title"),
      look: {
        outfit: "sari", hairStyle: "plait", bindi: look.bindi, sariColor: look.sariColor, borderColor: look.borderColor, blouseColor: look.blouseColor,
        appearance: { skin: look.skin, hair: look.hair, eyes: look.eyes, outfit: look.outfit, accessory: look.accessory },
        slots: look.slots,
      },
      placement,
    };
    try {
      let res = profileId ? await send("PUT", `/presenters/${profileId}`, body) : null;
      // the profile was deleted in the meantime: make a new one
      if (!res || res.status === 404) res = await send("POST", "/presenters", body);
      if (!res.ok) { setNote(t("studio.presenter.saveFailed", { code: res.status })); return null; }
      const id = ((await res.json()) as { presenter: { id: string } }).presenter.id;
      setProfileId(id);
      try { localStorage.setItem(PROFILE_KEY, id); localStorage.setItem(NAME_KEY, body.name); } catch { /* ignore */ }
      setNote(t("studio.avatar.saved"));
      return id;
    } catch { setNote(t("studio.presenter.saveFailed", { code: "network" })); return null; }
  };
  /** Point a course at this profile and this placement: that is what the lesson player reads. */
  const useForCourse = async () => {
    const id = await save();
    if (!id || !courseId) return;
    const res = await send("PUT", `/courses/${courseId}/presenter`, { profileId: id, placement });
    setNote(res.ok ? t("studio.presenter.linked", { course: courses.find((c) => c.courseId === courseId)?.title ?? "" }) : t("studio.presenter.saveFailed", { code: res.status }));
  };

  const randomize = () => {
    const next = randomizeAppearance(Date.now());
    let painted = look;
    for (const cat of CATEGORIES) painted = paint(painted, cat, next[cat]);
    setLook(painted);
  };

  const speak = () => {
    const req = voicePreviewRequest(spoken, locale);
    if (typeof speechSynthesis === "undefined" || !req.text) return;
    const utter = new SpeechSynthesisUtterance(req.text);
    utter.lang = req.lang;
    speechSynthesis.cancel();
    speechSynthesis.speak(utter);
  };

  return <section aria-label={t("studio.presenter.title")} data-testid="presenter-editor" style={{ display: "flex", flexDirection: "column", gap: 16 }}>
    <div style={{ display: "grid", gridTemplateColumns: "180px 1fr 240px", gap: 12, alignItems: "start" }}>
      <nav>
        <p>{t("studio.presenter.presets")}</p>
        {PRESETS.map((id) => <button key={id} type="button" data-testid={`preset-${id}`} onClick={() => commit(presetPlacement(id)!)}>{t(`studio.presenter.preset.${id}`)}</button>)}
      </nav>
      <div>
        <div style={{ display: "flex", gap: 8 }}>
          <button type="button" onClick={() => { const prev = past[past.length - 1]; if (!prev) return; setFuture((f) => [placement, ...f]); setPast((p) => p.slice(0, -1)); setPlacement(prev); }}>{t("studio.presenter.undo")}</button>
          <button type="button" onClick={() => { const nxt = future[0]; if (!nxt) return; setPast((p) => [...p, placement]); setFuture((f) => f.slice(1)); setPlacement(nxt); }}>{t("studio.presenter.redo")}</button>
          <input aria-label={t("studio.presenter.name")} placeholder={t("studio.presenter.name")} value={name} maxLength={80} data-testid="presenter-name" onChange={(e) => setName(e.target.value)} style={{ minWidth: 160 }} />
          <button type="button" data-testid="presenter-save" onClick={() => void save()}>{t("studio.presenter.done")}</button>
          {courses.length > 0 && <>
            <select aria-label={t("studio.presenter.course")} value={courseId} data-testid="presenter-course" onChange={(e) => setCourseId(e.target.value)}>{courses.map((c) => <option key={c.courseId} value={c.courseId}>{c.title}</option>)}</select>
            <button type="button" className="ghost" data-testid="presenter-link" onClick={() => void useForCourse()}>{t("studio.presenter.useForCourse")}</button>
          </>}
        </div>
        <div
          ref={frame}
          onPointerMove={move}
          onPointerUp={() => {
            if (drag.current && latest.current) commit(latest.current);
            drag.current = null;
            latest.current = null;
          }}
          onKeyDown={nudge}
          tabIndex={0}
          style={{ position: "relative", width: "100%", aspectRatio: "16 / 9", background: "#14122b", borderRadius: 12, marginTop: 8 }}
        >
          <div data-testid="presenter-player" style={{ position: "absolute", inset: 0, pointerEvents: "none" }}>
            <Player
              component={LessonVideo}
              inputProps={{ manifest }}
              durationInFrames={manifest.durationFrames}
              fps={manifest.fps}
              compositionWidth={manifest.width}
              compositionHeight={manifest.height}
              style={{ width: "100%", height: "100%" }}
              controls={false}
              loop
              autoPlay
            />
          </div>
          <div style={{ position: "absolute", left: `${zones.infographic.x}%`, top: `${zones.infographic.y}%`, width: `${zones.infographic.w}%`, height: `${zones.infographic.h}%`, border: "1px dashed #7eb6ff", pointerEvents: "none" }} />
          <div style={{ position: "absolute", left: `${zones.captions.x}%`, top: `${zones.captions.y}%`, width: `${zones.captions.w}%`, height: `${zones.captions.h}%`, border: "1px dashed #e8b84b", pointerEvents: "none" }} />
          {rect && <div
            data-testid="presenter-handle"
            onPointerDown={(e) => onPointer(e, "move")}
            style={{ position: "absolute", left: `${rect.x}%`, top: `${rect.y}%`, width: `${rect.w}%`, height: `${rect.h}%`, background: "transparent", border: `3px solid ${look.borderColor}`, borderRadius: placement.layout === "circle" ? "50%" : 8, cursor: "move", zIndex: 2 }}
          >
            <button type="button" data-testid="presenter-resize" aria-label={t("studio.presenter.resize")} onPointerDown={(e) => { e.stopPropagation(); onPointer(e, "resize"); }} style={{ position: "absolute", right: -6, bottom: -6, width: 22, height: 22 }} />
          </div>}
        </div>
        {warnings.length > 0 && <p role="status">{warnings.join(". ")}</p>}
        {note && <p role="status" data-testid="presenter-note">{note}</p>}
      </div>
      <aside>
        <label>{t("studio.presenter.x")}<input aria-label={t("studio.presenter.x")} type="number" value={rect?.x ?? 0} onChange={(e) => rect && commit({ layout: "custom", rect: { ...rect, x: Number(e.target.value) } })} /></label>
        <label>{t("studio.presenter.y")}<input aria-label={t("studio.presenter.y")} type="number" value={rect?.y ?? 0} onChange={(e) => rect && commit({ layout: "custom", rect: { ...rect, y: Number(e.target.value) } })} /></label>
        <label>{t("studio.presenter.w")}<input aria-label={t("studio.presenter.w")} type="number" value={rect?.w ?? 0} onChange={(e) => rect && commit({ layout: "custom", rect: { ...rect, w: Number(e.target.value) } })} /></label>
        <label>{t("studio.presenter.h")}<input aria-label={t("studio.presenter.h")} type="number" value={rect?.h ?? 0} onChange={(e) => rect && commit({ layout: "custom", rect: { ...rect, h: Number(e.target.value) } })} /></label>
        <label><input type="checkbox" checked={lock} onChange={(e) => setLock(e.target.checked)} /> {t("studio.presenter.lock")}</label>
        {CATEGORIES.map((cat) => (
          <div key={cat} style={{ marginTop: 8 }}>
            <div>{t(`studio.presenter.${cat}`)}</div>
            <div style={{ display: "flex", gap: 4, flexWrap: "wrap" }}>
              {APPEARANCE_PALETTES[cat].map((hex) => (
                <button
                  key={hex}
                  type="button"
                  aria-label={`${t(`studio.presenter.${cat}`)} ${hex}`}
                  data-testid={`swatch-${cat}`}
                  onClick={() => setLook(paint(look, cat, hex))}
                  style={{ width: 28, height: 28, background: hex, border: look[cat] === hex ? "2px solid #23215E" : "1px solid #ccc", padding: 0 }}
                />
              ))}
            </div>
          </div>
        ))}
        <button type="button" data-testid="presenter-random" onClick={randomize}>{t("studio.presenter.random")}</button>
      </aside>
    </div>
    <div data-testid="presenter-voice">
      <label>
        {t("studio.presenter.voice")}
        <textarea aria-label={t("studio.presenter.voice")} value={line} rows={2} onChange={(e) => setLine(e.target.value)} style={{ width: "100%" }} placeholder={t("studio.presenter.voiceSample")} />
      </label>
      <button type="button" data-testid="presenter-speak" onClick={speak}>{t("studio.presenter.speak")}</button>
      <p data-testid="presenter-visemes">{t("studio.presenter.visemes")}: {visemes.map((v) => v.v).join(" ")}</p>
    </div>
    <details data-testid="presenter-expert">
      <summary>{t("studio.presenter.expert")} ({EXPERT_MATERIAL_SLOTS.length})</summary>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(220px, 1fr))", gap: 8, maxHeight: 280, overflow: "auto", marginTop: 8 }}>
        {EXPERT_MATERIAL_SLOTS.map((slot) => (
          <label key={slot.slotId} style={{ display: "flex", justifyContent: "space-between", gap: 8, alignItems: "center" }}>
            <span>{slot.materialName}</span>
            <input
              type="color"
              aria-label={slot.materialName}
              value={look.slots[slot.materialName] ?? slot.colorHex}
              onChange={(e) => setLook({ ...look, slots: { ...look.slots, [slot.materialName]: e.target.value } })}
            />
          </label>
        ))}
      </div>
    </details>
  </section>;
}
