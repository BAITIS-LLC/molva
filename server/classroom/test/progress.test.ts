import { describe, expect, it } from "vitest";
import { createCourse, enroll, memCourseStore, publishCourse } from "../src/courses";
import { awardEnrollment, dashboard, memProgressStore, recordProgress } from "../src/progress";
import { register } from "../src/auth";
import { memStore } from "../src/store";

const mkCourse = (cs: ReturnType<typeof memCourseStore>) => {
  const c = createCourse(cs, "t1", { title: "C", region: "in" });
  publishCourse(cs, c, [
    { title: "L1", durationSec: 60, packageUri: "p1" },
    { title: "L2", durationSec: 60, packageUri: "p2" },
  ]);
  return c;
};

describe("progress + dashboard", () => {
  it("records states, awards milestone badges, aggregates dashboard", () => {
    const users = memStore(), cs = memCourseStore(), ps = memProgressStore();
    const st = register(users, { region: "in", email: "s@t.c", displayName: "S", password: "pw123456", birthYear: 1990 });
    const c = mkCourse(cs);
    enroll(cs, st.id, c.id, st.regionCode);
    awardEnrollment(ps, st.id);

    recordProgress(ps, { userId: st.id, courseId: c.id, lessonId: c.lessons[0]!.id, state: "started", positionSec: 12, courseLessonCount: 2 });
    const p = recordProgress(ps, { userId: st.id, courseId: c.id, lessonId: c.lessons[0]!.id, state: "passed", quizScore: 0.8, courseLessonCount: 2 });
    expect(p.positionSec).toBe(12); // resume position preserved across update
    recordProgress(ps, { userId: st.id, courseId: c.id, lessonId: c.lessons[1]!.id, state: "skipped", courseLessonCount: 2 });

    const d = dashboard(ps, cs.enrollmentsOf(st.id), (id) => ({ title: "C", lessonCount: 2 }), st.id);
    expect(d.courses[0]!.pct).toBe(100);
    expect(ps.badges(st.id).map((x) => x.kind)).toEqual(["first_enrollment", "first_pass", "course_complete"]);
  });
});
