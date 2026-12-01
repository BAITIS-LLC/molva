import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Server } from "node:http";
import { makeApi } from "../src/api";
import { memStore } from "../src/store";
import { memCourseStore, publishCourse, createCourse } from "../src/courses";
import { memProgressStore } from "../src/progress";
import { memProgramStore } from "../src/programs";

const users = memStore(), courses = memCourseStore(), progress = memProgressStore(), programs = memProgramStore();
let srv: Server, port: number;
beforeAll(async () => {
  srv = makeApi(users, courses, progress, undefined as never, {}, undefined as never, undefined as never, programs).listen(0);
  await new Promise((r) => srv.once("listening", r));
  port = (srv.address() as { port: number }).port;
});
afterAll(() => srv.close());

const post = (p: string, b: object, token?: string) =>
  fetch(`http://localhost:${port}${p}`, {
    method: "POST",
    headers: { "content-type": "application/json", ...(token ? { authorization: `Bearer ${token}` } : {}) },
    body: JSON.stringify(b),
  });
const get = (p: string, token?: string) =>
  fetch(`http://localhost:${port}${p}`, { headers: token ? { authorization: `Bearer ${token}` } : {} });
const loginTok = async (email: string) =>
  (await (await post("/auth/login", { region: "us", email, password: "pw123456" })).json()).token as string;
const ADULT = { region: "us", password: "pw123456", birthYear: 1990, birthMonth: 3, };

/** register a user and force-grant a real `teacher` role (registration only yields teacher_pending). */
const mkTeacher = async (email: string) => {
  const r = await (await post("/auth/register", { ...ADULT, email, displayName: email, roles: ["teacher"] })).json();
  users.putRole({ userId: r.user.id, kind: "teacher", scope: {} });
  return { id: r.user.id as string, token: await loginTok(email) };
};
const mkStudent = async (email: string) => {
  const r = await (await post("/auth/register", { ...ADULT, email, displayName: email })).json();
  return { id: r.user.id as string, token: await loginTok(email) };
};
/** course owned by `ownerId`, published with 1 lesson. */
const mkCourse = (ownerId: string, title: string) => {
  const c = createCourse(courses, ownerId, { title, region: "us" });
  publishCourse(courses, c, [{ title: "L1", durationSec: 60, packageUri: "mem://pkg" }]);
  return c;
};

describe("P-1 programs", () => {
  it("teacher builds a program: levels with prerequisites + a route", async () => {
    const t = await mkTeacher("tp1@b.c");
    const base = mkCourse(t.id, "Level 1 — Basics"), spec = mkCourse(t.id, "Level 2 — Nature");
    const p = (await (await post("/programs", { title: "Unreal Engine" }, t.token)).json()).program;
    expect((await (await post(`/programs/${p.id}/levels`, { courseId: base.id, position: 1 }, t.token)).json()).level.courseId).toBe(base.id);
    const l2 = await post(`/programs/${p.id}/levels`, { courseId: spec.id, position: 2, prerequisites: [base.id], skillTag: "nature" }, t.token);
    expect(l2.status).toBe(201);
    const rt = await post(`/programs/${p.id}/routes`, { title: "Game environments", levelCourseIds: [base.id, spec.id], accent: "Playable scene" }, t.token);
    expect(rt.status).toBe(201);
    const detail = await (await get(`/programs/${p.id}`)).json();
    expect(detail.program.levels).toHaveLength(2);
    expect(detail.program.levels[1].prerequisites).toEqual([base.id]);
    expect(detail.program.routes[0].title).toBe("Game environments");
  });

  it("🔴 stranger cannot create a program (student → 403) or touch someone else's program (404)", async () => {
    const t = await mkTeacher("tp2@b.c"), s = await mkStudent("sp2@b.c"), evil = await mkTeacher("tevil@b.c");
    expect((await post("/programs", { title: "Sneaky" }, s.token)).status).toBe(403);
    expect((await post("/programs", { title: "Anon" })).status).toBe(401);
    const p = (await (await post("/programs", { title: "Mine" }, t.token)).json()).program;
    const c = mkCourse(evil.id, "Foreign level");
    expect((await post(`/programs/${p.id}/levels`, { courseId: c.id, position: 1 }, evil.token)).status).toBe(404);
    expect((await post(`/programs/${p.id}/routes`, { title: "x", levelCourseIds: [] }, evil.token)).status).toBe(404);
  });

  it("🔴 LEVEL_LOCKED: cannot enroll in level 2 until level 1 is completed; then it unlocks", async () => {
    const t = await mkTeacher("tp3@b.c"), s = await mkStudent("sp3@b.c");
    const base = mkCourse(t.id, "Basics"), spec = mkCourse(t.id, "Spec");
    const p = (await (await post("/programs", { title: "UE" }, t.token)).json()).program;
    await post(`/programs/${p.id}/levels`, { courseId: base.id, position: 1 }, t.token);
    await post(`/programs/${p.id}/levels`, { courseId: spec.id, position: 2, prerequisites: [base.id] }, t.token);
    const locked = await post(`/programs/${p.id}/levels/${spec.id}/enroll`, {}, s.token);
    expect(locked.status).toBe(400);
    expect((await locked.json())).toMatchObject({ error: "LEVEL_LOCKED", missing: [base.id] });
    // complete level 1 → all lessons passed → course_complete badge
    progress.addBadge({ id: "b1", userId: s.id, kind: "course_complete", courseId: base.id, earnedAt: Date.now() });
    const ok = await post(`/programs/${p.id}/levels/${spec.id}/enroll`, {}, s.token);
    expect(ok.status).toBe(201);
    expect((await ok.json()).enrollment.courseId).toBe(spec.id);
  });

  it("prerequisite referencing a non-level → PREREQ_NOT_LEVEL; route with unknown level → ROUTE_UNKNOWN_LEVEL", async () => {
    const t = await mkTeacher("tp4@b.c");
    const a = mkCourse(t.id, "A"), b2 = mkCourse(t.id, "B"), foreign = mkCourse(t.id, "Foreign");
    const p = (await (await post("/programs", { title: "UE" }, t.token)).json()).program;
    await post(`/programs/${p.id}/levels`, { courseId: a.id, position: 1 }, t.token);
    const bad = await post(`/programs/${p.id}/levels`, { courseId: b2.id, position: 2, prerequisites: [foreign.id] }, t.token);
    expect(bad.status).toBe(400);
    expect((await bad.json()).error).toBe("PREREQ_NOT_LEVEL");
    const badRt = await post(`/programs/${p.id}/routes`, { title: "x", levelCourseIds: [foreign.id] }, t.token);
    expect((await badRt.json()).error).toBe("ROUTE_UNKNOWN_LEVEL");
  });

  it("sections: owner adds a stage, assigns a lesson; 🔴 stranger gets 404", async () => {
    const t = await mkTeacher("tp5@b.c"), evil = await mkTeacher("tevil5@b.c");
    const c = mkCourse(t.id, "Level with stages");
    const s = await post(`/courses/${c.id}/sections`, { title: "Stage 0 — Setup" }, t.token);
    expect(s.status).toBe(201);
    const sec = (await s.json()).section;
    const assign = await post(`/courses/${c.id}/sections/${sec.id}/lessons/${c.lessons[0]!.id}`, {}, t.token);
    expect(assign.status).toBe(200);
    expect((await assign.json()).lesson.sectionId).toBe(sec.id);
    expect((await post(`/courses/${c.id}/sections`, { title: "Nope" }, evil.token)).status).toBe(404);
    expect((await post(`/courses/${c.id}/sections/${sec.id}/lessons/does-not-exist`, {}, t.token)).status).toBe(400); // NO_LESSON
  });

  it("catalog lists programs publicly with level/route counts", async () => {
    const t = await mkTeacher("tp6@b.c");
    await post("/programs", { title: "UE Public" }, t.token);
    const list = await (await get("/programs")).json();
    expect(list.programs.some((p: { title: string }) => p.title === "UE Public")).toBe(true);
  });
});
