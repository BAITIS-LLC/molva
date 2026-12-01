/**
 * Pictures and short clips a lesson script puts on screen.
 *
 * A row of the script may point at a file: a render, a screenshot, a screen
 * recording. The file is stored once under its SHA-256, and that hash is what
 * the signed lesson manifest names — so the picture a learner sees is the one
 * the author signed for, and uploading the same file twice stores it once.
 *
 *  - images: png, jpeg, webp, gif — checked by magic bytes, up to 8 MB;
 *  - clips: webm, mp4 — up to 60 MB (a clip is an illustration; the lesson video
 *    itself goes through the lesson video upload);
 *  - a lesson holds at most MAX_ASSETS_PER_LESSON files;
 *  - served through a signed, expiring URL, like the lesson video. An <img> or
 *    <video> tag cannot send an Authorization header.
 */
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import type { IncomingMessage } from "node:http";
import { checkMediaSig, signedMediaPath, sniffVideo } from "./media";

export const ASSET_IMAGE_MAX_BYTES = 8 * 1024 * 1024;
export const ASSET_CLIP_MAX_BYTES = 60 * 1024 * 1024;
export const MAX_ASSETS_PER_LESSON = 60;
export type AssetMime = "image/png" | "image/jpeg" | "image/webp" | "image/gif" | "video/webm" | "video/mp4";
const EXT: Record<AssetMime, string> = { "image/png": "png", "image/jpeg": "jpg", "image/webp": "webp", "image/gif": "gif", "video/webm": "webm", "video/mp4": "mp4" };

export interface LessonAsset {
  /** sha-256 of the bytes, hex: the name the manifest uses */
  id: string;
  lessonId: string; courseId: string;
  file: string; mime: AssetMime; bytes: number; name: string;
  uploadedBy: string; uploadedAt: number;
}
export interface AssetStore {
  put(a: LessonAsset): void;
  get(lessonId: string, id: string): LessonAsset | undefined;
  ofLesson(lessonId: string): LessonAsset[];
  all(): LessonAsset[];
}
export function memAssetStore(): AssetStore {
  const m = new Map<string, LessonAsset>();
  return {
    put: (a) => { m.set(`${a.lessonId}|${a.id}`, a); },
    get: (lessonId, id) => m.get(`${lessonId}|${id}`),
    ofLesson: (lessonId) => [...m.values()].filter((a) => a.lessonId === lessonId),
    all: () => [...m.values()],
  };
}

export const isAssetId = (v: unknown): v is string => typeof v === "string" && /^[0-9a-f]{64}$/.test(v);

/** What the bytes are, whatever the file was called. SVG is not accepted: it can carry script. */
export function sniffAsset(head: Buffer): AssetMime | null {
  if (head.length >= 8 && head[0] === 0x89 && head.toString("latin1", 1, 4) === "PNG") return "image/png";
  if (head.length >= 3 && head[0] === 0xff && head[1] === 0xd8 && head[2] === 0xff) return "image/jpeg";
  if (head.length >= 12 && head.toString("latin1", 0, 4) === "RIFF" && head.toString("latin1", 8, 12) === "WEBP") return "image/webp";
  if (head.length >= 6 && (head.toString("latin1", 0, 6) === "GIF87a" || head.toString("latin1", 0, 6) === "GIF89a")) return "image/gif";
  const v = sniffVideo(head);
  return v === "video/webm" || v === "video/mp4" ? v : null;
}
export const assetFileName = (sha256: string, mime: AssetMime) => `asset-${sha256}.${EXT[mime]}`;

/** Stream the body to a temp file. The kind is known from the first bytes, and its size cap applies from there. */
export async function receiveAsset(req: IncomingMessage, dir: string): Promise<{ tmp: string; bytes: number; sha256: string; mime: AssetMime } | { error: "TOO_LARGE" | "UPLOAD_FAILED" | "NOT_AN_IMAGE_OR_CLIP" }> {
  if (Number(req.headers["content-length"] ?? 0) > ASSET_CLIP_MAX_BYTES) { req.resume(); return { error: "TOO_LARGE" }; }
  const tmp = path.join(dir, `.up-${crypto.randomUUID()}`);
  const out = fs.createWriteStream(tmp);
  const hash = crypto.createHash("sha256");
  let bytes = 0, head = Buffer.alloc(0), mime: AssetMime | null = null, cap = ASSET_CLIP_MAX_BYTES;
  // The write stream opens its file asynchronously. Removing the temp file before the stream
  // has closed can lose the race with that open and leave the file behind, so wait for close.
  const fail = async (error: "TOO_LARGE" | "UPLOAD_FAILED" | "NOT_AN_IMAGE_OR_CLIP") => {
    req.resume();
    if (!out.closed) await new Promise<void>((r) => { out.once("close", () => r()); out.destroy(); });
    fs.rmSync(tmp, { force: true });
    return { error };
  };
  try {
    for await (const chunk of req) {
      const c = chunk as Buffer;
      bytes += c.length;
      if (head.length < 16) {
        head = Buffer.concat([head, c]).subarray(0, 16);
        if (head.length >= 12 && !mime) {
          mime = sniffAsset(head);
          if (!mime) return await fail("NOT_AN_IMAGE_OR_CLIP");
          cap = mime.startsWith("image/") ? ASSET_IMAGE_MAX_BYTES : ASSET_CLIP_MAX_BYTES;
        }
      }
      if (bytes > cap) return await fail("TOO_LARGE");
      hash.update(c);
      if (!out.write(c)) await new Promise<void>((r) => out.once("drain", () => r()));
    }
    await new Promise<void>((r, j) => out.end((e?: Error | null) => (e ? j(e) : r())));
  } catch { return await fail("UPLOAD_FAILED"); }
  mime = mime ?? sniffAsset(head);
  if (!mime || bytes === 0) { fs.rmSync(tmp, { force: true }); return { error: "NOT_AN_IMAGE_OR_CLIP" }; }
  return { tmp, bytes, sha256: hash.digest("hex"), mime };
}

// One signing scheme for all lesson media: the asset's key is the lesson and the hash.
const sigKey = (lessonId: string, assetId: string) => `la:${lessonId}:${assetId}`;
/** A URL an enrolled learner's browser can load without a header; it expires like the video URL. */
export function signedAssetPath(lessonId: string, assetId: string, userId: string, now = Date.now()): string {
  const q = signedMediaPath(sigKey(lessonId, assetId), userId, now).split("?")[1]!;
  return `/lesson-asset/${encodeURIComponent(lessonId)}/${assetId}?${q}`;
}
export const checkAssetSig = (lessonId: string, assetId: string, q: URLSearchParams, now = Date.now()): boolean => checkMediaSig(sigKey(lessonId, assetId), q, now);
