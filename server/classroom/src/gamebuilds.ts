/**
 * Game builds in the showcase. A member uploads a web export (one HTML file or a ZIP:
 * HTML5, Unity WebGL, Godot, Construct, Defold, …) while the project waits for moderation;
 * the build is checked here, and is played from this server under a signed, expiring path
 * in a frame without same-origin rights: the game runs, but cannot read the site's session,
 * cookies or storage, cannot open other pages and cannot reach the network beyond its own files.
 */
import crypto from "node:crypto";
import { readZipEntries, readZipEntry, type ZipEntry, type ZipSource } from "./zipfile";

const MB = 1024 * 1024;
export const GAME_LIMITS = { html: 16 * MB, zip: 80 * MB, unpacked: 200 * MB, entry: 64 * MB, entries: 4000 };

export type GameEngine = "unity" | "godot" | "construct" | "defold" | "html5";
export interface GameFinding { code: string; text: string; file?: string }
export interface GameCheck {
  ok: boolean; kind: "html" | "zip"; engine: GameEngine; entry: string; root: string;
  errors: GameFinding[]; warnings: GameFinding[]; files: number; unpacked: number;
}
export interface GameBuild { name: string; bytes: number; sha256: string; file: string; check: GameCheck; at: number }

const NATIVE = /\.(exe|dll|so|dylib|sh|bat|cmd|com|msi|app|jar|apk|aab|ipa|dmg|pkg|deb|rpm|ps1|vbs|scr)$/i;
const SCANNED = /\.(html?|js|mjs)$/i;
const SCAN_CAP = 16 * MB;

/** What will not work, or will work differently, in the showcase frame. Errors stop the upload. */
const RULES: { re: RegExp; level: "error" | "warning"; code: string; text: string }[] = [
  { re: /GODOT_THREADS_ENABLED\s*=\s*true/, level: "error", code: "THREADS", text: "Сборка Godot с потоками здесь не запустится: экспортируйте без потоков (Thread Support выключен)." },
  { re: /\b(WebSocket|EventSource|RTCPeerConnection)\b/, level: "warning", code: "NETWORK", text: "Сетевая игра в витрине не заработает: соединения наружу закрыты." },
  { re: /<(script|link|img|audio|video|source)\b[^>]*\b(src|href)\s*=\s*["']?\s*(https?:)?\/\//i, level: "warning", code: "EXTERNAL", text: "Файлы с других сайтов не загрузятся: положите в архив всё, что нужно игре." },
  { re: /\bfetch\s*\(\s*["'`](https?:)?\/\//, level: "warning", code: "EXTERNAL", text: "Файлы с других сайтов не загрузятся: положите в архив всё, что нужно игре." },
  { re: /\b(localStorage|sessionStorage|indexedDB)\b|document\s*\.\s*cookie/, level: "warning", code: "STORAGE", text: "Хранилище браузера в витрине закрыто: прогресс не сохранится между запусками." },
  { re: /\bnew\s+(Shared)?Worker\s*\(/, level: "warning", code: "WORKER", text: "Фоновые потоки (Web Workers) могут не работать." },
  { re: /getUserMedia|\bmediaDevices\b/, level: "warning", code: "CAMERA", text: "Камера и микрофон в витрине недоступны." },
];

function engineOf(names: string[]): GameEngine {
  if (names.some((n) => /\.loader\.js$|UnityLoader\.js$/i.test(n))) return "unity";
  if (names.some((n) => /\.pck$/i.test(n))) return "godot";
  if (names.some((n) => /(^|\/)c[23]runtime\.js$/i.test(n))) return "construct";
  if (names.some((n) => /(^|\/)dmloader\.js$/i.test(n))) return "defold";
  return "html5";
}

/** Check one upload. `src` is the HTML file's bytes or the ZIP (in memory or on disk). */
export function checkGameBuild(name: string, src: Buffer | ZipSource): GameCheck {
  const errors: GameFinding[] = [], warnings: GameFinding[] = [];
  const scan = (file: string, text: string) => {
    for (const r of RULES) {
      if (!r.re.test(text)) continue;
      const list = r.level === "error" ? errors : warnings;
      if (!list.some((f) => f.code === r.code)) list.push({ code: r.code, text: r.text, file });
    }
  };
  const size = Buffer.isBuffer(src) ? src.length : src.size;
  if (/\.html?$/i.test(name)) {
    const buf = Buffer.isBuffer(src) ? src : src.read(0, src.size);
    if (size > GAME_LIMITS.html) errors.push({ code: "TOO_LARGE", text: "HTML-файл больше 16 МБ: соберите игру в ZIP." });
    else if (buf.includes(0)) errors.push({ code: "NOT_TEXT", text: "Файл не похож на HTML." });
    else scan(name, buf.toString("utf8"));
    return { ok: errors.length === 0, kind: "html", engine: "html5", entry: "", root: "", errors, warnings, files: 1, unpacked: size };
  }
  const fail = (code: string, text: string): GameCheck =>
    ({ ok: false, kind: "zip", engine: "html5", entry: "", root: "", errors: [...errors, { code, text }], warnings, files: 0, unpacked: 0 });
  if (!/\.zip$/i.test(name)) return fail("TYPE", "Нужен ZIP с веб-сборкой игры или один HTML-файл.");
  if (size > GAME_LIMITS.zip) errors.push({ code: "TOO_LARGE", text: "ZIP больше 80 МБ." });
  const list = readZipEntries(src);
  if (!Array.isArray(list)) return fail(list.error, list.error === "ENCRYPTED" ? "Архив зашифрован." : list.error === "ZIP64" ? "Архив в формате ZIP64 не поддерживается: упакуйте сборку обычным ZIP." : "Архив повреждён или это не ZIP.");
  const junk = (n: string) => n.startsWith("__MACOSX/") || /(^|\/)\.DS_Store$/.test(n);
  const files = list.filter((e) => !e.dir && !junk(e.name));
  if (files.length > GAME_LIMITS.entries) errors.push({ code: "TOO_MANY_FILES", text: `В архиве больше ${GAME_LIMITS.entries} файлов.` });
  let unpacked = 0;
  for (const e of files) {
    unpacked += e.size;
    if (e.name.startsWith("/") || /^[a-z]:/i.test(e.name) || e.name.split("/").includes("..")) errors.push({ code: "BAD_PATH", text: "Недопустимый путь в архиве.", file: e.name });
    if (NATIVE.test(e.name)) errors.push({ code: "NATIVE", text: "Исполняемые файлы и сборки под Windows, macOS, Android не принимаются: нужна веб-сборка.", file: e.name });
    if (e.size > GAME_LIMITS.entry) errors.push({ code: "ENTRY_TOO_LARGE", text: "Файл больше 64 МБ.", file: e.name });
  }
  if (unpacked > GAME_LIMITS.unpacked) errors.push({ code: "UNPACKED_TOO_LARGE", text: "После распаковки больше 200 МБ." });
  // one index.html, at the top or inside a single shared folder
  const tops = new Set(files.map((e) => (e.name.includes("/") ? e.name.split("/")[0] + "/" : "")));
  const root = tops.size === 1 && !tops.has("") ? [...tops][0]! : "";
  const indexes = files.filter((e) => /(^|\/)index\.html?$/i.test(e.name) && e.name.slice(root.length).split("/").length === 1);
  if (indexes.length !== 1) errors.push({ code: "NO_INDEX", text: indexes.length ? "В корне несколько index.html." : "Нет index.html в корне архива (или в одной общей папке). Нужна веб-сборка (Web, HTML5, WebGL)." });
  const engine = engineOf(files.map((e) => e.name));
  if (!errors.some((f) => ["TOO_LARGE", "UNPACKED_TOO_LARGE", "TOO_MANY_FILES"].includes(f.code))) {
    for (const e of files.filter((x) => SCANNED.test(x.name) && x.size <= SCAN_CAP)) {
      const data = readZipEntry(src, e, SCAN_CAP);
      if (!data) { errors.push({ code: "BAD_ENTRY", text: "Файл в архиве не читается.", file: e.name }); continue; }
      scan(e.name, data.toString("utf8"));
    }
  }
  return { ok: errors.length === 0, kind: "zip", engine, entry: indexes[0]?.name ?? "", root, errors, warnings, files: files.length, unpacked };
}

// ---- the signed path a build is played under ------------------------------------
const SECRET = process.env.MEDIA_SECRET ?? crypto.randomBytes(32).toString("hex");
export const PLAY_TTL_MS = 6 * 3600_000;
const sign = (id: string, sha: string, exp: number) => crypto.createHmac("sha256", SECRET).update(`game|${id}|${sha}|${exp}`).digest("base64url");
export function playPath(projectId: string, sha256: string, now = Date.now()): string {
  const exp = now + PLAY_TTL_MS, sha = sha256.slice(0, 16);
  return `/game-play/${projectId}/${sha}/${exp}/${sign(projectId, sha, exp)}/`;
}
export function checkPlay(projectId: string, sha: string, exp: number, s: string, now = Date.now()): boolean {
  if (!Number.isFinite(exp) || exp < now) return false;
  const want = Buffer.from(sign(projectId, sha, exp)), got = Buffer.from(s);
  return want.length === got.length && crypto.timingSafeEqual(want, got);
}

const MIME: Record<string, string> = {
  html: "text/html; charset=utf-8", htm: "text/html; charset=utf-8", js: "text/javascript; charset=utf-8", mjs: "text/javascript; charset=utf-8",
  css: "text/css; charset=utf-8", json: "application/json", wasm: "application/wasm", data: "application/octet-stream", pck: "application/octet-stream",
  png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg", gif: "image/gif", webp: "image/webp", svg: "image/svg+xml", ico: "image/x-icon",
  mp3: "audio/mpeg", ogg: "audio/ogg", wav: "audio/wav", m4a: "audio/mp4", mp4: "video/mp4", webm: "video/webm",
  woff: "font/woff", woff2: "font/woff2", ttf: "font/ttf", otf: "font/otf", txt: "text/plain; charset=utf-8", xml: "application/xml",
};
/**
 * The CSP sandbox holds even when the address is opened directly, outside the frame.
 * The document's origin is opaque, so its own files are cross-origin to it: they are
 * served with CORS open, which is safe for a public, signed, expiring path.
 */
export const GAME_HEADERS = {
  "content-security-policy": "sandbox allow-scripts allow-pointer-lock; default-src 'self' data: blob: 'unsafe-inline' 'unsafe-eval' 'wasm-unsafe-eval'; connect-src 'self' data: blob:; worker-src 'self' blob:; frame-src 'none'; form-action 'none'",
  "x-content-type-options": "nosniff", "referrer-policy": "no-referrer", "cache-control": "private, max-age=3600",
  "cross-origin-resource-policy": "cross-origin", "access-control-allow-origin": "*",
};

/**
 * One file of the build. Unity's compressed exports (.br, .gz) are sent with the matching
 * Content-Encoding, so the browser unpacks them as the loader expects.
 */
export function gameFile(check: GameCheck, src: Buffer | ZipSource, entries: ZipEntry[] | null, rel: string): { type: string; encoding?: string; data: Buffer } | null {
  const file = rel === "" ? "index.html" : rel;
  if (check.kind === "html") {
    if (file !== "index.html") return null;
    return { type: MIME.html!, data: Buffer.isBuffer(src) ? src : src.read(0, src.size) };
  }
  if (!entries) return null;
  const want = file === "index.html" && check.entry ? check.entry : check.root + file;
  if (want.split("/").includes("..")) return null;
  const e = entries.find((x) => x.name === want && !x.dir);
  if (!e) return null;
  const data = readZipEntry(src, e, GAME_LIMITS.entry);
  if (!data) return null;
  const packed = /\.(br|gz)$/i.exec(want);
  const inner = packed ? want.slice(0, -packed[0].length) : want;
  const ext = inner.includes(".") ? inner.split(".").pop()!.toLowerCase() : "";
  return { type: MIME[ext] ?? "application/octet-stream", ...(packed ? { encoding: packed[1]!.toLowerCase() === "br" ? "br" : "gzip" } : {}), data };
}

/** What the author and moderators see about a build; viewers only learn that it is playable. */
export const buildView = (b: GameBuild | null | undefined, full: boolean) => !b ? null : full
  ? { name: b.name, bytes: b.bytes, engine: b.check.engine, files: b.check.files, unpacked: b.check.unpacked, warnings: b.check.warnings, at: b.at }
  : { engine: b.check.engine };
