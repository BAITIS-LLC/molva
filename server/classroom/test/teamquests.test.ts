import { describe, expect, it, beforeAll, afterAll } from "vitest";
import type { Server } from "node:http";
import { makeApi } from "../src/api";
import { memStore } from "../src/store";
import { memCourseStore } from "../src/courses";
import { memProgressStore } from "../src/progress";
import { memSchoolStore } from "../src/schools";
import { memTeamQuestStore } from "../src/teamquests";

const store = memStore();
const courses = memCourseStore();
const progress = memProgressStore();
const schools = memSchoolStore();
const teamQuests = memTeamQuestStore();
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

describe("IN-2 «Командные квесты класса»", () => {
  it("teams: class-teacher/admin creates; members must be roster students of THAT class; one team per student (reshuffle moves)", async () => {
    const w = await mkWorld();
    const url = `/schools/${w.school.id}/classes/${w.cls.id}/teams`;
    // not staff → 403 (other class's teacher included)
    expect((await req("POST", url, { name: "T", memberUserIds: [w.s1.userId] }, w.s3.token)).status).toBe(403);
    expect((await req("POST", url, { name: "T", memberUserIds: [w.s1.userId] }, w.teacher2.token)).status).toBe(403);
    // member not on this class roster → BAD_MEMBER
    expect((await req("POST", url, { name: "T", memberUserIds: [w.s3.userId] }, w.teacher.token)).status).toBe(400);
    expect((await req("POST", url, { name: "T", memberUserIds: ["nope"] }, w.teacher.token)).status).toBe(400);
    expect((await req("POST", url, { name: "T", memberUserIds: [] }, w.teacher.token)).status).toBe(400);
    // happy path — own class teacher
    const t1 = (await (await req("POST", url, { name: "Tigers", memberUserIds: [w.s1.userId, w.s2.userId] }, w.teacher.token)).json()).team;
    expect(t1.memberUserIds.sort()).toEqual([w.s1.userId, w.s2.userId].sort());
    // reshuffle: s1 into a new team — leaves Tigers
    const t2 = (await (await req("POST", url, { name: "Cobras", memberUserIds: [w.s1.userId] }, w.teacher.token)).json()).team;
    const t1After = teamQuests.teamById(t1.id)!;
    expect(t1After.memberUserIds).toEqual([w.s2.userId]);
    expect(teamQuests.teamOfStudent(w.cls.id, w.s1.userId)!.id).toBe(t2.id);
    // GET teams — staff only
    expect((await req("GET", url, undefined, w.s1.token)).status).toBe(403);
    const list = (await (await req("GET", url, undefined, w.teacher.token)).json()).teams;
    expect(list.length).toBe(2);
    // PUT members + DELETE
    expect((await req("PUT", `${url}/${t2.id}`, { memberUserIds: [w.s1.userId, w.s2.userId] }, w.teacher.token)).status).toBe(200);
    expect((await req("DELETE", `${url}/${t2.id}`, undefined, w.teacher.token)).status).toBe(200);
    expect((await req("DELETE", `${url}/nope`, undefined, w.teacher.token)).status).toBe(404);
  });

  it("team quests: staff creates; BAD_METRIC/BAD_GOAL/BAD_TITLE; access matrix", async () => {
    const w = await mkWorld();
    const url = `/schools/${w.school.id}/classes/${w.cls.id}/team-quests`;
    expect((await req("POST", url, { title: "Q", metric: "review_cards", goal: 2 }, w.teacher2.token)).status).toBe(403); // other class
    expect((await req("POST", url, { title: "Q", metric: "review_cards", goal: 2 }, w.s1.token)).status).toBe(403); // student
    expect((await req("POST", url, { title: "Q", metric: "fly", goal: 2 }, w.teacher.token)).status).toBe(400); // BAD_METRIC
    expect((await req("POST", url, { title: "Q", metric: "review_cards", goal: 0 }, w.teacher.token)).status).toBe(400); // BAD_GOAL
    expect((await req("POST", url, { title: "  ", metric: "review_cards", goal: 2 }, w.teacher.token)).status).toBe(400); // BAD_TITLE
    const q = (await (await req("POST", url, { title: "Card hunt", metric: "review_cards", goal: 2 }, w.teacher.token)).json()).quest;
    expect(q.goal).toBe(2);
    expect((await req("GET", url, undefined, w.teacher.token)).status).toBe(200);
    expect((await req("GET", url, undefined, w.s1.token)).status).toBe(403);
  });

  it("contribution by TEAM SUM: two members' counters sum to the goal; doneAt; negatives", async () => {
    const w = await mkWorld();
    await req("POST", `/schools/${w.school.id}/classes/${w.cls.id}/teams`, { name: "Tigers", memberUserIds: [w.s1.userId, w.s2.userId] }, w.teacher.token);
    const q = (await (await req("POST", `/schools/${w.school.id}/classes/${w.cls.id}/team-quests`, { title: "Q", metric: "review_cards", goal: 3 }, w.teacher.token)).json()).quest;
    const post = (u: string, t: string, n: number) => req("POST", `/me/class-teams/quests/${u}/contribute`, { n }, t);
    expect((await post("nope", w.s1.token, 1)).status).toBe(404); // NO_QUEST
    expect((await post(q.id, w.s1.token, 0)).status).toBe(400); // BAD_COUNT
    expect((await post(q.id, w.s1.token, 101)).status).toBe(400); // BAD_COUNT cap
    const r1 = (await (await post(q.id, w.s1.token, 1)).json()) as any;
    expect(r1.total).toBe(1); expect(r1.done).toBe(false);
    const r2 = (await (await post(q.id, w.s2.token, 2)).json()) as any;
    expect(r2.total).toBe(3); expect(r2.done).toBe(true); // s1(1)+s2(2) = 3 → goal
    // student of the other class can't reach this quest at all
    expect((await post(q.id, w.s3.token, 1)).status).toBe(404);
    // student with no team → 403 NOT_IN_TEAM: s3 has a class but no team
    const q2 = (await (await req("POST", `/schools/${w.school.id}/classes/${w.cls2.id}/team-quests`, { title: "Q", metric: "pass_quiz", goal: 1 }, w.teacher2.token)).json()).quest;
    expect((await post(q2.id, w.s3.token, 1)).status).toBe(403);
  });

  it("visibility: student sees ONLY own team's totals — no per-user counts, no other teams' sums anywhere", async () => {
    const w = await mkWorld();
    await req("POST", `/schools/${w.school.id}/classes/${w.cls.id}/teams`, { name: "Tigers", memberUserIds: [w.s1.userId] }, w.teacher.token);
    await req("POST", `/schools/${w.school.id}/classes/${w.cls.id}/teams`, { name: "Cobras", memberUserIds: [w.s2.userId] }, w.teacher.token);
    const q = (await (await req("POST", `/schools/${w.school.id}/classes/${w.cls.id}/team-quests`, { title: "Q", metric: "review_cards", goal: 10 }, w.teacher.token)).json()).quest;
    await req("POST", `/me/class-teams/quests/${q.id}/contribute`, { n: 2 }, w.s1.token);
    await req("POST", `/me/class-teams/quests/${q.id}/contribute`, { n: 4 }, w.s2.token);
    const mine = (await (await req("GET", "/me/class-teams", undefined, w.s1.token)).json()) as any;
    expect(mine.team.name).toBe("Tigers");
    expect(mine.quests[0].total).toBe(2); // ONLY Tigers' sum — Cobras' 4 invisible
    // shape check: no per-user counters leak (s2's id must not appear with a count)
    const raw = JSON.stringify(mine);
    expect(raw.includes(w.s2.userId)).toBe(false);
    expect(mine.quests[0].userId).toBeUndefined();
    expect(mine.quests[0].contributions).toBeUndefined();
    // staff view: per-team sums only
    const staff = (await (await req("GET", `/schools/${w.school.id}/classes/${w.cls.id}/team-quests`, undefined, w.teacher.token)).json()) as any;
    const sq = staff.quests.find((x: any) => x.id === q.id);
    expect(sq.teams.length).toBe(2);
    expect(sq.teams.find((t: any) => t.total === 2)).toBeTruthy();
    expect(sq.teams.find((t: any) => t.total === 4)).toBeTruthy();
    expect(JSON.stringify(sq).includes(w.s1.userId)).toBe(false); // no per-user rows
    // no-class student → empty, not an error
    const noCls = (await (await req("GET", "/me/class-teams", undefined, w.teacher.token)).json()) as any;
    expect(noCls.team).toBe(null);
  });
});
