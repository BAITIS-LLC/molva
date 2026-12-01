/**
 * Files attached to script rows, kept in this browser until the lesson is published.
 *
 * A file is named by the SHA-256 of its bytes. The draft stores only that name;
 * the bytes live in IndexedDB (a draft in localStorage has no room for them).
 */
import type { RowAsset } from "@saitory/lesson-format";
import { ASSETS, dbGet, dbPut } from "./db";

export const IMAGE_TYPES = ["image/png", "image/jpeg", "image/webp", "image/gif"];
export const CLIP_TYPES = ["video/webm", "video/mp4"];
/** the server's limits; checked here first so the author hears it before publishing */
export const IMAGE_MAX_BYTES = 8 * 1024 * 1024, CLIP_MAX_BYTES = 60 * 1024 * 1024;

export type AttachError = "TYPE" | "TOO_LARGE" | "STORAGE";

async function sha256Hex(buf: ArrayBuffer): Promise<string> {
  return [...new Uint8Array(await crypto.subtle.digest("SHA-256", buf))].map((b) => b.toString(16).padStart(2, "0")).join("");
}

/** Keep a chosen file and return how the script will name it. */
export async function attachFile(file: File, kind: "image" | "demo"): Promise<RowAsset | { error: AttachError }> {
  const allowed = kind === "image" ? IMAGE_TYPES : [...CLIP_TYPES, ...IMAGE_TYPES];
  if (!allowed.includes(file.type)) return { error: "TYPE" };
  if (file.size > (file.type.startsWith("image/") ? IMAGE_MAX_BYTES : CLIP_MAX_BYTES)) return { error: "TOO_LARGE" };
  try {
    const id = await sha256Hex(await file.arrayBuffer());
    await dbPut(ASSETS, id, new Blob([file], { type: file.type }));
    return { id, mime: file.type, name: file.name.slice(0, 120) };
  } catch { return { error: "STORAGE" }; }
}
export const assetBlob = (id: string): Promise<Blob | undefined> => dbGet<Blob>(ASSETS, id).catch(() => undefined);

// One object URL per file for the life of the page: rows, the board and the preview share it.
const urls = new Map<string, string>();
export async function assetUrl(id: string): Promise<string | null> {
  const have = urls.get(id);
  if (have) return have;
  const blob = await assetBlob(id);
  if (!blob) return null;
  const url = URL.createObjectURL(blob);
  urls.set(id, url);
  return url;
}
