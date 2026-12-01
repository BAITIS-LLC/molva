import { disciplineOfCourse } from "./disciplines";
import crypto from "node:crypto";
import { uuid } from "./auth";
import type { Course, CourseStore } from "./courses";
import { memMediaStore, type MediaStore } from "./media";
import { publicMoments, publicQuiz } from "./player";

/**
 * Signed lesson packages from Studio (ADR-L2 D4/D7):
 * Studio signs the ENTIRE package manifest with an Ed25519 private key;
 * Classroom keeps only public keys (a keyring by `keyId` for rotation).
 * A classroom server can verify but can never forge a package.
 */
export interface SignedPackage {
  packageUri: string;
  manifest: Record<string, unknown>; // every field is signed, not just a digest
  keyId: string;                     // identifies which public key signed (rotation)
  signature: string;                 // hex Ed25519 signature over canonical({packageUri, manifest})
}

/** Deterministic serialization: object keys sorted recursively → the same bytes on both sides. */
export const canonicalize = (v: unknown): string =>
  JSON.stringify(v, (_k, x) => (x && typeof x === "object" && !Array.isArray(x)
    ? Object.fromEntries(Object.entries(x).sort(([a], [b]) => a.localeCompare(b)))
    : x));

const keyIdOf = (publicKeyPem: string) => crypto.createHash("sha256").update(publicKeyPem).digest("hex").slice(0, 16);

/** Studio side: sign `{packageUri, manifest}` → {keyId, signature}. */
export function signPackage(pkg: { packageUri: string; manifest: Record<string, unknown> }, privateKeyPem: string, publicKeyPem: string): { keyId: string; signature: string } {
  const signature = crypto.sign(null, Buffer.from(canonicalize(pkg)), privateKeyPem).toString("hex");
  return { keyId: keyIdOf(publicKeyPem), signature };
}

/** Classroom side: verify against the public keyring. Never throws — bad length/shape ⇒ false.
 *  `extraKeys` are the uploader's active personal signing keys (keyId → PEM). */
export function verifyPackage(pkg: SignedPackage, publicKeys: Record<string, string>, extraKeys: Record<string, string> = {}): boolean {
  const pem = extraKeys[pkg.keyId] ?? publicKeys[pkg.keyId];
  if (!pem) return false;
  try {
    return crypto.verify(null, Buffer.from(canonicalize({ packageUri: pkg.packageUri, manifest: pkg.manifest })), pem, Buffer.from(pkg.signature, "hex"));
  } catch {
    return false; // malformed signature/key ⇒ reject, not 500
  }
}

export interface LessonCaption { startSec: number; endSec: number; text: string }
/** Captions as they arrive from a client: only well-formed rows survive, in time order, capped. */
export function cleanCaptions(raw: unknown): LessonCaption[] {
  if (!Array.isArray(raw)) return [];
  const out: LessonCaption[] = [];
  for (const x of raw.slice(0, 2000)) {
    if (!x || typeof x !== "object") continue;
    const r = x as { startSec?: unknown; endSec?: unknown; text?: unknown };
    const startSec = Math.max(0, Number(r.startSec) || 0), endSec = Math.max(0, Number(r.endSec) || 0);
    const text = String(r.text ?? "").trim().slice(0, 400);
    if (text && endSec > startSec) out.push({ startSec, endSec, text });
  }
  return out.sort((a, b) => a.startSec - b.startSec);
}

export interface LessonScreen {
  atSec: number; kind: "text" | "image" | "infographic" | "demo"; text: string;
  /** sha-256 of an uploaded picture or clip (see lesson-assets.ts) */
  asset?: string;
}
const SCREEN_KINDS = new Set(["text", "image", "infographic", "demo"]);
/** The script's on-screen column, as sent in a package manifest: well-formed rows, in time order, capped. */
export function cleanScreens(raw: unknown): LessonScreen[] {
  if (!Array.isArray(raw)) return [];
  const out: LessonScreen[] = [];
  for (const x of raw.slice(0, 1000)) {
    if (!x || typeof x !== "object") continue;
    const r = x as { atSec?: unknown; kind?: unknown; text?: unknown };
    const text = String(r.text ?? "").trim().slice(0, 300);
    const atSec = Number(r.atSec);
    const asset = (x as { asset?: unknown }).asset;
    // a slide may be a picture with no words; a slide with neither is nothing
    if ((text || /^[0-9a-f]{64}$/.test(String(asset))) && Number.isFinite(atSec) && atSec >= 0)
      out.push({ atSec, kind: SCREEN_KINDS.has(String(r.kind)) ? (r.kind as LessonScreen["kind"]) : "text", text, ...(typeof asset === "string" && /^[0-9a-f]{64}$/.test(asset) ? { asset } : {}) });
  }
  return out.sort((a, b) => a.atSec - b.atSec);
}

export interface StoredPackage extends SignedPackage {
  id: string; courseId: string; lessonId: string; uploadedBy: string; uploadedAt: number;
  /** optional player metadata from the Studio manifest (C-5) */
  chapters?: { title: string; atSec: number }[];
  quiz?: { questions: { id: string; prompt: string; options: string[]; correct: number }[]; passScore: number };
  /** what the script puts on screen, shown as slides while no video is attached */
  screens?: LessonScreen[];
  /** captions of the spoken script, for the player (sound off, hearing, a noisy room) */
  captions?: LessonCaption[];
  /** V-6 in-video moments (validated at upload; `correct` stays server-side) */
  moments?: import("./player").LessonMoment[];
}

export interface PackageStore {
  put(pkg: StoredPackage): void;
  forCourse(courseId: string): StoredPackage[];
  /** the LATEST package of the lesson (a re-upload replaces what students see) */
  forLesson(lessonId: string): StoredPackage | undefined;
  /** V-9d rendered lesson videos (one per lesson) */
  media: MediaStore;
}
/** What a non-owner may see. Answer keys, the signature and the raw manifest stay with the course owner. */
export function publicPackage(p: StoredPackage) {
  const { signature: _signature, manifest: _manifest, quiz, moments, ...rest } = p;
  return {
    ...rest,
    ...(quiz ? { quiz: publicQuiz(quiz) } : {}),
    ...(moments ? { moments: publicMoments(moments) } : {}),
  };
}

export const memPackageStore = (): PackageStore => {
  const m: StoredPackage[] = [];
  return {
    put: (p) => { m.push(p); },
    forCourse: (c) => m.filter((p) => p.courseId === c),
    forLesson: (l) => m.filter((p) => p.lessonId === l).at(-1),
    media: memMediaStore(),
  };
};

/** Teacher dashboard: own courses (any status) + enrollment counts + pending drafts. */
export function teacherDashboard(cs: CourseStore, teacherId: string) {
  const mine = cs.coursesOf(teacherId);
  return {
    courses: mine.map((c) => ({
      courseId: c.id, title: c.title, status: c.status,
      lessons: c.lessons.length, enrollments: cs.enrollmentCount(c.id),
      presenterPreset: c.presenterPreset ?? "neutral",
      // the creative discipline the course teaches, if its tags name one (see disciplines.ts)
      discipline: disciplineOfCourse(c),
    })),
    drafts: mine.filter((c) => c.status === "draft").length,
    published: mine.filter((c) => c.status === "published").length,
  };
}
