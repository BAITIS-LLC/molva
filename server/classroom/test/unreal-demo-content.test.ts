import { describe, expect, it } from "vitest";
import { memBattleCardStore } from "../src/battle-cards";
import { cardQuestion, correctChoiceIndex, verifyAnswer, verifyChoice } from "../src/card-questions";
import { memCourseStore } from "../src/courses";
import { memGateStore } from "../src/gates";
import { validateMoments } from "../src/player";
import { unitCardDrop } from "../src/rpg";
import {
  DEMO_BATTLE_CARDS,
  DEMO_COURSE_LESSONS,
  DEMO_COURSE_TITLE,
  DEMO_MOMENTS,
  ensureUnrealDemoCourse,
  seedUnrealDemoBattleCards,
} from "../src/unreal-demo-content";

describe("Unreal Engine demo course", () => {
  it("creates one authored course with 11 lessons, three sections and three gates, without duplicates", () => {
    const courses = memCourseStore();
    const gates = memGateStore();
    const course = ensureUnrealDemoCourse(courses, "teacher-demo", gates);
    expect(course.title).toBe(DEMO_COURSE_TITLE);
    expect(course.lessons).toHaveLength(11);
    expect(course.sections).toHaveLength(3);
    expect(course.lessons.map((lesson) => lesson.title)).toEqual(DEMO_COURSE_LESSONS.map((lesson) => `${lesson.no} · ${lesson.title}`));
    expect(course.lessons.every((lesson) => lesson.summary && lesson.durationSec > 0)).toBe(true);
    expect(course.lessons.filter((lesson) => lesson.gateTask)).toHaveLength(3);
    expect(gates.gatesOf(course.id)).toHaveLength(3);
    expect(course.locale).toBe("ru");
    expect(course.glossary.map((term) => term.term)).toEqual(expect.arrayContaining(["Список объектов", "Параметры объекта", "Столкновение", "Черновая геометрия"]));
    expect(ensureUnrealDemoCourse(courses, "teacher-demo", gates).id).toBe(course.id);
    expect(courses.coursesOf("teacher-demo")).toHaveLength(1);
    expect(gates.gatesOf(course.id)).toHaveLength(3);
  });

  it("validates every interactive lesson moment against its actual duration", () => {
    for (const [index, moments] of Object.entries(DEMO_MOMENTS)) {
      const lesson = DEMO_COURSE_LESSONS[Number(index)]!;
      const checked = validateMoments(moments, lesson.min * 60);
      expect(checked.errors, `lesson ${lesson.no}`).toEqual([]);
      expect(checked.moments.length).toBeGreaterThan(0);
    }
  });

  it("seeds six idempotent battle cards and verifies all 24 authored answers", () => {
    const templates = memBattleCardStore();
    seedUnrealDemoBattleCards(templates, "teacher-demo", "course-demo");
    seedUnrealDemoBattleCards(templates, "teacher-demo", "course-demo");
    expect(templates.all()).toHaveLength(6);
    expect(DEMO_BATTLE_CARDS).toHaveLength(6);
    for (const template of templates.all()) {
      expect(template.scenarios).toContain("raid");
      expect(template.grades).toHaveLength(4);
      template.grades.forEach((grade, index) => {
        expect(grade.question?.prompt).toBeTruthy();
        const card = unitCardDrop("student-demo", "course-demo", template.id, { id: template.id, title: template.title });
        const question = cardQuestion(card, index + 1, { question: grade.question! }, { questionType: grade.questionType, maxLevel: 4 });
        expect(question.prompt).toBe(grade.question!.prompt);
        expect(question.correctIndexMac ?? question.answerMac).toBeTruthy();
        if (grade.question!.options) {
          expect(correctChoiceIndex(question)).toBe(grade.question!.correctIndex);
          expect(verifyChoice(question, grade.question!.correctIndex!)).toBe(true);
          expect(verifyChoice(question, (grade.question!.correctIndex! + 1) % grade.question!.options!.length)).toBe(false);
        } else {
          expect(verifyAnswer(question, grade.question!.answer!)).toBe(true);
          expect(verifyAnswer(question, "definitely wrong")).toBe(false);
        }
      });
    }
  });
});
