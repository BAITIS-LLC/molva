/**
 * File results for internship tasks. Deliberately narrow:
 *  - a short allow-list of document / image / archive types, checked by the file's
 *    CONTENT (magic bytes) and its extension — what the browser declares is ignored;
 *  - no HTML, SVG, scripts or executables (they can run in a browser);
 *  - one file per submission (zip several), 10 MB each, 100 MB per intern;
 *  - stored by content hash through the same media store as lesson videos (local dir or
 *    object storage), served only as an attachment with a fixed content type and
 *    `nosniff`, by a short-lived signed link issued to the intern or a curator.
 * Files are NOT scanned for malware; the curator opens them as downloads. See the ADR.
 */
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import type { IncomingMessage } from "node:http";

export const FILE_MAX_BYTES = Math.max(1, Number(process.env.INTERNSHIP_FILE_MAX_MB ?? 10)) * 1024 * 1024;
export const FILES_MAX_PER_INTERN_BYTES = 100 * 1024 * 1024;

export type FileFamily = "pdf" | "png" | "jpeg" | "webp" | "zip" | "text";
export const FAMILY_MIME: Record<FileFamily, string> = { pdf: "application/pdf", png: "image/png", jpeg: "image/jpeg", webp: "image/webp", zip: "application/zip", text: "text/plain; charset=utf-8" };
/** extension → the content family it must have */
const EXT_FAMILY: Record<string, FileFamily> = {
  pdf: "pdf", png: "png", jpg: "jpeg", jpeg: "jpeg", webp: "webp", zip: "zip", docx: "zip", xlsx: "zip", pptx: "zip", odt: "zip", ods: "zip", txt: "text", md: "text", csv: "text", json: "text",
};
export const ALLOWED_EXTENSIONS = Object.keys(EXT_FAMILY);

/** Safe display name: basename only, no control characters, at most 120 characters. */
export function cleanFileName(raw: unknown): string {
  let n = "";
  try { n = decodeURIComponent(String(raw ?? "")); } catch { n = String(raw ?? ""); }
  n = n.split(/[\\/]/).pop()!.replace(/[\u0000-\u001f\u007f<>:"|?*]/g, "").trim();
  if (n.length > 120) { const ext = n.includes(".") ? n.slice(n.lastIndexOf(".")) : ""; n = n.slice(0, 120 - ext.length) + ext; }
  return n;
}
export const extOf = (name: string) => (name.includes(".") ? name.slice(name.lastIndexOf(".") + 1).toLowerCase() : "");

/** What the first bytes say the file is. Text has no signature: it must be valid-looking UTF-8 without NUL bytes. */
export function sniffFamily(head: Buffer): FileFamily | null {
  if (head.length >= 5 && head.toString("latin1", 0, 5) === "%PDF-") return "pdf";
  if (head.length >= 8 && head.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return "png";
  if (head.length >= 3 && head[0] === 0xff && head[1] === 0xd8 && head[2] === 0xff) return "jpeg";
  if (head.length >= 12 && head.toString("latin1", 0, 4) === "RIFF" && head.toString("latin1", 8, 12) === "WEBP") return "webp";
  if (head.length >= 4 && head[0] === 0x50 && head[1] === 0x4b && (head[2] === 3 || head[2] === 5) && (head[3] === 4 || head[3] === 6)) return "zip";
  if (head.length > 0 && !head.includes(0)) {
    const s = head.toString("utf8");
    // a decoded replacement character means the bytes were not UTF-8 (a binary file with no NUL in its first KB)
    if (!s.includes("�") && !/<\s*(html|script|svg|\?xml)/i.test(s)) return "text";
  }
  return null;
}

export type FileCheck = { ok: true; name: string; family: FileFamily } | { ok: false; error: "BAD_NAME" | "TYPE_NOT_ALLOWED" | "TYPE_MISMATCH" | "EMPTY_FILE" };
/** The name's extension must be on the list AND match what the content really is. */
export function checkFile(rawName: unknown, head: Buffer, bytes: number): FileCheck {
  const name = cleanFileName(rawName);
  if (!name || name.startsWith(".")) return { ok: false, error: "BAD_NAME" };
  if (bytes === 0) return { ok: false, error: "EMPTY_FILE" };
  const want = EXT_FAMILY[extOf(name)];
  if (!want) return { ok: false, error: "TYPE_NOT_ALLOWED" };
  const got = sniffFamily(head);
  return got === want ? { ok: true, name, family: want } : { ok: false, error: "TYPE_MISMATCH" };
}

export interface StoredFile { name: string; family: FileFamily; bytes: number; sha256: string; file: string }

/** Stream the request body to a temp file under a size cap; return its hash and first bytes. */
export async function receiveFile(req: IncomingMessage, dir: string, maxBytes = FILE_MAX_BYTES): Promise<{ tmp: string; bytes: number; sha256: string; head: Buffer } | { error: "TOO_LARGE" | "UPLOAD_FAILED" }> {
  if (Number(req.headers["content-length"] ?? 0) > maxBytes) { req.resume(); return { error: "TOO_LARGE" }; }
  fs.mkdirSync(dir, { recursive: true });
  const tmp = path.join(dir, `.up-${crypto.randomUUID()}`);
  const out = fs.createWriteStream(tmp);
  const hash = crypto.createHash("sha256");
  let bytes = 0; let head = Buffer.alloc(0);
  try {
    for await (const chunk of req) {
      const c = chunk as Buffer;
      bytes += c.length;
      if (bytes > maxBytes) { out.destroy(); fs.rmSync(tmp, { force: true }); return { error: "TOO_LARGE" }; }
      if (head.length < 4096) head = Buffer.concat([head, c]).subarray(0, 4096);
      hash.update(c);
      if (!out.write(c)) await new Promise<void>((r) => out.once("drain", () => r()));
    }
    await new Promise<void>((r, j) => out.end((e?: Error | null) => (e ? j(e) : r())));
  } catch { out.destroy(); fs.rmSync(tmp, { force: true }); return { error: "UPLOAD_FAILED" }; }
  return { tmp, bytes, sha256: hash.digest("hex"), head };
}

export const storedName = (sha256: string, name: string) => `ifile-${sha256}.${extOf(name)}`;
/** Headers for serving: the family decides the type, never the upload; always a download. */
export function downloadHeaders(f: Pick<StoredFile, "name" | "family" | "bytes">): Record<string, string> {
  const ascii = f.name.replace(/[^\x20-\x7e]/g, "_").replace(/"/g, "");
  return {
    "content-type": FAMILY_MIME[f.family], "content-length": String(f.bytes),
    "content-disposition": `attachment; filename="${ascii}"; filename*=UTF-8''${encodeURIComponent(f.name)}`,
    "x-content-type-options": "nosniff", "content-security-policy": "sandbox; default-src 'none'", "cache-control": "private, max-age=600",
  };
}
