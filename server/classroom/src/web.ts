// web.ts — one-port mode (Replit and similar hosts): the same process serves
// the API under /api, the Classroom SPA at / and Studio at /studio/.
// Off unless WEB_DIST is set — the docker/nginx deployment is unchanged.
import fs from "node:fs";
import path from "node:path";
import type { IncomingMessage, ServerResponse } from "node:http";
import { gzipSync } from "node:zlib";

type Handler = (req: IncomingMessage, res: ServerResponse) => void;
const TYPES: Record<string, string> = {
  ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".mjs": "text/javascript", ".css": "text/css",
  ".json": "application/json", ".svg": "image/svg+xml", ".png": "image/png", ".jpg": "image/jpeg", ".webp": "image/webp",
  ".ico": "image/x-icon", ".woff2": "font/woff2", ".webmanifest": "application/manifest+json", ".wasm": "application/wasm",
  ".mp4": "video/mp4", ".webm": "video/webm", ".vrm": "model/gltf-binary", ".task": "application/octet-stream",
  ".zip": "application/zip", ".fountain": "text/plain; charset=utf-8", ".txt": "text/plain; charset=utf-8",
};

const COMPRESSIBLE = new Set([".html", ".js", ".mjs", ".css", ".json", ".svg", ".webmanifest", ".txt", ".fountain", ".wasm"]);
/** Hashed assets never change: compress each once (best level) and keep it in memory. */
const gzCache = new Map<string, Buffer>();
const GZ_CACHE_MAX_BYTES = 64 * 1024 * 1024;
let gzCacheBytes = 0;

/** Serve files from `root` (no path escape); unknown paths fall back to index.html (SPA). */
function serveStatic(root: string, rel: string, res: ServerResponse, gzip = false): void {
  const safe = path.normalize(decodeURIComponent(rel)).replace(/^(\.\.(\/|\\|$))+/, "");
  let file = path.join(root, safe);
  if (!file.startsWith(root)) { res.writeHead(403); res.end(); return; }
  if (!fs.existsSync(file) || fs.statSync(file).isDirectory()) {
    // a missing file with an extension is a 404, not the SPA shell (stale hashed assets, typos)
    if (path.extname(safe)) { res.writeHead(404, { "content-type": "text/plain" }); res.end("not found"); return; }
    file = path.join(root, "index.html");
  }
  if (!fs.existsSync(file)) { res.writeHead(404); res.end("not built"); return; }
  const ext = path.extname(file).toLowerCase();
  const hashed = /\/assets\//.test(file);
  const headers: Record<string, string> = { "content-type": TYPES[ext] ?? "application/octet-stream", "cache-control": hashed ? "public, max-age=31536000, immutable" : "no-cache" };
  // slow mobile data: text assets go gzipped (the JS bundle shrinks about 3–4×)
  if (gzip && COMPRESSIBLE.has(ext)) {
    let gz = hashed ? gzCache.get(file) : undefined;
    if (!gz) {
      gz = gzipSync(fs.readFileSync(file), { level: 9 });
      if (hashed && gzCacheBytes + gz.length <= GZ_CACHE_MAX_BYTES) { gzCache.set(file, gz); gzCacheBytes += gz.length; }
    }
    res.writeHead(200, { ...headers, "content-encoding": "gzip", vary: "accept-encoding", "content-length": String(gz.length) });
    res.end(gz);
    return;
  }
  res.writeHead(200, headers);
  fs.createReadStream(file).pipe(res);
}

export function webRouter(api: Handler, classroomDist: string, studioDist: string | null): Handler {
  const croot = path.resolve(classroomDist), sroot = studioDist ? path.resolve(studioDist) : null;
  return (req, res) => {
    const url = req.url ?? "/";
    if (url === "/api" || url.startsWith("/api/") || url.startsWith("/api?")) { req.url = url.slice(4) || "/"; return api(req, res); }
    if (req.method !== "GET" && req.method !== "HEAD") { res.writeHead(405); res.end(); return; }
    const p = url.split("?")[0]!;
    const gz = /\bgzip\b/.test(String(req.headers["accept-encoding"] ?? ""));
    if (sroot && (p === "/studio" || p.startsWith("/studio/"))) {
      if (p === "/studio") { res.writeHead(301, { location: "/studio/" }); res.end(); return; }
      return serveStatic(sroot, p.slice("/studio/".length), res, gz);
    }
    return serveStatic(croot, p.slice(1), res, gz);
  };
}
