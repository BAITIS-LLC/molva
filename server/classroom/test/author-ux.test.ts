import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { generateKeyPairSync } from "node:crypto";
import type { Server } from "node:http";
import { makeStores, apiFor } from "../src/boot";
import { serverIdentity } from "../src/classerver";
import { register } from "../src/auth";
import { signPackage } from "../src/teacher";

const stores = makeStores();
let srv: Server;
let port = 0;
const req = (method: string, path: string, body?: unknown, token?: string) =>
  fetch(`http://127.0.0.1:${port}${path}`, {
    method,
    headers: { "content-type": "application/json", ...(token ? { authorization: `Bearer ${token}` } : {}) },
    ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
  });
const json = async (r: Response) => r.json() as Promise<Record<string, any>>;

let adminTok = "";
let pendingTok = "";
let pendingId = "";
let teacherTok = "";
let teacherId = "";
let studentTok = "";

beforeAll(async () => {
  process.env.RATE_LIMIT_PER_MIN = "5000";
  const admin = register(stores.store, {
    region: "in", email: "admin-ux@example.com", displayName: "Admin UX", password: "password123", birthYear: 1980,
  });
  stores.store.putRole({ userId: admin.id, kind: "platform_admin", scope: {} });
  const pending = register(stores.store, {
    region: "in", email: "pending-ux@example.com", displayName: "Pending Mira", password: "password123", birthYear: 1992, roles: ["teacher"],
  });
  pendingId = pending.id;
  const teacher = register(stores.store, {
    region: "in", email: "author-ux@example.com", displayName: "Author Nila", password: "password123", birthYear: 1988, roles: ["teacher"],
  });
  teacherId = teacher.id;
  stores.store.putRole({ userId: teacher.id, kind: "teacher", scope: {} });
  register(stores.store, {
    region: "in", email: "learner-ux@example.com", displayName: "Learner", password: "password123", birthYear: 2000,
  });
  srv = apiFor(stores, {}, serverIdentity()).listen(0, "127.0.0.1");
  await new Promise((r) => srv.once("listening", r));
  port = (srv.address() as { port: number }).port;
  const login = async (email: string) =>
    (await json(await req("POST", "/auth/login", { region: "in", email, password: "password123" }))).token as string;
  adminTok = await login("admin-ux@example.com");
  pendingTok = await login("pending-ux@example.com");
  teacherTok = await login("author-ux@example.com");
  studentTok = await login("learner-ux@example.com");
});
afterAll(() => srv?.close());

describe("author and classroom UX", () => {
  it("LES-021 a pending teacher cannot publish until a school admin confirms them", async () => {
    expect((await req("POST", "/courses", { title: "Too soon", region: "in" }, pendingTok)).status).toBe(403);
    const school = (await json(await req("POST", "/schools", { name: "UX School", region: "in" }, adminTok))).school;
    const confirmed = await req("POST", `/schools/${school.id}/teachers/${pendingId}/confirm`, {}, adminTok);
    expect(confirmed.status).toBe(200);
    expect(stores.audit.list().some((e) => e.action === "teacher.confirm" && e.targetId === pendingId)).toBe(true);
    const course = await req("POST", "/courses", { title: "After confirm", region: "in" }, pendingTok);
    expect(course.status).toBe(201);
  });

  it("LES-021 an agent token writes courses and is refused outside its scopes", async () => {
    const minted = await json(await req("POST", "/me/agent-tokens", { scopes: ["course:write"] }, teacherTok));
    expect(minted.scopes).toEqual(["course:write"]);
    const created = await req("POST", "/courses", { title: "Agent course", region: "in" }, minted.token);
    expect(created.status).toBe(201);
    const denied = await req("POST", "/schools", { name: "nope", region: "in" }, minted.token);
    expect(denied.status).toBe(403);
    expect((await json(denied)).error).toBe("SCOPE_DENIED");
  });

  it("LES-006 a personal signing key attaches a quiz the student can see without the answer", async () => {
    const { publicKey, privateKey } = generateKeyPairSync("ed25519");
    const pub = publicKey.export({ type: "spki", format: "pem" }) as string;
    const priv = privateKey.export({ type: "pkcs8", format: "pem" }) as string;
    const registered = await json(await req("POST", "/me/signing-keys", { publicKey: pub }, teacherTok));
    expect(registered.keyId).toMatch(/^[0-9a-f]{16}$/);
    const course = (await json(await req("POST", "/courses", { title: "Signed optics", region: "in" }, teacherTok))).course;
    const published = await json(await req("POST", `/courses/${course.id}/publish`, {
      lessons: [{ title: "Sky", durationSec: 600, packageUri: "pkg://sky" }],
    }, teacherTok));
    const lessonId = published.course.lessons[0].id as string;
    const manifest = {
      title: "Sky", durationSec: 600,
      quiz: { questions: [{ id: "q1", prompt: "Why is the sky blue?", options: ["scattering", "paint"], correct: 0 }], passScore: 1 },
    };
    const signed = signPackage({ packageUri: "pkg://sky", manifest }, priv, pub);
    const up = await req("POST", `/courses/${course.id}/packages`, {
      lessonId, packageUri: "pkg://sky", manifest, keyId: registered.keyId, signature: signed.signature,
    }, teacherTok);
    expect(up.status).toBe(201);
    expect((await req("POST", `/courses/${course.id}/enroll`, {}, studentTok)).status).toBe(201);
    const play = await json(await req("GET", `/courses/${course.id}/lessons/${lessonId}/play`, undefined, studentTok));
    expect(play.quiz.questions[0].prompt).toBe("Why is the sky blue?");
    expect(JSON.stringify(play.quiz)).not.toContain("correct");
  });

  it("LES-UI-013 chapters, captions and a quiz survive a sidecar upload", async () => {
    const course = (await json(await req("POST", "/courses", { title: "Sidecar", region: "in" }, teacherTok))).course;
    const published = await json(await req("POST", `/courses/${course.id}/publish`, {
      lessons: [{ title: "Keep", durationSec: 120, packageUri: "pkg://keep" }],
    }, teacherTok));
    const lessonId = published.course.lessons[0].id as string;
    const side = await req("POST", `/courses/${course.id}/lessons/${lessonId}/sidecar`, {
      chapters: [{ title: "Opening", atSec: 0 }],
      captions: [{ startSec: 0, endSec: 4, text: "Hello" }],
      quiz: { questions: [{ id: "q", prompt: "Kept?", options: ["yes"], correct: 0 }], passScore: 1 },
    }, teacherTok);
    expect(side.status).toBe(200);
    expect((await req("POST", `/courses/${course.id}/enroll`, {}, studentTok)).status).toBe(201);
    const play = await json(await req("GET", `/courses/${course.id}/lessons/${lessonId}/play`, undefined, studentTok));
    expect(play.manifest.chapters[0].title).toBe("Opening");
    expect(play.captions[0].text).toBe("Hello");
    expect(play.quiz.questions[0].prompt).toBe("Kept?");
  });

  it("LES-UI-021 an off-topic question does not answer from an unrelated course", async () => {
    const course = (await json(await req("POST", "/courses", {
      title: "Unreal Engine", region: "in", curriculumTags: { subject: "unreal-engine" },
    }, teacherTok))).course;
    await req("POST", `/courses/${course.id}/publish`, {
      lessons: [{ title: "Epic launcher", durationSec: 300, packageUri: "pkg://ue" }],
    }, teacherTok);
    await req("POST", `/courses/${course.id}/enroll`, {}, studentTok);
    const chat = await json(await req("POST", "/assistant/chat", { message: "Почему небо голубое?" }, studentTok));
    expect(chat.intent).toBe("no_context");
    expect(String(chat.reply)).not.toMatch(/Epic|Unreal/i);
    expect(chat.citations).toEqual([]);
  });

  it("LES-UI-023 prologue for an Unreal-tagged course stays on general questions", async () => {
    const started = await json(await req("POST", "/me/prologue/start", {}, studentTok));
    expect(started.session.subjects).not.toContain("unreal-engine");
    expect(String(started.task?.prompt ?? "")).not.toMatch(/Epic|Unreal/i);
    expect(started.task?.subject).not.toBe("unreal-engine");
  });

  it("LES-UI-014 a message carries the teacher's display name", async () => {
    const school = (await json(await req("POST", "/schools", { name: "Names", region: "in" }, adminTok))).school;
    await req("PUT", `/schools/${school.id}/flags`, { flags: { messaging: true } }, adminTok);
    stores.store.putRole({ userId: teacherId, kind: "teacher", scope: { schoolId: school.id } });
    const cls = (await json(await req("POST", `/schools/${school.id}/classes`, { name: "7A", teacherIds: [teacherId] }, teacherTok))).class;
    const roster = await json(await req("POST", `/schools/${school.id}/roster`, {
      students: [{ alias: "Asha", ageBand: 13, classId: cls.id }],
    }, adminTok));
    expect(roster.students[0].userId).toBeTruthy();
    const opened = await json(await req("POST", "/msg/threads/lesson", { classId: cls.id, courseId: "c", lessonId: "l" }, teacherTok));
    expect(opened.thread.id).toBeTruthy();
    const sent = await req("POST", `/msg/threads/${opened.thread.id}/messages`, { body: "See you in class" }, teacherTok);
    expect(sent.status).toBe(201);
    const thread = await json(await req("GET", `/msg/threads/${opened.thread.id}/messages`, undefined, teacherTok));
    expect(thread.messages[0].authorName).toBe("Author Nila");
    const listed = await json(await req("GET", "/msg/threads", undefined, teacherTok));
    const row = listed.threads.find((t: { id: string }) => t.id === opened.thread.id);
    expect(row.members.find((m: { userId: string }) => m.userId === teacherId).displayName).toBe("Author Nila");
  });
});
