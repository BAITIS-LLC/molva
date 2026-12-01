/**
 * BC-5 — tests from book units (ADR-BC D3.7): per-lesson question,
 * module test, final. Every question binds {unit, objective, Bloom level,
 * answer explanation, book locator}; distractors come from unit.mistakes —
 * never invented from book text.
 */
import { uuid } from "./auth";
import type { LearningUnit, UnitStore } from "./bookpipe";
import type { CourseAssembly, AssembledModule } from "./bookcourse";

// ---------- entities ----------

export interface TestQuestion {
  id: string;
  unitId: string;
  prompt: string;
  options: string[];                 // [0] is the keyed answer
  answerIndex: number;               // index of correct option in options
  explanation: string;
  bloomLevel: number;                // 1..6
  locator?: string;                  // book locator the question binds to
}

export interface UnitTest {
  id: string;
  bookId: string;
  scope: "lesson" | "module" | "final";
  scopeId: string;                   // lessonId | moduleId | bookId
  title: string;
  questions: TestQuestion[];
  passScore: number;                 // min correct to pass
}

export interface TestStore {
  putTest(t: UnitTest): void;
  testById(id: string): UnitTest | undefined;
  testsOfBook(bookId: string): UnitTest[];
  testsOfScope(scopeId: string): UnitTest[];
}
export function memTestStore(): TestStore {
  const m = new Map<string, UnitTest>();
  return {
    putTest: (t) => void m.set(t.id, t),
    testById: (id) => m.get(id),
    testsOfBook: (b) => [...m.values()].filter((t) => t.bookId === b),
    testsOfScope: (s) => [...m.values()].filter((t) => t.scopeId === s),
  };
}

// ---------- generation ----------

const OPTIONS = 4;

/** Deterministic MCQ per unit: correct = objective/summary-derived, distractors = mistakes. */
export function questionFor(u: LearningUnit): TestQuestion {
  const correct = u.summary.length > 90 ? u.summary.slice(0, 90) : u.summary;
  const distract = u.mistakes.slice(0, OPTIONS - 1);
  while (distract.length < OPTIONS - 1) distract.push(`None of the above applies to ${u.title}`);
  return {
    id: uuid(), unitId: u.id,
    prompt: `${u.objective} — which statement is correct?`,
    options: [correct, ...distract],
    answerIndex: 0,
    explanation: `Per the source (${u.sources[0]?.locator ?? "unit"}): ${u.summary.slice(0, 120)}`,
    bloomLevel: u.level,
    ...(u.sources[0]?.locator ? { locator: u.sources[0].locator } : {}),
  };
}

const PASS_RATIO = 0.7;

/** Build the whole test battery for an assembly: lesson q's + module tests + final. */
export function generateTests(units: UnitStore, a: CourseAssembly): UnitTest[] {
  const out: UnitTest[] = [];
  const unitOf = (id: string) => units.unitById(id)!;

  for (const l of a.lessons) {
    const qs = l.unitIds.map((u) => questionFor(unitOf(u)));
    out.push({
      id: uuid(), bookId: a.bookId, scope: "lesson", scopeId: l.id,
      title: `Quiz: ${l.title}`, questions: qs,
      passScore: Math.max(1, Math.ceil(qs.length * PASS_RATIO)),
    });
  }
  for (const m of a.modules as AssembledModule[]) {
    const qs = m.unitIds.map((u) => questionFor(unitOf(u)));
    out.push({
      id: uuid(), bookId: a.bookId, scope: "module", scopeId: m.id,
      title: `Module test: ${m.title}`, questions: qs,
      passScore: Math.max(1, Math.ceil(qs.length * PASS_RATIO)),
    });
  }
  const allQs = a.lessons.flatMap((l) => l.unitIds).map((u) => questionFor(unitOf(u)));
  out.push({
    id: uuid(), bookId: a.bookId, scope: "final", scopeId: a.bookId,
    title: `Final: ${a.title}`, questions: allQs,
    passScore: Math.max(1, Math.ceil(allQs.length * PASS_RATIO)),
  });
  return out;
}

/** Grade answers → {score, passed}. answers align with question order. */
export function gradeTest(t: UnitTest, answers: number[]): { score: number; passed: boolean } {
  const score = t.questions.reduce((n, q, i) => n + (answers[i] === q.answerIndex ? 1 : 0), 0);
  return { score, passed: score >= t.passScore };
}
