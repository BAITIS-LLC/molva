import { describe, expect, it, beforeAll, afterAll } from "vitest";
import type { Server } from "node:http";
import { makeApi } from "../src/api";
import { memStore } from "../src/store";
import { memCourseStore } from "../src/courses";
import { memProgressStore } from "../src/progress";
import { memSchoolStore } from "../src/schools";
import { memTeamQuestStore } from "../src/teamquests";
import { createCourse, enroll, publishCourse } from "../src/courses";
import { memSquadStore } from "../src/squad";
import { memDungeonStore } from "../src/dungeons";
import { makeRaid } from "../src/raid";

const store = memStore();
const courses = memCourseStore();
const progress = memProgressStore();
const schools = memSchoolStore();
const teamQuests = memTeamQuestStore();
const squad = memSquadStore();
const dungeons = memDungeonStore();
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
    undefined, undefined, undefined, undefined, undefined, undefined, undefined, undefined,
    undefined,                                  // 36 messaging
    teamQuests,                                 // 37
    undefined, undefined, squad,                // 38 qr, 39 prologue, 40 squad
    dungeons,                                   // 41 raids + dungeon rooms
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
/** school + class 7A (teacher) with two roster students + class 7B (teacher2, one student) */
const mkWorld = async () => {
  const n = ++seq;
  const admin = await reg(`admin${n}@x.in`);
  store.putRole({ userId: admin.userId, kind: "platform_admin", scope: {} });
  const school = (await (await req("POST", "/schools", { name: "S", region: "in" }, admin.token)).json()).school;
  const teacher = await reg(`teach${n}@x.in`);
  store.putRole({ userId: teacher.userId, kind: "teacher", scope: { schoolId: school.id } });
  const cls = (await (await req("POST", `/schools/${school.id}/classes`, { name: "7A", teacherIds: [teacher.userId], courseIds: [] }, admin.token)).json()).class;
  const mkStu = async (alias: string, classId: string) => {
    const st = (await (await req("POST", `/schools/${school.id}/roster`, { students: [{ alias, ageBand: 13, classId }] }, admin.token)).json()).students[0];
    await req("POST", `/schools/${school.id}/consents`, { studentId: st.userId, kind: "base", formReceived: true }, admin.token);
    await req("POST", "/auth/activate", { code: st.code, password: "pw-123456" });
    const l = (await (await req("POST", "/auth/login", { region: "in", email: `st-${st.userId}@school.local`, password: "pw-123456" })).json()) as any;
    return { userId: st.userId, token: l.token };
  };
  const s1 = await mkStu("Asha", cls.id), s2 = await mkStu("Ravi", cls.id);
  // second class in the same school → cross-class negatives
  const teacher2 = await reg(`teach2${n}@x.in`);
  store.putRole({ userId: teacher2.userId, kind: "teacher", scope: { schoolId: school.id } });
  const cls2 = (await (await req("POST", `/schools/${school.id}/classes`, { name: "7B", teacherIds: [teacher2.userId], courseIds: [] }, admin.token)).json()).class;
  const s3 = await mkStu("Meera", cls2.id);
  return { admin, school, cls, cls2, teacher, teacher2, s1, s2, s3 };
};


const setQuiet = (schoolId: string, from: string, to: string) => {
  const s = schools.schoolById(schoolId)! as any;
  s.reminderPolicy = { ...(s.reminderPolicy ?? {}), quietFrom: from, quietTo: to };
};
/** world + team Tigers (s1, s2) + a published course every student is enrolled in */
const mkRoom = async () => {
  const w = await mkWorld();
  setQuiet(w.school.id, "00:00", "00:00"); // never quiet for the happy path
  await req("POST", `/schools/${w.school.id}/classes/${w.cls.id}/teams`, { name: "Tigers", memberUserIds: [w.s1.userId, w.s2.userId] }, w.teacher.token);
  const c = createCourse(courses, w.teacher.userId, { title: "Orbits", region: "in" });
  publishCourse(courses, c, [{ title: "L1", durationSec: 600, packageUri: "pkg://1" }]);
  for (const s of [w.s1, w.s2, w.s3]) enroll(courses, s.userId, c.id, "in");
  const q = `courseId=${c.id}&lessonId=${c.lessons[0]!.id}`;
  return { ...w, c, lessonId: c.lessons[0]!.id, q };
};

describe("V-6 «Комната урока»", () => {
  it("presence: team-mates by first name + in-lesson flag only (no ids, no results)", async () => {
    const w = await mkRoom();
    let r = await (await req("GET", `/me/room?${w.q}`, undefined, w.s1.token)).json();
    expect(r.team.name).toBe("Tigers");
    expect(r.mates).toMatchObject([{ name: "Ravi", inLesson: false }]);
    expect(r.mates[0].gear).toMatchObject({ armor: "tunic:sand" }); // V-12: looks only
    expect(JSON.stringify(r)).not.toContain(w.s2.userId);
    expect(r.freeText).toBe(false);
    expect(r.companions.every((c: any) => c.tag === "ai")).toBe(true);
    await req("POST", "/me/room/beat", { courseId: w.c.id, lessonId: w.lessonId }, w.s2.token);
    r = await (await req("GET", `/me/room?${w.q}`, undefined, w.s1.token)).json();
    expect(r.mates).toMatchObject([{ name: "Ravi", inLesson: true }]);
  });

  it("chat: quick phrases only, team-only, labelled AI reply; report → teacher sees it first", async () => {
    const w = await mkRoom();
    const body = { courseId: w.c.id, lessonId: w.lessonId };
    expect((await req("POST", "/me/room/chat", { ...body, text: "my number is 98..." }, w.s1.token)).status).toBe(400); // no free text
    expect((await req("POST", "/me/room/chat", { ...body, phraseId: "help_this" }, w.s1.token)).status).toBe(201);
    expect((await req("POST", "/me/room/chat", { ...body, phraseId: "clap" }, w.s2.token)).status).toBe(201);
    const r2 = await (await req("GET", `/me/room?${w.q}`, undefined, w.s2.token)).json();
    expect(r2.messages.map((m: any) => m.phraseId)).toEqual(["help_this", "ai_try_simpler", "clap"]);
    expect(r2.messages[0]).toMatchObject({ who: "Asha", mine: false });
    expect(r2.messages[1]).toMatchObject({ companionId: "hoot", tag: "ai", who: null });
    // a student of another class / no team: cannot read or post into Tigers
    const r3 = await (await req("GET", `/me/room?${w.q}`, undefined, w.s3.token)).json();
    expect(r3.team).toBeNull(); expect(r3.messages).toEqual([]);
    expect((await req("POST", "/me/room/chat", { ...body, phraseId: "clap" }, w.s3.token)).status).toBe(403);
    expect((await req("POST", `/me/room/chat/${r2.messages[0].id}/report`, body, w.s3.token)).status).toBe(404);
    // report by a team-mate
    expect((await req("POST", `/me/room/chat/${r2.messages[2].id}/report`, body, w.s1.token)).status).toBe(200);
    const url = `/schools/${w.school.id}/classes/${w.cls.id}/room-chat`;
    expect((await req("GET", url, undefined, w.teacher2.token)).status).toBe(403); // other class's teacher
    expect((await req("GET", url, undefined, w.s1.token)).status).toBe(403);
    const t = await (await req("GET", url, undefined, w.teacher.token)).json();
    expect(t.messages[0]).toMatchObject({ phraseId: "clap", reported: true, team: "Tigers" });
    expect(t.messages).toHaveLength(3);
    // ADR-SKINS §5: a phrase can carry an object reference; only boss/zone with a safe id pass
    expect((await req("POST", "/me/room/chat", { ...body, phraseId: "boss_together", ref: { type: "boss", id: "boss" } }, w.s1.token)).status).toBe(201);
    expect((await req("POST", "/me/room/chat", { ...body, phraseId: "clap", ref: { type: "zone", id: "z1:abc" } }, w.s1.token)).status).toBe(201);
    expect((await req("POST", "/me/room/chat", { ...body, phraseId: "clap", ref: { type: "script", id: "x" } }, w.s1.token)).status).toBe(400);
    expect((await req("POST", "/me/room/chat", { ...body, phraseId: "clap", ref: { type: "boss", id: "bad id!" } }, w.s1.token)).status).toBe(400);
    const r5 = await (await req("GET", `/me/room?${w.q}`, undefined, w.s2.token)).json();
    expect(r5.messages.find((m: any) => m.phraseId === "boss_together")).toMatchObject({ ref: { type: "boss", id: "boss" } });
    expect(r5.messages.find((m: any) => m.phraseId === "clap" && m.ref)).toMatchObject({ ref: { type: "zone", id: "z1:abc" } });
  });

  it("not enrolled → 403; quiet hours → 409; rate limit → 429", async () => {
    const w = await mkRoom();
    const c2 = createCourse(courses, w.teacher.userId, { title: "Other", region: "in" });
    publishCourse(courses, c2, [{ title: "X", durationSec: 60, packageUri: "pkg://x" }]);
    expect((await req("GET", `/me/room?courseId=${c2.id}&lessonId=${c2.lessons[0]!.id}`, undefined, w.s1.token)).status).toBe(403);
    const body = { courseId: w.c.id, lessonId: w.lessonId };
    for (let i = 0; i < 6; i++) expect((await req("POST", "/me/room/chat", { ...body, phraseId: "star" }, w.s2.token)).status).toBe(201);
    expect((await req("POST", "/me/room/chat", { ...body, phraseId: "star" }, w.s2.token)).status).toBe(429);
    setQuiet(w.school.id, "00:00", "23:59");
    expect((await req("POST", "/me/room/chat", { ...body, phraseId: "star" }, w.s1.token)).status).toBe(409);
  });

  it("raid room: presence and quick chat are scoped to the raid's class", async () => {
    const w = await mkRoom();
    const raid = makeRaid({ id: `raid-${w.cls.id}`, schoolId: w.school.id, classId: w.cls.id, courseId: w.c.id,
      creatureId: "dustmoth", title: "Dust-Moth", opensAt: Date.now() - 1000, closesAt: Date.now() + 86400e3,
      createdByUserId: w.teacher.userId, now: Date.now() },
      [{ id: "q1", prompt: "1 + 1?", options: ["1", "2"], correct: 1, source: "teacher" }]);
    if ("error" in raid) throw new Error(raid.error);
    dungeons.raids.putRaid(raid);
    const q = `courseId=${w.c.id}&lessonId=${raid.id}`;
    expect((await req("GET", `/me/room?${q}`, undefined, w.s3.token)).status).toBe(404);
    await req("POST", "/me/room/beat", { courseId: w.c.id, lessonId: raid.id }, w.s2.token);
    const before = await (await req("GET", `/me/room?${q}`, undefined, w.s1.token)).json();
    expect(before.mates).toMatchObject([{ name: "Ravi", inLesson: true }]);
    expect((await req("POST", "/me/room/chat", { courseId: w.c.id, lessonId: raid.id, phraseId: "boss_together" }, w.s1.token)).status).toBe(201);
    const after = await (await req("GET", `/me/room?${q}`, undefined, w.s1.token)).json();
    expect(after.messages.map((m: any) => m.phraseId)).toEqual(["boss_together", "ai_team_ready"]);
  });
});
