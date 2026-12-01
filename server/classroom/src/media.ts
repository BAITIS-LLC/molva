// media.ts — V-9d «Видео урока»: the lesson video rendered in Studio from the
// teacher's recording (avatar + voice, no camera picture of the teacher) is
// uploaded by the course owner and streamed to enrolled students.
//
// Rules:
//  - only the course owner uploads / deletes (the teacher can remove it at any time);
//  - webm or mp4 only, checked by magic bytes, ≤ MEDIA_MAX_BYTES, streamed to
//    disk (never buffered in memory), content-addressed by sha256;
//  - <video> cannot send an Authorization header, so /play hands out a
//    short-lived signed URL (HMAC over lesson + user + expiry); /media checks
//    the signature and serves HTTP Range requests for seeking.

import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import type { IncomingMessage, ServerResponse } from "node:http";
import type { VrmAvatarConfig, VrmMocapSummary, VideoSourceKind } from "./vrm-video";

export const MEDIA_MAX_BYTES = 500 * 1024 * 1024;
export const MEDIA_URL_TTL_MS = 2 * 3600 * 1000;

export interface LessonMedia {
  lessonId: string;
  courseId: string;
  file: string;
  mime: "video/webm" | "video/mp4" | "video/quicktime" | "video/ogg";
  bytes: number;
  sha256: string;
  uploadedBy: string;
  uploadedAt: number;
  externalUrl?: string;
  videoKind?: VideoSourceKind;
  embedUrl?: string;
  vrmAvatar?: VrmAvatarConfig;
  vrmSummary?: VrmMocapSummary;
}

export interface MediaStore {
  put(m: LessonMedia): void;
  get(lessonId: string): LessonMedia | undefined;
  remove(lessonId: string): LessonMedia | undefined;
  /** is this file still used by any lesson (files are content-addressed and may be shared) */
  inUse(file: string): boolean;
}
export function memMediaStore(): MediaStore {
  const m = new Map<string, LessonMedia>();
  return {
    put: (x) => void m.set(x.lessonId, x),
    get: (l) => m.get(l),
    remove: (l) => { const x = m.get(l); m.delete(l); return x; },
    inUse: (f) => [...m.values()].some((x) => x.file === f),
  };
}

export const mediaDir = (): string => {
  const d = process.env.MEDIA_DIR ?? path.join(os.tmpdir(), "saitory-media");
  fs.mkdirSync(d, { recursive: true });
  return d;
};

// ---- Cloud / Object Storage adapter (Replit sidecar GCS & S3 SigV4) --------
// Local MEDIA_DIR acts as the primary store when no cloud env is configured,
// and as a read-through cache for fast 206 Range streaming when Object Storage
// is enabled. If a container redeploy wipes MEDIA_DIR, serveMedia restores the
// content-addressed object from Object Storage on first request.

export interface MediaObjectStorage {
  readonly kind: "replit" | "s3" | string;
  putObject(file: string, localPath: string, mime: string, sha256?: string): Promise<void>;
  getObject(file: string, destPath: string): Promise<boolean>;
  deleteObject(file: string): Promise<void>;
}

export interface S3MediaConfig {
  bucket: string;
  endpoint?: string | undefined;
  region?: string | undefined;
  accessKeyId: string;
  secretAccessKey: string;
  prefix?: string | undefined;
}

export interface ReplitMediaConfig {
  bucket?: string | undefined;
  sidecarEndpoint?: string | undefined;
  gcsEndpoint?: string | undefined;
  prefix?: string | undefined;
}

const EMPTY_SHA256 = "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855";

const rfc3986 = (s: string): string =>
  encodeURIComponent(s).replace(/[!'()*]/g, (c) => "%" + c.charCodeAt(0).toString(16).toUpperCase());

const hmacSha256 = (key: crypto.BinaryLike, data: string): Buffer =>
  crypto.createHmac("sha256", key).update(data).digest();

const sha256Hex = (data: crypto.BinaryLike): string =>
  crypto.createHash("sha256").update(data).digest("hex");

/** Standard AWS Signature Version 4 headers for S3 / Cloudflare R2 / MinIO requests. */
export function awsSigV4Headers(opts: {
  method: string;
  url: URL;
  region: string;
  accessKeyId: string;
  secretAccessKey: string;
  payloadHash?: string | undefined;
  now?: Date | undefined;
}): Record<string, string> {
  const now = opts.now ?? new Date();
  const amzDate = now.toISOString().replace(/[:-]|\.\d{3}/g, "");
  const dateStamp = amzDate.slice(0, 8);
  const payloadHash = opts.payloadHash ?? EMPTY_SHA256;
  const canonicalQuery = [...opts.url.searchParams.entries()]
    .sort(([a, av], [b, bv]) => a.localeCompare(b) || av.localeCompare(bv))
    .map(([k, v]) => `${rfc3986(k)}=${rfc3986(v)}`)
    .join("&");
  const canonicalHeaders = `host:${opts.url.host}\nx-amz-content-sha256:${payloadHash}\nx-amz-date:${amzDate}\n`;
  const signedHeaders = "host;x-amz-content-sha256;x-amz-date";
  const canonicalRequest = [
    opts.method.toUpperCase(),
    opts.url.pathname,
    canonicalQuery,
    canonicalHeaders,
    signedHeaders,
    payloadHash,
  ].join("\n");
  const scope = `${dateStamp}/${opts.region}/s3/aws4_request`;
  const stringToSign = ["AWS4-HMAC-SHA256", amzDate, scope, sha256Hex(canonicalRequest)].join("\n");
  const kDate = hmacSha256(`AWS4${opts.secretAccessKey}`, dateStamp);
  const kRegion = hmacSha256(kDate, opts.region);
  const kService = hmacSha256(kRegion, "s3");
  const kSigning = hmacSha256(kService, "aws4_request");
  const signature = crypto.createHmac("sha256", kSigning).update(stringToSign).digest("hex");
  return {
    authorization: `AWS4-HMAC-SHA256 Credential=${opts.accessKeyId}/${scope}, SignedHeaders=${signedHeaders}, Signature=${signature}`,
    "x-amz-date": amzDate,
    "x-amz-content-sha256": payloadHash,
  };
}

async function writeResponseToDisk(res: Response, destPath: string): Promise<void> {
  const dir = path.dirname(destPath);
  fs.mkdirSync(dir, { recursive: true });
  const tmp = path.join(dir, `.dl-${crypto.randomUUID()}`);
  try {
    if (res.body) {
      await pipeline(Readable.fromWeb(res.body as never), fs.createWriteStream(tmp));
    } else {
      await fs.promises.writeFile(tmp, Buffer.from(await res.arrayBuffer()));
    }
    fs.renameSync(tmp, destPath);
  } catch (e) {
    fs.rmSync(tmp, { force: true });
    if (fs.existsSync(destPath)) return;
    throw e;
  }
}

export function s3MediaObjectStorage(cfg: S3MediaConfig): MediaObjectStorage {
  const region = cfg.region || (cfg.endpoint ? "auto" : "us-east-1");
  const baseUrl = (cfg.endpoint || `https://s3.${region}.amazonaws.com`).replace(/\/+$/, "");
  const prefix = (cfg.prefix ?? "").replace(/^\/+/, "");
  const objectUrl = (file: string): URL => {
    const key = `${prefix}${file}`.replace(/^\/+/, "");
    const encodedKey = key.split("/").map(rfc3986).join("/");
    return new URL(`${baseUrl}/${rfc3986(cfg.bucket)}/${encodedKey}`);
  };
  return {
    kind: "s3",
    async putObject(file, localPath, mime, sha256) {
      const buf = await fs.promises.readFile(localPath);
      const payloadHash = sha256 ?? sha256Hex(buf);
      const url = objectUrl(file);
      const headers = awsSigV4Headers({
        method: "PUT",
        url,
        region,
        accessKeyId: cfg.accessKeyId,
        secretAccessKey: cfg.secretAccessKey,
        payloadHash,
      });
      const res = await fetch(url, {
        method: "PUT",
        headers: { ...headers, "content-type": mime, "content-length": String(buf.byteLength) },
        body: new Uint8Array(buf),
      });
      if (!res.ok) throw new Error(`S3 PUT failed (${res.status})`);
    },
    async getObject(file, destPath) {
      const url = objectUrl(file);
      const headers = awsSigV4Headers({
        method: "GET",
        url,
        region,
        accessKeyId: cfg.accessKeyId,
        secretAccessKey: cfg.secretAccessKey,
        payloadHash: EMPTY_SHA256,
      });
      const res = await fetch(url, { method: "GET", headers });
      if (res.status === 404) return false;
      if (!res.ok) throw new Error(`S3 GET failed (${res.status})`);
      await writeResponseToDisk(res, destPath);
      return true;
    },
    async deleteObject(file) {
      const url = objectUrl(file);
      const headers = awsSigV4Headers({
        method: "DELETE",
        url,
        region,
        accessKeyId: cfg.accessKeyId,
        secretAccessKey: cfg.secretAccessKey,
        payloadHash: EMPTY_SHA256,
      });
      const res = await fetch(url, { method: "DELETE", headers });
      if (!res.ok && res.status !== 404) throw new Error(`S3 DELETE failed (${res.status})`);
    },
  };
}

const replitTokenCache = new Map<string, { token: string; expiresAt: number }>();
const replitBucketCache = new Map<string, string>();

export function replitMediaObjectStorage(cfg?: ReplitMediaConfig): MediaObjectStorage {
  const sidecar = (cfg?.sidecarEndpoint || process.env.REPLIT_SIDECAR_ENDPOINT || "http://127.0.0.1:1106").replace(/\/+$/, "");
  const gcs = (cfg?.gcsEndpoint || process.env.REPLIT_GCS_ENDPOINT || cfg?.sidecarEndpoint || process.env.REPLIT_SIDECAR_ENDPOINT || "https://storage.googleapis.com").replace(/\/+$/, "");
  const prefix = (cfg?.prefix ?? process.env.MEDIA_OBJECT_PREFIX ?? "").replace(/^\/+/, "");
  const objectKey = (file: string): string => `${prefix}${file}`.replace(/^\/+/, "");

  const resolveBucket = async (): Promise<string> => {
    const explicit = cfg?.bucket || process.env.REPLIT_OBJECT_STORAGE_BUCKET;
    if (explicit) return explicit;
    const cached = replitBucketCache.get(sidecar);
    if (cached) return cached;
    const res = await fetch(`${sidecar}/object-storage/default-bucket`);
    if (!res.ok) throw new Error(`Replit sidecar default-bucket failed (${res.status})`);
    const data = (await res.json()) as { bucketId?: string; bucket_id?: string };
    const id = data.bucketId ?? data.bucket_id;
    if (!id) throw new Error("Replit sidecar returned no bucketId");
    replitBucketCache.set(sidecar, id);
    return id;
  };

  const resolveToken = async (): Promise<string> => {
    const now = Date.now();
    const cached = replitTokenCache.get(sidecar);
    if (cached && now < cached.expiresAt) return cached.token;
    const res = await fetch(`${sidecar}/credential`);
    if (!res.ok) throw new Error(`Replit sidecar credential failed (${res.status})`);
    const data = (await res.json()) as { access_token?: string; expires_in?: number };
    if (!data.access_token) throw new Error("Replit sidecar returned no access_token");
    const ttlSec = Math.max(10, (Number(data.expires_in) || 3600) - 60);
    replitTokenCache.set(sidecar, { token: data.access_token, expiresAt: now + ttlSec * 1000 });
    return data.access_token;
  };

  return {
    kind: "replit",
    async putObject(file, localPath, mime) {
      const [bucket, token, buf] = await Promise.all([resolveBucket(), resolveToken(), fs.promises.readFile(localPath)]);
      const key = objectKey(file);
      const url = `${gcs}/upload/storage/v1/b/${encodeURIComponent(bucket)}/o?uploadType=media&name=${encodeURIComponent(key)}`;
      const res = await fetch(url, {
        method: "POST",
        headers: {
          authorization: `Bearer ${token}`,
          "content-type": mime,
          "content-length": String(buf.byteLength),
        },
        body: new Uint8Array(buf),
      });
      if (!res.ok) throw new Error(`Replit Object Storage PUT failed (${res.status})`);
    },
    async getObject(file, destPath) {
      const [bucket, token] = await Promise.all([resolveBucket(), resolveToken()]);
      const key = objectKey(file);
      const url = `${gcs}/storage/v1/b/${encodeURIComponent(bucket)}/o/${encodeURIComponent(key)}?alt=media`;
      const res = await fetch(url, { method: "GET", headers: { authorization: `Bearer ${token}` } });
      if (res.status === 404) return false;
      if (!res.ok) throw new Error(`Replit Object Storage GET failed (${res.status})`);
      await writeResponseToDisk(res, destPath);
      return true;
    },
    async deleteObject(file) {
      const [bucket, token] = await Promise.all([resolveBucket(), resolveToken()]);
      const key = objectKey(file);
      const url = `${gcs}/storage/v1/b/${encodeURIComponent(bucket)}/o/${encodeURIComponent(key)}`;
      const res = await fetch(url, { method: "DELETE", headers: { authorization: `Bearer ${token}` } });
      if (!res.ok && res.status !== 404) throw new Error(`Replit Object Storage DELETE failed (${res.status})`);
    },
  };
}

let customObjectStorage: MediaObjectStorage | null | undefined;

export function setMediaObjectStorage(adapter: MediaObjectStorage | null | undefined): void {
  customObjectStorage = adapter;
}

export function mediaObjectStorage(): MediaObjectStorage | null {
  if (customObjectStorage !== undefined) return customObjectStorage;
  const backend = (process.env.MEDIA_STORAGE_BACKEND ?? "").toLowerCase().trim();
  if (backend === "local") return null;
  if (
    backend === "s3" ||
    (process.env.MEDIA_S3_BUCKET && process.env.MEDIA_S3_ACCESS_KEY_ID && process.env.MEDIA_S3_SECRET_ACCESS_KEY)
  ) {
    return s3MediaObjectStorage({
      bucket: process.env.MEDIA_S3_BUCKET ?? "",
      endpoint: process.env.MEDIA_S3_ENDPOINT,
      region: process.env.MEDIA_S3_REGION,
      accessKeyId: process.env.MEDIA_S3_ACCESS_KEY_ID ?? "",
      secretAccessKey: process.env.MEDIA_S3_SECRET_ACCESS_KEY ?? "",
      prefix: process.env.MEDIA_OBJECT_PREFIX,
    });
  }
  if (backend === "replit" || process.env.REPLIT_OBJECT_STORAGE_BUCKET) {
    return replitMediaObjectStorage({
      bucket: process.env.REPLIT_OBJECT_STORAGE_BUCKET,
      sidecarEndpoint: process.env.REPLIT_SIDECAR_ENDPOINT,
      gcsEndpoint: process.env.REPLIT_GCS_ENDPOINT,
      prefix: process.env.MEDIA_OBJECT_PREFIX,
    });
  }
  return null;
}

const inFlightRestores = new Map<string, Promise<boolean>>();

/** Move uploaded temp file into local MEDIA_DIR cache and persist to Object Storage if configured. */
export async function persistMediaFile(dir: string, tmp: string, file: string, mime: string, sha256: string): Promise<void> {
  const dest = path.join(dir, file);
  fs.renameSync(tmp, dest);
  const obj = mediaObjectStorage();
  if (obj) await obj.putObject(file, dest, mime, sha256);
}

/** Delete a media file from local MEDIA_DIR cache and from Object Storage if configured. */
export async function deleteMediaFile(dir: string, file: string): Promise<void> {
  fs.rmSync(path.join(dir, file), { force: true });
  const obj = mediaObjectStorage();
  if (obj) await obj.deleteObject(file).catch(() => {});
}

/** Ensure `file` exists in local `dir` cache; if missing and Object Storage is configured, restore it once. */
export async function ensureMediaFile(dir: string, file: string): Promise<boolean> {
  const localPath = path.join(dir, file);
  if (fs.existsSync(localPath)) return true;
  const obj = mediaObjectStorage();
  if (!obj) return false;
  const existing = inFlightRestores.get(localPath);
  if (existing) return existing;
  const task = obj
    .getObject(file, localPath)
    .catch(() => false)
    .finally(() => {
      inFlightRestores.delete(localPath);
    });
  inFlightRestores.set(localPath, task);
  return task;
}

/** webm/mkv: EBML header 1A 45 DF A3; mp4/m4v/mov: "ftyp" or QuickTime atom at byte 4; ogg: "OggS"; avi: "RIFF....AVI ". */
export function sniffVideo(head: Buffer): LessonMedia["mime"] | null {
  if (head.length >= 4 && head[0] === 0x1a && head[1] === 0x45 && head[2] === 0xdf && head[3] === 0xa3) return "video/webm";
  if (head.length >= 8 && head.toString("latin1", 4, 8) === "ftyp") {
    return head.length >= 12 && head.toString("latin1", 8, 12) === "qt  " ? "video/quicktime" : "video/mp4";
  }
  if (head.length >= 8 && ["moov", "mdat", "wide", "free", "skip", "pnot"].includes(head.toString("latin1", 4, 8))) return "video/quicktime";
  if (head.length >= 4 && head.toString("latin1", 0, 4) === "OggS") return "video/ogg";
  if (head.length >= 12 && head.toString("latin1", 0, 4) === "RIFF" && head.toString("latin1", 8, 12) === "AVI ") return "video/mp4";
  return null;
}

/** Stream the request body to a temp file; enforce the cap; return sha + mime. */
export async function receiveVideo(req: IncomingMessage, dir: string): Promise<{ tmp: string; bytes: number; sha256: string; mime: LessonMedia["mime"] } | { error: string }> {
  const declared = Number(req.headers["content-length"] ?? 0);
  if (declared > MEDIA_MAX_BYTES) { req.resume(); return { error: "TOO_LARGE" }; }
  const tmp = path.join(dir, `.up-${crypto.randomUUID()}`);
  const out = fs.createWriteStream(tmp);
  const hash = crypto.createHash("sha256");
  let bytes = 0; let head = Buffer.alloc(0);
  try {
    for await (const chunk of req) {
      const c = chunk as Buffer;
      bytes += c.length;
      if (bytes > MEDIA_MAX_BYTES) { out.destroy(); fs.rmSync(tmp, { force: true }); return { error: "TOO_LARGE" }; }
      if (head.length < 16) head = Buffer.concat([head, c]).subarray(0, 16);
      hash.update(c);
      if (!out.write(c)) await new Promise<void>((r) => out.once("drain", () => r()));
    }
    await new Promise<void>((r, j) => out.end((e?: Error | null) => (e ? j(e) : r())));
  } catch { out.destroy(); fs.rmSync(tmp, { force: true }); return { error: "UPLOAD_FAILED" }; }
  const mime = sniffVideo(head);
  if (!mime || bytes === 0) { fs.rmSync(tmp, { force: true }); return { error: "NOT_A_VIDEO" }; }
  return { tmp, bytes, sha256: hash.digest("hex"), mime };
}

// ---- signed URLs ----------------------------------------------------------
const SECRET = (() => process.env.MEDIA_SECRET ?? crypto.randomBytes(32).toString("hex"))();
const mac = (lessonId: string, userId: string, exp: number) =>
  crypto.createHmac("sha256", SECRET).update(`${lessonId}|${userId}|${exp}`).digest("base64url");

export function signedMediaPath(lessonId: string, userId: string, now = Date.now()): string {
  const exp = now + MEDIA_URL_TTL_MS;
  return `/media/${encodeURIComponent(lessonId)}?u=${encodeURIComponent(userId)}&exp=${exp}&sig=${mac(lessonId, userId, exp)}`;
}
export function checkMediaSig(lessonId: string, q: URLSearchParams, now = Date.now()): boolean {
  const u = q.get("u") ?? "", exp = Number(q.get("exp")), sig = q.get("sig") ?? "";
  if (!u || !Number.isFinite(exp) || exp < now) return false;
  const want = Buffer.from(mac(lessonId, u, exp)), got = Buffer.from(sig);
  return want.length === got.length && crypto.timingSafeEqual(want, got);
}

/** Serve a stored file with HTTP Range support (seeking in <video>), restoring from Object Storage on local cache miss. */
export async function serveMedia(req: IncomingMessage, res: ServerResponse, m: LessonMedia, dir: string): Promise<void> {
  const file = path.join(dir, m.file);
  if (!fs.existsSync(file)) {
    const restored = await ensureMediaFile(dir, m.file);
    if (!restored || !fs.existsSync(file)) {
      res.writeHead(404, { "content-type": "application/json" });
      res.end('{"error":"NOT_FOUND"}');
      return;
    }
  }
  const size = fs.statSync(file).size;
  const base = { "content-type": m.mime, "accept-ranges": "bytes", "cache-control": "private, max-age=3600" };
  const range = /^bytes=(\d*)-(\d*)$/.exec(String(req.headers.range ?? ""));
  if (range && (range[1] || range[2])) {
    let start = range[1] ? Number(range[1]) : size - Number(range[2]);
    let end = range[1] && range[2] ? Number(range[2]) : size - 1;
    start = Math.max(0, start); end = Math.min(size - 1, end);
    if (start > end) { res.writeHead(416, { ...base, "content-range": `bytes */${size}` }); res.end(); return; }
    res.writeHead(206, { ...base, "content-range": `bytes ${start}-${end}/${size}`, "content-length": end - start + 1 });
    fs.createReadStream(file, { start, end }).pipe(res);
    return;
  }
  res.writeHead(200, { ...base, "content-length": size });
  fs.createReadStream(file).pipe(res);
}
