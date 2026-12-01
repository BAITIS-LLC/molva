/**
 * Synthetic demo world: one school, one class, four students, and exactly one
 * Unreal Engine course with authored lessons, checkpoints, moments, and cards.
 */
import { PROLOGUE_BANK } from "./prologue";
import { seedLeagueDemo } from "./demo-league";
import { validateMoments } from "./player";
import type { PackageStore } from "./teacher";
import { spinClassLiveEvent, startClassArena, type GameMasterStore } from "./gamemaster";
import type { SchoolStore } from "./schools";
import type { CourseStore } from "./courses";
import type { UnitStore } from "./bookpipe";
import type { GateStore } from "./gates";
import type { BattleCardStore } from "./battle-cards";
import {
  DEMO_COURSE_TITLE,
  DEMO_MOMENTS,
  ensureUnrealDemoCourse,
  seedUnrealDemoBattleCards,
} from "./unreal-demo-content";

export { DEMO_COURSE_TITLE, DEMO_MOMENTS, LEGACY_DEMO_COURSE_TITLES } from "./unreal-demo-content";

/** Idempotent lesson-package seed: existing moments are never overwritten. */
export function seedDemoMoments(packages: PackageStore, course: { id: string; lessons: { id: string; durationSec: number }[] }, teacherId: string): number {
  let n = 0;
  for (const [i, raw] of Object.entries(DEMO_MOMENTS)) {
    const lesson = course.lessons[Number(i)];
    if (!lesson || packages.forLesson(lesson.id)) continue;
    const checked = validateMoments(raw, lesson.durationSec);
    if (checked.errors.length) throw new Error("demo moments: " + checked.errors.join(","));
    packages.put({
      id: crypto.randomUUID(), courseId: course.id, lessonId: lesson.id, uploadedBy: teacherId, uploadedAt: Date.now(),
      packageUri: "demo://lesson", manifest: { demo: true }, keyId: "demo-seed", signature: "", moments: checked.moments,
    });
    n++;
  }
  return n;
}

export function seedDemoGameMaster(gameMaster: GameMasterStore, schools: SchoolStore, courses: CourseStore, units: UnitStore, teacherId: string, schoolId: string): void {
  const cls = schools.classGroupsOfSchool(schoolId).find((group) => group.teacherIds.includes(teacherId)) ?? schools.classGroupsOfSchool(schoolId)[0];
  const course = courses.coursesOf(teacherId).find((candidate) => candidate.title === DEMO_COURSE_TITLE) ?? courses.coursesOf(teacherId)[0];
  if (!cls || !course) return;
  if (!gameMaster.activeEventOf(cls.id)) spinClassLiveEvent(gameMaster, { region: "in", classId: cls.id, eventKind: "sage_blessing" });
  if (!gameMaster.arenaOf(cls.id)) startClassArena(gameMaster, { region: "in", classId: cls.id, courseId: course.id, course, units });
  const firstLesson = course.lessons[0];
  if (firstLesson && gameMaster.telemetryOfLesson(firstLesson.id).length === 0) {
    gameMaster.recordTelemetry(firstLesson.id, "pause", 45, 2);
    gameMaster.recordTelemetry(firstLesson.id, "moment_pass", 90, 3);
    gameMaster.recordTelemetry(firstLesson.id, "rewind", 120, 2);
    gameMaster.recordTelemetry(firstLesson.id, "moment_fail", 180, 1);
    gameMaster.recordTelemetry(firstLesson.id, "rewind", 240, 1);
  }
}

const DEFAULT_PASSWORD = "demo-pass-123";
/** Russian-only synthetic accounts for the МОЛВА demo. */
const PROFILE = { region: "ru", domain: "demo.ru", admin: "Администратор (демо)", teacher: "Мария Сергеевна (демо)", school: "Школа «Рассвет» (демо)", className: "9А", names: ["Аня", "Тимур", "Зоя", "Кирилл"], ageBand: 15, league: true } as const;
type Call = (method: string, path: string, body?: object, token?: string) => Promise<any>;

export async function seedDemo(port: number, store: any, courses: any, createCourse: any, publishCourse: any,
  opts: { base?: string; password?: string; packages?: PackageStore; gameMaster?: GameMasterStore; gates?: GateStore; battleCards?: BattleCardStore } = {},
): Promise<void> {
  void createCourse; void publishCourse; // retained for compatibility with existing callers
  const base = opts.base ?? `http://localhost:${port}`;
  const password = opts.password ?? DEFAULT_PASSWORD;
  const P = PROFILE;
  const call: Call = async (method, path, body, token) => {
    const init: RequestInit = { method, headers: { "content-type": "application/json", ...(token ? { authorization: `Bearer ${token}` } : {}) } };
    if (body) init.body = JSON.stringify(body);
    const response = await fetch(base + path, init);
    const payload: any = await response.json().catch(() => ({}));
    if (response.status >= 400) throw new Error(`demo seed: ${method} ${path} → ${response.status} ${JSON.stringify(payload).slice(0, 180)}`);
    return payload;
  };
  const register = async (email: string, name: string, birthYear = 1986) => {
    const created = await call("POST", "/auth/register", { region: P.region, email, displayName: name, password, birthYear });
    const login = await call("POST", "/auth/login", { region: P.region, email, password });
    return { token: login.token as string, userId: created.user.id as string, email };
  };

  const admin = await register(`admin@${P.domain}`, P.admin);
  store.putRole({ userId: admin.userId, kind: "platform_admin", scope: {} });
  const school = (await call("POST", "/schools", { name: P.school, region: P.region, contractFlags: { demo: true } }, admin.token)).school;
  store.putRole({ userId: admin.userId, kind: "school_admin", scope: { schoolId: school.id } });
  const teacher = await register(`teacher@${P.domain}`, P.teacher);
  store.putRole({ userId: teacher.userId, kind: "teacher", scope: { schoolId: school.id } });

  const course = ensureUnrealDemoCourse(courses, teacher.userId, opts.gates, P.region);
  if (opts.battleCards) seedUnrealDemoBattleCards(opts.battleCards, teacher.userId, course.id);
  const cls = (await call("POST", `/schools/${school.id}/classes`, {
    name: P.className, teacherIds: [teacher.userId], courseIds: [course.id],
  }, admin.token)).class;

  const names: readonly string[] = P.names;
  const roster = (await call("POST", `/schools/${school.id}/roster`, {
    students: names.map((alias) => ({ alias, ageBand: P.ageBand, classId: cls.id })),
  }, admin.token)).students;
  const students: { name: string; userId: string; token: string; email: string }[] = [];
  for (const [index, student] of roster.entries()) {
    for (const kind of ["base", "ai_usage"]) {
      await call("POST", `/schools/${school.id}/consents`, { studentId: student.userId, kind, formReceived: true }, admin.token);
    }
    await call("POST", "/auth/activate", { code: student.code, password });
    const email = `st-${student.userId}@school.local`;
    const login = await call("POST", "/auth/login", { region: P.region, email, password });
    students.push({ name: names[index]!, userId: student.userId, token: login.token, email });
  }
  const [asha, ravi, zoya] = students as [typeof students[0], typeof students[0], typeof students[0], typeof students[0]];
  for (const student of students) await call("POST", `/courses/${course.id}/enroll`, {}, student.token).catch(() => {});

  const classPath = `/schools/${school.id}/classes/${cls.id}`;
  await call("POST", `${classPath}/teams`, { name: "Класс 7А (демо)", memberUserIds: students.map((student) => student.userId) }, teacher.token);
  const raid = (await call("POST", `${classPath}/raids`, {
    title: "Потерянная посылка на Луну (демо)", courseId: course.id, creatureId: "dustmoth", usePool: false,
    questions: [
      { prompt: "В какой панели показаны объекты текущего уровня?", options: ["Список объектов", "Секвенсор", "Браузер ресурсов"], correct: 0, hard: true, lessonId: course.lessons[7]!.id },
      { prompt: "Как проверить, проходит ли персонаж через проём?", options: ["Изменить цвет проёма", "Пройти через него в режиме запуска", "Переименовать проект"], correct: 1, hard: true, lessonId: course.lessons[9]!.id },
      { prompt: "Как убедиться, что изменения уровня сохранены?", options: ["Скрыть список объектов", "Добавить ещё ресурсы", "Открыть уровень снова и проверить, что изменения остались"], correct: 2, hard: true, lessonId: course.lessons[7]!.id },
    ],
  }, teacher.token)).raid;
  for (const [index, student] of students.entries()) {
    await call("POST", `/me/raids/${raid.id}/role`, { role: ["guardian", "healer", "scout", "sage"][index] }, student.token);
  }
  await call("POST", `${classPath}/team-quests`, { title: "Охота на карточки: повторить вместе 20 карточек", metric: "review_cards", goal: 20 }, teacher.token);
  await call("POST", `${classPath}/dungeons`, {
    title: "Черновая станция",
    rooms: [
      { title: "Ворота программы запуска", prompt: "Через какую программу устанавливают Unreal Engine?", answer: "Epic Games Launcher" },
      { title: "Зал редактора", prompt: "В какой панели показаны объекты текущего уровня?", answer: "Список объектов" },
      { title: "Лестница столкновений", prompt: "В каком режиме редактора проверяют маршрут персонажем?", answer: "Режим запуска" },
    ],
    boss: { creatureId: "dustmoth", prompt: "Как называется макет из простых форм для проверки масштаба и маршрутов?", answer: "Черновая геометрия" },
  }, teacher.token);
  await call("POST", `${classPath}/qr-cards`, {
    title: "Проверка редактора", prompt: "В какой панели изменяют свойства выбранного объекта?", answer: "Параметры", lessonId: course.lessons[7]!.id,
  }, teacher.token);

  // A small amount of progress makes the student dashboard immediately useful.
  for (const lesson of course.lessons.slice(0, 3)) {
    await call("POST", "/progress", { courseId: course.id, lessonId: lesson.id, state: "passed", quizScore: 0.9 }, asha.token);
  }
  await call("POST", "/progress", { courseId: course.id, lessonId: course.lessons[3]!.id, state: "started", positionSec: 130 }, asha.token);
  if (opts.packages) seedDemoMoments(opts.packages, course, teacher.userId);
  for (const lesson of course.lessons.slice(0, 3)) {
    const card = (await call("POST", "/review/cards", { courseId: course.id, lessonId: lesson.id }, asha.token)).card;
    await call("POST", `/review/${card.id}/grade`, { grade: 3 }, asha.token);
  }

  const mistake = (lessonIndex: number, source: string, prompt: string, options: string[], chosenIndex: number, correctIndex: number, token: string) =>
    call("POST", "/mistakes", { courseId: course.id, lessonId: course.lessons[lessonIndex]!.id, source, prompt, options, chosenIndex, correctIndex }, token);
  await mistake(0, "moment", "Через какую программу устанавливают Unreal Engine?", ["Epic Games Launcher", "Секвенсор", "Браузер ресурсов"], 1, 0, asha.token);
  await mistake(1, "quiz", "Что нужно согласовать с преподавателем до установки?", ["Версию движка", "Редкость босса", "Цвет камеры"], 2, 0, asha.token);
  await mistake(2, "raid", "Какой шаблон содержит управляемого персонажа?", ["От третьего лица", "Пустой", "Материал"], 1, 0, asha.token);
  await mistake(4, "moment", "Как проверить, что проект сохранён правильно?", ["Открыть его снова и проверить, что изменения остались", "Никогда не закрывать редактор", "Переименовать ярлык на рабочем столе"], 1, 0, ravi.token);
  const dungeon = (await call("GET", "/me/dungeons", undefined, ravi.token)).dungeons?.[0];
  if (dungeon) await call("POST", `/me/dungeons/${dungeon.id}/rooms/${dungeon.rooms[0].id}/solve`, { answer: "Epic Games Launcher" }, ravi.token);

  // Teacher console: live event, arena answers, and lesson telemetry.
  await call("POST", `/classes/${cls.id}/live-event`, { eventKind: "sage_blessing" }, teacher.token);
  const arenaStart = (await call("POST", `/classes/${cls.id}/arena/start`, { courseId: course.id }, teacher.token)).arena;
  const firstCorrect = arenaStart?.currentQuestion?.correctIndex ?? 0;
  await call("POST", `/classes/${cls.id}/arena/answer`, { roundIndex: 0, answerIndex: firstCorrect }, ravi.token);
  await call("POST", `/classes/${cls.id}/arena/answer`, { roundIndex: 0, answerIndex: (firstCorrect + 1) % 4 }, zoya.token);
  await call("POST", `/courses/${course.id}/lessons/${course.lessons[0]!.id}/telemetry`, {
    events: [
      { kind: "pause", atSec: 45, count: 2 }, { kind: "moment_pass", atSec: 90, count: 3 },
      { kind: "rewind", atSec: 120, count: 2 }, { kind: "moment_fail", atSec: 180, count: 1 },
    ],
  }, teacher.token);
  await call("POST", `/courses/${course.id}/lessons/${course.lessons[1]!.id}/telemetry`, {
    events: [{ kind: "pause", atSec: 85, count: 2 }, { kind: "moment_fail", atSec: 180, count: 2 }, { kind: "moment_pass", atSec: 300, count: 3 }],
  }, teacher.token);

  // Ravi has a finished placement prologue; Asha's remains open.
  await call("POST", "/me/prologue/start", {}, ravi.token);
  let task = (await call("GET", "/me/prologue/task", undefined, ravi.token)).task;
  let attempts = 0;
  while (task && attempts++ < 40) {
    const bankItem = PROLOGUE_BANK.find((item) => item.id === task.id)!;
    const right = attempts % 3 !== 0;
    task = (await call("POST", "/me/prologue/answer", { taskId: task.id, choice: right ? bankItem.answer : (bankItem.answer + 1) % 4 }, ravi.token)).task;
  }

  // Co-op roles, support requests, and a class goal.
  await call("POST", "/hero/skills/role", { roleId: "healer" }, asha.token);
  await call("POST", "/hero/skills/unlock", { nodeId: "healer_1" }, asha.token);
  await call("POST", "/hero/skills/role", { roleId: "scout" }, ravi.token);
  await call("POST", "/hero/skills/unlock", { nodeId: "scout_1" }, ravi.token);
  const zoyaSos = await call("POST", "/squads/sos", { courseId: course.id, lessonId: course.lessons[2]!.id, topic: "stuck_concept" }, zoya.token);
  await call("POST", `/squads/sos/${zoyaSos.beacon.id}/assist`, { assistCardCode: "card_step_by_step" }, asha.token);
  await call("POST", "/squads/sos", { courseId: course.id, lessonId: course.lessons[5]!.id, topic: "stuck_concept" }, ravi.token);
  await call("POST", `/classes/${cls.id}/community-goal/contribute`, { xp: 450, squadName: "Сороки" }, asha.token);
  await call("POST", `/classes/${cls.id}/community-goal/contribute`, { xp: 380, squadName: "Воздушные змеи" }, zoya.token);

  // Merchant and campfire examples stay synthetic and course-independent.
  await call("POST", "/merchant/haggle", { itemId: "sage_lantern", answerIndex: 1 }, asha.token);
  await call("POST", "/merchant/buy", { itemId: "vitality_tonic" }, asha.token);
  await call("POST", "/campfire/mindful-break", {}, asha.token);
  await call("POST", "/campfire/stew", { amount: 15 }, ravi.token);
  await call("POST", "/campfire/stew", { amount: 15 }, asha.token);

  // Studio: a little shared work and critique, so the class wall and the crit queue are not empty.
  const kabir = students[3]!;
  const studioHome = await call("GET", `/studio?courseId=${course.id}`, undefined, asha.token);
  const warmup = studioHome.briefs?.[0];
  if (warmup) {
    const share = async (who: typeof asha, title: string, text: string, processNote: string) =>
      (await call("POST", "/studio/works", { courseId: course.id, briefId: warmup.id, title, text, processNote }, who.token)).work;
    const lensIds: string[] = warmup.lenses.map((l: { id: string }) => l.id);
    const crit = (who: { token: string }, workId: string, levels: number[], strongest: number, focus: number, text: Record<string, string> = {}) =>
      call("POST", `/studio/works/${workId}/critiques`, {
        lenses: Object.fromEntries(lensIds.map((id, i) => [id, levels[i] ?? 3])), strongest: lensIds[strongest], focus: lensIds[focus], ...text,
      }, who.token);
    const ashaWork = await share(asha, "Подъёмник с одной кнопки",
      "Платформа поднимается, когда игрок на неё встаёт, и возвращается обратно, когда он сходит. Я собрала её из куба, области срабатывания и временной шкалы.",
      "В первой версии платформа взлетала мгновенно, поэтому я добавила плавное движение. Теперь хочу добавить звук в момент остановки.");
    const raviWork = await share(ravi, "Фонарь контрольной точки",
      "Фонарь загорается, когда проходишь мимо, и становится местом возрождения. Он сохраняет состояние после перезапуска уровня.",
      "Я не отключил повторное срабатывание и услышал два звука подряд. Исправил это с помощью флага.");
    await share(zoya, "Дверь, которая ждёт",
      "Дверь открывается, когда игрок подходит, и закрывается только после того, как он отойдёт от проёма, поэтому дверь его не толкает.",
      "Я пока не уверена, правильно ли настроено столкновение открытой двери. Следующим шагом проверю её с двумя игроками.");
    await crit(zoya, ashaWork.id, [4, 3, 3, 2], 0, 3);
    await crit(teacher, ashaWork.id, [4, 3, 3, 3], 0, 3, {
      like: "Плавное движение делает подъёмник понятным. Хорошая привычка — давать каждому объекту имя.",
      wish: "Хочется, чтобы игрок заранее понимал, что платформа сейчас поедет.",
      whatIf: "Что, если платформа сначала немного опустится под ногами, а потом поднимется?",
    });
    await crit(kabir, raviWork.id, [3, 3, 2, 4], 3, 2);
  }

  const upload = async (path: string, bytes: Buffer, token: string) => {
    const response = await fetch(base + path, { method: "POST", headers: { authorization: `Bearer ${token}`, "content-type": "application/octet-stream" }, body: new Uint8Array(bytes) });
    if (response.status >= 400) throw new Error(`demo seed: POST ${path} → ${response.status}`);
  };
  const league = P.league ? await seedLeagueDemo({ call, register, admin, teacher, students, domain: P.domain, upload }) : null;

  console.log("\n=== МОЛВА: синтетический демо-доступ ===");
  console.log(`admin    ${admin.email}`);
  console.log(`teacher  ${teacher.email}`);
  for (const student of students) console.log(`student  ${student.name.padEnd(6)} ${student.email}`);
  if (league) console.log(`league   moderator league@${P.domain} · partner partner@${P.domain} · member member@${P.domain} · expert expert@${P.domain}`);
  console.log(`school ${school.id} · class ${P.className} ${cls.id} · course ${course.id}\n`);
  if (process.env.DEMO_TOKENS_FILE) {
    const { writeFileSync } = await import("node:fs");
    writeFileSync(process.env.DEMO_TOKENS_FILE, JSON.stringify({
      admin: admin.token, teacher: teacher.token,
      // the same keys whatever the profile calls its learners
      ...Object.fromEntries(students.map((student, i) => [["asha", "ravi", "zoya", "kabir"][i]!, student.token])),
      ...(league ? { moderator: league.moderator.token, partner: league.partner.token, member: league.member.token, expert: league.expert.token, specialist: league.specialist.token } : {}),
      courseId: course.id, schoolId: school.id, classId: cls.id,
    }));
  }
}
