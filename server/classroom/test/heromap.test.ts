import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { buildHeroMap } from "../src/heromap";
import { makeApi } from "../src/api";
import { memStore } from "../src/store";
import { createCourse, enroll, memCourseStore, publishCourse } from "../src/courses";
import { memProgressStore, recordProgress } from "../src/progress";

// V-3 «Карта героя» — server-computed node states (synthetic data only)
const L = (id: string, ordinal: number, sectionId?: string) => ({ id, ordinal, title: `L${id}`, durationSec: 60, packageUri: "pkg://x", ...(sectionId ? { sectionId } : {}) });
const course = {
  id: "c1", title: "Fractions",
  sections: [{ id: "s1", ordinal: 1, title: "Mud Fort" }, { id: "s2", ordinal: 2, title: "Lighthouse" }],
  lessons: [L("a", 1, "s1"), L("b", 2, "s1"), L("c", 3, "s2"), L("d", 4, "s2")],
};

describe("buildHeroMap", () => {
  it("done → current → open; arcs by section; boss at the end", () => {
    const m = buildHeroMap({ course, doneLessonIds: new Set(["a"]), gates: [], exams: [{ id: "e", title: "Fort Exam", passed: false }], startLessonId: null });
    expect(m.arcs.map((a) => a.title)).toEqual(["Mud Fort", "Lighthouse"]);
    expect(m.arcs[0]!.nodes.map((n) => n.state)).toEqual(["done", "current"]);
    expect(m.arcs[1]!.nodes.map((n) => [n.kind, n.state])).toEqual([["lesson", "open"], ["lesson", "open"], ["boss", "boss"]]);
    expect(m.currentLessonId).toBe("b");
    expect([m.doneLessons, m.totalLessons]).toEqual([1, 4]);
  });
  it("an unaccepted check locks later sections with its title as the reason; accepted unlocks", () => {
    const gates = [{ id: "g", afterSectionId: "s1", title: "Fort check", accepted: false }];
    const m = buildHeroMap({ course, doneLessonIds: new Set(["a", "b"]), gates, exams: [], startLessonId: null });
    const check = m.arcs[0]!.nodes.at(-1)!;
    expect([check.kind, check.state]).toEqual(["check", "open"]);
    expect(m.arcs[1]!.nodes.every((n) => n.state === "locked" && n.reason === "gate" && n.reasonTitle === "Fort check")).toBe(true);
    expect(m.currentLessonId).toBeNull();
    const ok = buildHeroMap({ course, doneLessonIds: new Set(["a", "b"]), gates: [{ ...gates[0]!, accepted: true }], exams: [], startLessonId: null });
    expect(ok.arcs[0]!.nodes.at(-1)!.state).toBe("done");
    expect(ok.arcs[1]!.nodes[0]!.state).toBe("current");
  });
  it("the prologue start point becomes current and is marked", () => {
    const m = buildHeroMap({ course, doneLessonIds: new Set(), gates: [], exams: [], startLessonId: "c" });
    const c = m.arcs[1]!.nodes[0]!;
    expect([c.state, c.start]).toEqual(["current", true]);
    expect(m.arcs[0]!.nodes[0]!.state).toBe("open");
  });
  it("a flat course is one arc named after the course", () => {
    const m = buildHeroMap({ course: { ...course, sections: [], lessons: [L("x", 1), L("y", 2)] }, doneLessonIds: new Set(), gates: [], exams: [], startLessonId: null });
    expect(m.arcs.map((a) => a.title)).toEqual(["Fractions"]);
  });
});

describe("GET /me/map", () => {
  const store = memStore(), cs = memCourseStore(), ps = memProgressStore();
  let srv: ReturnType<ReturnType<typeof makeApi>["listen"]>, base = "", tok = "", other = "", cid = "", c2 = "";
  const req = async (p: string, t: string) => { const r = await fetch(base + p, { headers: { authorization: `Bearer ${t}` } }); return { status: r.status, body: (await r.json()) as any }; };
  const login = async (email: string) => {
    const h = { "content-type": "application/json" };
    await fetch(base + "/auth/register", { method: "POST", headers: h, body: JSON.stringify({ region: "in", email, displayName: email, password: "secret-pw1", birthYear: 1990 }) });
    return ((await (await fetch(base + "/auth/login", { method: "POST", headers: h, body: JSON.stringify({ region: "in", email, password: "secret-pw1" }) })).json()) as any).token as string;
  };
  beforeAll(async () => {
    srv = makeApi(store, cs, ps).listen(0);
    await new Promise((r) => setTimeout(r, 50));
    base = `http://127.0.0.1:${(srv.address() as { port: number }).port}`;
    tok = await login("kid@x.io"); other = await login("other@x.io");
    const c = createCourse(cs, "t", { title: "Orbits", region: "in" });
    publishCourse(cs, c, [{ title: "One", durationSec: 60, packageUri: "pkg://1" }, { title: "Two", durationSec: 60, packageUri: "pkg://2" }]);
    const d = createCourse(cs, "t", { title: "Other", region: "in" });
    publishCourse(cs, d, [{ title: "X", durationSec: 60, packageUri: "pkg://3" }]);
    cid = c.id; c2 = d.id;
    const kid = store.userByEmail("in", "kid@x.io")!;
    enroll(cs, kid.id, c.id, "in");
    recordProgress(ps, { userId: kid.id, courseId: c.id, lessonId: c.lessons[0]!.id, state: "watched", courseLessonCount: 2 });
  });
  afterAll(() => srv?.close());

  it("enrolled student gets their course map; foreign course 403; no course → null map", async () => {
    const r = await req("/me/map", tok);
    expect(r.status).toBe(200);
    expect(r.body.map.courseId).toBe(cid);
    expect(r.body.map.arcs[0].nodes.map((n: any) => n.state)).toEqual(["done", "current"]);
    expect(r.body.courses).toEqual([{ id: cid, title: "Orbits" }]);
    expect((await req(`/me/map?courseId=${c2}`, tok)).status).toBe(403);
    const o = await req("/me/map", other);
    expect(o.body.map).toBeNull();
    expect((await fetch(base + "/me/map")).status).toBe(401);
  });
});
