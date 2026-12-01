import { describe, expect, it } from "vitest";
import type { Server } from "node:http";
import { createCourse, enroll, memCourseStore, publishCourse, updateLesson } from "../src/courses";
import { login, register } from "../src/auth";
import { memStore } from "../src/store";
import { makeApi } from "../src/api";
import { memProgressStore } from "../src/progress";

const mk = () => {
  const users = memStore();
  const courses = memCourseStore();
  return { users, courses };
};

describe("catalog & course page", () => {
  it("drafts are hidden from catalog; published appear newest-first with filters", () => {
    const { courses } = mk();
    const a = createCourse(courses, "t1", { title: "A", region: "in" });
    const b = createCourse(courses, "t1", { title: "B", region: "in", curriculumTags: { board: "CBSE" } });
    createCourse(courses, "t1", { title: "C", region: "eu" });
    publishCourse(courses, a, [{ title: "L1", durationSec: 60, packageUri: "pkg://a/1" }]);
    publishCourse(courses, b, [{ title: "L1", durationSec: 60, packageUri: "pkg://b/1" }]);
    b.createdAt = a.createdAt + 1; // same-ms creation: force the newer one
    courses.updateCourse(b);
    expect(courses.catalog().map((c) => c.title)).toEqual(["B", "A"]); // C is a draft in eu
    expect(courses.catalog({ region: "in" })).toHaveLength(2);
    expect(courses.catalog({ tags: [{ k: "board", v: "CBSE" }] })[0]?.title).toBe("B");
    expect(a.lessons[0]?.ordinal).toBe(1);
  });

  it("publishCourse rejects an empty lesson list", () => {
    const { courses } = mk();
    const c = createCourse(courses, "t1", { title: "X", region: "eu" });
    expect(() => publishCourse(courses, c, [])).toThrow("COURSE_EMPTY");
  });
});

describe("enrollment", () => {
  it("enrolls active students, is idempotent, rejects drafts", () => {
    const { users, courses } = mk();
    const st = register(users, { region: "in", email: "s@t.c", displayName: "S", password: "pw123456", birthYear: 1990 });
    const course = createCourse(courses, "t1", { title: "D", region: "in" });
    expect(() => enroll(courses, st.id, course.id, st.regionCode)).toThrow("COURSE_NOT_PUBLISHED");
    publishCourse(courses, course, [{ title: "L1", durationSec: 60, packageUri: "p" }]);
    const e1 = enroll(courses, st.id, course.id, st.regionCode);
    const e2 = enroll(courses, st.id, course.id, st.regionCode);
    expect(e1).toEqual(e2);
    expect(courses.enrollmentsOf(st.id)).toHaveLength(1);
  });
});

describe("lesson metadata (summary, gateTask, criteria) in store, API, and player", () => {
  it("publishCourse and updateLesson persist summary, gateTask, and criteria", () => {
    const { courses } = mk();
    const c = createCourse(courses, "t1", { title: "Meta Course", region: "in" });
    publishCourse(courses, c, [
      {
        title: "Lesson 1",
        durationSec: 300,
        packageUri: "pkg://meta/1",
        summary: "  Overview of nodes  ",
        gateTask: "  Connect two nodes  ",
        criteria: [" Create print node ", "", "Compile blueprint"],
      },
    ]);
    const l1 = c.lessons[0]!;
    expect(l1.summary).toBe("Overview of nodes");
    expect(l1.gateTask).toBe("Connect two nodes");
    expect(l1.criteria).toEqual(["Create print node", "Compile blueprint"]);

    const updated = updateLesson(courses, c, l1.id, {
      title: "Lesson 1 Revised",
      summary: "Updated summary",
      gateTask: null,
      criteria: "Step A\nStep B",
    });
    expect(updated.title).toBe("Lesson 1 Revised");
    expect(updated.summary).toBe("Updated summary");
    expect(updated.gateTask).toBeUndefined();
    expect(updated.criteria).toEqual(["Step A", "Step B"]);
  });

  it("API round-trips summary, gateTask, and criteria via publish, PUT lesson, GET course, and GET play", async () => {
    const users = memStore(), courses = memCourseStore(), progress = memProgressStore();
    const t = register(users, { region: "in", email: "t@m.c", displayName: "T", password: "pw123456", birthYear: 1990 });
    users.putRole({ userId: t.id, kind: "teacher", scope: {} });
    register(users, { region: "in", email: "s@m.c", displayName: "S", password: "pw123456", birthYear: 1995 });

    const srv: Server = makeApi(users, courses, progress).listen(0);
    await new Promise((r) => srv.once("listening", r));
    const port = (srv.address() as { port: number }).port;
    const req = (method: string, path: string, body?: object, tok?: string) =>
      fetch(`http://localhost:${port}${path}`, {
        method,
        headers: { "content-type": "application/json", ...(tok ? { authorization: `Bearer ${tok}` } : {}) },
        ...(body ? { body: JSON.stringify(body) } : {}),
      });
    try {
      const tTok = (await (await req("POST", "/auth/login", { region: "in", email: "t@m.c", password: "pw123456" })).json()).token as string;
      const sTok = (await (await req("POST", "/auth/login", { region: "in", email: "s@m.c", password: "pw123456" })).json()).token as string;
      const cr = await (await req("POST", "/courses", { title: "UE Intro", region: "in" }, tTok)).json();
      const cid = cr.course.id as string;
      const pub = await req("POST", `/courses/${cid}/publish`, {
        lessons: [{
          title: "Viewport",
          durationSec: 240,
          packageUri: "pkg://ue/1",
          summary: "Learn camera controls",
          gateTask: "Record 10s flythrough",
          criteria: ["Smooth camera", "Show 3 objects"],
        }],
      }, tTok);
      expect(pub.status).toBe(200);
      const pubCourse = (await pub.json()).course;
      const lid = pubCourse.lessons[0].id as string;
      expect(pubCourse.lessons[0]).toMatchObject({
        summary: "Learn camera controls",
        gateTask: "Record 10s flythrough",
        criteria: ["Smooth camera", "Show 3 objects"],
      });

      // non-owner / student cannot edit lesson metadata
      const forbid = await req("PUT", `/courses/${cid}/lessons/${lid}`, { summary: "hacked" }, sTok);
      expect(forbid.status).toBe(403);

      // owner updates lesson metadata
      const edit = await req("PUT", `/courses/${cid}/lessons/${lid}`, {
        summary: "Camera & gizmos",
        gateTask: "Record 15s flythrough",
        criteria: ["Smooth camera", "Transform 1 mesh"],
      }, tTok);
      expect(edit.status).toBe(200);
      expect((await edit.json()).lesson).toMatchObject({
        summary: "Camera & gizmos",
        gateTask: "Record 15s flythrough",
        criteria: ["Smooth camera", "Transform 1 mesh"],
      });

      // enroll student and fetch /play manifest
      await req("POST", `/courses/${cid}/enroll`, {}, sTok);
      const playRes = await req("GET", `/courses/${cid}/lessons/${lid}/play`, undefined, sTok);
      expect(playRes.status).toBe(200);
      const playJson = await playRes.json();
      expect(playJson.manifest).toMatchObject({
        summary: "Camera & gizmos",
        gateTask: "Record 15s flythrough",
        criteria: ["Smooth camera", "Transform 1 mesh"],
      });
    } finally {
      srv.close();
    }
  });
});
