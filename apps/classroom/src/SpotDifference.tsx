import { API_BASE } from "./apiContext";
/**
 * «Найди отличия» / "Spot the difference" (+ "find the errors").
 *  - SpotBuilder (teacher): upload a course screenshot, drag rectangles, change
 *    them in the browser (recolour / mirror / erase / blur — no model, works
 *    offline) or with the server's AI model, write what changed and WHY it
 *    matters, publish. Screenshots are shrunk and JPEG-compressed in the
 *    browser before upload (low bandwidth).
 *  - CourseGames + SpotPlay (student): click where the pictures differ. The
 *    server checks every click; answers are never sent before they are found.
 */
import { useEffect, useRef, useState } from "react";
import { get, post } from "./api";
import { Hint } from "./Hint";

type Region = { id?: string; x: number; y: number; w: number; h: number; edit: string; explanation: string; aiEdited?: boolean };
type EditKind = "recolor" | "mirror" | "erase" | "blur";
type DraftRegion = Region & { kind: EditKind; instruction: string };
type StaffPuzzle = {
  id: string; courseId: string; title: string; mode: "compare" | "find_errors"; status: "draft" | "published";
  original: { width: number; height: number } | null; modified: { aiEdited: boolean } | null; regions: Region[];
  originalUrl: string | null; modifiedUrl: string | null;
};
type PlayPuzzle = {
  id: string; title: string; mode: "compare" | "find_errors"; aiEdited: boolean;
  original: { url: string; width: number; height: number } | null; modified: { url: string; width: number; height: number } | null;
  total: number; found: (Region & { id: string })[]; misses: number; missesAllowed: number; started: boolean; finished: boolean; quality: number | null;
};

const MAX_W = 1280;
const API = API_BASE;
const imgSrc = (u: string) => `${API}${u}`;
const KIND_LABEL: Record<EditKind, string> = { recolor: "Изменить цвет", mirror: "Отразить", erase: "Удалить", blur: "Размыть" };

const loadImage = (src: string) => new Promise<HTMLImageElement>((resolve, reject) => {
  const img = new Image(); img.crossOrigin = "anonymous"; img.onload = () => resolve(img); img.onerror = reject; img.src = src;
});
/** Draw into a canvas no wider than MAX_W and return it. */
function toCanvas(img: HTMLImageElement): HTMLCanvasElement {
  const scale = Math.min(1, MAX_W / img.naturalWidth);
  const c = document.createElement("canvas");
  c.width = Math.round(img.naturalWidth * scale); c.height = Math.round(img.naturalHeight * scale);
  c.getContext("2d")!.drawImage(img, 0, 0, c.width, c.height);
  return c;
}
/** JPEG under the server limit (1.5 MB), lowering quality if needed. */
function compress(c: HTMLCanvasElement): string {
  for (const q of [0.85, 0.75, 0.6, 0.45]) {
    const url = c.toDataURL("image/jpeg", q);
    if (url.length * 0.75 < 1_400_000) return url;
  }
  return c.toDataURL("image/jpeg", 0.35);
}
/** Apply one in-browser edit to a region (pixel operations: work in every browser). */
function applyEdit(ctx: CanvasRenderingContext2D, W: number, H: number, r: DraftRegion) {
  const x = Math.round(r.x * W), y = Math.round(r.y * H), w = Math.max(1, Math.round(r.w * W)), h = Math.max(1, Math.round(r.h * H));
  const data = ctx.getImageData(x, y, w, h); const p = data.data;
  if (r.kind === "recolor") {
    for (let i = 0; i < p.length; i += 4) { const R = p[i]!, G = p[i + 1]!, B = p[i + 2]!; p[i] = G; p[i + 1] = B; p[i + 2] = R; }
    ctx.putImageData(data, x, y);
  } else if (r.kind === "mirror") {
    const out = ctx.createImageData(w, h);
    for (let yy = 0; yy < h; yy++) for (let xx = 0; xx < w; xx++) {
      const s = (yy * w + (w - 1 - xx)) * 4, d = (yy * w + xx) * 4;
      for (let k = 0; k < 4; k++) out.data[d + k] = p[s + k]!;
    }
    ctx.putImageData(out, x, y);
  } else if (r.kind === "erase") {
    // fill with the average colour of the region's border — "the object is gone"
    let R = 0, G = 0, B = 0, n = 0;
    for (let yy = 0; yy < h; yy++) for (let xx = 0; xx < w; xx++) {
      if (yy > 0 && yy < h - 1 && xx > 0 && xx < w - 1) continue;
      const i = (yy * w + xx) * 4; R += p[i]!; G += p[i + 1]!; B += p[i + 2]!; n++;
    }
    ctx.fillStyle = `rgb(${Math.round(R / n)},${Math.round(G / n)},${Math.round(B / n)})`;
    ctx.fillRect(x, y, w, h);
  } else {
    const tmp = document.createElement("canvas"); tmp.width = Math.max(1, Math.round(w / 8)); tmp.height = Math.max(1, Math.round(h / 8));
    tmp.getContext("2d")!.drawImage(ctx.canvas, x, y, w, h, 0, 0, tmp.width, tmp.height);
    ctx.imageSmoothingEnabled = true;
    ctx.drawImage(tmp, 0, 0, tmp.width, tmp.height, x, y, w, h);
  }
}

export function SpotBuilder({ courses }: { courses: { courseId: string; title: string }[] }) {
  const [courseId, setCourseId] = useState(courses[0]?.courseId ?? "");
  const [list, setList] = useState<StaffPuzzle[]>([]);
  const [open, setOpen] = useState<StaffPuzzle | null>(null);
  const [title, setTitle] = useState(""); const [mode, setMode] = useState<"compare" | "find_errors">("compare");
  const [err, setErr] = useState("");
  useEffect(() => { if (!courseId && courses[0]) setCourseId(courses[0].courseId); }, [courses, courseId]);
  const load = () => courseId && get<{ puzzles: StaffPuzzle[] }>(`/courses/${courseId}/minigames`).then((r) => setList(r.puzzles)).catch((e) => setErr(e.message));
  useEffect(() => { load(); }, [courseId]);
  const create = async () => {
    try { const r = await post<{ puzzle: StaffPuzzle }>("/minigames/spot", { courseId, title, mode }); setOpen(r.puzzle); setTitle(""); load(); }
    catch (e) { setErr((e as Error).message); }
  };
  if (open) return <SpotEditor puzzle={open} onClose={() => { setOpen(null); load(); }} />;
  return <div data-testid="spot-builder">
    <p className="muted">Создайте задание «найди отличия» на основе скриншота курса. К каждому отличию можно добавить объяснение.</p>
    <select value={courseId} onChange={(e) => setCourseId(e.target.value)}>{courses.map((c) => <option key={c.courseId} value={c.courseId}>{c.title}</option>)}</select>
    {err && <p className="err">{err}</p>}
    {list.map((p) => <p key={p.id} className="row" style={{ justifyContent: "space-between" }}>
      <span><b>{p.title}</b> <span className={`badge ${p.status === "published" ? "green" : "amber"}`}>{p.status === "published" ? "Опубликовано" : "Черновик"}</span> <span className="muted">{p.regions.length} отличий · {p.mode === "compare" ? "два изображения" : "поиск ошибок"}</span></span>
      <button className="ghost" onClick={() => setOpen(p)}>{p.status === "published" ? "Открыть" : "Редактировать"}</button></p>)}
    <div className="card"><h3>Новая головоломка</h3>
      <div className="row" style={{ gap: 8, flexWrap: "wrap" }}>
        <input placeholder="Название (например, ошибки освещения)" value={title} onChange={(e) => setTitle(e.target.value)} />
        <select value={mode} onChange={(e) => setMode(e.target.value as typeof mode)}>
          <option value="compare">Два изображения — найдите отличия</option>
          <option value="find_errors">Одно изображение — найдите ошибки</option></select>
        <button onClick={create} disabled={!title || !courseId}>Создать</button>
      </div></div>
  </div>;
}

function SpotEditor({ puzzle, onClose }: { puzzle: StaffPuzzle; onClose: () => void }) {
  const [p, setP] = useState(puzzle);
  const [regions, setRegions] = useState<DraftRegion[]>(puzzle.regions.map((r) => ({ ...r, kind: "recolor", instruction: "" })));
  const [useAi, setUseAi] = useState(false);
  const [busy, setBusy] = useState(false); const [note, setNote] = useState("");
  const original = useRef<HTMLCanvasElement | null>(null);
  const view = useRef<HTMLCanvasElement>(null);
  const drag = useRef<{ x: number; y: number } | null>(null);
  const [live, setLive] = useState<{ x: number; y: number; w: number; h: number } | null>(null);
  const readOnly = p.status === "published";

  const redraw = () => {
    const v = view.current, o = original.current; if (!v || !o) return;
    v.width = o.width; v.height = o.height;
    const ctx = v.getContext("2d")!; ctx.drawImage(o, 0, 0);
    ctx.lineWidth = Math.max(2, o.width / 400);
    regions.forEach((r, i) => {
      ctx.strokeStyle = "#f59e0b"; ctx.strokeRect(r.x * o.width, r.y * o.height, r.w * o.width, r.h * o.height);
      ctx.fillStyle = "#f59e0b"; ctx.font = `${Math.max(14, o.width / 60)}px sans-serif`; ctx.fillText(String(i + 1), r.x * o.width + 4, r.y * o.height + 18);
    });
    if (live) { ctx.strokeStyle = "#22c55e"; ctx.strokeRect(live.x * o.width, live.y * o.height, live.w * o.width, live.h * o.height); }
  };
  useEffect(() => {
    if (p.originalUrl && !original.current) loadImage(imgSrc(p.originalUrl)).then((img) => { original.current = toCanvas(img); redraw(); }).catch(() => setNote("Не удалось загрузить скриншот."));
  }, [p.originalUrl]);
  useEffect(redraw, [regions, live]);

  const pickFile = async (file: File) => {
    setBusy(true); setNote("");
    try {
      const img = await loadImage(URL.createObjectURL(file));
      const c = toCanvas(img); original.current = c;
      const r = await post<{ puzzle: StaffPuzzle }>(`/minigames/spot/${p.id}/image`, { which: "original", dataUrl: compress(c), width: c.width, height: c.height });
      setP(r.puzzle); setRegions([]); redraw();
    } catch (e) { setNote((e as Error).message); } finally { setBusy(false); }
  };
  const norm = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const b = e.currentTarget.getBoundingClientRect();
    return { x: Math.min(1, Math.max(0, (e.clientX - b.left) / b.width)), y: Math.min(1, Math.max(0, (e.clientY - b.top) / b.height)) };
  };
  const onDown = (e: React.PointerEvent<HTMLCanvasElement>) => { if (!readOnly) drag.current = norm(e); };
  const onMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!drag.current) return; const n = norm(e), s = drag.current;
    setLive({ x: Math.min(s.x, n.x), y: Math.min(s.y, n.y), w: Math.abs(n.x - s.x), h: Math.abs(n.y - s.y) });
  };
  const onUp = () => {
    if (live && live.w > 0.01 && live.h > 0.01 && regions.length < 12) setRegions([...regions, { ...live, kind: "recolor", edit: "", explanation: "", instruction: "" }]);
    drag.current = null; setLive(null);
  };
  const update = (i: number, patch: Partial<DraftRegion>) => setRegions(regions.map((r, j) => j === i ? { ...r, ...patch } : r));

  const build = async () => {
    if (!original.current) return;
    setBusy(true); setNote("");
    try {
      let next: StaffPuzzle;
      if (useAi) {
        next = (await post<{ puzzle: StaffPuzzle }>(`/minigames/spot/${p.id}/ai-edit`, { regions: regions.map(({ x, y, w, h, instruction }) => ({ x, y, w, h, instruction })) })).puzzle;
      } else {
        const c = document.createElement("canvas"); c.width = original.current.width; c.height = original.current.height;
        const ctx = c.getContext("2d")!; ctx.drawImage(original.current, 0, 0);
        regions.forEach((r) => applyEdit(ctx, c.width, c.height, r));
        next = (await post<{ puzzle: StaffPuzzle }>(`/minigames/spot/${p.id}/image`, { which: "modified", dataUrl: compress(c), width: c.width, height: c.height })).puzzle;
      }
      next = (await post<{ puzzle: StaffPuzzle }>(`/minigames/spot/${p.id}/regions`, {
        regions: regions.map(({ x, y, w, h, edit, explanation }) => ({ x, y, w, h, edit, explanation, aiEdited: useAi })),
      })).puzzle;
      setP(next); setNote("Изменённое изображение и ответы сохранены.");
    } catch (e) {
      const m = (e as Error).message;
      setNote(m === "AI_MODEL_NOT_CONFIGURED" ? "На сервере не настроена модель ИИ — используйте редактор в браузере." : m);
    } finally { setBusy(false); }
  };
  const publish = async () => {
    try { setP((await post<{ puzzle: StaffPuzzle }>(`/minigames/spot/${p.id}/publish`, {})).puzzle); setNote("Опубликовано — участники курса могут начать игру."); }
    catch (e) { setNote((e as Error).message); }
  };
  const ready = regions.length > 0 && regions.every((r) => r.edit.trim() && r.explanation.trim() && (!useAi || r.instruction.trim()));

  return <div className="card" data-testid="spot-editor">
    <div className="row" style={{ justifyContent: "space-between" }}><h3>{p.title}</h3><button className="ghost" onClick={onClose}>Назад</button></div>
    {!readOnly && <p><label>1. Скриншот курса <input type="file" accept="image/png,image/jpeg,image/webp" disabled={busy} onChange={(e) => e.target.files?.[0] && pickFile(e.target.files[0])} /></label></p>}
    {p.originalUrl && <>
      <p className="muted">2. Выделите на изображении области, которые нужно изменить (не более 12).</p>
      <canvas ref={view} style={{ width: "100%", maxWidth: 900, touchAction: "none", cursor: readOnly ? "default" : "crosshair", borderRadius: 8 }}
        onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onUp} onPointerLeave={onUp} />
      {!readOnly && <p className="row" style={{ gap: 12 }}>
        <label><input type="radio" checked={!useAi} onChange={() => setUseAi(false)} /> Редактировать в браузере</label>
        <label><input type="radio" checked={useAi} onChange={() => setUseAi(true)} /> Изменить с помощью ИИ <Hint text="Модель на сервере перерисует выделенную область по вашему описанию. Участники увидят пометку «Изображение изменено ИИ»." /></label>
      </p>}
      {regions.map((r, i) => <div key={i} className="row" style={{ gap: 6, flexWrap: "wrap", alignItems: "center" }}>
        <b>{i + 1}.</b>
        {!useAi ? <select value={r.kind} disabled={readOnly} onChange={(e) => update(i, { kind: e.target.value as EditKind })}>
          {(Object.keys(KIND_LABEL) as EditKind[]).map((k) => <option key={k} value={k}>{KIND_LABEL[k]}</option>)}</select>
          : <input placeholder="Инструкция для ИИ (например, убрать лампу)" value={r.instruction} disabled={readOnly} onChange={(e) => update(i, { instruction: e.target.value })} />}
        <input placeholder="Что изменилось" value={r.edit} disabled={readOnly} onChange={(e) => update(i, { edit: e.target.value })} />
        <input placeholder="Почему это важно (покажем после ответа)" value={r.explanation} disabled={readOnly} onChange={(e) => update(i, { explanation: e.target.value })} style={{ minWidth: 260, flex: 1 }} />
        {!readOnly && <button className="ghost" onClick={() => setRegions(regions.filter((_, j) => j !== i))}>✕</button>}
      </div>)}
      {!readOnly && <p className="row" style={{ gap: 8 }}>
        <button onClick={build} disabled={busy || !ready}>3. Создать изменённое изображение и сохранить</button>
        <button onClick={publish} disabled={busy || !p.modifiedUrl || !p.regions.length}>4. Опубликовать</button></p>}
      {p.modifiedUrl && <p className="muted">Изменённое изображение{p.modified?.aiEdited ? " (ИИ)" : ""}:<br /><img src={imgSrc(p.modifiedUrl)} alt="Изменённое изображение" style={{ width: "100%", maxWidth: 900, borderRadius: 8 }} /></p>}
    </>}
    {note && <p className="muted">{note}</p>}
  </div>;
}

/** Published puzzles of a course, for the course page. */
export function CourseGames({ courseId }: { courseId: string }) {
  const [list, setList] = useState<PlayPuzzle[]>([]);
  useEffect(() => { get<{ puzzles: PlayPuzzle[] }>(`/courses/${courseId}/minigames`).then((r) => setList(r.puzzles.filter((p) => "total" in p))).catch(() => setList([])); }, [courseId]);
  if (!list.length) return null;
  return <div className="card" data-testid="course-games"><h3>Мини-игры</h3>
    {list.map((p) => <p key={p.id} className="row" style={{ justifyContent: "space-between" }}>
      <span><b>{p.title}</b> <span className="muted">{p.mode === "compare" ? "найдите отличия" : "найдите ошибки"} · {p.found.length}/{p.total}</span></span>
      <a className="primary" href={`#/spot/${p.id}`} style={{ textDecoration: "none", padding: "0.35rem 0.8rem", borderRadius: 8 }}>{p.finished ? "Посмотреть результат" : p.started ? "Продолжить" : "Играть"}</a></p>)}
  </div>;
}

export function SpotPlay({ id }: { id: string }) {
  const [p, setP] = useState<PlayPuzzle | null>(null);
  const [flash, setFlash] = useState<string>(""); const [err, setErr] = useState("");
  useEffect(() => { get<{ puzzle: PlayPuzzle }>(`/minigames/spot/${id}`).then((r) => setP(r.puzzle)).catch((e) => setErr(e.message)); }, [id]);
  if (!p) return err ? <p className="err">{err}</p> : <p className="muted">Загрузка…</p>;
  const start = async () => setP((await post<{ puzzle: PlayPuzzle }>(`/minigames/spot/${id}/start`, {})).puzzle);
  const onClick = async (e: React.MouseEvent<HTMLImageElement>) => {
    if (!p.started || p.finished) return;
    const b = e.currentTarget.getBoundingClientRect();
    try {
      const r = await post<{ hit: boolean; region: Region | null; puzzle: PlayPuzzle }>(`/minigames/spot/${id}/click`, { x: (e.clientX - b.left) / b.width, y: (e.clientY - b.top) / b.height });
      setP(r.puzzle); setFlash(r.hit ? `Найдено: ${r.region!.edit}` : "Здесь отличий нет");
    } catch (x) { if ((x as Error).message !== "TOO_FAST") setFlash((x as Error).message); }
  };
  const Pic = ({ src, w, h, clickable }: { src: string; w: number; h: number; clickable: boolean }) => <div style={{ position: "relative", flex: "1 1 300px", maxWidth: 640 }}>
    <img src={imgSrc(src)} alt="" width={w} height={h} onClick={clickable ? onClick : undefined}
      style={{ width: "100%", height: "auto", borderRadius: 8, cursor: clickable && p.started && !p.finished ? "crosshair" : "default", display: "block" }} />
    {p.found.map((r, i) => <div key={r.id} style={{ position: "absolute", left: `${r.x * 100}%`, top: `${r.y * 100}%`, width: `${r.w * 100}%`, height: `${r.h * 100}%`, border: "3px solid #22c55e", borderRadius: 6, pointerEvents: "none" }}>
      <span className="badge green" style={{ position: "absolute", top: -12, left: -8 }}>{i + 1}</span></div>)}
  </div>;
  return <div data-testid="spot-play">
    <h1>{p.title}</h1>
    {p.aiEdited && <p><span className="badge amber">Изображение изменено ИИ</span></p>}
    <p className="muted">{p.mode === "compare" ? "Нажмите на место, где правое изображение отличается от левого." : "Нажмите на ошибки на изображении."} Найдено: {p.found.length} из {p.total} · ошибки: {p.misses}/{p.missesAllowed}</p>
    {!p.started && <button onClick={start}>Начать</button>}
    <div className="row" style={{ gap: 12, flexWrap: "wrap", alignItems: "flex-start" }}>
      {p.original && <Pic src={p.original.url} w={p.original.width} h={p.original.height} clickable />}
      {p.modified && <Pic src={p.modified.url} w={p.modified.width} h={p.modified.height} clickable />}
    </div>
    {flash && <p className="muted" aria-live="polite">{flash}</p>}
    {p.found.length > 0 && <div className="card"><h3>Найденные отличия</h3>
      {p.found.map((r, i) => <p key={r.id}><b>{i + 1}. {r.edit}.</b> {r.explanation}</p>)}</div>}
    {p.finished && <div className="card"><h3>Готово — {p.quality} / 100</h3><p className="muted">Результат учитывается в ваших заданиях.</p></div>}
  </div>;
}
