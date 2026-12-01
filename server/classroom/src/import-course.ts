// import-course.ts — load a course structure from a JSON file ("molva-course/1"):
// sections of lessons, one check (gate) per section, an optional final gate,
// exams with rubrics and a glossary. Used by the demo deploy (deploy-seed.ts);
// the authored file itself lives outside this repo (divo-team) and is uploaded
// to the server separately.
import type { CourseStore, Course } from "./courses";
import type { GateStore } from "./gates";
import type { ExamStore, ExamCriterion } from "./exam";
import type { SubmissionRequirements } from "./artifacts";
import type { Region } from "./store";
import { createCourse, publishCourse, addSection, assignLessonToSection, setGlossary, normalizeCriteria } from "./courses";
import { addGate } from "./gates";
import { createExam } from "./exam";

export interface CourseFileLesson {
  no?: string;
  title: string;
  min: number;
  summary?: string;
  gateTask?: string;
  criteria?: string[];
}
export interface CourseFileGate {
  title: string;
  task?: string;
  acceptance?: string | string[];
  criteria?: string[];
  requires?: SubmissionRequirements;
}
export interface CourseFile {
  format: "molva-course/1";
  title: string;
  description?: string;
  locale?: string;
  subject?: string;
  sections: { title: string; lessons: CourseFileLesson[]; gate?: CourseFileGate }[];
  finalGate?: CourseFileGate & { afterSection: number };
  exams?: { title: string; passScore: number; criteria: ExamCriterion[] }[];
  glossary?: { term: string; definition: string; aliases?: string[] }[];
}

/** Structural check — throws with a readable reason; nothing is written on failure. */
export function validateCourseFile(x: unknown): CourseFile {
  const f = x as CourseFile;
  const bad = (why: string): never => { throw new Error(`course file: ${why}`); };
  // "herojan-course/1" is the same structure under the platform's former name.
  if (!f || (f.format !== "molva-course/1" && (f.format as string) !== "herojan-course/1")) bad("format must be molva-course/1");
  if (typeof f.title !== "string" || !f.title.trim()) bad("title");
  if (!Array.isArray(f.sections) || !f.sections.length) bad("sections");
  f.sections.forEach((s, i) => {
    if (!s.title || !Array.isArray(s.lessons) || !s.lessons.length) bad(`section ${i}`);
    s.lessons.forEach((l, j) => {
      if (!l.title || !Number.isFinite(l.min) || l.min <= 0 || l.min > 180) bad(`section ${i} lesson ${j}`);
    });
  });
  if (f.finalGate && !(f.finalGate.afterSection >= 0 && f.finalGate.afterSection < f.sections.length)) bad("finalGate.afterSection");
  for (const e of f.exams ?? []) {
    if (!e.title || !(e.passScore > 0) || !Array.isArray(e.criteria) || !e.criteria.length) bad(`exam ${e.title ?? "?"}`);
  }
  return f;
}

export function importCourse(
  s: { courses: CourseStore; gates: GateStore; exams: ExamStore },
  ownerUserId: string, region: Region, f: CourseFile,
): { course: Course; gateIds: string[]; examIds: string[] } {
  const c = createCourse(s.courses, ownerUserId, {
    title: f.title, description: f.description ?? "", locale: f.locale ?? "en", region,
    curriculumTags: f.subject ? { subject: f.subject } : {},
  });
  const flat = f.sections.flatMap((sec, secIdx) =>
    sec.lessons.map((l, k) => {
      const isLast = k === sec.lessons.length - 1;
      const finalOnSec = isLast && f.finalGate?.afterSection === secIdx ? f.finalGate : undefined;
      const summary = l.summary?.trim() || undefined;
      const gateTask = l.gateTask?.trim()
        || (isLast ? (sec.gate?.task?.trim() || finalOnSec?.task?.trim()) : undefined)
        || undefined;
      const criteria = normalizeCriteria(l.criteria)
        ?? (isLast ? (normalizeCriteria(sec.gate?.criteria ?? sec.gate?.acceptance) ?? normalizeCriteria(finalOnSec?.criteria ?? finalOnSec?.acceptance)) : undefined);
      return {
        title: l.no ? `${l.no} · ${l.title}` : l.title,
        durationSec: Math.round(l.min * 60),
        packageUri: "course-file://pending-video",
        ...(summary ? { summary } : {}),
        ...(gateTask ? { gateTask } : {}),
        ...(criteria ? { criteria } : {}),
      };
    }),
  );
  publishCourse(s.courses, c, flat);
  const gateIds: string[] = [];
  let at = 0;
  for (const sec of f.sections) {
    const section = addSection(s.courses, c, sec.title);
    for (let k = 0; k < sec.lessons.length; k++) assignLessonToSection(s.courses, c, c.lessons[at + k]!.id, section.id);
    at += sec.lessons.length;
    if (sec.gate) gateIds.push(addGate(s.gates, c, section.id, sec.gate.title, sec.gate.requires ?? {}).id);
  }
  if (f.finalGate) gateIds.push(addGate(s.gates, c, c.sections[f.finalGate.afterSection]!.id, f.finalGate.title, f.finalGate.requires ?? {}).id);
  if (f.glossary?.length) setGlossary(s.courses, c, f.glossary);
  const examIds = (f.exams ?? []).map((e) => createExam(s.exams, ownerUserId, c.id, { title: e.title, criteria: e.criteria, passScore: e.passScore }).id);
  return { course: c, gateIds, examIds };
}
