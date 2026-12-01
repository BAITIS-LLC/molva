/**
 * Teacher Game Master Console (Proposals #4 & #6):
 * 1. Random Event Wheel ("Колесо судьбы класса") — class_live_events
 * 2. Synchronous Live Class Arena ("Live-рейд в классе") — class_arena_sessions
 * 3. 1-Click Lesson Gamifier — auto-generates summary, gateTask, criteria, 3 moments (2-min gap), 4 FSRS cards
 * 4. Lesson Bottleneck Heatmap — 30-second telemetry buckets + frictionScore & hotspots
 */
import { randomInt } from "node:crypto";
import { uuid } from "./auth";
import { updateLesson, type Course, type CourseLesson, type CourseStore } from "./courses";
import { defaultCardArtSvg, type BookCard, type CardStore } from "./bookcards";
import { newReviewCard, type GamifyStore } from "./gamify";
import { MIN_MOMENT_GAP_SEC, validateMoments, type LessonMoment } from "./player";
import type { PackageStore } from "./teacher";
import type { UnitStore } from "./bookpipe";

// ---------- 1. Random Event Wheel ("Колесо судьбы класса") ----------

export type LiveEventKind =
  | "sage_blessing"
  | "goblin_blitz"
  | "alchemist_bounty"
  | "crystal_focus";

export interface LiveEventPreset {
  kind: LiveEventKind;
  title: string;
  description: string;
  bonusXp: number;
}

export const LIVE_EVENT_PRESETS: readonly LiveEventPreset[] = [
  {
    kind: "sage_blessing",
    title: "Благословение Мудреца",
    description: "+20 XP каждому за правильный ответ на уроке сегодня!",
    bonusXp: 20,
  },
  {
    kind: "goblin_blitz",
    title: "Набег Гоблинов-Счетоводов",
    description: "Блиц-проверка 60 сек: решите 1 задачу у доски за двойную награду!",
    bonusXp: 40,
  },
  {
    kind: "alchemist_bounty",
    title: "Дар Алхимика",
    description: "Случайный ученик получает Зелье Подсказки на следующий рейд!",
    bonusXp: 25,
  },
  {
    kind: "crystal_focus",
    title: "Кристалл Концентрации",
    description: "Если класс пройдёт 15 минут без отвлечений, босс теряет 20% щита!",
    bonusXp: 30,
  },
] as const;

export interface ClassLiveEvent {
  id: string;
  region: string;
  classId: string;
  eventKind: LiveEventKind;
  title: string;
  description: string;
  bonusXp: number;
  active: boolean;
  createdAt: number;
  expiresAt: number;
}

// ---------- 2. Synchronous Live Class Arena ("Live-рейд в классе") ----------

export interface ArenaBlitzQuestion {
  id: string;
  prompt: string;
  options: string[];
  correctIndex: number;
  lessonId?: string | null;
}

export interface ArenaAnswerHit {
  userId: string;
  userName: string;
  displayName: string;
  roundIndex: number;
  answerIndex: number;
  correct: boolean;
  damage: number;
  xpAwarded: number;
  at: number;
}

export type ArenaStatus = "active" | "victory" | "ended";

export interface ClassArenaSession {
  id: string;
  region: string;
  classId: string;
  courseId: string;
  bossName: string;
  bossMaxHp: number;
  bossHp: number;
  roundIndex: number;
  status: ArenaStatus;
  questions: ArenaBlitzQuestion[];
  answers: Record<string, ArenaAnswerHit>;
  createdAt: number;
}

export const ARENA_DEFAULT_BOSS_HP = 500;
export const ARENA_HIT_DAMAGE = 50;
export const ARENA_HIT_XP = 20;

// ---------- 3. Lesson Bottleneck Telemetry Buckets ----------

export type TelemetryEventKind = "pause" | "rewind" | "moment_fail" | "moment_pass";

export interface LessonTelemetryBucket {
  lessonId: string;
  bucketSec: number;
  pauses: number;
  rewinds: number;
  momentFails: number;
  momentPasses: number;
}

export interface HeatmapBucketView extends LessonTelemetryBucket {
  endSec: number;
  label: string;
  frictionScore: number;
  severity: "low" | "medium" | "high";
}

export interface HeatmapHotspot {
  bucketSec: number;
  endSec: number;
  label: string;
  frictionScore: number;
  rewinds: number;
  momentFails: number;
  pauses: number;
  recommendation: string;
}

// ---------- Store ----------

export interface GameMasterStore {
  putLiveEvent(ev: ClassLiveEvent): void;
  activeLiveEventOfClass(classId: string, now?: number): ClassLiveEvent | null;
  activeEventOf(classId: string, now?: number): ClassLiveEvent | null;
  liveEventsOfClass(classId: string): ClassLiveEvent[];
  allEvents(): ClassLiveEvent[];
  putArenaSession(s: ClassArenaSession): void;
  arenaSessionById(id: string): ClassArenaSession | undefined;
  latestArenaOfClass(classId: string): ClassArenaSession | null;
  arenaOf(classId: string): ClassArenaSession | null;
  activeArenaForClass(classId: string): ClassArenaSession | null;
  arenaSessionsOfClass(classId: string): ClassArenaSession[];
  allArenas(): ClassArenaSession[];
  putTelemetryBucket(b: LessonTelemetryBucket): void;
  recordTelemetry(lessonId: string, kind: TelemetryEventKind, atSec: number, count?: number): LessonTelemetryBucket;
  telemetryOfLesson(lessonId: string): LessonTelemetryBucket[];
}

export function memGameMasterStore(): GameMasterStore {
  const liveEvents = new Map<string, ClassLiveEvent>();
  const arenas = new Map<string, ClassArenaSession>();
  const buckets = new Map<string, LessonTelemetryBucket>(); // `${lessonId}:${bucketSec}`

  return {
    putLiveEvent(ev) {
      liveEvents.set(ev.id, ev);
    },
    activeLiveEventOfClass(classId, now = Date.now()) {
      const list = [...liveEvents.values()]
        .filter((e) => e.classId === classId && e.active && e.expiresAt > now)
        .sort((a, b) => b.createdAt - a.createdAt);
      return list[0] ?? null;
    },
    activeEventOf(classId, now = Date.now()) {
      return this.activeLiveEventOfClass(classId, now);
    },
    liveEventsOfClass(classId) {
      return [...liveEvents.values()]
        .filter((e) => e.classId === classId)
        .sort((a, b) => b.createdAt - a.createdAt);
    },
    allEvents() {
      return [...liveEvents.values()].sort((a, b) => b.createdAt - a.createdAt);
    },
    putArenaSession(s) {
      arenas.set(s.id, s);
    },
    arenaSessionById(id) {
      return arenas.get(id);
    },
    latestArenaOfClass(classId) {
      const list = [...arenas.values()]
        .filter((s) => s.classId === classId)
        .sort((a, b) => b.createdAt - a.createdAt);
      const active = list.find((s) => s.status === "active");
      return active ?? list[0] ?? null;
    },
    arenaOf(classId) {
      return this.latestArenaOfClass(classId);
    },
    activeArenaForClass(classId) {
      return this.latestArenaOfClass(classId);
    },
    arenaSessionsOfClass(classId) {
      return [...arenas.values()]
        .filter((s) => s.classId === classId)
        .sort((a, b) => b.createdAt - a.createdAt);
    },
    allArenas() {
      return [...arenas.values()].sort((a, b) => b.createdAt - a.createdAt);
    },
    putTelemetryBucket(b) {
      buckets.set(`${b.lessonId}:${b.bucketSec}`, { ...b });
    },
    recordTelemetry(lessonId, kind, atSec, count = 1) {
      const safeSec = Math.max(0, Math.floor(Number.isFinite(atSec) ? atSec : 0));
      const bucketSec = Math.floor(safeSec / 30) * 30;
      const n = Math.max(1, Math.floor(Number.isFinite(count) ? count : 1));
      const key = `${lessonId}:${bucketSec}`;
      const cur: LessonTelemetryBucket = buckets.get(key) ?? {
        lessonId,
        bucketSec,
        pauses: 0,
        rewinds: 0,
        momentFails: 0,
        momentPasses: 0,
      };
      const next: LessonTelemetryBucket = {
        ...cur,
        pauses: cur.pauses + (kind === "pause" ? n : 0),
        rewinds: cur.rewinds + (kind === "rewind" ? n : 0),
        momentFails: cur.momentFails + (kind === "moment_fail" ? n : 0),
        momentPasses: cur.momentPasses + (kind === "moment_pass" ? n : 0),
      };
      this.putTelemetryBucket(next);
      return next;
    },
    telemetryOfLesson(lessonId) {
      return [...buckets.values()]
        .filter((b) => b.lessonId === lessonId)
        .sort((a, b) => a.bucketSec - b.bucketSec);
    },
  };
}

// ---------- Random Event Wheel Operations ----------

export function spinClassLiveEvent(
  gm: GameMasterStore,
  input: {
    region: string;
    classId: string;
    eventKind?: string | undefined;
    durationMs?: number | undefined;
    now?: number | undefined;
  },
): ClassLiveEvent {
  const now = input.now ?? Date.now();
  const durationMs = input.durationMs ?? 4 * 3600_000;

  for (const prev of gm.liveEventsOfClass(input.classId)) {
    if (prev.active) {
      gm.putLiveEvent({ ...prev, active: false });
    }
  }

  const chosenPreset =
    LIVE_EVENT_PRESETS.find((p) => p.kind === input.eventKind) ??
    LIVE_EVENT_PRESETS[randomInt(0, LIVE_EVENT_PRESETS.length)]!;

  const ev: ClassLiveEvent = {
    id: uuid(),
    region: input.region || "in",
    classId: input.classId,
    eventKind: chosenPreset.kind,
    title: chosenPreset.title,
    description: chosenPreset.description,
    bonusXp: chosenPreset.bonusXp,
    active: true,
    createdAt: now,
    expiresAt: now + durationMs,
  };
  gm.putLiveEvent(ev);
  return ev;
}

// ---------- Synchronous Live Class Arena Operations ----------

export function buildArenaBlitzQuestions(
  course: Course | undefined,
  packages?: PackageStore,
): ArenaBlitzQuestion[] {
  const out: ArenaBlitzQuestion[] = [];

  if (course && packages && out.length < 5) {
    for (const l of course.lessons) {
      const moments = packages.forLesson(l.id)?.moments ?? [];
      for (const m of moments) {
        if (out.length >= 5) break;
        if (m.prompt && Array.isArray(m.options) && m.options.length >= 2) {
          out.push({
            id: `aq-${out.length + 1}`,
            prompt: m.prompt,
            options: m.options.slice(0, 4),
            correctIndex: Math.min(Math.max(0, m.correct), m.options.length - 1),
            lessonId: l.id,
          });
        }
      }
    }
  }

  const lessons = course?.lessons ?? [];
  const courseTitle = course?.title || "Курс";
  const templates = [
    (t: string) => ({
      prompt: `Блиц-раунд: какая главная цель темы «${t}»?`,
      options: [
        `Понять ключевой принцип «${t}» и применить на практике`,
        "Пропустить проверку без объяснения",
        "Запомнить только номер страницы",
        "Отложить решение до экзамена",
      ],
      correctIndex: 0,
    }),
    (t: string) => ({
      prompt: `Что нужно проверить в первую очередь при решении задачи по теме «${t}»?`,
      options: [
        "Случайный вариант ответа",
        `Условие, единицы измерения и правило темы «${t}»`,
        "Цвет обложки учебника",
        "Только последний символ ответа",
      ],
      correctIndex: 1,
    }),
    (t: string) => ({
      prompt: `Какой шаг поможет избежать типичной ошибки в уроке «${t}»?`,
      options: [
        "Не проверять промежуточный результат",
        "Умножить ответ на случайное число",
        `Сделать обратную проверку результата по правилу «${t}»`,
        "Записать ответ без расчёта",
      ],
      correctIndex: 2,
    }),
    (t: string) => ({
      prompt: `Командный удар: как связать тему «${t}» с предыдущим материалом курса «${courseTitle}»?`,
      options: [
        `Опереться на базовое определение и применить его к «${t}»`,
        "Забыть предыдущие уроки",
        "Использовать правило из другого предмета наугад",
        "Пропустить контрольную точку",
      ],
      correctIndex: 0,
    }),
    (t: string) => ({
      prompt: `Финальный штурм босса: какой признак показывает, что задача по теме «${t}» решена верно?`,
      options: [
        "Ответ выглядит самым коротким",
        `Решение проходит все критерии проверки урока «${t}»`,
        "Ответ выбран первым попавшимся",
        "Задача решена без чтения условия",
      ],
      correctIndex: 1,
    }),
  ];

  while (out.length < 5) {
    const idx = out.length;
    const lesson = lessons[idx % Math.max(1, lessons.length)];
    const topicTitle = lesson?.title || courseTitle;
    const tpl = templates[idx % templates.length]!(topicTitle);
    out.push({
      id: `aq-${idx + 1}`,
      prompt: tpl.prompt,
      options: tpl.options,
      correctIndex: tpl.correctIndex,
      lessonId: lesson?.id ?? null,
    });
  }

  return out.slice(0, 5);
}

export function startClassArena(
  gm: GameMasterStore,
  input: {
    region: string;
    classId: string;
    courseId: string;
    bossName?: string | undefined;
    bossMaxHp?: number | undefined;
    questions?: ArenaBlitzQuestion[] | undefined;
    course?: Course | undefined;
    units?: UnitStore | undefined;
    packages?: PackageStore | undefined;
    now?: number | undefined;
  },
  deps?: {
    courses?: CourseStore | undefined;
    packages?: PackageStore | undefined;
  },
): ClassArenaSession {
  const now = input.now ?? Date.now();
  for (const prev of gm.arenaSessionsOfClass(input.classId)) {
    if (prev.status === "active") {
      gm.putArenaSession({ ...prev, status: "ended" });
    }
  }

  const course = input.course ?? deps?.courses?.courseById(input.courseId);
  const packages = input.packages ?? deps?.packages;
  const questions =
    input.questions && input.questions.length > 0
      ? input.questions.slice(0, 5)
      : buildArenaBlitzQuestions(course, packages);

  const maxHp = Math.max(50, Math.floor(input.bossMaxHp ?? ARENA_DEFAULT_BOSS_HP));
  const defaultBossName = course ? `Страж курса: ${course.title}` : "Хранитель Арены";

  const session: ClassArenaSession = {
    id: uuid(),
    region: input.region || course?.regionCode || "in",
    classId: input.classId,
    courseId: input.courseId,
    bossName: (input.bossName ?? "").trim() || defaultBossName,
    bossMaxHp: maxHp,
    bossHp: maxHp,
    roundIndex: 0,
    status: "active",
    questions,
    answers: {},
    createdAt: now,
  };

  gm.putArenaSession(session);
  return session;
}

export function formatArenaState(
  session: ClassArenaSession | null,
  viewerUserId?: string,
  includeCorrect = false,
) {
  if (!session) return null;
  const currentQ = session.questions[session.roundIndex] ?? session.questions[session.questions.length - 1] ?? null;
  const allHits = Object.values(session.answers).sort((a, b) => b.at - a.at);
  const participants = new Set(allHits.map((h) => h.userId));
  const roundHits = allHits.filter((h) => h.roundIndex === session.roundIndex);
  const myAnswer = viewerUserId ? session.answers[`${session.roundIndex}:${viewerUserId}`] ?? null : null;

  return {
    id: session.id,
    region: session.region,
    classId: session.classId,
    courseId: session.courseId,
    bossName: session.bossName,
    bossMaxHp: session.bossMaxHp,
    bossHp: session.bossHp,
    roundIndex: session.roundIndex,
    totalRounds: session.questions.length,
    status: session.status,
    createdAt: session.createdAt,
    participantCount: participants.size,
    roundAnswerCount: roundHits.length,
    currentQuestion: currentQ
      ? {
          id: currentQ.id,
          roundIndex: session.roundIndex,
          prompt: currentQ.prompt,
          options: currentQ.options,
          lessonId: currentQ.lessonId ?? null,
          ...(includeCorrect ? { correctIndex: currentQ.correctIndex } : {}),
        }
      : null,
    myAnswer,
    myRoundAnswer: myAnswer,
    myAnsweredCurrentRound: Boolean(myAnswer),
    // Students see who hit the boss, never which option a classmate picked; on the
    // round still open they do not even see whether it was right (that would give
    // the answer away to whoever has not answered yet).
    damageLog: allHits.slice(0, 20).map((h) => {
      if (includeCorrect || h.userId === viewerUserId) return h;
      const { answerIndex: _a, correct: _c, ...rest } = h as typeof h & { answerIndex?: number; correct?: boolean };
      return h.roundIndex === session.roundIndex && session.status === "active" ? rest : { ...rest, correct: h.correct };
    }),
  };
}

export function answerClassArena(
  gm: GameMasterStore,
  input: {
    classId: string;
    userId: string;
    userName?: string | undefined;
    displayName?: string | undefined;
    roundIndex?: number | undefined;
    answerIndex: number;
    now?: number | undefined;
  },
):
  | { error: "NO_ARENA" | "ARENA_NOT_ACTIVE" | "BAD_ROUND" | "BAD_ANSWER" | "ALREADY_ANSWERED" }
  | {
      correct: boolean;
      rightIndex: number;
      damage: number;
      xpAwarded: number;
      bossHp: number;
      status: ArenaStatus;
      hit: ArenaAnswerHit;
      session: ClassArenaSession;
    } {
  const session = gm.latestArenaOfClass(input.classId);
  if (!session) return { error: "NO_ARENA" };
  if (session.status !== "active") return { error: "ARENA_NOT_ACTIVE" };

  const roundIdx = input.roundIndex !== undefined ? Number(input.roundIndex) : session.roundIndex;
  const question = session.questions[roundIdx];
  if (!question || roundIdx !== session.roundIndex) {
    return { error: "BAD_ROUND" };
  }
  const ansIdx = Number(input.answerIndex);
  if (!Number.isInteger(ansIdx) || ansIdx < 0 || ansIdx >= question.options.length) {
    return { error: "BAD_ANSWER" };
  }

  const key = `${roundIdx}:${input.userId}`;
  if (session.answers[key]) {
    return { error: "ALREADY_ANSWERED" };
  }

  const correct = ansIdx === question.correctIndex;
  const damage = correct ? ARENA_HIT_DAMAGE : 0;
  const xpAwarded = correct ? ARENA_HIT_XP : 0;
  const nextHp = Math.max(0, session.bossHp - damage);
  const nextStatus: ArenaStatus = nextHp <= 0 ? "victory" : session.status;
  const name = (input.userName ?? input.displayName ?? "Hero").trim() || "Hero";

  const hit: ArenaAnswerHit = {
    userId: input.userId,
    userName: name,
    displayName: name,
    roundIndex: roundIdx,
    answerIndex: ansIdx,
    correct,
    damage,
    xpAwarded,
    at: input.now ?? Date.now(),
  };

  const updated: ClassArenaSession = {
    ...session,
    bossHp: nextHp,
    status: nextStatus,
    answers: {
      ...session.answers,
      [key]: hit,
    },
  };
  gm.putArenaSession(updated);

  return {
    correct,
    rightIndex: question.correctIndex,
    damage,
    xpAwarded,
    bossHp: updated.bossHp,
    status: updated.status,
    hit,
    session: updated,
  };
}

export function advanceClassArena(
  gm: GameMasterStore,
  classIdOrSession: string | ClassArenaSession,
  action: "next" | "end" = "next",
): ClassArenaSession | { error: "NO_ARENA" } {
  const session =
    typeof classIdOrSession === "string"
      ? gm.latestArenaOfClass(classIdOrSession)
      : classIdOrSession;
  if (!session) return { error: "NO_ARENA" };

  if (action === "end" || session.roundIndex + 1 >= session.questions.length) {
    const ended: ClassArenaSession = {
      ...session,
      status: session.bossHp <= 0 ? "victory" : "ended",
    };
    gm.putArenaSession(ended);
    return ended;
  }
  const advanced: ClassArenaSession = {
    ...session,
    roundIndex: session.roundIndex + 1,
  };
  gm.putArenaSession(advanced);
  return advanced;
}

// ---------- 3. 1-Click Lesson Gamifier ----------

export interface GamifyLessonResult {
  courseId: string;
  lessonId: string;
  summary: string;
  gateTask: string;
  criteria: string[];
  momentsGenerated: number;
  cardsGenerated: number;
  moments: LessonMoment[];
  cards: { id: string; kind: string; front: string; back: string }[];
}

export function gamifyLessonOneClick(input: {
  courses: CourseStore;
  packages: PackageStore;
  units?: UnitStore | undefined;
  cardStore?: CardStore | undefined;
  gamify?: GamifyStore | undefined;
  courseId: string;
  lessonId: string;
  actorUserId?: string | undefined;
  overwrite?: boolean | undefined;
}): GamifyLessonResult {
  const course = input.courses.courseById(input.courseId);
  if (!course) throw new Error("NO_COURSE");
  const lesson: CourseLesson | undefined = course.lessons.find((l) => l.id === input.lessonId);
  if (!lesson) throw new Error("NO_LESSON");

  const overwrite = input.overwrite ?? true;
  const topic = lesson.title.trim() || "Ключевая тема урока";
  const courseTitle = course.title.trim() || "Курс";

  const synthesizedSummary =
    (!overwrite && lesson.summary?.trim()) ||
    `В уроке «${topic}» курса «${courseTitle}» разбираем главное правило темы, пошаговый алгоритм решения задач и способы быстрой самопроверки без заучивания.`;

  const synthesizedGateTask =
    (!overwrite && lesson.gateTask?.trim()) ||
    `Мини-практикум по теме «${topic}»: решите 2 практических примера, объясните выбор правила своими словами и выполните обратную проверку ответа.`;

  const synthesizedCriteria =
    (!overwrite && lesson.criteria && lesson.criteria.length > 0 ? lesson.criteria : null) || [
      `Верно сформулировано основное правило темы «${topic}»`,
      "Показан пошаговый ход рассуждений на практическом примере",
      "Выполнена самопроверка и объяснена типичная ловушка",
    ];

  if (lesson.durationSec < 300) {
    lesson.durationSec = 360;
  }
  const dur = lesson.durationSec;
  const t1 = Math.max(15, Math.min(60, Math.floor(dur * 0.15)));
  const t2 = Math.max(t1 + MIN_MOMENT_GAP_SEC, Math.min(dur - MIN_MOMENT_GAP_SEC, Math.floor(dur * 0.5)));
  const t3 = Math.max(t2 + MIN_MOMENT_GAP_SEC, Math.min(dur - 5, Math.floor(dur * 0.82)));

  const rawMoments: LessonMoment[] = [
    {
      id: `${lesson.id}-gm-m1`,
      atSec: t1,
      kind: "question",
      prompt: `Проверка понимания («${topic}»): с чего начинается разбор задачи?`,
      options: [
        `Определить исходные данные и главное правило темы «${topic}»`,
        "Угадать ответ без чтения условия",
        "Пропустить промежуточные шаги",
      ],
      correct: 0,
    },
    {
      id: `${lesson.id}-gm-m2`,
      atSec: t2,
      kind: "keyword",
      prompt: `Ключевой шаг («${topic}»): какое действие помогает избежать ошибки?`,
      options: [
        "Записать только ответ",
        `Проверить каждый шаг по алгоритму «${topic}»`,
        "Использовать случайную формулу",
      ],
      correct: 1,
    },
    {
      id: `${lesson.id}-gm-m3`,
      atSec: t3,
      kind: "clicker",
      prompt: `Финальный вопрос («${topic}»): как убедиться, что решение готово к сдаче?`,
      options: [
        "Сразу закрыть задание",
        "Сравнить длину текста",
        `Сверить результат со всеми критериями урока «${topic}»`,
      ],
      correct: 2,
    },
  ];

  updateLesson(input.courses, course, lesson.id, {
    summary: synthesizedSummary,
    gateTask: synthesizedGateTask,
    criteria: synthesizedCriteria,
  });

  const validated = validateMoments(rawMoments, lesson.durationSec);
  const savedMoments = validated.moments.length === 3 ? validated.moments : rawMoments;

  const existingPkg = input.packages.forLesson(lesson.id);
  input.packages.put({
    id: existingPkg?.id ?? uuid(),
    courseId: course.id,
    lessonId: lesson.id,
    uploadedBy: input.actorUserId ?? course.ownerUserId,
    uploadedAt: Date.now(),
    packageUri: existingPkg?.packageUri ?? (lesson.packageUri || `pkg://${course.id}/${lesson.id}`),
    manifest: { ...(existingPkg?.manifest ?? {}), gamified: true },
    keyId: existingPkg?.keyId ?? "gamifier-1click",
    signature: existingPkg?.signature ?? "gamifier-1click",
    ...(existingPkg?.chapters ? { chapters: existingPkg.chapters } : {}),
    ...(existingPkg?.quiz ? { quiz: existingPkg.quiz } : {}),
    moments: savedMoments,
  });

  const cardDefs: { kind: "recall" | "example" | "antimistake"; front: string; back: string }[] = [
    {
      kind: "recall",
      front: `В чём состоит главная идея урока «${topic}»?`,
      back: synthesizedSummary,
    },
    {
      kind: "example",
      front: `Какое практическое задание открывает ворота урока «${topic}»?`,
      back: synthesizedGateTask,
    },
    {
      kind: "antimistake",
      front: `Как не попасть в ловушку при решении задач по теме «${topic}»?`,
      back: synthesizedCriteria[2] ?? synthesizedCriteria[0]!,
    },
    {
      kind: "recall",
      front: `Назовите главный критерий успешного выполнения урока «${topic}».`,
      back: synthesizedCriteria[0]!,
    },
  ];

  const createdCards: { id: string; kind: string; front: string; back: string }[] = [];
  for (let i = 0; i < cardDefs.length; i++) {
    const def = cardDefs[i]!;
    const cardId = `${lesson.id}-fsrs-${i + 1}`;
    if (input.cardStore) {
      const bc: BookCard = {
        id: cardId,
        bookId: course.id,
        unitId: lesson.id,
        kind: def.kind,
        front: def.front,
        back: def.back,
        artSvg: defaultCardArtSvg({ id: lesson.id, title: topic, level: 2 }, def.kind),
      };
      input.cardStore.putCard(bc);
    }
    if (input.gamify) {
      const rc = newReviewCard(input.actorUserId ?? course.ownerUserId, course.id, `${lesson.id}#card-${i + 1}`);
      input.gamify.cards.push(rc);
    }
    createdCards.push({ id: cardId, kind: def.kind, front: def.front, back: def.back });
  }

  return {
    courseId: course.id,
    lessonId: lesson.id,
    summary: synthesizedSummary,
    gateTask: synthesizedGateTask,
    criteria: synthesizedCriteria,
    momentsGenerated: savedMoments.length,
    cardsGenerated: createdCards.length,
    moments: savedMoments,
    cards: createdCards,
  };
}

// ---------- 4. Lesson Bottleneck Heatmap Calculation ----------

function fmtSecRange(startSec: number, endSec: number): string {
  const fmt = (s: number) => {
    const m = Math.floor(s / 60);
    const sec = s % 60;
    return `${m < 10 ? "0" : ""}${m}:${sec < 10 ? "0" : ""}${sec}`;
  };
  return `${fmt(startSec)}–${fmt(endSec)}`;
}

export function computeLessonHeatmap(
  gmOrLessonId: GameMasterStore | string,
  lessonIdOrDuration: string | number,
  durationSecOrBuckets: number | LessonTelemetryBucket[],
  _moments?: LessonMoment[],
): {
  lessonId: string;
  durationSec: number;
  buckets: HeatmapBucketView[];
  hotspots: HeatmapHotspot[];
  maxFriction: number;
  totalEvents: number;
} {
  let lessonId: string;
  let durationSec: number;
  let rawBuckets: LessonTelemetryBucket[];

  if (typeof gmOrLessonId === "string") {
    lessonId = gmOrLessonId;
    durationSec = Number(lessonIdOrDuration) || 300;
    rawBuckets = Array.isArray(durationSecOrBuckets) ? durationSecOrBuckets : [];
  } else {
    lessonId = String(lessonIdOrDuration);
    durationSec = typeof durationSecOrBuckets === "number" ? durationSecOrBuckets : 300;
    rawBuckets = gmOrLessonId.telemetryOfLesson(lessonId);
  }

  const safeDuration = Math.max(60, Math.floor(durationSec || 300));
  const totalSlots = Math.max(1, Math.ceil(safeDuration / 30));
  const bySec = new Map<number, LessonTelemetryBucket>();
  for (const b of rawBuckets) {
    bySec.set(b.bucketSec, b);
  }

  const buckets: HeatmapBucketView[] = [];
  for (let i = 0; i < totalSlots; i++) {
    const bucketSec = i * 30;
    const endSec = Math.min(safeDuration, bucketSec + 30);
    const raw = bySec.get(bucketSec);
    const pauses = raw?.pauses ?? 0;
    const rewinds = raw?.rewinds ?? 0;
    const momentFails = raw?.momentFails ?? 0;
    const momentPasses = raw?.momentPasses ?? 0;
    const frictionScore = rewinds * 2 + momentFails * 3 + pauses;
    const severity: "low" | "medium" | "high" =
      frictionScore >= 12 ? "high" : frictionScore >= 5 ? "medium" : "low";
    buckets.push({
      lessonId,
      bucketSec,
      endSec,
      label: fmtSecRange(bucketSec, endSec),
      pauses,
      rewinds,
      momentFails,
      momentPasses,
      frictionScore,
      severity,
    });
  }

  for (const raw of rawBuckets) {
    if (raw.bucketSec >= totalSlots * 30) {
      const endSec = raw.bucketSec + 30;
      const frictionScore = raw.rewinds * 2 + raw.momentFails * 3 + raw.pauses;
      const severity: "low" | "medium" | "high" =
        frictionScore >= 12 ? "high" : frictionScore >= 5 ? "medium" : "low";
      buckets.push({
        ...raw,
        endSec,
        label: fmtSecRange(raw.bucketSec, endSec),
        frictionScore,
        severity,
      });
    }
  }

  const maxFriction = buckets.reduce((m, b) => Math.max(m, b.frictionScore), 0);
  const totalEvents = buckets.reduce(
    (s, b) => s + b.pauses + b.rewinds + b.momentFails + b.momentPasses,
    0,
  );

  const hotspots: HeatmapHotspot[] = buckets
    .filter((b) => b.frictionScore >= 5)
    .sort((a, b) => b.frictionScore - a.frictionScore)
    .slice(0, 3)
    .map((b) => {
      const label = b.label;
      const recommendation =
        b.momentFails >= 2
          ? `На отрезке ${label} много ошибок в мини-проверке (${b.momentFails}) — разберите этот вопрос с классом или добавьте подсказку.`
          : b.rewinds >= 2
          ? `На отрезке ${label} ученики часто перематывают назад (${b.rewinds}×) — темп объяснения слишком быстрый, стоит добавить наглядный пример.`
          : `На отрезке ${label} заметна заминка (очки трения: ${b.frictionScore}) — проверьте понятность формулировки.`;
      return {
        bucketSec: b.bucketSec,
        endSec: b.endSec,
        label,
        frictionScore: b.frictionScore,
        rewinds: b.rewinds,
        momentFails: b.momentFails,
        pauses: b.pauses,
        recommendation,
      };
    });

  return {
    lessonId,
    durationSec: safeDuration,
    buckets,
    hotspots,
    maxFriction,
    totalEvents,
  };
}
