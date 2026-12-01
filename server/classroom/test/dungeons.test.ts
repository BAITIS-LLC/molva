import { describe, expect, it, beforeAll, afterAll } from "vitest";
import type { Server } from "node:http";
import { makeApi } from "../src/api";
import { memStore } from "../src/store";
import { memCourseStore } from "../src/courses";
import { memProgressStore } from "../src/progress";
import { memSchoolStore } from "../src/schools";
import { memTeamQuestStore } from "../src/teamquests";
import { memDungeonStore, makeDungeon, DUNGEON_CREATURES } from "../src/dungeons";

const store = memStore();
const courses = memCourseStore();
const progress = memProgressStore();
const schools = memSchoolStore();
const teamQuests = memTeamQuestStore();
const dungeons = memDungeonStore();
process.env.RATE_LIMIT_PER_MIN = "5000";
let srv: Server, port: number;
beforeAll(async () => {
  srv = makeApi(
    store, courses, progress,
    undefined, undefined, undefined, undefined, undefined, undefined, undefined, undefined,
    undefined, undefined, undefined, undefined,
    undefined, undefined,
    undefined, undefined, undefined,
    undefined, undefined, undefined, undefined, undefined,
    undefined,
    schools,
    undefined, undefined, undefined,
    undefined,
    undefined, undefined, undefined,
    undefined,
    undefined,
    teamQuests,
    undefined,   // 38 qrCards
    undefined,   // 39 prologue
    undefined,   // 40 squad
    dungeons,    // 41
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
  return { token: l.token as string, userId: u.user.id as string };
};

let seq = 0;
const mkWorld = async () => {
  const n = ++seq;
  const admin = await reg(`dgadmin${n}@x.in`);
  store.putRole({ userId: admin.userId, kind: "platform_admin", scope: {} });
  const school = (await (await req("POST", "/schools", { name: "S", region: "in" }, admin.token)).json()).school;
  const teacher = await reg(`dgteach${n}@x.in`);
  store.putRole({ userId: teacher.userId, kind: "teacher", scope: { schoolId: school.id } });
  const cls = (await (await req("POST", `/schools/${school.id}/classes`, { name: "7A", teacherIds: [teacher.userId], courseIds: [] }, admin.token)).json()).class;
  const teacher2 = await reg(`dgteach2${n}@x.in`);
  store.putRole({ userId: teacher2.userId, kind: "teacher", scope: { schoolId: school.id } });
  const cls2 = (await (await req("POST", `/schools/${school.id}/classes`, { name: "7B", teacherIds: [teacher2.userId], courseIds: [] }, admin.token)).json()).class;
  const mkStu = async (alias: string, classId: string) => {
    const st = (await (await req("POST", `/schools/${school.id}/roster`, { students: [{ alias, ageBand: 13, classId }] }, admin.token)).json()).students[0];
    await req("POST", `/schools/${school.id}/consents`, { studentId: st.userId, kind: "base", formReceived: true }, admin.token);
    await req("POST", "/auth/activate", { code: st.code, password: "pw-123456" });
    const l = (await (await req("POST", "/auth/login", { region: "in", email: `st-${st.userId}@school.local`, password: "pw-123456" })).json()) as any;
    return { userId: st.userId, token: l.token };
  };
  const s1 = await mkStu("Asha", cls.id), s2 = await mkStu("Ravi", cls.id), s3 = await mkStu("Meera", cls2.id);
  return { admin, school, cls, cls2, teacher, teacher2, s1, s2, s3 };
};
const goodBody = () => ({
  title: "The Mud Fort", rooms: [
    { title: "Gate", prompt: "Longest river in India?", answer: "ganga" },
    { title: "Hall", prompt: "Capital of India?", answer: "delhi" },
  ], boss: { creatureId: "laghupatanaka", prompt: "How many states in India?", answer: "28" },
});

describe("IN-8 «Кооперативное подземелье и боссы»", () => {
  it("boss answerMac is bound to the dungeon id — same answer does not transfer across dungeons", () => {
    const mk = (id: string) => makeDungeon(id, "sch", "cls", "T", [{ title: "t", prompt: "p", answer: "a" }], { creatureId: "dustmoth", prompt: "p", answer: "same answer" }, "creator");
    const d1 = mk("dg-a") as any, d2 = mk("dg-b") as any;
    expect(d1.boss.answerMac).not.toBe(d2.boss.answerMac);
    expect(d1.rooms[0].answerMac).not.toBe(d2.rooms[0].answerMac);
  });

  it("staff creates a whitelist-creature dungeon; students solve rooms — wrong answer is not a loss, boss unlocks after all rooms, contributions credited", async () => {
    const w = await mkWorld();
    const url = `/schools/${w.school.id}/classes/${w.cls.id}/dungeons`;
    // access negatives: student, other-class teacher
    expect((await req("POST", url, goodBody(), w.s1.token)).status).toBe(403);
    expect((await req("POST", url, goodBody(), w.teacher2.token)).status).toBe(403);
    // BAD_CREATURE: boss outside the whitelist roster
    expect((await req("POST", url, { ...goodBody(), boss: { creatureId: "ravana", prompt: "p", answer: "a" } }, w.teacher.token)).status).toBe(400);
    // BANNED_MONSTER: epic/religious terms in any free-text field
    for (const t of ["Kali", "Hanuman", "Arjuna", "temple"]) {
      const r = await req("POST", url, { ...goodBody(), rooms: [{ title: `Room of ${t}`, prompt: "p", answer: "a" }], boss: { creatureId: "dustmoth", prompt: "p", answer: "a" } }, w.teacher.token);
      expect(r.status).toBe(400);
      expect(((await r.json()) as any).error).toBe("BANNED_MONSTER");
    }
    // IN-8/IN-13 DEBT: merged roster — a LORE bestiary creature is a valid boss,
    // and the shared creature stop-list scans dungeon free text too
    const lore = await req("POST", url, { ...goodBody(), boss: { creatureId: "naale-baa", prompt: "p", answer: "a" } }, w.teacher.token);
    expect(lore.status).toBe(201);
    const creatureBan = await req("POST", url, { ...goodBody(), rooms: [{ title: "Room of the Naga", prompt: "p", answer: "a" }], boss: { creatureId: "dustmoth", prompt: "p", answer: "a" } }, w.teacher.token);
    expect(((await creatureBan.json()) as any).error).toBe("BANNED_MONSTER");
    const d = (await (await req("POST", url, goodBody(), w.teacher.token)).json() as any).dungeon;
    expect(d.boss.name).toContain("Хитрый ворон");
    // student view: own class only; s3 (other class) sees nothing
    const list = ((await (await req("GET", "/me/dungeons", undefined, w.s1.token)).json()) as any).dungeons;
    const mainD = list.find((x: any) => x.id === d.id);
    expect(mainD.boss.name).toContain("Хитрый ворон");
    expect(mainD.rooms).toHaveLength(2);
    expect(JSON.stringify(mainD).includes("ganga")).toBe(false); // answers never leave
    expect(((await (await req("GET", "/me/dungeons", undefined, w.s3.token)).json()) as any).dungeons).toHaveLength(0);
    // boss locked until rooms cleared
    expect((await (await req("POST", `/me/dungeons/${d.id}/boss/solve`, { answer: "28" }, w.s1.token)).json() as any).error).toBe("BOSS_LOCKED");
    // wrong answer → correct:false, room stays open (no losers)
    const wrong = (await (await req("POST", `/me/dungeons/${d.id}/rooms/${d.rooms[0].id}/solve`, { answer: "yamuna" }, w.s1.token)).json()) as any;
    expect(wrong.correct).toBe(false);
    // s1 solves room 1 → a solo student gets an AI-companion contribution too
    const ok = (await (await req("POST", `/me/dungeons/${d.id}/rooms/${d.rooms[0].id}/solve`, { answer: " Ganga " }, w.s1.token)).json()) as any;
    expect(ok.correct).toBe(true);
    expect(ok.progress.clearedRoomIds).toEqual([d.rooms[0].id]);
    expect(ok.progress.contributions.some((c: any) => c.userId.startsWith("companion:"))).toBe(true);
    // s2 clears room 2 — every member's contribution credited, no ranking leak
    await req("POST", `/me/dungeons/${d.id}/rooms/${d.rooms[1].id}/solve`, { answer: "delhi" }, w.s2.token);
    const pr = ((await (await req("GET", "/me/dungeons", undefined, w.s2.token)).json() as any).dungeons.find((x: any) => x.id === d.id)).progress;
    expect(pr.bossOpen).toBe(true);
    expect(pr.contributions.filter((c: any) => c.userId === w.s2.userId)).toHaveLength(1);
    // 🔴 claude #112: a student never sees other students' userIds — own + companion squad only
    expect(pr.contributions.every((c: any) => c.userId === w.s2.userId || c.userId.startsWith("companion:"))).toBe(true);
    const s1view = ((await (await req("GET", "/me/dungeons", undefined, w.s1.token)).json() as any).dungeons.find((x: any) => x.id === d.id)).progress;
    expect(JSON.stringify(s1view.contributions).includes(w.s2.userId)).toBe(false);
    expect(s1view.contributions.some((c: any) => c.userId === w.s1.userId)).toBe(true);
    // boss solve → dungeon done
    const fin = (await (await req("POST", `/me/dungeons/${d.id}/boss/solve`, { answer: "28" }, w.s2.token)).json()) as any;
    expect(fin.correct).toBe(true);
    expect(fin.progress.done).toBe(true);
    // staff list shows progress without answers
    const st = ((await (await req("GET", url, undefined, w.teacher.token)).json()) as any).dungeons;
    expect(st.find((x: any) => x.id === d.id).progress.done).toBe(true);
    // creature roster endpoint
    const cr = ((await (await req("GET", `${url}/creatures`, undefined, w.teacher.token)).json()) as any).creatures;
    expect(cr.map((c: any) => c.id)).toEqual(DUNGEON_CREATURES.map((c) => c.id));
  });
});
