import type { Course, CourseStore } from "./courses";
import { levelForXp, streakOf, type GamifyStore, ofUser } from "./gamify";
import type { HeroStore } from "./hero";
import type { MistakeStore } from "./mistakes";
import type { User } from "./store";
import {
  DEFAULT_VRM_AVATAR,
  generateVrmFromVideo,
  parseVideoSource,
  type VrmAvatarConfig,
  type VrmMocapSummary,
  type ParsedVideoSource,
} from "./vrm-video";

export type AssistantIntent =
  | "explain_concept"
  | "review_mistakes"
  | "mini_quiz"
  | "vrm_video_guide"
  | "general"
  | "no_context";

export type AssistantDifyMode = "dify-api" | "dify-webapp" | "hybrid-local";
export type AssistantProviderKind = "dify-agent" | "built-in-hybrid";

export interface DifyAssistantConfig {
  mode: AssistantDifyMode;
  difyApiUrl: string;
  difyApiKey: string;
  difyAppUrl: string;
}

export interface DifyAssistantPublicConfig {
  mode: AssistantDifyMode;
  difyApiUrl: string;
  hasApiKey: boolean;
  maskedApiKey: string;
  difyAppUrl: string;
  provider: AssistantProviderKind;
}

export interface DifyConfigStore {
  get(): DifyAssistantConfig;
  getPublic(): DifyAssistantPublicConfig;
  set(patch: Partial<DifyAssistantConfig>): DifyAssistantPublicConfig;
}

function maskApiKey(key: string): string {
  const k = key.trim();
  if (!k) return "";
  if (k.length <= 8) return "****";
  return `${k.slice(0, 4)}****${k.slice(-4)}`;
}

export function createDifyConfigStore(initial?: Partial<DifyAssistantConfig>): DifyConfigStore {
  const envUrl = (process.env.DIFY_API_URL ?? "").trim() || "https://api.dify.ai/v1";
  const envKey = (process.env.DIFY_API_KEY ?? "").trim();
  const envAppUrl = (process.env.DIFY_APP_URL ?? "").trim();
  const defaultMode: AssistantDifyMode = envKey
    ? "dify-api"
    : envAppUrl
      ? "dify-webapp"
      : "hybrid-local";

  let state: DifyAssistantConfig = {
    mode: initial?.mode ?? defaultMode,
    difyApiUrl: initial?.difyApiUrl ?? envUrl,
    difyApiKey: initial?.difyApiKey ?? envKey,
    difyAppUrl: initial?.difyAppUrl ?? envAppUrl,
  };

  const getPublic = (): DifyAssistantPublicConfig => {
    const hasApiKey = Boolean(state.difyApiKey.trim());
    const provider: AssistantProviderKind =
      hasApiKey && state.mode !== "hybrid-local" ? "dify-agent" : "built-in-hybrid";
    return {
      mode: state.mode,
      difyApiUrl: state.difyApiUrl,
      hasApiKey,
      maskedApiKey: maskApiKey(state.difyApiKey),
      difyAppUrl: state.difyAppUrl,
      provider,
    };
  };

  return {
    get: () => ({ ...state }),
    getPublic,
    set(patch) {
      const nextMode =
        patch.mode === "dify-api" || patch.mode === "dify-webapp" || patch.mode === "hybrid-local"
          ? patch.mode
          : state.mode;
      const nextApiUrl =
        typeof patch.difyApiUrl === "string" && patch.difyApiUrl.trim()
          ? patch.difyApiUrl.trim().replace(/\/+$/, "")
          : state.difyApiUrl;
      const nextApiKey =
        typeof patch.difyApiKey === "string" ? patch.difyApiKey.trim() : state.difyApiKey;
      const nextAppUrl =
        typeof patch.difyAppUrl === "string" ? patch.difyAppUrl.trim() : state.difyAppUrl;

      state = {
        mode: nextMode,
        difyApiUrl: nextApiUrl,
        difyApiKey: nextApiKey,
        difyAppUrl: nextAppUrl,
      };
      return getPublic();
    },
  };
}

export interface AssistantQuizItem {
  id: string;
  question: string;
  options: string[];
  answerIndex: number;
  explanation: string;
}

export interface AssistantCitation {
  title: string;
  snippet: string;
  href?: string;
}

export interface AssistantAction {
  label: string;
  href: string;
  icon: string;
}

export interface AssistantContextResponse {
  displayName: string;
  role: string;
  xp: number;
  level: number;
  coins: number;
  streakDays: number;
  openMistakesCount: number;
  dify: DifyAssistantPublicConfig;
  user: {
    id: string;
    displayName: string;
    role: string;
    region: string;
  };
  stats: {
    xp: number;
    level: number;
    coins: number;
    streakDays: number;
    openMistakesCount: number;
    coursesCount: number;
    heroPreset: string;
  };
  courses: {
    id: string;
    title: string;
    status: string;
    lessons: {
      id: string;
      ordinal: number;
      title: string;
      summary?: string;
      gateTask?: string;
      packageUri: string;
    }[];
  }[];
  activeCourse: {
    id: string;
    title: string;
    lessonId: string;
    lessonTitle: string;
    lessonSummary: string;
    lessonGateTask: string;
  } | null;
  openMistakes: {
    id: string;
    courseId: string;
    lessonId: string | null;
    prompt: string;
    pickedOption: string;
    hint: string;
  }[];
  vrmDefaults: VrmAvatarConfig;
}

export interface AssistantVrmPreview {
  sourceUrl: string;
  videoKind: string;
  embedUrl?: string;
  titleHint: string;
  durationSec: number;
  visemeEvents: number;
  blinkCount: number;
  gesturePeaks: number;
  avatar: VrmAvatarConfig;
  source: ParsedVideoSource;
  manifest: VrmMocapSummary;
}

export interface AssistantChatResponse {
  reply: string;
  intent: AssistantIntent;
  provider: AssistantProviderKind;
  conversationId: string;
  scrubbedPrompt: string;
  citations: AssistantCitation[];
  actions: AssistantAction[];
  quiz?: AssistantQuizItem[];
  vrmPreview?: AssistantVrmPreview;
}

const EMAIL_RE = /[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/g;
const PHONE_RE = /(?:\+?\d[\d\s()-]{7,}\d)/g;

export function scrubPromptPii(text: string): string {
  return String(text ?? "")
    .replace(EMAIL_RE, "[email]")
    .replace(PHONE_RE, "[phone]")
    .trim()
    .slice(0, 1200);
}

export function detectAssistantIntent(message: string, explicit?: string): AssistantIntent {
  if (
    explicit === "explain_concept" ||
    explicit === "review_mistakes" ||
    explicit === "mini_quiz" ||
    explicit === "vrm_video_guide"
  ) {
    return explicit;
  }
  const m = message.toLowerCase();
  if (
    m.includes("vrm") ||
    m.includes("аватар") ||
    m.includes("avatar") ||
    m.includes("видео") ||
    m.includes("video") ||
    m.includes("youtube") ||
    m.includes("vimeo") ||
    m.includes("ссылк") ||
    m.includes("http://") ||
    m.includes("https://")
  ) {
    return "vrm_video_guide";
  }
  if (
    m.includes("ошибк") ||
    m.includes("mistake") ||
    m.includes("кузниц") ||
    m.includes("forge") ||
    m.includes("trap") ||
    m.includes("ловушк")
  ) {
    return "review_mistakes";
  }
  if (
    m.includes("тест") ||
    m.includes("викторин") ||
    m.includes("quiz") ||
    m.includes("проверь") ||
    m.includes("вопрос") ||
    m.includes("practice")
  ) {
    return "mini_quiz";
  }
  if (
    m.includes("объясн") ||
    m.includes("explain") ||
    m.includes("поня") ||
    m.includes("урок") ||
    m.includes("lesson") ||
    m.includes("шаг") ||
    m.includes("step") ||
    m.includes("формул")
  ) {
    return "explain_concept";
  }
  return "general";
}

function getRelevantCourses(courses: CourseStore, user: User, role: string): Course[] {
  const enrolledIds = new Set(courses.enrollmentsOf(user.id).map((e) => e.courseId));
  const owned = courses.coursesOf(user.id);
  const allPublished = courses.catalog({ region: user.regionCode });
  const picked: Course[] = [];
  const seen = new Set<string>();
  const add = (c: Course | undefined) => {
    if (c && !seen.has(c.id)) {
      seen.add(c.id);
      picked.push(c);
    }
  };
  for (const id of enrolledIds) add(courses.courseById(id));
  for (const c of owned) add(c);
  if (picked.length === 0 || role === "teacher" || role === "admin") {
    for (const c of allPublished.slice(0, 6)) add(c);
  }
  return picked;
}

export function buildAssistantContext(opts: {
  user: User;
  role: string;
  courses: CourseStore;
  gamify: GamifyStore;
  heroes: HeroStore;
  mistakes: MistakeStore;
  coins?: number | undefined;
  dify?: DifyAssistantPublicConfig | undefined;
}): AssistantContextResponse {
  const { user, role, courses, gamify, heroes, mistakes } = opts;
  const xp = ofUser(gamify.xpEvents, user.id).reduce((a, e) => a + e.xp, 0);
  const level = levelForXp(xp).level;
  const streak = streakOf(gamify, user.id);
  const hero = heroes.get(user.id);
  const openMistakesList = mistakes.listForUser(user.id, { status: "open" }).open;
  const userCourses = getRelevantCourses(courses, user, role);

  const firstCourse = userCourses[0];
  const firstLesson = firstCourse?.lessons[0];
  const coins = opts.coins ?? Math.max(20, Math.floor(xp / 2));
  const dify = opts.dify ?? createDifyConfigStore().getPublic();

  return {
    displayName: user.displayName,
    role,
    xp,
    level,
    coins,
    streakDays: streak.current,
    openMistakesCount: openMistakesList.length,
    dify,
    user: {
      id: user.id,
      displayName: user.displayName,
      role,
      region: user.regionCode,
    },
    stats: {
      xp,
      level,
      coins,
      streakDays: streak.current,
      openMistakesCount: openMistakesList.length,
      coursesCount: userCourses.length,
      heroPreset: hero?.look.outfit ?? "chanakya-shawl",
    },
    courses: userCourses.map((c) => ({
      id: c.id,
      title: c.title,
      status: c.status,
      lessons: c.lessons.map((l) => ({
        id: l.id,
        ordinal: l.ordinal,
        title: l.title,
        ...(l.summary ? { summary: l.summary } : {}),
        ...(l.gateTask ? { gateTask: l.gateTask } : {}),
        packageUri: l.packageUri,
      })),
    })),
    activeCourse:
      firstCourse && firstLesson
        ? {
            id: firstCourse.id,
            title: firstCourse.title,
            lessonId: firstLesson.id,
            lessonTitle: firstLesson.title,
            lessonSummary:
              firstLesson.summary ??
              `Главные понятия и интерактивные проверки урока «${firstLesson.title}» курса «${firstCourse.title}».`,
            lessonGateTask:
              firstLesson.gateTask ??
              `Объясните своими словами главное правило урока «${firstLesson.title}» и решите один пример.`,
          }
        : null,
    openMistakes: openMistakesList.slice(0, 4).map((m) => ({
      id: m.id,
      courseId: m.courseId,
      lessonId: m.lessonId,
      prompt: m.prompt,
      pickedOption: m.options[m.chosenIndex] ?? `Вариант №${m.chosenIndex + 1}`,
      hint: m.hint,
    })),
    vrmDefaults: DEFAULT_VRM_AVATAR,
  };
}

function buildMiniQuiz(course: Course | undefined, lessonTitle: string, lessonSummary: string): AssistantQuizItem[] {
  const courseTitle = course?.title ?? "Основы";
  const term0 = course?.glossary?.[0];
  const term1 = course?.glossary?.[1];

  return [
    {
      id: "aq-1",
      question: term0
        ? `Какое утверждение лучше всего определяет «${term0.term}» в курсе «${courseTitle}» (${lessonTitle})?`
        : `Какой первый шаг лучше всего сделать в уроке «${lessonTitle}» перед задачей-проверкой?`,
      options: term0
        ? [
            term0.definition,
            "Пропустить единицы измерения и угадать самое большое число",
            "Перемножить несвязанные величины, не проверяя условие",
            "Не обращать внимания на данное отношение или формулу",
          ]
        : [
            "Найти данные величины, единицы и главное правило из конспекта урока",
            "Сразу выбрать самый длинный вариант, не читая условие",
            "Поменять числа, чтобы считать было проще",
            "Пропустить критерии проверки",
          ],
      answerIndex: 0,
      explanation: term0
        ? `${term0.term}: ${term0.definition}`
        : `Если начать с правила урока («${lessonSummary.slice(0, 90)}»), легче избежать типичных ловушек.`,
    },
    {
      id: "aq-2",
      question: term1
        ? `Как применить «${term1.term}», проверяя свою работу в уроке «${lessonTitle}»?`
        : `Как проверить, что ответ в задаче-проверке урока «${lessonTitle}» разумен?`,
      options: [
        "Подставить результат обратно в исходное соотношение и сверить единицы",
        "Округлять каждую промежуточную дробь до нуля",
        "Считать первый расчёт всегда окончательным",
        "Отбрасывать знаменатель при сложении дробей",
      ],
      answerIndex: 0,
      explanation: term1
        ? `${term1.term}: ${term1.definition}`
        : "Проверка единиц и подстановка в исходное соотношение ловят ошибки в счёте и знаках.",
    },
    {
      id: "aq-3",
      question: `Какие источники подходят, чтобы прикрепить видео к уроку или создать 3D-аватар?`,
      options: [
        "Любой загруженный видеофайл (.mp4, .webm, .mov, .ogg) или любая ссылка на видео (прямая, YouTube, Vimeo)",
        "Только живая запись с веб-камеры на компьютере",
        "Только текстовые файлы без видео",
        "Только несжатые кадры",
      ],
      answerIndex: 0,
      explanation:
        "И Студия, и Класс принимают любой видеофайл или ссылку на видео (MP4/WebM/YouTube/Vimeo), чтобы оживить 3D-ведущего VRM.",
    },
  ];
}

export function replyAssistantChat(opts: {
  user: User;
  role: string;
  message: string;
  intent?: string | undefined;
  courseId?: string | undefined;
  lessonId?: string | undefined;
  videoUrl?: string | undefined;
  conversationId?: string | undefined;
  courses: CourseStore;
  gamify: GamifyStore;
  heroes: HeroStore;
  mistakes: MistakeStore;
}): AssistantChatResponse {
  const cleanMsg = scrubPromptPii(opts.message);
  const intent = detectAssistantIntent(cleanMsg, opts.intent);
  const userCourses = getRelevantCourses(opts.courses, opts.user, opts.role);
  const course =
    (opts.courseId ? opts.courses.courseById(opts.courseId) : undefined) ??
    userCourses[0];
  const lesson =
    (opts.lessonId ? course?.lessons.find((l) => l.id === opts.lessonId) : undefined) ??
    course?.lessons[0];

  const namedLesson = !!(opts.courseId || opts.lessonId);
  const questionWords = cleanMsg.toLowerCase().split(/[^\p{L}\p{N}]+/u).filter((w) => w.length > 3);
  const lessonHay = `${lesson?.title ?? ""} ${lesson?.summary ?? ""}`.toLowerCase();
  const onTopic = namedLesson || questionWords.some((w) => lessonHay.includes(w));
  const courseTitle = course?.title ?? "Учебный путь";
  const lessonTitle = lesson?.title ?? "Основной урок";
  const lessonSummary =
    lesson?.summary ??
    `Понять ключевые принципы урока «${lessonTitle}», разбить задачи на ясные шаги и проверить рассуждение.`;
  const gateTask =
    lesson?.gateTask ??
    `Решить одну задачу по уроку «${lessonTitle}» с подсказками и объяснить, почему верен каждый шаг.`;
  const conversationId = opts.conversationId?.trim() || `local-conv-${opts.user.id}`;

  const citations: AssistantCitation[] = [];
  if (course && lesson) {
    citations.push({
      title: `${course.title} · ${lesson.ordinal}. ${lesson.title}`,
      snippet: lessonSummary,
      href: `#/course/${course.id}/lesson/${lesson.id}`,
    });
  }
  if (course?.glossary?.length) {
    for (const g of course.glossary.slice(0, 2)) {
      citations.push({
        title: `Глоссарий · ${g.term}`,
        snippet: g.definition,
        ...(course ? { href: `#/course/${course.id}` } : {}),
      });
    }
  }

  const actions: AssistantAction[] = [];
  if (course && lesson) {
    actions.push({
      label: `Открыть урок: ${lesson.title}`,
      href: `#/course/${course.id}/lesson/${lesson.id}`,
      icon: "play",
    });
  }
  const openMistakes = opts.mistakes.listForUser(opts.user.id, { status: "open" }).open;
  if (openMistakes.length > 0) {
    actions.push({
      label: `Кузница ошибок (открыто: ${openMistakes.length})`,
      href: "#/mistakes",
      icon: "flame",
    });
  }
  if (opts.role === "teacher" || opts.role === "admin") {
    actions.push({
      label: "Кабинет преподавателя: видео и VRM",
      href: "#/teacher",
      icon: "video",
    });
  }
  actions.push({
    label: "Открыть студию 3D-аватаров VRM",
    href: "/studio/",
    icon: "sparkle",
  });

  if (intent === "vrm_video_guide") {
    const urlMatch = opts.videoUrl?.trim() || cleanMsg.match(/https?:\/\/[^\s"'<>]+/i)?.[0] || "";
    let vrmGen: ReturnType<typeof generateVrmFromVideo> | undefined;
    if (urlMatch) {
      try {
        parseVideoSource(urlMatch);
        vrmGen = generateVrmFromVideo({
          videoUrl: urlMatch,
          durationSec: lesson?.durationSec ?? 12,
          transcript: lessonSummary,
        });
      } catch {
        vrmGen = undefined;
      }
    }

    const vrmPreview: AssistantVrmPreview | undefined = vrmGen
      ? {
          sourceUrl: vrmGen.source.url,
          videoKind: vrmGen.source.kind,
          ...(vrmGen.source.embedUrl ? { embedUrl: vrmGen.source.embedUrl } : {}),
          titleHint: vrmGen.source.titleHint,
          durationSec: vrmGen.summary.durationSec,
          visemeEvents: vrmGen.summary.visemeEvents,
          blinkCount: vrmGen.summary.blinkCount,
          gesturePeaks: vrmGen.summary.gesturePeaks,
          avatar: vrmGen.avatar,
          source: vrmGen.source,
          manifest: vrmGen.manifest,
        }
      : undefined;

    const reply = vrmGen
      ? [
          `Ссылка на видео принята (${vrmGen.source.kind.toUpperCase()}: ${vrmGen.source.titleHint}), трек движения ведущего создан.`,
          `1. Трек движения: ключевых кадров — ${vrmGen.track.frames.length}, ${vrmGen.track.fps} кадров в секунду (визем для губ — ${vrmGen.manifest.visemes.length}, морганий — ${vrmGen.manifest.blinks.length}, жестов — ${vrmGen.manifest.gestures.length}).`,
          `2. Движение сгенерировано, а не взято из видео: ведущий не копирует человека с него. Для настоящей синхронизации губ и жестов запишитесь на веб-камеру в Студии.`,
          `3. Эту ссылку и VRM-аватар можно прикрепить к уроку «${lessonTitle}» в кабинете преподавателя → «Видео урока» или настроить цвета костюма и выгрузить трек .json в Студии (/studio/).`,
        ].join("\n")
      : [
          `Как загрузить видео или ссылку и создать 3D-ведущего VRM:`,
          `1. Видеофайл или ссылка: в кабинете преподавателя → «Видео урока» (или в Студии /studio/) загрузите файл (.mp4, .webm, .mov, .ogg) или вставьте ссылку на видео (прямую MP4/WebM, YouTube или Vimeo).`,
          `2. Настройка 3D-аватара VRM: выберите костюм ведущего, цвета одежды и волос, причёску или загрузите свой файл .vrm.`,
          `3. Движение из видео в один клик: нажмите «Создать VRM по видео или ссылке», чтобы получить виземы губ (aa, ih, ou, ee, oh), моргания, положение головы и жесты верхней части тела.`,
        ].join("\n");

    return {
      reply,
      intent,
      provider: "built-in-hybrid",
      conversationId,
      scrubbedPrompt: cleanMsg,
      citations,
      actions,
      ...(vrmPreview ? { vrmPreview } : {}),
    };
  }

  if (intent === "review_mistakes") {
    if (openMistakes.length === 0) {
      return {
        reply: [
          `В Кузнице ошибок сейчас пусто — отличная точность.`,
          `Чтобы не растерять форму по уроку «${lessonTitle}» (${courseTitle}):`,
          `1. Перечитайте конспект: ${lessonSummary}`,
          `2. Пройдите мини-тест из трёх вопросов ниже или зайдите в рейд на босса, чтобы проверить скорость под давлением.`,
        ].join("\n"),
        intent,
        provider: "built-in-hybrid",
        conversationId,
        scrubbedPrompt: cleanMsg,
        citations,
        actions,
      };
    }
    const top = openMistakes.slice(0, 3);
    const lines = [
      `В Кузнице ошибок открыто: ${openMistakes.length}. Разберём первые ${top.length} по шагам, не выдавая ответов:`,
      ...top.map(
        (m, idx) =>
          `${idx + 1}. "${m.prompt}" — ваш прошлый выбор («${m.options[m.chosenIndex] ?? `№${m.chosenIndex + 1}`}») попал в типичную ловушку. Подсказка мудреца: ${m.hint}`
      ),
      `Откройте Кузницу ошибок (#/mistakes): каждая перекованная ошибка даёт +15 опыта и боевой предмет для рейда на босса.`,
    ];
    return {
      reply: lines.join("\n"),
      intent,
      provider: "built-in-hybrid",
      conversationId,
      scrubbedPrompt: cleanMsg,
      citations,
      actions,
    };
  }

  if (intent === "mini_quiz") {
    const quiz = buildMiniQuiz(course, lessonTitle, lessonSummary);
    return {
      reply: `Я собрал мини-тест из трёх вопросов по материалу «${courseTitle} — ${lessonTitle}». Выберите ответ на каждой карточке ниже, чтобы проверить себя и получить опыт.`,
      intent,
      provider: "built-in-hybrid",
      conversationId,
      scrubbedPrompt: cleanMsg,
      citations,
      actions,
      quiz,
    };
  }

  if (!onTopic && (intent === "explain_concept" || intent === "general" || !opts.intent)) {
    return {
      reply: "По этому вопросу у меня нет материалов урока. Откройте урок, к которому он относится, или спросите о том, что есть в ваших курсах.",
      intent: "no_context",
      provider: "built-in-hybrid",
      conversationId,
      scrubbedPrompt: cleanMsg,
      citations: [],
      actions: [],
    };
  }

  if (intent === "explain_concept") {
    const criteriaLines = lesson?.criteria?.length
      ? lesson.criteria.map((c, i) => `• Критерий ${i + 1}: ${c}`).join("\n")
      : `• Найдите главное правило урока «${lessonTitle}»\n• Покажите каждый промежуточный шаг\n• Проверьте единицы и разумность ответа`;
    const reply = [
      `Разберём урок «${lessonTitle}» (${courseTitle}) по шагам:`,
      `1. Главная мысль: ${lessonSummary}`,
      `2. Цель проверки: ${gateTask}`,
      `3. Критерии самопроверки:\n${criteriaLines}`,
      `Вопрос для вас: если сначала применить главное правило урока «${lessonTitle}» к простому примеру, какая величина останется постоянной, а какая изменится?`,
    ].join("\n");
    return {
      reply,
      intent,
      provider: "built-in-hybrid",
      conversationId,
      scrubbedPrompt: cleanMsg,
      citations,
      actions,
    };
  }

  const reply = [
    `Здравствуйте, ${opts.user.displayName}! Вот подсказка по вашему вопросу («${cleanMsg || lessonTitle}») на материалах курса:`,
    `1. Текущий урок (${courseTitle} · ${lessonTitle}): ${lessonSummary}`,
    `2. На чём сосредоточиться: ${gateTask}`,
    `3. Следующий шаг: перечитайте конспект урока ниже, пройдите мини-тест из трёх вопросов или вставьте ссылку на видео, чтобы посмотреть 3D-ведущего VRM.`,
  ].join("\n");

  return {
    reply,
    intent,
    provider: "built-in-hybrid",
    conversationId,
    scrubbedPrompt: cleanMsg,
    citations,
    actions,
  };
}

/**
 * First-class Dify Agent / Chatflow adapter with seamless fallback to the grounded Socratic local engine.
 * Calls POST `${difyApiUrl}/chat-messages` when `difyApiKey` is configured and `mode !== "hybrid-local"`.
 */
export async function replyAssistantChatWithDify(opts: {
  user: User;
  role: string;
  message: string;
  intent?: string | undefined;
  courseId?: string | undefined;
  lessonId?: string | undefined;
  videoUrl?: string | undefined;
  conversationId?: string | undefined;
  courses: CourseStore;
  gamify: GamifyStore;
  heroes: HeroStore;
  mistakes: MistakeStore;
  difyConfig?: DifyAssistantConfig | undefined;
  fetchImpl?: typeof fetch | undefined;
}): Promise<AssistantChatResponse> {
  const localOut = replyAssistantChat(opts);
  const cfg = opts.difyConfig ?? createDifyConfigStore().get();
  const apiKey = cfg.difyApiKey.trim();
  const apiUrl = (cfg.difyApiUrl.trim() || "https://api.dify.ai/v1").replace(/\/+$/, "");

  if (!apiKey || cfg.mode === "hybrid-local") {
    return localOut;
  }

  const xp = ofUser(opts.gamify.xpEvents, opts.user.id).reduce((a, e) => a + e.xp, 0);
  const heroLevel = levelForXp(xp).level;
  const openMistakesCount = opts.mistakes.listForUser(opts.user.id, { status: "open" }).open.length;
  const userCourses = getRelevantCourses(opts.courses, opts.user, opts.role);
  const activeCourse =
    (opts.courseId ? opts.courses.courseById(opts.courseId) : undefined) ??
    userCourses[0];

  const fetcher = opts.fetchImpl ?? globalThis.fetch;
  try {
    const res = await fetcher(`${apiUrl}/chat-messages`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        inputs: {
          role: opts.role,
          user_name: opts.user.displayName,
          active_course: activeCourse?.title ?? "Учебный путь",
          open_mistakes_count: openMistakesCount,
          hero_level: heroLevel,
        },
        query: localOut.scrubbedPrompt || opts.intent || "Hello",
        response_mode: "blocking",
        conversation_id: opts.conversationId ?? "",
        user: opts.user.id,
      }),
    });

    if (!res.ok) {
      return localOut;
    }

    const data = (await res.json()) as {
      answer?: string;
      conversation_id?: string;
      message_id?: string;
      metadata?: {
        retriever_resources?: {
          dataset_name?: string;
          document_name?: string;
          content?: string;
        }[];
      };
    };

    const answer = typeof data.answer === "string" && data.answer.trim() ? data.answer.trim() : localOut.reply;
    const convId =
      typeof data.conversation_id === "string" && data.conversation_id.trim()
        ? data.conversation_id.trim()
        : localOut.conversationId;

    const difyCitations: AssistantCitation[] = Array.isArray(data.metadata?.retriever_resources)
      ? data.metadata!.retriever_resources.slice(0, 3).map((r) => ({
          title: `Notes · ${r.document_name ?? r.dataset_name ?? "Reference"}`,
          snippet: String(r.content ?? "").slice(0, 220),
        }))
      : [];

    return {
      ...localOut,
      reply: answer,
      provider: "dify-agent",
      conversationId: convId,
      citations: [...difyCitations, ...localOut.citations],
    };
  } catch {
    return localOut;
  }
}
