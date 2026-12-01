/**
 * The ludogram lab: members prepare a ludogram for the GICI journal (gamedev.science).
 * The journal stays the scholarly record — review, DOI, issues. The lab is the way there:
 *  - a draft holds the journal's own fields (so nothing is retyped when it is sent) and
 *    versions of the playable module (one HTML file or a ZIP with one index.html);
 *  - every upload is checked against the journal's HTML5 upload profile before an editor
 *    ever sees it, and can be played here in an isolated preview;
 *  - a teacher or a league moderator reviews it through four lenses — no scores;
 *  - a ready draft downloads as a package for the journal's submission form.
 * A minor publishes only with a named academic supervisor and their parent's consent:
 * a teacher of their school confirms both before the package can be downloaded.
 * The lab collects no data from players, and no module may (the journal's profile says so).
 */
import crypto from "node:crypto";
import { uuid } from "./auth";
import { clean, CONTACT, err, flagsOf, HARM, httpsLink, type LeagueCtx, type Res } from "./league";
import { readZipEntries, readZipEntry, type ZipEntry } from "./zipfile";

// ---- the journal's upload profile (gamedev.science, «Людограмма GICI: профиль загрузки HTML5») ----
export const LIMITS = { html: 8 * 1024 * 1024, zip: 10 * 1024 * 1024, unpacked: 24 * 1024 * 1024, entry: 8 * 1024 * 1024, entries: 500 };
const BANNED_EXT = /\.(br|gz|exe|dll|so|dylib|sh|bat|cmd|com|msi|app|jar|apk|wasm|pck|unityweb|data\.unityweb)$/i;
const TEXT_EXT = /\.(html?|js|css)$/i;

export interface Finding { code: string; text: string; file?: string }
export interface Preflight {
  ok: boolean; kind: "html" | "zip"; entry: string; root: string;
  errors: Finding[]; warnings: Finding[]; files: number; unpacked: number;
}

/** Things the journal's player will not run, or will run differently. Each pattern is checked per text file. */
const RULES: { re: RegExp; level: "error" | "warning"; code: string; text: string; only?: RegExp }[] = [
  { re: /<script[^>]*\btype\s*=\s*["']?module/i, level: "error", code: "ES_MODULE", text: "ES-модули не поддерживаются: соберите скрипт в обычный файл." },
  { re: /^\s*import\s[^;]*\bfrom\s*["']|\bimport\s*\(/m, level: "error", code: "ES_MODULE", text: "ES-модули не поддерживаются: соберите скрипт в обычный файл.", only: /\.js$/i },
  { re: /\bnew\s+(Shared)?Worker\s*\(/, level: "error", code: "WORKER", text: "Web Workers не поддерживаются." },
  { re: /serviceWorker\s*\.\s*register/, level: "error", code: "SERVICE_WORKER", text: "Сервис-воркеры не поддерживаются." },
  { re: /<iframe\b/i, level: "error", code: "IFRAME", text: "Вложенные iframe не поддерживаются." },
  { re: /\bWebAssembly\s*\./, level: "error", code: "WASM", text: "WASM не поддерживается." },
  { re: /createUnityInstance|UnityLoader|\.unityweb\b/, level: "error", code: "UNITY", text: "Сборки Unity требуют другого профиля запуска." },
  { re: /\bengine\.startGame\b|godot\.(js|wasm)|\.pck["']/, level: "error", code: "GODOT", text: "Сборки Godot требуют другого профиля запуска." },
  { re: /<(script|img|link|audio|video|source|embed|object)\b[^>]*\b(src|href)\s*=\s*["']?\s*(https?:)?\/\//i, level: "error", code: "EXTERNAL_RESOURCE", text: "Внешний ресурс: все зависимости должны лежать в архиве.", only: /\.html?$/i },
  { re: /url\(\s*["']?\s*(https?:)?\/\//i, level: "error", code: "EXTERNAL_RESOURCE", text: "Внешний ресурс в CSS: положите файл в архив." },
  { re: /\bfetch\s*\(\s*["'`](https?:)?\/\//, level: "error", code: "EXTERNAL_FETCH", text: "Сетевые запросы наружу блокируются." },
  { re: /\b(WebSocket|EventSource|RTCPeerConnection)\b/, level: "error", code: "NETWORK", text: "Сетевые соединения и WebRTC не поддерживаются." },
  { re: /<a\b[^>]*\bhref\s*=\s*["']?\s*https?:\/\//i, level: "warning", code: "EXTERNAL_LINK", text: "Внешние ссылки в модуле отключены: укажите источники в статье.", only: /\.html?$/i },
  { re: /\bsrcset\s*=/i, level: "warning", code: "SRCSET", text: "srcset не поддерживается: используйте src." },
  { re: /\b(localStorage|sessionStorage|indexedDB)\b|document\s*\.\s*cookie/, level: "warning", code: "STORAGE", text: "Постоянное хранилище браузера недоступно: модуль не должен на него полагаться." },
  { re: /getUserMedia|\bmediaDevices\b/, level: "warning", code: "CAMERA", text: "Камера и микрофон недоступны." },
  { re: /\bXMLHttpRequest\b|sendBeacon|method\s*:\s*["'](POST|PUT|PATCH|DELETE)/i, level: "warning", code: "NOT_GET", text: "fetch поддерживает только GET и HEAD к файлам архива." },
];

/** Check one upload against the journal's profile. `name` is what the member called the file. */
export function preflight(name: string, buf: Buffer): Preflight {
  const errors: Finding[] = [], warnings: Finding[] = [];
  const isZip = /\.zip$/i.test(name), isHtml = /\.html?$/i.test(name);
  const scan = (file: string, text: string) => {
    for (const r of RULES) {
      if (r.only && !r.only.test(file)) continue;
      if (!r.re.test(text)) continue;
      const list = r.level === "error" ? errors : warnings;
      if (!list.some((f) => f.code === r.code && f.file === file)) list.push({ code: r.code, text: r.text, file });
    }
  };
  if (!isZip && !isHtml) return { ok: false, kind: "html", entry: "", root: "", errors: [{ code: "TYPE", text: "Нужен один HTML-файл или ZIP." }], warnings, files: 0, unpacked: 0 };
  if (isHtml) {
    if (buf.length > LIMITS.html) errors.push({ code: "TOO_LARGE", text: "HTML-файл больше 8 МБ." });
    if (buf.includes(0)) errors.push({ code: "NOT_TEXT", text: "Файл не похож на HTML." });
    else scan(name, buf.toString("utf8"));
    return { ok: errors.length === 0, kind: "html", entry: "", root: "", errors, warnings, files: 1, unpacked: buf.length };
  }
  if (buf.length > LIMITS.zip) errors.push({ code: "TOO_LARGE", text: "ZIP больше 10 МБ." });
  const list = readZipEntries(buf);
  if (!Array.isArray(list)) {
    const text = list.error === "ENCRYPTED" ? "Архив зашифрован." : list.error === "ZIP64" ? "Архив в формате ZIP64 не поддерживается." : "Архив повреждён или это не ZIP.";
    return { ok: false, kind: "zip", entry: "", root: "", errors: [...errors, { code: list.error, text }], warnings, files: 0, unpacked: 0 };
  }
  const junk = (n: string) => n.startsWith("__MACOSX/") || /(^|\/)\.DS_Store$/.test(n);
  const files = list.filter((e) => !e.dir && !junk(e.name));
  if (list.some((e) => junk(e.name))) warnings.push({ code: "JUNK", text: "В архиве служебные файлы macOS (__MACOSX, .DS_Store): лучше их убрать." });
  if (files.length > LIMITS.entries) errors.push({ code: "TOO_MANY_FILES", text: `В архиве больше ${LIMITS.entries} файлов.` });
  let unpacked = 0;
  for (const e of files) {
    unpacked += e.size;
    if (e.name.startsWith("/") || /^[a-z]:/i.test(e.name) || e.name.split("/").includes("..")) errors.push({ code: "BAD_PATH", text: "Недопустимый путь в архиве.", file: e.name });
    if (BANNED_EXT.test(e.name)) errors.push({ code: "BANNED_FILE", text: "Такие файлы не допускаются (сжатые .br/.gz, исполняемые, WASM, сборки движков).", file: e.name });
    if (e.size > LIMITS.entry) errors.push({ code: "ENTRY_TOO_LARGE", text: "Файл больше 8 МБ.", file: e.name });
  }
  if (unpacked > LIMITS.unpacked) errors.push({ code: "UNPACKED_TOO_LARGE", text: "После распаковки больше 24 МБ." });
  // one index.html, at the top or inside a single shared folder
  const tops = new Set(files.map((e) => (e.name.includes("/") ? e.name.split("/")[0] + "/" : "")));
  const root = tops.size === 1 && !tops.has("") ? [...tops][0]! : "";
  const indexes = files.filter((e) => /(^|\/)index\.html?$/i.test(e.name) && e.name.slice(root.length).split("/").length === 1);
  if (indexes.length !== 1) errors.push({ code: "NO_INDEX", text: indexes.length ? "В корне несколько index.html." : "Нет index.html в корне архива (или в одной общей папке)." });
  const entry = indexes[0]?.name ?? "";
  if (!errors.some((f) => ["TOO_LARGE", "UNPACKED_TOO_LARGE"].includes(f.code))) {
    let usesGici = false, assignsSrc = false;
    for (const e of files.filter((x) => TEXT_EXT.test(x.name))) {
      const data = readZipEntry(buf, e, LIMITS.entry);
      if (!data) { errors.push({ code: "BAD_ENTRY", text: "Файл в архиве не читается.", file: e.name }); continue; }
      const text = data.toString("utf8");
      scan(e.name, text);
      if (/GICI\s*\.\s*assets\s*\.\s*url/.test(text)) usesGici = true;
      if (/\.js$/i.test(e.name) && /\.src\s*=\s*["'](?!data:|blob:)[\w./-]+\.(png|jpe?g|webp|gif|mp3|ogg|wav|mp4|webm)["']/i.test(text)) assignsSrc = true;
    }
    if (assignsSrc && !usesGici) warnings.push({ code: "ASSETS_URL", text: "Пути к файлам, назначаемые из JavaScript, оборачивайте в GICI.assets.url('…')." });
  }
  return { ok: errors.length === 0, kind: "zip", entry, root, errors, warnings, files: files.length, unpacked };
}

// ---- drafts -------------------------------------------------------------------------
/** The journal's own fields (gamedev.science, «Новая людограмма»), plus who stands behind a minor's work. */
export interface LudoMeta {
  title: string; summary: string; claim: string; instructions: string; expectedResult: string; seed: string;
  license: string; changelog: string; compatibility: string; devices: "desktop" | "mobile" | "both"; durationMinutes: number; sourceUrl: string;
  /** the article this module belongs to (title or the journal's GICI-… number) */
  article: string;
  /** academic supervisor: required for a minor */
  supervisor: string;
}
export const LENSES = ["claim", "reproducibility", "protocol", "ethics"] as const;
export type Lens = (typeof LENSES)[number];
export interface LudoReview { id: string; by: string; lenses: Partial<Record<Lens, string>>; at: number }
export interface LudoFile { rev: number; name: string; bytes: number; sha256: string; file: string; check: Preflight; at: number }
export interface LudoDraft {
  id: string; ownerId: string; meta: LudoMeta; files: LudoFile[];
  reviewRequested: boolean; reviews: LudoReview[];
  /** a minor's draft: a teacher of their school confirms the supervisor and the parent's consent */
  minorConfirm: { status: "not_needed" | "waiting" | "confirmed" | "declined"; by: string | null; at: number | null; supervisor: string };
  journal: { number: string; at: number } | null;
  createdAt: number; updatedAt: number;
}
export interface LudoStore { putLudogram(d: LudoDraft): void; ludogram(id: string): LudoDraft | undefined; ludograms(): LudoDraft[] }

export const emptyMeta = (): LudoMeta => ({
  title: "", summary: "", claim: "", instructions: "", expectedResult: "", seed: "", license: "CC BY 4.0",
  changelog: "Первая версия.", compatibility: "Первая версия; предыдущих результатов нет.", devices: "desktop", durationMinutes: 5, sourceUrl: "", article: "", supervisor: "",
});
/** [field, min, max, what it is] — the journal's own length rules. */
const LENGTHS: [keyof LudoMeta, number, number, string][] = [
  ["title", 5, 250, "Название"], ["summary", 30, 2000, "Краткое описание"], ["claim", 15, 3000, "Тезис и проверяемая гипотеза"],
  ["instructions", 10, 3000, "Протокол действий"], ["expectedResult", 10, 2000, "Ожидаемые наблюдения"], ["license", 3, 300, "Лицензия"],
  ["changelog", 3, 2000, "Изменения версии"], ["compatibility", 3, 2000, "Совместимость с прошлыми результатами"], ["article", 5, 300, "Статья"],
];
/** What still stands between the draft and the journal's form. */
export function metaProblems(m: LudoMeta, minor: boolean): string[] {
  const out: string[] = [];
  for (const [k, lo, hi, label] of LENGTHS) {
    const n = String(m[k]).trim().length;
    if (n < lo) out.push(`${label}: не короче ${lo} знаков`); else if (n > hi) out.push(`${label}: не длиннее ${hi} знаков`);
  }
  if (m.seed.length > 200) out.push("Исходные условия или seed: не длиннее 200 знаков");
  if (!Number.isInteger(m.durationMinutes) || m.durationMinutes < 1 || m.durationMinutes > 180) out.push("Время прохождения: от 1 до 180 минут");
  if (m.sourceUrl && !httpsLink(m.sourceUrl)) out.push("Исходный код: нужна ссылка https://");
  if (minor && m.supervisor.trim().length < 5) out.push("Научный руководитель: обязателен для участника младше 18 лет");
  return out;
}

const DRAFTS_PER_PERSON = 20, REVISIONS_KEPT = 10;

/** Everything that keeps a draft from the journal: fields, the module's check, a minor's confirmation. */
export function draftProblems(d: LudoDraft, minor: boolean): string[] {
  const problems = metaProblems(d.meta, minor);
  const f = d.files.at(-1);
  if (!f) problems.push("Загрузите игровой модуль");
  else if (!f.check.ok) problems.push("Модуль не проходит проверку профиля журнала");
  if (minor && d.minorConfirm.status !== "confirmed") problems.push("Учитель школы должен подтвердить научного руководителя и согласие родителя");
  return problems;
}

export function handleLudograms(ctx: LeagueCtx & { store: LeagueCtx["store"] & LudoStore }): Res | null {
  const { method, path, body, store } = ctx;
  if (path !== "/league/ludograms" && !path.startsWith("/league/ludograms/")) return null;
  const me = ctx.user?.id;
  if (!me) return err(401, "UNAUTHORIZED");
  const now = ctx.now ?? Date.now();
  const moderator = ctx.isModerator(me);
  const minorOf = (id: string) => ctx.person(id)?.minor ?? true;
  const mayReview = (d: LudoDraft) => d.ownerId !== me && (moderator || ctx.isTeacherOf(me, d.ownerId));
  const mayRead = (d: LudoDraft) => d.ownerId === me || mayReview(d);
  const latest = (d: LudoDraft) => d.files.at(-1) ?? null;
  const shownName = (id: string) => { const p = ctx.person(id); return p ? (p.minor ? p.name.split(/\s+/)[0]! : p.name) : ""; };
  const readiness = (d: LudoDraft) => draftProblems(d, minorOf(d.ownerId));
  const view = (d: LudoDraft) => ({
    id: d.id, mine: d.ownerId === me, owner: shownName(d.ownerId), minor: minorOf(d.ownerId), meta: d.meta,
    files: d.files.map((f) => ({ rev: f.rev, name: f.name, bytes: f.bytes, check: f.check, at: f.at })),
    reviewRequested: d.reviewRequested,
    reviews: d.reviews.map((r) => ({ id: r.id, by: shownName(r.by), lenses: r.lenses, at: r.at })),
    minorConfirm: { status: d.minorConfirm.status, supervisor: d.minorConfirm.supervisor },
    journal: d.journal, problems: readiness(d), ready: readiness(d).length === 0, updatedAt: d.updatedAt,
  });
  const readMeta = (prev: LudoMeta): LudoMeta | Res => {
    const m = { ...prev };
    const texts: [keyof LudoMeta, number][] = [["title", 250], ["summary", 2000], ["claim", 3000], ["instructions", 3000], ["expectedResult", 2000], ["seed", 200], ["license", 300], ["changelog", 2000], ["compatibility", 2000], ["article", 300], ["supervisor", 160]];
    for (const [k, max] of texts) if (body[k] !== undefined) (m as Record<string, unknown>)[k] = clean(body[k], max);
    if (body.devices !== undefined) {
      if (!["desktop", "mobile", "both"].includes(String(body.devices))) return err(400, "BAD_DEVICES");
      m.devices = body.devices as LudoMeta["devices"];
    }
    if (body.durationMinutes !== undefined) m.durationMinutes = Number(body.durationMinutes);
    if (body.sourceUrl !== undefined) {
      if (body.sourceUrl && !httpsLink(body.sourceUrl)) return err(400, "BAD_LINK");
      m.sourceUrl = httpsLink(body.sourceUrl) ?? "";
    }
    const flags = flagsOf(m.title, m.summary, m.claim, m.instructions, m.expectedResult, m.changelog, m.compatibility, m.article, m.supervisor);
    if (flags.some((f) => HARM.includes(f))) return err(422, "TEXT_FLAGGED");
    // the module and the journal carry contacts; the draft's text does not
    if (flags.includes("pii")) return err(422, "CONTACTS_NOT_ALLOWED");
    return m;
  };
  const isRes = (x: object): x is Res => "status" in x && "body" in x;

  if (path === "/league/ludograms" && method === "GET") {
    return { status: 200, body: { drafts: store.ludograms().filter((d) => d.ownerId === me).sort((a, b) => b.updatedAt - a.updatedAt).map(view) } };
  }
  if (path === "/league/ludograms" && method === "POST") {
    if (store.ludograms().filter((d) => d.ownerId === me).length >= DRAFTS_PER_PERSON) return err(429, "TOO_MANY_DRAFTS");
    const meta = readMeta(emptyMeta());
    if (isRes(meta)) return meta;
    if (meta.title.trim().length < 5) return err(400, "TITLE_REQUIRED");
    const d: LudoDraft = { id: uuid(), ownerId: me, meta, files: [], reviewRequested: false, reviews: [],
      // a minor's confirmation is asked for together with the review
      minorConfirm: { status: "not_needed", by: null, at: null, supervisor: "" }, journal: null, createdAt: now, updatedAt: now };
    store.putLudogram(d);
    return { status: 201, body: { draft: view(d) } };
  }
  if (path === "/league/ludograms/to-review" && method === "GET") {
    if (!moderator && !ctx.isTeacher(me)) return err(403, "FORBIDDEN");
    const list = store.ludograms().filter((d) => mayReview(d) && (d.reviewRequested || d.minorConfirm.status === "waiting")).sort((a, b) => a.updatedAt - b.updatedAt);
    return { status: 200, body: { drafts: list.map((d) => ({ ...view(d), mayConfirm: d.minorConfirm.status === "waiting" && ctx.isTeacherOf(me, d.ownerId) })) } };
  }
  const route = /^\/league\/ludograms\/([^/]+)(?:\/(review-request|review|confirm|sent))?$/.exec(path);
  if (!route) return err(404, "NO_ROUTE");
  const d = store.ludogram(route[1]!);
  if (!d || !mayRead(d)) return err(404, "NO_DRAFT");
  const action = route[2];
  const save = (next: LudoDraft) => { store.putLudogram({ ...next, updatedAt: now }); return { status: 200, body: { draft: view(store.ludogram(d.id)!) } }; };

  if (!action && method === "GET") return { status: 200, body: { draft: view(d) } };
  if (!action && method === "PUT") {
    if (d.ownerId !== me) return err(403, "FORBIDDEN");
    const meta = readMeta(d.meta);
    if (isRes(meta)) return meta;
    // a new supervisor needs a new confirmation
    const minorConfirm = meta.supervisor.trim() !== d.minorConfirm.supervisor.trim() && d.minorConfirm.status === "confirmed"
      ? { status: "not_needed" as const, by: null, at: null, supervisor: "" } : d.minorConfirm;
    return save({ ...d, meta, minorConfirm });
  }
  if (action === "review-request" && method === "POST") {
    if (d.ownerId !== me) return err(403, "FORBIDDEN");
    const on = body.on !== false;
    const minor = minorOf(me);
    const minorConfirm = minor && on && d.minorConfirm.status !== "confirmed" ? { ...d.minorConfirm, status: "waiting" as const } : d.minorConfirm;
    return save({ ...d, reviewRequested: on, minorConfirm });
  }
  if (action === "review" && method === "POST") {
    if (!mayReview(d)) return err(403, "FORBIDDEN");
    const raw = (body.lenses ?? {}) as Record<string, unknown>;
    const lenses: Partial<Record<Lens, string>> = {};
    for (const l of LENSES) { const t = clean(raw[l], 1500); if (t) lenses[l] = t; }
    if (!Object.keys(lenses).length) return err(400, "REVIEW_EMPTY");
    const flags = flagsOf(...Object.values(lenses));
    if (flags.some((f) => HARM.includes(f))) return err(422, "TEXT_FLAGGED");
    if (minorOf(d.ownerId) && flags.some((f) => CONTACT.includes(f))) return err(422, "CONTACTS_NOT_ALLOWED");
    return save({ ...d, reviews: [...d.reviews, { id: uuid(), by: me, lenses, at: now }].slice(-30) });
  }
  if (action === "confirm" && method === "POST") {
    if (!minorOf(d.ownerId) || !ctx.isTeacherOf(me, d.ownerId)) return err(403, "FORBIDDEN");
    if (body.ok === false) return save({ ...d, minorConfirm: { status: "declined", by: me, at: now, supervisor: "" } });
    if (body.parentConsent !== true) return err(400, "PARENT_CONSENT_REQUIRED");
    if (d.meta.supervisor.trim().length < 5) return err(400, "SUPERVISOR_REQUIRED");
    return save({ ...d, minorConfirm: { status: "confirmed", by: me, at: now, supervisor: d.meta.supervisor.trim() } });
  }
  if (action === "sent" && method === "POST") {
    if (d.ownerId !== me) return err(403, "FORBIDDEN");
    if (readiness(d).length) return err(409, "NOT_READY");
    const number = clean(body.number, 40).toUpperCase();
    if (!/^GICI-[0-9A-F]{4,12}$/.test(number)) return err(400, "BAD_JOURNAL_NUMBER", { hint: "номер из письма журнала, например GICI-1A2B3C4D" });
    return save({ ...d, journal: { number, at: now } });
  }
  return err(405, "METHOD_NOT_ALLOWED");
}

/** Called by the upload route: adds a checked revision and keeps the last ten. */
export function addRevision(store: LudoStore, d: LudoDraft, f: Omit<LudoFile, "rev">, now = Date.now()): LudoDraft {
  const rev = (d.files.at(-1)?.rev ?? 0) + 1;
  const next = { ...d, files: [...d.files, { ...f, rev }].slice(-REVISIONS_KEPT), updatedAt: now };
  store.putLudogram(next);
  return next;
}

/** Whether `userId` may see this draft (owner, a teacher of the owner's school, a league moderator). */
export function mayReadDraft(d: LudoDraft, userId: string, isModerator: boolean, isTeacherOf: (t: string, l: string) => boolean): boolean {
  return d.ownerId === userId || isModerator || isTeacherOf(userId, d.ownerId);
}

// ---- preview: a signed path, so relative files of the module resolve under it --------
const PREVIEW_SECRET = process.env.MEDIA_SECRET ?? crypto.randomBytes(32).toString("hex");
export const PREVIEW_TTL_MS = 2 * 3600_000;
const sig = (id: string, rev: number, exp: number) => crypto.createHmac("sha256", PREVIEW_SECRET).update(`ludo|${id}|${rev}|${exp}`).digest("base64url");
export function previewPath(id: string, rev: number, now = Date.now()): string {
  const exp = now + PREVIEW_TTL_MS;
  return `/ludo-preview/${id}/${rev}/${exp}/${sig(id, rev, exp)}/`;
}
export function checkPreview(id: string, rev: number, exp: number, s: string, now = Date.now()): boolean {
  if (!Number.isFinite(exp) || exp < now) return false;
  const want = Buffer.from(sig(id, rev, exp)), got = Buffer.from(s);
  return want.length === got.length && crypto.timingSafeEqual(want, got);
}

const MIME: Record<string, string> = {
  html: "text/html; charset=utf-8", htm: "text/html; charset=utf-8", js: "text/javascript; charset=utf-8", css: "text/css; charset=utf-8",
  json: "application/json", png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg", gif: "image/gif", webp: "image/webp", svg: "image/svg+xml",
  mp3: "audio/mpeg", ogg: "audio/ogg", wav: "audio/wav", mp4: "video/mp4", webm: "video/webm", woff: "font/woff", woff2: "font/woff2", ttf: "font/ttf", otf: "font/otf", txt: "text/plain; charset=utf-8",
};
/**
 * The module runs sandboxed even when its address is opened directly: scripts yes,
 * same-origin rights no — no cookies, no storage of this site, no network beyond its own files.
 */
export const PREVIEW_HEADERS = {
  "content-security-policy": "sandbox allow-scripts allow-pointer-lock; default-src 'self' data: blob: 'unsafe-inline' 'unsafe-eval'; connect-src 'self'; frame-src 'none'; worker-src 'none'; form-action 'none'; base-uri 'none'",
  "x-content-type-options": "nosniff", "referrer-policy": "no-referrer", "cache-control": "private, max-age=600", "cross-origin-resource-policy": "same-origin",
};
/** The journal player gives modules `GICI.assets.url`; the preview gives the same. */
const SHIM = `<script>window.GICI=window.GICI||{assets:{url:function(p){return new URL(p,document.baseURI).href}}};</script>`;
const withShim = (html: string) => (/<head[^>]*>/i.test(html) ? html.replace(/<head[^>]*>/i, (m) => m + SHIM) : SHIM + html);

/** One file of the module for the preview, or null. `rel` is the path under the preview root. */
export function previewFile(name: string, stored: Buffer, check: Preflight, rel: string, zipCache?: Map<string, ZipEntry[]>, cacheKey?: string): { type: string; data: Buffer } | null {
  const file = rel === "" ? "index.html" : rel;
  if (check.kind === "html") {
    if (file !== "index.html") return null;
    return { type: MIME.html!, data: Buffer.from(withShim(stored.toString("utf8"))) };
  }
  let entries = cacheKey ? zipCache?.get(cacheKey) : undefined;
  if (!entries) {
    const list = readZipEntries(stored);
    if (!Array.isArray(list)) return null;
    entries = list;
    if (cacheKey && zipCache) { if (zipCache.size > 50) zipCache.clear(); zipCache.set(cacheKey, entries); }
  }
  const want = file === "index.html" && check.entry ? check.entry : check.root + file;
  if (want.split("/").includes("..")) return null;
  const e = entries.find((x) => x.name === want && !x.dir);
  if (!e) return null;
  const data = readZipEntry(stored, e, LIMITS.entry);
  if (!data) return null;
  const ext = want.split(".").pop()!.toLowerCase();
  const isIndex = want === check.entry;
  return { type: MIME[ext] ?? "application/octet-stream", data: isIndex ? Buffer.from(withShim(data.toString("utf8"))) : data };
}

/** What the journal's form asks for, ready to paste or to keep with the module. */
export function packageFiles(d: LudoDraft, module: { name: string; data: Buffer }, ownerName: string): { name: string; data: Buffer }[] {
  const f = d.files.at(-1)!;
  const metadata = {
    title: d.meta.title, summary: d.meta.summary, claim: d.meta.claim, instructions: d.meta.instructions, expectedResult: d.meta.expectedResult,
    seed: d.meta.seed, license: d.meta.license, changelog: d.meta.changelog, compatibility: d.meta.compatibility,
    devices: d.meta.devices, durationMinutes: d.meta.durationMinutes, sourceUrl: d.meta.sourceUrl,
  };
  const readme = [
    `Людограмма для журнала «Геймификация, игры, креативные индустрии» (ГИКИ)`,
    `Подготовлено в лаборатории людограмм МОЛВЫ.`,
    ``,
    `Название: ${d.meta.title}`,
    `Автор: ${ownerName}`,
    d.meta.supervisor ? `Научный руководитель: ${d.meta.supervisor}` : null,
    `Статья: ${d.meta.article}`,
    `Версия модуля: ${f.rev} · SHA-256: ${f.sha256}`,
    ``,
    `Как отправить:`,
    `1. Отправьте рукопись статьи на https://gamedev.science/submit, если ещё не отправили.`,
    `2. Откройте https://gamedev.science/ludograms/new и выберите эту статью.`,
    `3. Загрузите файл из папки module/ и перенесите поля из metadata.json — названия полей совпадают с формой.`,
    `4. Номер рукописи (GICI-…) отметьте в лаборатории МОЛВЫ: статус будет виден вашим наставникам.`,
    ``,
    `Проверка профиля журнала: ${f.check.ok ? "пройдена" : "есть ошибки"}; предупреждений: ${f.check.warnings.length}.`,
    ...f.check.warnings.map((w) => `  · ${w.text}${w.file ? ` (${w.file})` : ""}`),
  ].filter((x) => x !== null).join("\n") + "\n";
  return [
    { name: `module/${module.name}`, data: module.data },
    { name: "metadata.json", data: Buffer.from(JSON.stringify(metadata, null, 2) + "\n") },
    { name: "README.txt", data: Buffer.from(readme) },
  ];
}
