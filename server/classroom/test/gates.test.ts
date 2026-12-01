import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Server } from "node:http";
import { makeApi } from "../src/api";
import { memStore } from "../src/store";
import { memCourseStore, publishCourse, createCourse, addSection, assignLessonToSection } from "../src/courses";
import { memProgressStore } from "../src/progress";
import { memGateStore } from "../src/gates";

const users = memStore(), courses = memCourseStore(), progress = memProgressStore(), gates = memGateStore();
let srv: Server, port: number;
beforeAll(async () => {
  srv = makeApi(users, courses, progress, undefined as never, {}, undefined as never, undefined as never, undefined as never, gates).listen(0);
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
const mkTeacher = async (email: string) => {
  const r = await (await post("/auth/register", { ...ADULT, email, displayName: email, roles: ["teacher"] })).json();
  users.putRole({ userId: r.user.id, kind: "teacher", scope: {} });
  return { id: r.user.id as string, token: await loginTok(email) };
};
const mkStudent = async (email: string) => {
  const r = await (await post("/auth/register", { ...ADULT, email, displayName: email })).json();
  return { id: r.user.id as string, token: await loginTok(email) };
};

/** course with 2 sections, one lesson each; gate after section 1. */
const mkCourseWithGate = async (ownerId: string, token: string) => {
  const c = createCourse(courses, ownerId, { title: "Level", region: "us" });
  publishCourse(courses, c, [
    { title: "L1", durationSec: 60, packageUri: "mem://l1" },
    { title: "L2", durationSec: 60, packageUri: "mem://l2" },
  ]);
  const s1 = (await (await post(`/courses/${c.id}/sections`, { title: "Stage 0" }, token)).json()).section;
  const s2 = (await (await post(`/courses/${c.id}/sections`, { title: "Stage 1" }, token)).json()).section;
  await post(`/courses/${c.id}/sections/${s1.id}/lessons/${c.lessons[0]!.id}`, {}, token);
  await post(`/courses/${c.id}/sections/${s2.id}/lessons/${c.lessons[1]!.id}`, {}, token);
  const g = (await (await post(`/courses/${c.id}/gates`, { afterSectionId: s1.id, title: "Checkpoint" }, token)).json()).gate;
  return { c, s1, s2, g };
};

describe("P-2 gates", () => {
  it("stage 2 locked until gate accepted; returned keeps the note («на исправлении»)", async () => {
    const t = await mkTeacher("tg1@b.c"), s = await mkStudent("sg1@b.c");
    const { c, s2, g } = await mkCourseWithGate(t.id, t.token);
    await post(`/courses/${c.id}/enroll`, {}, s.token);
    // play lesson of section 2 → locked
    const play = await get(`/courses/${c.id}/lessons/${c.lessons[1]!.id}/play`, s.token);
    expect(play.status).toBe(403);
    expect((await play.json()).error).toBe("LESSON_LOCKED");
    // submit → return with note → still locked → resubmit → accept → unlocked
    const sub = (await (await post(`/gates/${g.id}/submissions`, { artifactUri: "mem://a.zip" }, s.token)).json()).submission;
    const ret = await post(`/gate-submissions/${sub.id}/review`, { accept: false, note: "composition unclear" }, t.token);
    expect((await ret.json()).submission).toMatchObject({ status: "returned", note: "composition unclear" });
    const play2 = await get(`/courses/${c.id}/lessons/${c.lessons[1]!.id}/play`, s.token);
    expect(play2.status).toBe(403);
    const sub2 = (await (await post(`/gates/${g.id}/submissions`, { artifactUri: "mem://a2.zip", partId: "scene-2" }, s.token)).json()).submission;
    expect(sub2.partId).toBe("scene-2");
    await post(`/gate-submissions/${sub2.id}/review`, { accept: true }, t.token);
    const play3 = await get(`/courses/${c.id}/lessons/${c.lessons[1]!.id}/play`, s.token);
    expect(play3.status).toBe(200);
    // sections view shows lock state
    const secs = (await (await get(`/courses/${c.id}/sections`, s.token)).json()).sections;
    expect(secs.find((x: { id: string }) => x.id === s2.id).locked).toBe(false);
  });

  it("🔴 stranger can't create gate or review (404 owner-only); non-enrolled can't submit (403)", async () => {
    const t = await mkTeacher("tg2@b.c"), evil = await mkTeacher("tevil2@b.c"), s = await mkStudent("sg2@b.c");
    const { c, s1, g } = await mkCourseWithGate(t.id, t.token);
    expect((await post(`/courses/${c.id}/gates`, { afterSectionId: s1.id, title: "Nope" }, evil.token)).status).toBe(404);
    expect((await post(`/gates/${g.id}/submissions`, { artifactUri: "x" }, s.token)).status).toBe(403); // not enrolled
    const fakeSub = (await (await post(`/gates/${g.id}/submissions`, { artifactUri: "x" }, s.token)).json());
    void fakeSub;
    expect((await post(`/gate-submissions/nonexistent/review`, { accept: true }, t.token)).status).toBe(404);
    // student + another teacher can't review
    const sub = (await (await post(`/gates/${g.id}/submissions`, { artifactUri: "ok.zip" }, await loginTok("sg2x@b.c").then(async () => {
      const st = await mkStudent("sg2x@b.c"); await post(`/courses/${c.id}/enroll`, {}, st.token); return st.token;
    }))).json()).submission;
    expect((await post(`/gate-submissions/${sub.id}/review`, { accept: true }, evil.token)).status).toBe(404);
  });

  it("returned without a note → NOTE_REQUIRED", async () => {
    const t = await mkTeacher("tg3@b.c"), s = await mkStudent("sg3@b.c");
    const { c, g } = await mkCourseWithGate(t.id, t.token);
    await post(`/courses/${c.id}/enroll`, {}, s.token);
    const sub = (await (await post(`/gates/${g.id}/submissions`, { artifactUri: "x" }, s.token)).json()).submission;
    const r = await post(`/gate-submissions/${sub.id}/review`, { accept: false }, t.token);
    expect(r.status).toBe(400);
    expect((await r.json()).error).toBe("NOTE_REQUIRED");
  });
});
