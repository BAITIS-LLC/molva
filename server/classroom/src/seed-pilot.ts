/**
 * P-6 — pilot UE course seed (structure only; author program text stays in
 * divo-team per lane rules). Lesson names are English draft translations.
 *
 * Level 1 = 4 stages, 53 lessons, checks that LOCK the next stage until
 * accepted (gates), 3 exams with critical criteria, and the final submission
 * bundle (video + 2 frames + project link/archive). Synthetic students only.
 */
import type { Store } from "./store";
import type { CourseStore } from "./courses";
import type { ProgramStore } from "./programs";
import type { GateStore } from "./gates";
import type { ExamStore, ExamCriterion } from "./exam";
import type { InterestStore } from "./interests";
import { createCourse, publishCourse, addSection, assignLessonToSection, enroll, setGlossary } from "./courses";
import { createProgram, attachLevel, addRoute } from "./programs";
import { addGate } from "./gates";
import { createExam } from "./exam";
import { register } from "./auth";
import type { SubmissionRequirements } from "./artifacts";

export interface PilotSeed {
  teacherId: string;
  programId: string;
  courseId: string;
  gateIds: string[];
  examIds: string[];
  studentIds: string[];
}

const DRAFT = " (draft)";

/** All level-1 lessons as [no, English draft title, minutes]. */
const L1: [string, string, number][][] = [
  // stage 0 — Engine onboarding
  [
    ["0.1", "Epic account", 5], ["0.2", "Launcher & install", 10],
    ["0.3", "Templates & settings", 15], ["0.4", "First project", 10],
    ["0.5", "Readiness check", 5],
  ],
  // stage 1 — Post station (sections grouped by check)
  [
    ["1", "What we will build", 5], ["2", "Third Person template", 10], ["3", "Editor & saving", 10],
  ],
  [
    ["4", "Transform & grid", 15], ["5", "Scale & collisions", 10], ["6", "Blocking & landmark", 10],
  ],
  [
    ["7", "Folders & assets", 10], ["8", "Placing details", 10], ["9", "Material & color", 10],
  ],
  [
    ["10", "Key & local light", 10], ["11", "Collision & physics", 10], ["12", "Camera & frame", 10],
  ],
  [
    ["13", "Overlap event", 15], ["14", "Variable & condition", 15], ["15", "Delivery point", 10],
  ],
  [
    ["16", "First Sequencer", 10], ["17", "Project handoff", 5], ["18", "Exam rules", 5],
  ],
  // stage 2 — Island & lighthouse (7 sections of 3)
  [
    ["2.1", "Clean map & shore", 10], ["2.2", "Pier & switchback", 15], ["2.3", "Character test", 10],
  ],
  [
    ["2.4", "Tower from modules", 15], ["2.5", "Stair flights", 15], ["2.6", "Lantern on top", 15],
  ],
  [
    ["2.7", "Surfaces", 10], ["2.8", "Material variants", 10], ["2.9", "Hero object", 5],
  ],
  [
    ["2.10", "Main light", 10], ["2.11", "Local lights", 10], ["2.12", "Camera & angle", 5],
  ],
  [
    ["2.13", "Package on the pier", 10], ["2.14", "Carrying the package", 15], ["2.15", "Installing on top", 15],
  ],
  [
    ["2.16", "Turning on the beacon", 10], ["2.17", "Back to the boat", 15], ["2.18", "Departure", 10],
  ],
  [
    ["2.19", "Short cinematic", 10], ["2.20", "Performance", 5], ["2.21", "Work handoff", 5],
  ],
  // stage 3 — Two scenes become a game (4 checks + final submission)
  [
    ["3.1", "Menu map", 10], ["3.2", "Buttons", 10],
  ],
  [
    ["3.3", "Station finale", 10], ["3.4", "Jump to the island", 10], ["3.5", "Arrival", 10],
  ],
  [
    ["3.6", "Player start", 5], ["3.7", "Final cutscene", 10],
  ],
  [
    ["3.8", "Full playthrough", 5], ["3.9", "Submission", 5],
  ],
];

const GATES: { after: number; title: string; requires: SubmissionRequirements }[] = [
  { after: 0, title: "Check 0 — The engine doesn't bite", requires: { video: true } },
  { after: 1, title: "Check 1 — The lost stamp", requires: { images: 1 } },
  { after: 2, title: "Check 2 — Bridge of silly boxes", requires: { video: true } },
  { after: 3, title: "Check 3 — The most important parcel in the universe", requires: { images: 2 } },
  { after: 4, title: "Check 4 — Gravity got a parcel", requires: { video: true, images: 2 } },
  { after: 5, title: "Check 5 — Mail control", requires: { video: true } },
  { after: 6, title: "Check 6 — Advert for impossible delivery", requires: { video: true, images: 2 } },
  { after: 7, title: "Check — The lost postman", requires: { video: true } },
  { after: 8, title: "Check — The lift got cancelled", requires: { video: true } },
  { after: 9, title: "Check — Island in work clothes", requires: { images: 2 } },
  { after: 10, title: "Check — The lighthouse is silent for now", requires: { video: true, images: 1 } },
  { after: 11, title: "Check — Too heavy for a pocket", requires: { video: true } },
  { after: 12, title: "Check — The captain waited for the passenger", requires: { video: true } },
  { after: 13, title: "Check — The smallest sea premiere", requires: { video: true, images: 1, project: true } },
  { after: 14, title: "Check 3A — The start button", requires: { video: true } },
  { after: 15, title: "Check 3B — The parcel moved", requires: { video: true } },
  { after: 16, title: "Check 3C — Mail delivered", requires: { video: true } },
  { after: 17, title: "Check 3D — New player check", requires: { video: true } },
  // финальная сдача: проект + запись прохождения + 2 кадра + описание решений
  { after: 17, title: "Final submission — whole game", requires: { video: true, images: 2, project: true } },
];

const EXAMS: { title: string; criteria: ExamCriterion[]; passScore: number }[] = [
  {
    title: "Exam — Post station on the edge of the world",
    passScore: 70,
    criteria: [
      { id: "route-collisions", label: "Route & collisions", max: 25 },
      // работоспособная обязательная логика — иначе «на исправление» независимо от суммы
      { id: "delivery-logic", label: "Delivery logic", max: 25, critical: true },
      { id: "visual-design", label: "Visual design", max: 20 },
      { id: "own-contribution", label: "Independent contribution", max: 15 },
      { id: "handoff", label: "Result handoff", max: 15 },
    ],
  },
  {
    title: "Exam — Second scene (lighthouse)",
    passScore: 70,
    criteria: [
      { id: "route-collisions", label: "Route & collisions", max: 25 },
      { id: "event-logic", label: "Event logic (no bypass)", max: 25, critical: true },
      { id: "lighthouse-sequence", label: "Beacon sequence", max: 20 },
      { id: "visual-design", label: "Visual design", max: 15 },
      { id: "handoff", label: "Result handoff", max: 15 },
    ],
  },
  {
    title: "Final — Two scenes become a game",
    passScore: 70,
    criteria: [
      { id: "both-routes", label: "Both scenes walkable", max: 25 },
      { id: "event-logic", label: "Event logic", max: 25, critical: true },
      { id: "menu-transitions", label: "Menu & transitions", max: 20 },
      { id: "presentation", label: "Presentation", max: 15 },
      { id: "handoff", label: "Project handoff", max: 15 },
    ],
  },
];

export function seedPilot(opts: {
  store: Store;
  courses: CourseStore;
  programs: ProgramStore;
  gates: GateStore;
  exams: ExamStore;
  interests: InterestStore;
  students?: number;
}): PilotSeed {
  const { store, courses, programs, gates, exams, interests } = opts;
  // synthetic teacher owns the pilot
  const teacher = register(store, {
    region: "us", email: "pilot-teacher@saitory.dev", displayName: "Pilot Teacher",
    password: "synthetic", birthYear: 1990, roles: ["student"],
  });
  store.putRole({ userId: teacher.id, kind: "teacher", scope: {} });

  const program = createProgram(programs, teacher.id, {
    title: "Unreal Engine Pilot (draft translation)",
    description: "18 levels + final; base route + 3 specializations. Structure seed — author text stays in divo-team.",
    locale: "en", region: "us",
  });

  // ---- Level 1 course: Post of Impossible Things ----
  const c = createCourse(courses, teacher.id, {
    title: "L1: Post of Impossible Things" + DRAFT,
    region: "us",
  });
  const lessons = L1.flat().map(([, title, min]) => ({
    title: title + DRAFT, durationSec: min * 60, packageUri: "mem://pilot/level-1",
  }));
  publishCourse(courses, c, lessons);

  // sections follow the check boundaries; each check becomes a gate on its section
  const sectionRanges: [number, number, string][] = [
    [0, 4, "Stage 0 — Engine onboarding"],
    [5, 7, "Stage 1a — Route building"], [8, 10, "Stage 1b — Blocking"],
    [11, 13, "Stage 1c — Scene details"], [14, 16, "Stage 1d — Light & camera"],
    [17, 19, "Stage 1e — Event logic"], [20, 22, "Stage 1f — Show & handoff"],
    [23, 25, "Stage 2a — Island route"], [26, 28, "Stage 2b — Tower & stairs"],
    [29, 31, "Stage 2c — Materials"], [32, 34, "Stage 2d — Evening light"],
    [35, 37, "Stage 2e — Carrying the Moon"], [38, 40, "Stage 2f — Signal & boat"],
    [41, 43, "Stage 2g — Premiere"],
    [44, 45, "Stage 3a — Menu"], [46, 48, "Stage 3b — Scene transitions"],
    [49, 50, "Stage 3c — Finale"], [51, 52, "Stage 3d — Full playthrough"],
  ];
  const gateIds: string[] = [];
  sectionRanges.forEach(([from, , title], i) => {
    const s = addSection(courses, c, title);
    for (let li = from; li <= sectionRanges[i]![1]; li++) {
      assignLessonToSection(courses, c, c.lessons[li]!.id, s.id);
    }
    const g = GATES.find((x) => x.after === i);
    if (g) gateIds.push(addGate(gates, c, s.id, g.title + DRAFT, g.requires).id);
  });
  // second gate on stage 3d for the final submission
  const finalGate = GATES[GATES.length - 1]!;
  gateIds.push(addGate(gates, c, c.sections[17]!.id, finalGate.title + DRAFT, finalGate.requires).id);

  // глоссарий терминов движка — сверка перевода UI-названий (RU master → EN voice)
  setGlossary(courses, c, [
    { term: "Blueprint", definition: "Visual scripting asset in Unreal Engine", aliases: ["BP"] },
    { term: "Collision", definition: "Physical bounds of an actor used for hits and overlap events" },
    { term: "Sequencer", definition: "Unreal Engine's cinematic timeline tool" },
    { term: "Overlap event", definition: "Trigger fired when two actors' collisions intersect" },
    { term: "Passable route", definition: "A path the player character can walk without getting stuck" },
  ]);

  const examIds = EXAMS.map((e) =>
    createExam(exams, teacher.id, c.id, { title: e.title + DRAFT, criteria: e.criteria, passScore: e.passScore }).id);

  attachLevel(programs, program, { courseId: c.id, position: 1, prerequisites: [], skillTag: "level-design" });
  addRoute(programs, program, { title: "Base route (draft)", levelCourseIds: [c.id] });
  addRoute(programs, program, { title: "Level design specialization (draft)", levelCourseIds: [c.id], accent: "env art / level design" });
  addRoute(programs, program, { title: "Programming specialization (draft)", levelCourseIds: [c.id], accent: "blueprints / logic" });
  addRoute(programs, program, { title: "VFX specialization (draft)", levelCourseIds: [c.id], accent: "cinematics / fx" });

  // анкета интересов после левела 1 → рекомендация специализации
  interests.putQuestions([
    { id: "pilot-q1", tag: "level-design", prompt: "I like building spaces and routes (draft)" },
    { id: "pilot-q2", tag: "programming", prompt: "I like events, conditions and blueprints (draft)" },
    { id: "pilot-q3", tag: "vfx", prompt: "I like cinematics, light and effects (draft)" },
  ]);

  // ---- synthetic students: enrolled into level 1 ----
  const studentIds: string[] = [];
  for (let i = 1; i <= (opts.students ?? 5); i++) {
    const st = register(store, {
      region: "us", email: `pilot-student-${i}@saitory.dev`, displayName: `Student ${i}`,
      password: "synthetic", birthYear: 1990, roles: ["student"],
    });
    enroll(courses, st.id, c.id, "us");
    studentIds.push(st.id);
  }
  return { teacherId: teacher.id, programId: program.id, courseId: c.id, gateIds, examIds, studentIds };
}
