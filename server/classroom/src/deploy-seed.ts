// deploy-seed.ts — idempotent synthetic demo deployment. Existing legacy demo
// courses are archived, never deleted; unrelated teacher content is untouched.
import fs from "node:fs";
import type { Stores } from "./boot";
import { createCourse, publishCourse } from "./courses";
import { seedDemo, seedDemoMoments, seedDemoGameMaster } from "./demo-seed";
import {
  DEMO_COURSE_TITLE,
  LEGACY_DEMO_COURSE_TITLES,
  ensureUnrealDemoCourse,
  seedUnrealDemoBattleCards,
} from "./unreal-demo-content";
import { importCourse, validateCourseFile } from "./import-course";

const TEACHER = "teacher@demo.in";

export async function deploySeed(S: Stores, apiBase: string, env = process.env): Promise<void> {
  const password = env.DEMO_PASSWORD;
  if (password) {
    if (password.length < 10) throw new Error("DEMO_PASSWORD must be at least 10 characters");
    if (!S.store.userByEmail("in", TEACHER)) {
      await seedDemo(0, S.store, S.courses, createCourse, publishCourse, {
        base: apiBase, password, packages: S.packages, gameMaster: S.gameMaster, gates: S.gates, battleCards: S.battleCards,
      });
      console.log("deploy-seed: demo world created");
    } else {
      console.log("deploy-seed: demo world already present");
      const teacher = S.store.userByEmail("in", TEACHER)!;
      const admin = S.store.userByEmail("in", "admin@demo.in");
      const course = ensureUnrealDemoCourse(S.courses, teacher.id, S.gates);
      seedUnrealDemoBattleCards(S.battleCards, teacher.id, course.id);

      const legacyCourses = S.courses.coursesOf(teacher.id).filter((candidate) =>
        (LEGACY_DEMO_COURSE_TITLES as readonly string[]).includes(candidate.title));
      const legacyIds = new Set(legacyCourses.map((candidate) => candidate.id));
      for (const legacy of legacyCourses) {
        if (legacy.status !== "archived") {
          S.courses.updateCourse({ ...legacy, status: "archived" });
          console.log(`deploy-seed: archived legacy demo course "${legacy.title}"`);
        }
      }

      for (const role of S.store.rolesOf(teacher.id)) {
        const schoolId = (role.scope as { schoolId?: string }).schoolId;
        const school = schoolId ? S.schools.schoolById(schoolId) : undefined;
        if (school && !school.contractFlags.demo) {
          S.schools.putSchool({ ...school, contractFlags: { ...school.contractFlags, demo: true } });
          console.log(`deploy-seed: enabled demo flag on school ${school.name}`);
        }
        if (school && admin && !S.store.rolesOf(admin.id).some((candidate) =>
          candidate.kind === "school_admin" && (candidate.scope as { schoolId?: string }).schoolId === school.id)) {
          S.store.putRole({ userId: admin.id, kind: "school_admin", scope: { schoolId: school.id } });
        }
        if (!schoolId) continue;
        for (const group of S.schools.classGroupsOfSchool(schoolId)) {
          if (!group.teacherIds.includes(teacher.id)) continue;
          const courseIds = [...new Set([...group.courseIds.filter((id) => !legacyIds.has(id)), course.id])];
          if (courseIds.length !== group.courseIds.length || courseIds.some((id, index) => id !== group.courseIds[index])) {
            S.schools.putClassGroup({ ...group, courseIds });
          }
        }
      }
      const momentCount = seedDemoMoments(S.packages, course, teacher.id);
      if (momentCount) console.log(`deploy-seed: moments added to ${momentCount} demo lessons`);
      const schoolId = S.store.rolesOf(teacher.id).map((role) => (role.scope as { schoolId?: string }).schoolId).find(Boolean);
      if (schoolId) seedDemoGameMaster(S.gameMaster, S.schools, S.courses, S.units, teacher.id, schoolId);
      console.log(`deploy-seed: active demo course "${DEMO_COURSE_TITLE}" (${course.lessons.length} lessons)`);
    }
  }

  const file = env.COURSE_FILE;
  if (!file) return;
  if (!fs.existsSync(file)) { console.warn(`deploy-seed: COURSE_FILE ${file} not found — skipped`); return; }
  const teacher = S.store.userByEmail("in", TEACHER);
  if (!teacher) { console.warn("deploy-seed: no demo teacher (set DEMO_PASSWORD) — course import skipped"); return; }
  const courseFile = validateCourseFile(JSON.parse(fs.readFileSync(file, "utf8")));
  let course = S.courses.coursesOf(teacher.id).find((candidate) => candidate.title === courseFile.title);
  if (!course) {
    course = importCourse(S, teacher.id, "in", courseFile).course;
    console.log(`deploy-seed: course "${courseFile.title}" imported (${course.lessons.length} lessons, ${course.sections.length} sections)`);
  }
  const schoolIds = new Set(S.store.rolesOf(teacher.id).map((role) => (role.scope as { schoolId?: string }).schoolId).filter(Boolean) as string[]);
  for (const schoolId of schoolIds) for (const group of S.schools.classGroupsOfSchool(schoolId)) {
    if (group.teacherIds.includes(teacher.id) && !group.courseIds.includes(course.id)) {
      S.schools.putClassGroup({ ...group, courseIds: [...group.courseIds, course.id] });
      console.log(`deploy-seed: course added to class ${group.name}`);
    }
  }
  const students = S.store.rolesAll().filter((role) => role.kind === "student" && schoolIds.has(String((role.scope as { schoolId?: string }).schoolId ?? "")));
  const seen = new Set<string>();
  console.log(`deploy-seed: demo logins (region in) — admin@demo.in, ${TEACHER}`);
  for (const role of students) {
    if (seen.has(role.userId)) continue;
    seen.add(role.userId);
    const user = S.store.userById(role.userId);
    if (user) console.log(`  student ${user.displayName.padEnd(8)} ${user.email}`);
  }
}
