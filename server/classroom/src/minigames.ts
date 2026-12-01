/**
 * Mini-game «Найди отличия» / "Spot the difference" (and its sibling "find the
 * errors": only the changed image is shown). Built by the teacher from a
 * course screenshot:
 *   1. upload the original screenshot;
 *   2. mark regions and change them — in the browser (recolour, mirror, erase,
 *      blur: no model, works offline) or with an AI image model
 *      (IMAGE_EDIT_MODEL_PATH) — AI-changed pictures are always labelled;
 *   3. give every difference an EXPLANATION: what changed and why it matters
 *      (a missing light → wrong shadows). Finding a difference reveals it —
 *      the game is a learning action (discrimination), not decoration.
 * The regions never reach the student before they are found; clicks are
 * checked on the server, and a misclick budget stops "click everywhere".
 */
import { createHash, createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { uuid } from "./auth";

export type SpotMode = "compare" | "find_errors";
export type ImageMime = "image/png" | "image/jpeg" | "image/webp";
export interface StoredImage { file: string; sha256: string; mime: ImageMime; bytes: number; width: number; height: number; aiEdited: boolean }

export interface SpotRegion {
  id: string;
  x: number; y: number; w: number; h: number; // normalised 0..1 of the image
  edit: string;          // what was changed ("lamp removed")
  explanation: string;   // why it matters
  aiEdited: boolean;
}
export interface SpotPuzzle {
  id: string;
  courseId: string;
  lessonId: string | null;
  authorUserId: string;
  title: string;
  mode: SpotMode;
  original: StoredImage | null;
  modified: StoredImage | null;
  regions: SpotRegion[];
  status: "draft" | "published";
  createdAt: number;
  updatedAt: number;
}
export interface SpotAttempt {
  puzzleId: string;
  userId: string;
  startedAt: number;
  found: string[];
  misses: number;
  lastClickAt: number;
  finishedAt: number | null;
  quality: number | null;
}

export interface MiniGameStore {
  put(p: SpotPuzzle): void;
  get(id: string): SpotPuzzle | undefined;
  ofCourse(courseId: string): SpotPuzzle[];
  putAttempt(a: SpotAttempt): void;
  attempt(puzzleId: string, userId: string): SpotAttempt | undefined;
}
export const memMiniGameStore = (): MiniGameStore => {
  const puzzles = new Map<string, SpotPuzzle>();
  const attempts = new Map<string, SpotAttempt>();
  return {
    put: (p) => puzzles.set(p.id, p),
    get: (id) => puzzles.get(id),
    ofCourse: (c) => [...puzzles.values()].filter((p) => p.courseId === c),
    putAttempt: (a) => attempts.set(`${a.puzzleId}:${a.userId}`, a),
    attempt: (p, u) => attempts.get(`${p}:${u}`),
  };
};

export const IMAGE_MAX_BYTES = 1_500_000;  // screenshots are compressed in the browser first (low bandwidth)
export const REGIONS_MIN = 1;
export const REGIONS_MAX = 12;
export const HIT_TOLERANCE = 0.015;        // fingers on small phone screens
export const MISSES_PER_REGION = 3;
export const MIN_CLICK_INTERVAL_MS = 250;

export function newPuzzle(input: { courseId: string; lessonId: string | null; authorUserId: string; title: string; mode: SpotMode }): SpotPuzzle {
  const now = Date.now();
  return { ...input, id: uuid(), original: null, modified: null, regions: [], status: "draft", createdAt: now, updatedAt: now };
}

/** Decode a data URL and check the magic bytes — the declared type is not trusted. */
export function decodeImage(dataUrl: string): { buf: Buffer; mime: ImageMime } | { error: string } {
  const m = /^data:(image\/(?:png|jpeg|webp));base64,([A-Za-z0-9+/=]+)$/.exec(dataUrl);
  if (!m) return { error: "BAD_DATA_URL" };
  const buf = Buffer.from(m[2]!, "base64");
  if (buf.length === 0) return { error: "EMPTY" };
  if (buf.length > IMAGE_MAX_BYTES) return { error: "TOO_LARGE" };
  const sniffed: ImageMime | null =
    buf.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) ? "image/png"
    : buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff ? "image/jpeg"
    : buf.subarray(0, 4).toString("ascii") === "RIFF" && buf.subarray(8, 12).toString("ascii") === "WEBP" ? "image/webp"
    : null;
  if (!sniffed) return { error: "NOT_AN_IMAGE" };
  return { buf, mime: sniffed };
}
export const extOf = (mime: ImageMime) => mime === "image/png" ? "png" : mime === "image/jpeg" ? "jpg" : "webp";
export const fileFor = (buf: Buffer, mime: ImageMime) => {
  const sha256 = createHash("sha256").update(buf).digest("hex");
  return { sha256, file: `spot-${sha256}.${extOf(mime)}` };
};

/** Validate teacher-marked regions (normalised, inside the image, not degenerate). */
export function checkRegions(raw: unknown): SpotRegion[] | { error: string } {
  if (!Array.isArray(raw) || raw.length < REGIONS_MIN || raw.length > REGIONS_MAX) return { error: "REGION_COUNT" };
  const out: SpotRegion[] = [];
  for (const r of raw as Record<string, unknown>[]) {
    const x = Number(r.x), y = Number(r.y), w = Number(r.w), h = Number(r.h);
    if (![x, y, w, h].every(Number.isFinite) || x < 0 || y < 0 || w < 0.01 || h < 0.01 || x + w > 1.0001 || y + h > 1.0001) return { error: "REGION_BOUNDS" };
    const explanation = String(r.explanation ?? "").trim();
    const edit = String(r.edit ?? "").trim();
    if (!explanation || explanation.length > 500 || !edit || edit.length > 200) return { error: "REGION_TEXT", };
    out.push({ id: typeof r.id === "string" && r.id ? r.id.slice(0, 40) : uuid().slice(0, 8), x, y, w, h, edit, explanation, aiEdited: r.aiEdited === true });
  }
  return out;
}

/** Student-safe view: images and the regions ALREADY found, never the rest. */
export function publicPuzzle(p: SpotPuzzle, a: SpotAttempt | undefined, imageUrl: (img: StoredImage) => string) {
  const found = new Set(a?.found ?? []);
  return {
    id: p.id, title: p.title, mode: p.mode, courseId: p.courseId, lessonId: p.lessonId,
    // "find the errors" shows only the changed picture
    original: p.mode === "compare" && p.original ? { url: imageUrl(p.original), width: p.original.width, height: p.original.height } : null,
    modified: p.modified ? { url: imageUrl(p.modified), width: p.modified.width, height: p.modified.height } : null,
    aiEdited: !!p.modified?.aiEdited || p.regions.some((r) => r.aiEdited),
    total: p.regions.length,
    found: p.regions.filter((r) => found.has(r.id)).map((r) => ({ id: r.id, x: r.x, y: r.y, w: r.w, h: r.h, edit: r.edit, explanation: r.explanation })),
    misses: a?.misses ?? 0,
    missesAllowed: p.regions.length * MISSES_PER_REGION,
    started: !!a,
    finished: a?.finishedAt != null,
    quality: a?.quality ?? null,
  };
}

/** Quality 0..100: share found, minus a little per misclick. Time is shown, not scored (slow devices). */
export const qualityOf = (found: number, total: number, misses: number) =>
  Math.max(0, Math.round(100 * (found / total) - Math.min(40, misses * 5)));

export type ClickOutcome =
  | { error: "NOT_STARTED" | "FINISHED" | "TOO_FAST" }
  | { hit: boolean; region: SpotRegion | null; attempt: SpotAttempt };

export function click(p: SpotPuzzle, a: SpotAttempt | undefined, x: number, y: number, now = Date.now()): ClickOutcome {
  if (!a) return { error: "NOT_STARTED" };
  if (a.finishedAt !== null) return { error: "FINISHED" };
  if (now - a.lastClickAt < MIN_CLICK_INTERVAL_MS) return { error: "TOO_FAST" };
  const t = HIT_TOLERANCE;
  const region = p.regions.find((r) => !a.found.includes(r.id) && x >= r.x - t && x <= r.x + r.w + t && y >= r.y - t && y <= r.y + r.h + t) ?? null;
  const found = region ? [...a.found, region.id] : a.found;
  const misses = region ? a.misses : a.misses + 1;
  const done = found.length === p.regions.length || misses >= p.regions.length * MISSES_PER_REGION;
  const next: SpotAttempt = {
    ...a, found, misses, lastClickAt: now,
    finishedAt: done ? now : null,
    quality: done ? qualityOf(found.length, p.regions.length, misses) : null,
  };
  return { hit: !!region, region, attempt: next };
}

// ---- signed image URLs (<img> cannot send Authorization) ----
const SECRET = process.env.MEDIA_SECRET ?? randomBytes(32).toString("hex");
export const IMAGE_URL_TTL_MS = 6 * 3600_000;
const mac = (file: string, exp: number) => createHmac("sha256", SECRET).update(`spot|${file}|${exp}`).digest("base64url");
/** Expiry rounded to the hour so the URL — and the browser cache — stays stable. */
export function signedImagePath(file: string, now = Date.now()): string {
  const exp = Math.ceil((now + IMAGE_URL_TTL_MS) / 3600_000) * 3600_000;
  return `/minigames/images/${encodeURIComponent(file)}?exp=${exp}&sig=${mac(file, exp)}`;
}
export function checkImageSig(file: string, q: URLSearchParams, now = Date.now()): boolean {
  const exp = Number(q.get("exp")), sig = q.get("sig") ?? "";
  if (!Number.isFinite(exp) || exp < now) return false;
  const want = Buffer.from(mac(file, exp)), got = Buffer.from(sig);
  return want.length === got.length && timingSafeEqual(want, got);
}

// ---- pluggable AI image editing ----
/** Contract: a module at IMAGE_EDIT_MODEL_PATH exporting
 *  `edit({image, mime, regions:[{x,y,w,h,instruction}]}) → Promise<{image: Buffer, mime}>`
 *  (e.g. an inpainting model run by the school server or a hosted API). */
export interface ImageEditModel {
  edit(input: { image: Buffer; mime: ImageMime; regions: { x: number; y: number; w: number; h: number; instruction: string }[] }): Promise<{ image: Buffer; mime: ImageMime }>;
}
let imageEditModel: ImageEditModel | null = null;
export const setImageEditModel = (m: ImageEditModel | null) => { imageEditModel = m; };
export const currentImageEditModel = () => imageEditModel;
