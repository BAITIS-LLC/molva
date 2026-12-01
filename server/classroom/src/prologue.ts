/**
 * IN-0 «Пролог героя» (очередь 9, реш. 247): narrative start test.
 *
 * - Adaptive per-subject tasks → knowledge level 0..5 per subject → starting
 *   point on the hero path: early lessons of the student's courses are credited
 *   (`skipped` progress rows, never clobbering real progress) + a teacher
 *   recommendation. The result is NOT a grade or a ranking — retakes are
 *   allowed and simply replace the placement (stale credits are reset).
 * - Everything in the profile is student-CHOSEN: favourite topics/worlds, play
 *   style (explorer/builder/solver — a choice, not a diagnosis), conveniences
 *   (read aloud, large text, no timers → S-6 accessibility mode, EN/HI).
 *   NOTHING is inferred from behaviour: no per-answer timestamps, no error
 *   analytics, no traits, no diagnoses, no mood marks (DPDP — behavioural
 *   monitoring of minors is forbidden by the decision).
 * - Visibility: the student sees all of their own data; the teacher sees ONLY
 *   subject levels + chosen conveniences (to help) and the generated note —
 *   never topics, play style, or answers. Upward reporting is anonymised
 *   aggregates only (prologueStats).
 */
import { uuid } from "./auth";
import type { Course, CourseStore, Enrollment } from "./courses";
import { courseFitsProgram, programPath } from "./boards";
import { recordProgress, type ProgressStore } from "./progress";
import type { SchoolStore } from "./schools";

export type PlayStyle = "explorer" | "builder" | "solver";
export const PLAY_STYLES: PlayStyle[] = ["explorer", "builder", "solver"];
export const TOPIC_CHOICES = ["space", "sports", "movies", "history", "nature", "science", "art", "games"] as const;
export type Topic = (typeof TOPIC_CHOICES)[number];

export interface Conveniences { readAloud: boolean; largeText: boolean; noTimers: boolean; language: "ru" }
export const defaultConveniences = (): Conveniences => ({ readAloud: false, largeText: false, noTimers: false, language: "ru" });

/** All fields are deliberate student choices — editable at any time. */
export interface PrologueProfile {
  userId: string;
  topics: Topic[];
  playStyle: PlayStyle | null;
  conveniences: Conveniences;
  updatedAt: number;
}
export const defaultProfile = (userId: string): PrologueProfile =>
  ({ userId, topics: [], playStyle: null, conveniences: defaultConveniences(), updatedAt: 0 });

// ---------- adaptive tasks ----------
export interface PrologueTask {
  id: string;
  subject: string;
  difficulty: number; // 1..5
  prompt: string;
  choices: [string, string, string, string];
  answer: number; // index into choices — server-side only, never sent to the client
}
const t = (id: string, subject: string, difficulty: number, prompt: string, c0: string, c1: string, c2: string, c3: string, answer: number): PrologueTask =>
  ({ id, subject, difficulty, prompt, choices: [c0, c1, c2, c3], answer });

/** Synthetic placement bank — 3 tasks per difficulty bucket per subject. */
export const PROLOGUE_BANK: PrologueTask[] = [
  // maths
  t("ma11", "maths", 1, "3 + 4 = ?", "6", "7", "8", "9", 1),
  t("ma12", "maths", 1, "У вас 5 яблок, вы съели 2. Сколько осталось?", "2", "3", "4", "5", 1),
  t("ma13", "maths", 1, "Какое число самое большое?", "9", "12", "7", "5", 1),
  t("ma21", "maths", 2, "7 × 6 = ?", "36", "42", "48", "52", 1),
  t("ma22", "maths", 2, "Сколько будет половина от 18?", "6", "8", "9", "12", 2),
  t("ma23", "maths", 2, "45 − 19 = ?", "24", "26", "28", "34", 1),
  t("ma31", "maths", 3, "12 × 8 = ?", "84", "92", "96", "108", 2),
  t("ma32", "maths", 3, "Сократите дробь 3/9.", "1/2", "1/3", "2/3", "3/3", 1),
  t("ma33", "maths", 3, "Если x + 7 = 15, то x = ?", "6", "7", "8", "9", 2),
  t("ma41", "maths", 4, "25% от 240 = ?", "50", "60", "70", "80", 1),
  t("ma42", "maths", 4, "Решите уравнение 3x − 5 = 16.", "5", "6", "7", "8", 2),
  t("ma43", "maths", 4, "Площадь треугольника с основанием 10 и высотой 8?", "40", "44", "80", "18", 0),
  t("ma51", "maths", 5, "Меньший корень уравнения x² − 5x + 6 = 0?", "1", "2", "3", "6", 1),
  t("ma52", "maths", 5, "log₂ 32 = ?", "4", "5", "6", "16", 1),
  t("ma53", "maths", 5, "Наименьшее общее кратное 12 и 18?", "24", "36", "54", "72", 1),
  // science
  t("sc11", "science", 1, "Какая часть растения производит питательные вещества?", "Корень", "Стебель", "Лист", "Цветок", 2),
  t("sc12", "science", 1, "При какой температуре кипит вода?", "50°C", "80°C", "100°C", "120°C", 2),
  t("sc13", "science", 1, "Солнце восходит на…", "севере", "юге", "востоке", "западе", 2),
  t("sc21", "science", 2, "Чтобы сдвинуть более тяжёлый ящик, нужно…", "меньше силы", "больше силы", "столько же силы", "никакой силы", 1),
  t("sc22", "science", 2, "Магнит притягивает…", "пластик", "дерево", "железо", "резину", 2),
  t("sc23", "science", 2, "Какой газ растения поглощают из воздуха?", "Кислород", "Углекислый газ", "Водород", "Азот", 1),
  t("sc31", "science", 3, "Энергия солнечного света, которую улавливают растения, превращается в…", "только тепло", "питательные вещества (химическую энергию)", "звук", "ничто", 1),
  t("sc32", "science", 3, "Какой орган перекачивает кровь?", "Лёгкие", "Мозг", "Сердце", "Печень", 2),
  t("sc33", "science", 3, "При испарении вода превращается в…", "лёд", "пар", "соль", "почву", 1),
  t("sc41", "science", 4, "Единица силы — это…", "джоуль", "ватт", "ньютон", "вольт", 2),
  t("sc42", "science", 4, "Фотосинтез происходит в основном в…", "вакуолях", "хлоропластах", "ядре", "клеточной стенке", 1),
  t("sc43", "science", 4, "Рычаг облегчает работу, изменяя…", "массу", "направление или величину силы", "температуру", "цвет", 1),
  t("sc51", "science", 5, "По закону Ома U = ?", "I + R", "I × R", "I / R", "R / I", 1),
  t("sc52", "science", 5, "pH нейтрального раствора равен…", "0", "5", "7", "14", 2),
  t("sc53", "science", 5, "Что переносит кислород в крови?", "Плазма", "Тромбоциты", "Эритроциты", "Лейкоциты", 2),
  // english — tasks on the English language, so the answer choices stay in English
  t("en11", "english", 1, "Множественное число слова «child»?", "childs", "children", "childrens", "childes", 1),
  t("en12", "english", 1, "Антоним слова «hot»?", "warm", "cold", "cool", "wet", 1),
  t("en13", "english", 1, "Найдите существительное: «The dog runs fast.»", "The", "dog", "runs", "fast", 1),
  t("en21", "english", 2, "Найдите глагол: «The bird sings.»", "bird", "The", "sings", "a", 2),
  t("en22", "english", 2, "Вставьте слово: «___ going home after school.»", "Their", "There", "They're", "Theirs", 2),
  t("en23", "english", 2, "Какое слово — прилагательное?", "quickly", "bright", "run", "and", 1),
  t("en31", "english", 3, "Синоним слова «begin» —…", "end", "start", "stop", "wait", 1),
  t("en32", "english", 3, "Страдательный залог для «She wrote a letter»:", "A letter is wrote by her", "A letter was written by her", "She was written a letter", "A letter writes her", 1),
  t("en33", "english", 3, "Выберите верно: «I ___ my homework yesterday.»", "do", "done", "did", "doing", 2),
  t("en41", "english", 4, "Вставьте слово: «He has lived here ___ 2015.»", "for", "since", "from", "at", 1),
  t("en42", "english", 4, "Какое предложение сложноподчинённое?", "I like tea.", "She ran fast and won.", "When it rained, we stayed inside.", "Open the door.", 2),
  t("en43", "english", 4, "Антоним слова «ancient»:", "old", "modern", "historic", "aged", 1),
  t("en51", "english", 5, "Слово «ubiquitous» означает…", "редкий", "вездесущий", "древний", "скрытый", 1),
  t("en52", "english", 5, "Выберите верно: «Neither of the boys ___ done it.»", "have", "has", "are", "were", 1),
  t("en53", "english", 5, "Слово «cacophony» означает…", "приятная музыка", "резкий шум", "тишина", "хор", 1),
  // general — mixed everyday knowledge, used when a course has no subject tag
  t("ge11", "general", 1, "Что из этого фрукт?", "Картофель", "Яблоко", "Морковь", "Лук", 1),
  t("ge12", "general", 1, "Сколько дней в неделе?", "5", "6", "7", "8", 2),
  t("ge13", "general", 1, "Какой цвет получится, если смешать синий и жёлтый?", "Зелёный", "Фиолетовый", "Оранжевый", "Коричневый", 0),
  t("ge21", "general", 2, "Что дальше в ряду: 2, 4, 6, 8, …", "9", "10", "11", "12", 1),
  t("ge22", "general", 2, "Что тяжелее: 1 кг железа или 1 кг ваты?", "Железо", "Вата", "Одинаково", "Нельзя сказать", 2),
  t("ge23", "general", 2, "Сколько игроков одной футбольной команды на поле?", "9", "10", "11", "12", 2),
  t("ge31", "general", 3, "Какой город — столица Франции?", "Лион", "Париж", "Марсель", "Ницца", 1),
  t("ge32", "general", 3, "Поезд проходит 60 км за час. За 30 минут он пройдёт…", "20 км", "30 км", "40 км", "60 км", 1),
  t("ge33", "general", 3, "Какой символ используется для хештега?", "@", "#", "$", "%", 1),
  t("ge41", "general", 4, "Какую планету называют Красной?", "Венера", "Юпитер", "Марс", "Сатурн", 2),
  t("ge42", "general", 4, "Если 3 ручки стоят 36 баллов, одна ручка стоит…", "10 баллов", "12 баллов", "14 баллов", "18 баллов", 1),
  t("ge43", "general", 4, "Какой источник энергии возобновляемый?", "Уголь", "Бензин", "Солнце", "Дизельное топливо", 2),
  t("ge51", "general", 5, "Исаак Ньютон известен работами в…", "физике и математике", "живописи", "музыке", "спорте", 0),
  t("ge52", "general", 5, "Космический телескоп «Хаббл» наблюдает…", "железные дороги", "космос", "сельское хозяйство", "судоходство", 1),
  t("ge53", "general", 5, "В високосном году…", "364 дня", "365 дней", "366 дней", "367 дней", 2),
  // unreal-engine — Unreal Engine Level 1 onboarding & blockout placement tasks (editor names as in the editor)
  t("ue11", "unreal-engine", 1, "Через какое приложение устанавливают Unreal Engine?", "Epic Games Launcher", "Медиапроигрыватель", "Paint", "Блокнот", 0),
  t("ue12", "unreal-engine", 1, "Какой режим редактора позволяет проверить уровень за персонажа игрока?", "Режим кисти", "Режим Play", "Режим экспорта", "Режим звука", 1),
  t("ue13", "unreal-engine", 1, "Где хранить данные для входа в аккаунт Epic Games?", "В общем групповом чате", "В личном менеджере паролей", "На скриншоте, которым поделились", "На открытом форуме", 1),
  t("ue21", "unreal-engine", 2, "Какой шаблон сразу даёт готового к движению персонажа?", "Пустой шаблон (Blank)", "Шаблон Third Person", "Пустой материал", "Звуковая волна", 1),
  t("ue22", "unreal-engine", 2, "Какая панель перечисляет все акторы на текущем уровне?", "Outliner", "Timeline", "Mixer", "Output Log", 0),
  t("ue23", "unreal-engine", 2, "В какой панели смотрят и меняют свойства выбранного актора?", "Details", "Toolbar", "Message Log", "World Settings", 0),
  t("ue31", "unreal-engine", 3, "Что доказывает, что изменения уровня сохранены правильно?", "Редактор остаётся открытым", "Проект открыт заново, и изменения на месте", "Скрытый Outliner", "Переименованная папка", 1),
  t("ue32", "unreal-engine", 3, "Как называется ранняя планировка уровня из простых форм для проверки масштаба и маршрутов?", "Финальный рендер", "Блокаут", "Граф шейдера", "Карта освещения", 1),
  t("ue33", "unreal-engine", 3, "Что помогает ровно, без щелей, стыковать пол и стены при постройке маршрута?", "Привязка к сетке", "Размытие движения", "Реверберация звука", "Автоэкспозиция", 0),
  t("ue41", "unreal-engine", 4, "Видимый проём не пропускает персонажа в режиме Play. Что проверить?", "Границы столкновений и ширину прохода", "Громкость музыки", "Цвет неба", "Разрешение скриншота", 0),
  t("ue42", "unreal-engine", 4, "Как уровень должен вести игрока к цели без указателей-стрелок?", "Ясной композицией и заметным ориентиром", "Случайно разбросанными ящиками", "Выключенным светом", "Целью, спрятанной за стеной", 0),
  t("ue43", "unreal-engine", 4, "Какие инструменты меняют положение, поворот и размер актора?", "Move, Rotate и Scale", "Копировать, вставить и удалить", "Play, Pause и Stop", "Сохранить, экспортировать и выйти", 0),
  t("ue51", "unreal-engine", 5, "Какой порядок лучше для постройки проходимого маршрута-блокаута?", "Пол и стены → маршрут и препятствия → проверка в режиме Play", "Финальные текстуры → режим Play → удалить пол", "Экспорт видео → установка движка → постройка пола", "Только звуковые эффекты → без режима Play", 0),
  t("ue52", "unreal-engine", 5, "Зачем при дизайне уровня подбирать пресет качества графики под своё железо?", "Чтобы редактор и режим Play работали плавно и надёжно", "Чтобы файлы исчезли", "Чтобы отключить сохранение", "Чтобы заблокировать камеру", 0),
  t("ue53", "unreal-engine", 5, "Какое правило должно выполняться при проверке маршрута от старта до цели?", "Персонаж доходит до цели в режиме Play без полёта камеры редактора и не застревает", "До цели может добраться только камера редактора", "Игрок должен проходить сквозь стены", "Уровень нельзя сохранить", 0),
];

// ---------- session ----------
export const PER_SUBJECT = 4;
export interface SubjectRun {
  subject: string;
  difficulty: number;               // current adaptive position 1..5, starts at 3
  askedTaskIds: string[];
  answers: { taskId: string; difficulty: number; correct: boolean }[]; // no timestamps — behaviour is not tracked
  done?: boolean;                   // bank exhausted → subject closed early
}
export interface PrologueSession {
  id: string;
  userId: string;
  subjects: string[];
  runs: SubjectRun[];
  served: Record<string, PrologueTask>; // task snapshots incl. answers — server-side only
  pending: { runIndex: number; taskId: string } | null;
  result: PlacementResult | null;
  startedAt: number;
  finishedAt: number | null;
}
export interface SubjectLevel { subject: string; level: number }
export interface CoursePlacement {
  courseId: string;
  subject: string;
  level: number;
  title?: string;
  creditedLessonIds: string[];
  startLessonId: string | null;
  startLessonTitle?: string;
}
export interface PlacementResult {
  levels: SubjectLevel[];
  placements: CoursePlacement[];
  teacherNote: string; // recommendation for the teacher — not a grade
  finishedAt: number;
}

export interface PrologueStore {
  profileOf(userId: string): PrologueProfile;
  putProfile(p: PrologueProfile): void;
  sessionById(id: string): PrologueSession | undefined;
  activeOf(userId: string): PrologueSession | undefined;
  finishedOf(userId: string): PrologueSession[]; // oldest → newest
  putSession(s: PrologueSession): void;
}
export function memPrologueStore(): PrologueStore {
  const profiles = new Map<string, PrologueProfile>();
  const sessions = new Map<string, PrologueSession>();
  return {
    profileOf: (u) => profiles.get(u) ?? defaultProfile(u),
    putProfile: (p) => void profiles.set(p.userId, p),
    sessionById: (id) => sessions.get(id),
    activeOf: (u) => [...sessions.values()].find((s) => s.userId === u && s.finishedAt === null),
    finishedOf: (u) => [...sessions.values()].filter((s) => s.userId === u && s.finishedAt !== null)
      .sort((a, b) => (a.finishedAt ?? 0) - (b.finishedAt ?? 0)),
    putSession: (s) => void sessions.set(s.id, s),
  };
}

/** Courses the prologue should place the student on: enrollments ∪ class courses, published only. */
export function coursesForStudent(userId: string, courses: CourseStore, schools: SchoolStore, enrollments: Enrollment[]): Course[] {
  const ids = new Set<string>(enrollments.map((e) => e.courseId));
  const st = schools.schoolStudentByUserId(userId);
  if (st?.classId) for (const cid of schools.classGroupById(st.classId)?.courseIds ?? []) ids.add(cid);
  // IN-1: a course declaring a different board is not on this student's path.
  return [...ids].map((id) => courses.courseById(id)).filter((c): c is Course => !!c && c.status === "published" && courseFitsProgram(c, st?.program));
}
const subjectOf = (c: Course): string => {
  const raw = c.curriculumTags["subject"]?.trim() || "general";
  // Onboarding must not quiz a learner on Unreal Engine. Those items stay in the bank for a future course mode.
  return raw === "unreal-engine" ? "general" : raw;
};
/** Adaptive tasks cover each subject of the student's courses (cap 3 → 10–15 min prologue). */
export function subjectsForStudent(cs: Course[]): string[] {
  const subs = [...new Set(cs.map(subjectOf))];
  const list = subs.length ? subs : ["general"];
  return list.slice(0, 3);
}

export function startPrologue(store: PrologueStore, userId: string, subjects: string[]): PrologueSession {
  const active = store.activeOf(userId);
  if (active) {
    for (const r of active.runs) {
      if (r.answers.length < PER_SUBJECT) r.done = false;
    }
    if (active.pending !== null || active.runs.some((r) => !r.done && r.answers.length < PER_SUBJECT)) {
      return active; // idempotent — a re-entered prologue resumes
    }
    active.finishedAt = Date.now();
    store.putSession(active);
  }
  const s: PrologueSession = {
    id: uuid(), userId, subjects,
    runs: subjects.map((subject) => ({ subject, difficulty: 3, askedTaskIds: [], answers: [] })),
    served: {}, pending: null, result: null, startedAt: Date.now(), finishedAt: null,
  };
  store.putSession(s);
  return s;
}

/** Next task for the first unfinished subject — closest unasked difficulty to the adaptive position. */
export function nextTask(s: PrologueSession, bank: PrologueTask[]): { subject: string; task: PrologueTask } | null {
  if (s.finishedAt !== null || s.pending) {
    if (s.pending) { const t = s.served[s.pending.taskId]; if (t) return { subject: t.subject, task: t }; }
    return null;
  }
  for (let i = 0; i < s.runs.length; i++) {
    const run = s.runs[i]!;
    if (run.done || run.answers.length >= PER_SUBJECT) continue;
    const asked = new Set(run.askedTaskIds);
    const targetSubject = bank.some((x) => x.subject === run.subject) ? run.subject : "general";
    const pool = bank.filter((x) => x.subject === targetSubject && !asked.has(x.id))
      .sort((a, b) => Math.abs(a.difficulty - run.difficulty) - Math.abs(b.difficulty - run.difficulty) || a.id.localeCompare(b.id));
    const t = pool[0];
    if (!t) { run.done = true; continue; }
    run.askedTaskIds.push(t.id);
    s.served[t.id] = t;
    s.pending = { runIndex: i, taskId: t.id };
    return { subject: run.subject, task: t };
  }
  return null;
}

/** Answer the pending task: correct → harder next, wrong → easier (clamped 1..5). */
export function answerTask(s: PrologueSession, taskId: string, choice: number): { correct: boolean } | { error: string } {
  if (s.finishedAt !== null) return { error: "FINISHED" };
  if (!s.pending || s.pending.taskId !== taskId) return { error: "WRONG_TASK" };
  const task = s.served[taskId];
  const run = s.runs[s.pending.runIndex];
  if (!task || !run) return { error: "WRONG_TASK" };
  if (!Number.isInteger(choice) || choice < 0 || choice > 3) return { error: "BAD_CHOICE" };
  const correct = task.answer === choice;
  run.answers.push({ taskId, difficulty: task.difficulty, correct });
  run.difficulty = Math.max(1, Math.min(5, run.difficulty + (correct ? 1 : -1)));
  if (run.answers.length >= PER_SUBJECT) run.done = true;
  s.pending = null;
  return { correct };
}

/** Level = weighted mean difficulty of correct answers (0..5). Not a grade — a placement estimate. */
export const levelOf = (run: SubjectRun): number => {
  const tot = run.answers.reduce((sum, a) => sum + a.difficulty, 0);
  if (!tot) return 0;
  return Math.max(0, Math.min(5, Math.round((run.answers.reduce((sum, a) => sum + (a.correct ? a.difficulty : 0), 0) / tot) * 5)));
};
/** Share of a course's earlier lessons credited per level — capped at 70% so the path always continues. */
export const CREDIT_FRACTION = [0, 0.1, 0.25, 0.4, 0.55, 0.7] as const;

export function finishPrologue(s: PrologueSession, courses: Course[], gates?: { gatesOf(courseId: string): { afterSectionId: string }[] }, program?: string | null): PlacementResult {
  const levels = s.runs.map((r) => ({ subject: r.subject, level: levelOf(r) }));
  const lvl = (sub: string) => levels.find((l) => l.subject === sub)?.level ?? levels.find((l) => l.subject === "general")?.level ?? 0;
  const placements = courses.map((c) => {
    const subject = subjectOf(c);
    const level = lvl(subject);
    // IN-1: credit only the lessons on the student's program path —
    // board-tagged lessons for another program are not theirs.
    const ordered = programPath([...c.lessons].sort((a, b) => a.ordinal - b.ordinal), program);
    // 🔴 Credit only when the run was for THIS course's subject: a course
    // without a subject tag (`general`) or a subject never placed gets a
    // recommendation only — no lesson credits (claude #104).
    const matched = subject !== "general" && s.runs.some((r) => r.subject === subject);
    // 🔴 Credits stop at the first gate: lessons in sections capped by a
    // checkpoint gate must be passed by the student themselves.
    const cappedOrdinals = new Set<number>();
    for (const g of gates?.gatesOf(c.id) ?? []) {
      const sec = c.sections.find((x) => x.id === g.afterSectionId);
      if (sec) for (const x of c.sections) if (x.ordinal > sec.ordinal) cappedOrdinals.add(x.ordinal);
    }
    const eligible = ordered.filter((l) => {
      if (!l.sectionId) return true;
      const sec = c.sections.find((x) => x.id === l.sectionId);
      return !sec || !cappedOrdinals.has(sec.ordinal);
    });
    const k = matched ? Math.min(ordered.length, Math.floor(ordered.length * (CREDIT_FRACTION[level] ?? 0))) : 0;
    const credited = eligible.slice(0, k).map((l) => l.id);
    const creditedSet = new Set(credited);
    const start = ordered.find((l) => !creditedSet.has(l.id)) ?? null;
    return {
      courseId: c.id, subject, level, ...(c.title !== undefined ? { title: c.title } : {}),
      creditedLessonIds: credited, startLessonId: start?.id ?? null, ...(start?.title !== undefined ? { startLessonTitle: start.title } : {}),
    };
  });
  const SUBJECT_RU: Record<string, string> = { maths: "математика", science: "естествознание", english: "английский", general: "общие знания", "unreal-engine": "Unreal Engine" };
  const subj = (x: string) => SUBJECT_RU[x] ?? x;
  const noteParts = placements.map((p) => {
    const where = p.startLessonTitle ? `начать с «${p.startLessonTitle}»${p.creditedLessonIds.length ? ` (зачтено ранних уроков: ${p.creditedLessonIds.length})` : ""}`
      : p.creditedLessonIds.length ? "курс зачтён полностью" : "на пути программы пока нет уроков";
    return `${p.title ?? p.courseId}: ${subj(p.subject)} ${p.level}/5 → ${where}`;
  });
  const teacherNote = noteParts.length
    ? `Входной уровень: ${noteParts.join("; ")}.`
    : `Входной уровень: ${levels.map((l) => `${subj(l.subject)} ${l.level}/5`).join(", ")} — опубликованный курс ещё не назначен.`;
  const result = { levels, placements, teacherNote, finishedAt: Date.now() };
  s.result = result;
  s.finishedAt = result.finishedAt;
  return result;
}

/**
 * Write placement credits to progress: early lessons become `skipped`
 * (credited by the prologue — real watched/passed rows are never touched).
 * On retake, lessons credited before but not now are reset to `started`
 * (only if they are still `skipped` — a manual skip elsewhere is preserved).
 */
export function applyPlacement(
  progress: ProgressStore,
  userId: string,
  result: PlacementResult,
  prev: PlacementResult | null,
): void {
  const creditedNow = new Set(result.placements.flatMap((p) => p.creditedLessonIds));
  for (const p of result.placements) {
    for (const lid of p.creditedLessonIds) {
      if (!progress.get(userId, lid))
        recordProgress(progress, { userId, courseId: p.courseId, lessonId: lid, state: "skipped", courseLessonCount: 0 });
    }
  }
  for (const lid of (prev?.placements ?? []).flatMap((p) => p.creditedLessonIds)) {
    if (!creditedNow.has(lid)) {
      const cur = progress.get(userId, lid);
      if (cur?.state === "skipped")
        recordProgress(progress, { userId, courseId: cur.courseId, lessonId: lid, state: "started", courseLessonCount: 0 });
    }
  }
}

/** Whitelist profile update — every field stays a deliberate choice, validated. */
export function updateProfile(
  p: PrologueProfile,
  patch: { topics?: unknown; playStyle?: unknown; conveniences?: unknown },
): PrologueProfile | { error: string } {
  const out: PrologueProfile = { ...p, conveniences: { ...p.conveniences }, updatedAt: Date.now() };
  if (patch.topics !== undefined) {
    if (!Array.isArray(patch.topics)) return { error: "BAD_TOPICS" };
    const topics = patch.topics.map(String);
    if (topics.some((x) => !(TOPIC_CHOICES as readonly string[]).includes(x))) return { error: "BAD_TOPICS" };
    out.topics = [...new Set(topics)] as Topic[];
  }
  if (patch.playStyle !== undefined) {
    if (patch.playStyle === null) out.playStyle = null;
    else if (PLAY_STYLES.includes(patch.playStyle as PlayStyle)) out.playStyle = patch.playStyle as PlayStyle;
    else return { error: "BAD_PLAY_STYLE" };
  }
  if (patch.conveniences !== undefined) {
    const c = patch.conveniences as Partial<Conveniences>;
    if (typeof c !== "object" || c === null) return { error: "BAD_CONVENIENCES" };
    for (const k of ["readAloud", "largeText", "noTimers"] as const)
      if (c[k] !== undefined) {
        if (typeof c[k] !== "boolean") return { error: "BAD_CONVENIENCES" };
        out.conveniences[k] = c[k] as boolean;
      }
    if (c.language !== undefined) {
      if (c.language !== "ru") return { error: "BAD_LANGUAGE" };
      out.conveniences.language = "ru";
    }
  }
  return out;
}

// ---------- projections (privacy boundaries) ----------
/** Task as served to the student — answer index never leaves the server. */
export const publicTask = (t: PrologueTask) => ({ id: t.id, subject: t.subject, prompt: t.prompt, choices: t.choices });

/**
 * Teacher view — ONLY knowledge levels per subject + chosen conveniences + the
 * recommendation. Topics, play style and answers never leave the student.
 */
export const teacherView = (s: PrologueSession, profile: PrologueProfile) => ({
  levels: s.result?.levels ?? [],
  conveniences: profile.conveniences,
  finishedAt: s.finishedAt,
  teacherNote: s.result?.teacherNote ?? null,
});

/** Anonymised aggregate for upward reporting — no user ids anywhere.
 *  🟡 k-anonymity: below 5 finishers the aggregates would expose a specific
 *  child's conveniences to any school staffer — suppress (claude #104). */
export const PROLOGUE_STATS_MIN_K = 5;
export function prologueStats(rows: { session: PrologueSession; profile: PrologueProfile }[]) {
  const finished = rows.filter((r) => r.session.finishedAt !== null);
  if (finished.length < PROLOGUE_STATS_MIN_K) return { finishedCount: finished.length, suppressed: true as const };
  const perSubject: Record<string, { sum: number; n: number }> = {};
  for (const r of finished) for (const l of r.session.result?.levels ?? []) {
    const e = (perSubject[l.subject] ??= { sum: 0, n: 0 });
    e.sum += l.level; e.n++;
  }
  const conv = { readAloud: 0, largeText: 0, noTimers: 0, ru: 0 };
  for (const r of finished) {
    if (r.profile.conveniences.readAloud) conv.readAloud++;
    if (r.profile.conveniences.largeText) conv.largeText++;
    if (r.profile.conveniences.noTimers) conv.noTimers++;
    if (r.profile.conveniences.language === "ru") conv.ru++;
  }
  return {
    finishedCount: finished.length,
    avgLevels: Object.fromEntries(Object.entries(perSubject).map(([k, v]) => [k, Math.round((v.sum / v.n) * 10) / 10])),
    conveniencesEnabled: conv,
  };
}
