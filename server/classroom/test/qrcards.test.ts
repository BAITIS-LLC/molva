import { describe, expect, it, beforeAll, afterAll } from "vitest";
import type { Server } from "node:http";
import { makeApi } from "../src/api";
import { memStore } from "../src/store";
import { memCourseStore } from "../src/courses";
import { memProgressStore } from "../src/progress";
import { memSchoolStore } from "../src/schools";
import { memTeamQuestStore } from "../src/teamquests";
import { memQrCardStore, encodeQrCard, decodeQrCard, normAnswer, QR_SOLVE_ATTEMPTS } from "../src/qrcards";
import { memQuestStore } from "../src/rpg";
import { serverIdentity } from "../src/classerver";
import { generateKeyPairSync } from "crypto";

const store = memStore();
const courses = memCourseStore();
const progress = memProgressStore();
const schools = memSchoolStore();
const teamQuests = memTeamQuestStore();
const qrCards = memQrCardStore();
const quests = memQuestStore();
const identity = serverIdentity();
process.env.RATE_LIMIT_PER_MIN = "5000";
let srv: Server, port: number;
beforeAll(async () => {
  srv = makeApi(
    store, courses, progress,
    undefined, undefined, undefined, undefined, undefined, undefined, undefined, undefined,
    undefined, undefined, undefined, undefined,
    undefined, undefined, undefined, undefined, undefined, undefined, // 16..21
    undefined, undefined, undefined, undefined, undefined, // 22..26
    schools,                                    // 27
    undefined, undefined, undefined,
    quests,                                     // 31
    undefined, undefined, undefined,
    identity,                                   // 35
    undefined,                                  // 36 messaging
    teamQuests,                                 // 37
    qrCards,                                    // 38
  ).listen(0);
  await new Promise((r) => srv.once("listening", r));
  port = (srv.address() as { port: number }).port;
});
afterAll(() => srv.close());

const req = async (method: string, p: string, b?: object, t?: string) =>
  fetch(`http://localhost:${port}${p}`, {
    method, headers: { "content-type": "application/json", ...(t ? { authorization: `Bearer ${t}` } : {}) },
    ...(b ? { body: JSON.stringify(b) } : {}),
  });
const reg = async (email: string) => {
  const u = (await (await req("POST", "/auth/register", { region: "in", email, displayName: "Adult", password: "pw-123456", birthYear: 1990 })).json()) as any;
  const l = (await (await req("POST", "/auth/login", { region: "in", email, password: "pw-123456" })).json()) as any;
  return { token: l.token, userId: u.user.id };
};

let seq = 0;
/** school + class 7A (teacher, s1+s2) + class 7B (teacher2, s3); returns a published lesson id too.
 *  7A studies the Geo course (courseIds bound) — QR lesson bindings must come from the class's own courses (claude #107). */
const mkWorld = async () => {
  const n = ++seq;
  const admin = await reg(`qadmin${n}@x.in`);
  store.putRole({ userId: admin.userId, kind: "platform_admin", scope: {} });
  const school = (await (await req("POST", "/schools", { name: "S", region: "in" }, admin.token)).json()).school;
  const teacher = await reg(`qteach${n}@x.in`);
  store.putRole({ userId: teacher.userId, kind: "teacher", scope: { schoolId: school.id } });
  // published course with one lesson → lessonId for card binding (bound to 7A below)
  const course = (await (await req("POST", "/courses", { title: "Geo", description: "d", region: "in" }, teacher.token)).json()).course;
  const pub = (await (await req("POST", `/courses/${course.id}/publish`, { lessons: [{ title: "Rivers", durationSec: 60, packageUri: "pkg://x" }] }, teacher.token)).json()).course;
  const lessonId = pub.lessons[0].id as string;
  // an unrelated published lesson in the catalog — NOT on 7A's program
  const other = (await (await req("POST", "/courses", { title: "Other", description: "d", region: "in" }, teacher.token)).json()).course;
  const otherPub = (await (await req("POST", `/courses/${other.id}/publish`, { lessons: [{ title: "Off-program", durationSec: 60, packageUri: "pkg://y" }] }, teacher.token)).json()).course;
  const foreignLessonId = otherPub.lessons[0].id as string;
  const cls = (await (await req("POST", `/schools/${school.id}/classes`, { name: "7A", teacherIds: [teacher.userId], courseIds: [course.id] }, admin.token)).json()).class;
  const mkStu = async (alias: string, classId: string) => {
    const st = (await (await req("POST", `/schools/${school.id}/roster`, { students: [{ alias, ageBand: 13, classId }] }, admin.token)).json()).students[0];
    await req("POST", `/schools/${school.id}/consents`, { studentId: st.userId, kind: "base", formReceived: true }, admin.token);
    await req("POST", "/auth/activate", { code: st.code, password: "pw-123456" });
    const l = (await (await req("POST", "/auth/login", { region: "in", email: `st-${st.userId}@school.local`, password: "pw-123456" })).json()) as any;
    return { userId: st.userId, token: l.token };
  };
  const s1 = await mkStu("Asha", cls.id), s2 = await mkStu("Ravi", cls.id);
  const teacher2 = await reg(`qteach2${n}@x.in`);
  store.putRole({ userId: teacher2.userId, kind: "teacher", scope: { schoolId: school.id } });
  const cls2 = (await (await req("POST", `/schools/${school.id}/classes`, { name: "7B", teacherIds: [teacher2.userId], courseIds: [] }, admin.token)).json()).class;
  const s3 = await mkStu("Meera", cls2.id);
  return { admin, school, cls, cls2, teacher, teacher2, s1, s2, s3, lessonId, foreignLessonId };
};

describe("IN-3 «QR-квесты в школе»", () => {
  it("staff creates a signed card (lesson/quest binding validated); negatives on every boundary", async () => {
    const w = await mkWorld();
    const url = `/schools/${w.school.id}/classes/${w.cls.id}/qr-cards`;
    // access: student, other-class teacher → 403
    expect((await req("POST", url, { title: "T", prompt: "P", answer: "a", lessonId: w.lessonId }, w.s1.token)).status).toBe(403);
    expect((await req("POST", url, { title: "T", prompt: "P", answer: "a", lessonId: w.lessonId }, w.teacher2.token)).status).toBe(403);
    // BAD_CARD: missing fields
    expect((await req("POST", url, { title: "T", answer: "a", lessonId: w.lessonId }, w.teacher.token)).status).toBe(400);
    // BAD_BIND: no binding / unknown lesson / foreign quest / lesson outside the class's courses (claude #107)
    expect((await req("POST", url, { title: "T", prompt: "P", answer: "a" }, w.teacher.token)).status).toBe(400);
    expect((await req("POST", url, { title: "T", prompt: "P", answer: "a", lessonId: "nope" }, w.teacher.token)).status).toBe(400);
    expect((await req("POST", url, { title: "T", prompt: "P", answer: "a", lessonId: w.foreignLessonId }, w.teacher.token)).status).toBe(400); // in catalog, not on 7A's program
    // a class with NO courses cannot bind lessons at all
    expect((await req("POST", `/schools/${w.school.id}/classes/${w.cls2.id}/qr-cards`, { title: "T", prompt: "P", answer: "a", lessonId: w.lessonId }, w.teacher2.token)).status).toBe(400);
    const otherQuest = (await (await req("POST", `/schools/${w.school.id}/classes/${w.cls2.id}/team-quests`, { title: "Q", metric: "pass_quiz", goal: 1 }, w.teacher2.token)).json()).quest;
    expect((await req("POST", url, { title: "T", prompt: "P", answer: "a", questId: otherQuest.id }, w.teacher.token)).status).toBe(400);
    // happy: lesson-bound card → payload verifies under the class-server key
    const r = (await (await req("POST", url, { title: "River riddle", prompt: "Longest river in India?", answer: " Ganga ", lessonId: w.lessonId }, w.teacher.token)).json()) as any;
    expect(r.card.id).toBeTruthy();
    expect(JSON.stringify(r).includes("Ganga")).toBe(false); // plaintext answer never leaves the server
    const dec = decodeQrCard(identity, r.payload);
    expect("error" in dec).toBe(false);
    if (!("error" in dec)) expect(dec.payload.id).toBe(r.card.id);
    // GET list — staff only, shows solves count
    const list = (await (await req("GET", url, undefined, w.teacher.token)).json()) as any;
    expect(list.cards.length).toBe(1);
    expect(list.cards[0].solves).toBe(0);
    // V-7: staff list carries the signed payload (for the A4 print sheet), never the answer
    expect(list.cards[0].payload).toBe(r.payload);
    expect(JSON.stringify(list).includes("Ganga")).toBe(false);
    expect((await req("GET", url, undefined, w.s1.token)).status).toBe(403);
  });

  it("scan refuses forged / foreign / other-class payloads", async () => {
    const w = await mkWorld();
    const r = (await (await req("POST", `/schools/${w.school.id}/classes/${w.cls.id}/qr-cards`, { title: "T", prompt: "P", answer: "a", lessonId: w.lessonId }, w.teacher.token)).json()) as any;
    const scan = (p: string, t: string) => req("POST", "/me/qr-cards/scan", { payload: p }, t);
    // malformed → 400 BAD_PAYLOAD
    expect((await scan("hello", w.s1.token)).status).toBe(400);
    expect((await scan("hrj.qr1.%%%", w.s1.token)).status).toBe(400);
    // forged: payload signed by a DIFFERENT server key → 403 BAD_SIG
    const kp = generateKeyPairSync("ed25519");
    const foreign = serverIdentity(kp.privateKey.export({ type: "pkcs8", format: "pem" }) as string);
    const fakeCard = { ...qrCards.cardById(r.card.id)! };
    const foreignPayload = encodeQrCard(foreign, fakeCard);
    expect((await scan(foreignPayload, w.s1.token)).status).toBe(403);
    // tampered: same json, flipped sig hex → 403
    const tampered = `${r.payload.slice(0, -2)}${r.payload.endsWith("00") ? "ff" : "00"}`;
    expect((await scan(tampered, w.s1.token)).status).toBe(403);
    // other class's card → NOT_FOR_YOU for s3 (class 7B)
    expect((await scan(r.payload, w.s3.token)).status).toBe(403);
    // own class → 200 with card (no answerMac needed client-side, but harmless — it IS the payload)
    const ok = (await (await scan(r.payload, w.s1.token)).json()) as any;
    expect(ok.card.id).toBe(r.card.id);
    expect(ok.card.prompt).toBe("P");
    // adult (not a school student) → NOT_IN_CLASS
    expect((await scan(r.payload, w.teacher.token)).status).toBe(403);
  });

  it("solve: wrong answer → solved:false; right → recorded once + lesson quest 'quiz' step + team quest contribution", async () => {
    const w = await mkWorld();
    const base = `/schools/${w.school.id}/classes/${w.cls.id}`;
    // lesson-bound card + team-quest-bound card
    const cl = (await (await req("POST", `${base}/qr-cards`, { title: "L", prompt: "Q?", answer: "delhi", lessonId: w.lessonId }, w.teacher.token)).json()) as any;
    const tq = (await (await req("POST", `${base}/team-quests`, { title: "QR hunt", metric: "pass_quiz", goal: 2 }, w.teacher.token)).json()).quest;
    await req("POST", `${base}/teams`, { name: "Tigers", memberUserIds: [w.s1.userId, w.s2.userId] }, w.teacher.token);
    const cq = (await (await req("POST", `${base}/qr-cards`, { title: "Q", prompt: "P?", answer: "42", questId: tq.id }, w.teacher.token)).json()) as any;
    const solve = (cardId: string, answer: string, t: string) => req("POST", `/me/qr-cards/${cardId}/solve`, { answer }, t);
    // negatives: unknown card, other class, wrong answer
    expect((await solve("nope", "x", w.s1.token)).status).toBe(404);
    expect((await solve(cl.card.id, "x", w.s3.token)).status).toBe(404); // classId mismatch → card invisible
    const wrong = (await (await solve(cl.card.id, "mumbai", w.s1.token)).json()) as any;
    expect(wrong.solved).toBe(false);
    expect(qrCards.solvesOfCard(cl.card.id).length).toBe(0);
    // right (normalized — case/space-insensitive)
    expect(normAnswer("  DELHI  ")).toBe("delhi");
    const ok = (await (await solve(cl.card.id, "  DELHI  ", w.s1.token)).json()) as any;
    expect(ok.solved).toBe(true);
    expect(ok.already).toBe(false);
    // idempotent re-solve
    const again = (await (await solve(cl.card.id, "delhi", w.s1.token)).json()) as any;
    expect(again.already).toBe(true);
    expect(qrCards.solvesOfCard(cl.card.id).length).toBe(1);
    // lesson binding → the lesson quest's "quiz" step advanced
    const mine = quests.get(w.s1.userId, w.lessonId);
    expect(mine.done).toContain("quiz");
    // team-quest-bound card: s1+s2 each solve → team sum reaches goal
    await solve(cq.card.id, "42", w.s1.token);
    await solve(cq.card.id, "42", w.s2.token);
    const mine2 = (await (await req("GET", "/me/class-teams", undefined, w.s2.token)).json()) as any;
    const tqq = mine2.quests.find((x: any) => x.id === tq.id);
    expect(tqq.total).toBe(2);
    expect(tqq.done).toBe(true);
    // staff list shows solves count
    const list = (await (await req("GET", `${base}/qr-cards`, undefined, w.teacher.token)).json()) as any;
    expect(list.cards.find((c: any) => c.id === cq.card.id).solves).toBe(2);
  });

  it("solve-attempt cap: QR_SOLVE_ATTEMPTS wrong answers → 429 SOLVE_LOCKED; per-user & per-card (claude #107)", async () => {
    const w = await mkWorld();
    const base = `/schools/${w.school.id}/classes/${w.cls.id}`;
    const cl = (await (await req("POST", `${base}/qr-cards`, { title: "L", prompt: "Q?", answer: "delhi", lessonId: w.lessonId }, w.teacher.token)).json()) as any;
    const cl2 = (await (await req("POST", `${base}/qr-cards`, { title: "L2", prompt: "Q2?", answer: "jaipur", lessonId: w.lessonId }, w.teacher.token)).json()) as any;
    const solve = (cardId: string, answer: string, t: string) => req("POST", `/me/qr-cards/${cardId}/solve`, { answer }, t);
    // burn the budget on card 1 — every wrong answer counts
    for (let i = 0; i < QR_SOLVE_ATTEMPTS; i++) {
      const r = await solve(cl.card.id, "mumbai", w.s1.token);
      expect(r.status).toBe(200);
      expect(((await r.json()) as any).solved).toBe(false);
    }
    expect(qrCards.attemptsOf(cl.card.id, w.s1.userId)).toBe(QR_SOLVE_ATTEMPTS);
    // locked: even the RIGHT answer is refused now
    const locked = await solve(cl.card.id, "delhi", w.s1.token);
    expect(locked.status).toBe(429);
    expect(((await locked.json()) as any).error).toBe("SOLVE_LOCKED");
    expect(qrCards.solvesOfCard(cl.card.id).length).toBe(0);
    // per-user: s2 is unaffected and can still solve card 1
    expect((await (await solve(cl.card.id, "delhi", w.s2.token)).json() as any).solved).toBe(true);
    // per-card: s1's budget on card 2 is fresh
    expect((await (await solve(cl2.card.id, "jaipur", w.s1.token)).json() as any).solved).toBe(true);
  });
});
