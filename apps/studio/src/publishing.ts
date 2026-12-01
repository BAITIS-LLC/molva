/**
 * Publishing a lesson from Studio to the Classroom.
 *
 * The author's signing key is made once and kept in this browser (IndexedDB,
 * private half not extractable). It used to be generated for every publish,
 * which left a new registered key behind each time.
 *
 * The signed package carries everything derived from the script — chapters,
 * captions, quiz, runtime. Nothing is patched onto it after signing.
 */
import { canonicalize, draftAssets, draftDurationSec, packageFromDraft, type LessonDraft } from "@saitory/lesson-format";
import { dbGet, dbPut, KEYS } from "./db";
import { assetBlob } from "./assets";

const ALGO = { name: "Ed25519" } as AlgorithmIdentifier;
const ID = "author";

export interface AuthorKey { privateKey: CryptoKey; pem: string }

function pemOf(spki: ArrayBuffer): string {
  const b64 = btoa(String.fromCharCode(...new Uint8Array(spki)));
  return `-----BEGIN PUBLIC KEY-----\n${b64.match(/.{1,64}/g)?.join("\n") ?? b64}\n-----END PUBLIC KEY-----\n`;
}
const stored = () => dbGet<AuthorKey>(KEYS, ID);
const store = (k: AuthorKey) => dbPut(KEYS, ID, k);
/** This browser's author key: loaded, or made and kept. Without IndexedDB it lasts for the page only. */
export async function authorKey(): Promise<AuthorKey> {
  try { const k = await stored(); if (k?.privateKey && k.pem) return k; } catch { /* no IndexedDB: fall through */ }
  const pair = await crypto.subtle.generateKey(ALGO, false, ["sign"]) as CryptoKeyPair;
  const k: AuthorKey = { privateKey: pair.privateKey, pem: pemOf(await crypto.subtle.exportKey("spki", pair.publicKey)) };
  try { await store(k); } catch { /* private mode */ }
  return k;
}

export class ApiError extends Error {
  constructor(public code: string, public status: number) { super(code); }
}
export function client(api: string, token: string) {
  const base = api.replace(/\/$/, "");
  return async <T = Record<string, any>>(method: "GET" | "POST" | "PUT", path: string, body?: unknown): Promise<T> => {
    const r = await fetch(base + path, {
      method,
      headers: { "content-type": "application/json", ...(token ? { authorization: `Bearer ${token}` } : {}) },
      ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
    });
    const data = await r.json().catch(() => ({}));
    if (!r.ok) throw new ApiError((data as { error?: string }).error ?? `HTTP_${r.status}`, r.status);
    return data as T;
  };
}

export interface TeacherCourse { courseId: string; title: string; status: string; lessons: number }
export interface Published {
  courseId: string; lessonId: string; courseTitle: string; at: number;
  /** files named by the script that this browser no longer holds (attached on another device) */
  missingFiles?: string[];
}
export type Target = { kind: "new" } | { kind: "course"; courseId: string } | { kind: "update"; published: Published };

/** A stable, readable package locator for a lesson. */
export const packageUriFor = (d: LessonDraft): string => {
  const slug = d.title.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, "-").replace(/^-+|-+$/g, "").slice(0, 60);
  return `pkg://studio/${slug || "lesson"}`;
};

/**
 * Send the lesson to the Classroom: register the key (a no-op the second time),
 * put the lesson where the author chose, and upload the signed package.
 */
export async function publishLesson(api: string, token: string, draft: LessonDraft, target: Target): Promise<Published> {
  const call = client(api, token);
  const key = await authorKey();
  const { keyId } = await call<{ keyId: string }>("POST", "/me/signing-keys", { publicKey: key.pem, label: "Studio" });
  const title = draft.title.trim(), durationSec = draftDurationSec(draft), packageUri = packageUriFor(draft);
  const summary = draft.objective.trim();

  let courseId: string, lessonId: string, courseTitle: string;
  if (target.kind === "update") {
    ({ courseId, lessonId, courseTitle } = target.published);
    await call("PUT", `/courses/${courseId}/lessons/${lessonId}`, { title, durationSec, packageUri, summary });
  } else if (target.kind === "course") {
    const out = await call<{ lesson: { id: string }; course: { id: string; title: string } }>("POST", `/courses/${target.courseId}/lessons`, { title, durationSec, packageUri, summary });
    courseId = out.course.id; lessonId = out.lesson.id; courseTitle = out.course.title;
  } else {
    // the course takes the region of the teacher's account; none is forced here
    const made = await call<{ course: { id: string; title: string } }>("POST", "/courses", { title, description: summary, locale: draft.lang });
    const pub = await call<{ course: { lessons: { id: string }[] } }>("POST", `/courses/${made.course.id}/publish`, { lessons: [{ title, durationSec, packageUri, summary }] });
    courseId = made.course.id; lessonId = pub.course.lessons[0]!.id; courseTitle = made.course.title;
  }

  // The files the script shows go first: the manifest names them by hash, and a learner
  // must never open a slide whose picture is not there yet.
  const missing: string[] = [];
  for (const a of draftAssets(draft)) {
    const blob = await assetBlob(a.id);
    if (!blob) { missing.push(a.name); continue; }
    const r = await fetch(`${api.replace(/\/$/, "")}/courses/${courseId}/lessons/${lessonId}/assets`, {
      method: "POST", headers: { authorization: `Bearer ${token}`, "content-type": "application/octet-stream", "x-asset-name": encodeURIComponent(a.name) }, body: blob,
    });
    if (!r.ok) throw new ApiError(((await r.json().catch(() => ({}))) as { error?: string }).error ?? `HTTP_${r.status}`, r.status);
  }

  const pkg = packageFromDraft(draft, packageUri);
  const sig = await crypto.subtle.sign(ALGO, key.privateKey, new TextEncoder().encode(canonicalize(pkg)));
  const signature = [...new Uint8Array(sig)].map((b) => b.toString(16).padStart(2, "0")).join("");
  await call("POST", `/courses/${courseId}/packages`, { lessonId, ...pkg, keyId, signature });
  return { courseId, lessonId, courseTitle, at: Date.now(), ...(missing.length ? { missingFiles: missing } : {}) };
}
