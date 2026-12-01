import React, { useEffect, useMemo, useState } from "react";

export type TutorialPillarId =
  | "path"
  | "deck_pets"
  | "studio"
  | "guild_missions"
  | "hero_ai"
  | "author_studio";

export type TutorialTrackId = "all" | "learner" | "mastery" | "creator";

export interface TutorialFeatureStep {
  id: string;
  stepNumber: number;
  pillarId: TutorialPillarId;
  pillarLabel: string;
  tracks: TutorialTrackId[];
  icon: string;
  title: string;
  tagline: string;
  route: string;
  whatItIs: string;
  whyItExists: string;
  howToUse: string[];
  capabilities: string[];
  connectsTo: string;
  highlightSelector?: string;
}

export const TUTORIAL_PILLARS: {
  id: "all" | TutorialPillarId;
  label: string;
  icon: string;
  summary: string;
}[] = [
  {
    id: "all",
    label: "Все разделы (18)",
    icon: "🧭",
    summary: "Карта всех экранов, инструментов и этапов обучения на платформе.",
  },
  {
    id: "path",
    label: "1. Обучение и путь",
    icon: "🗺️",
    summary: "Выбирайте направление, проходите интерактивные уроки, тренируйтесь в лагере и открывайте карту навыков.",
  },
  {
    id: "deck_pets",
    label: "2. Карты, питомцы и память",
    icon: "🐾",
    summary: "Получайте карточки навыков, повторяйте материал по расписанию и превращайте работу над ошибками в игровой прогресс.",
  },
  {
    id: "studio",
    label: "3. Мастерская и оценивание",
    icon: "🏛️",
    summary: "Публикуйте проекты, получайте обратную связь и оценивайте работы по понятным критериям.",
  },
  {
    id: "guild_missions",
    label: "4. Команда и миссии",
    icon: "🛡️",
    summary: "Объединяйтесь с другими участниками, выполняйте задания партнёров и общайтесь с командой.",
  },
  {
    id: "hero_ai",
    label: "5. Персонаж, ИИ и знакомство",
    icon: "✨",
    summary: "Пройдите стартовые задания, настройте персонажа и при необходимости обратитесь к ИИ-помощнику.",
  },
  {
    id: "author_studio",
    label: "6. Инструменты авторов и преподавателей",
    icon: "🛠️",
    summary: "Создавайте курсы и игровые карты, настраивайте оформление и управляйте классами.",
  },
];

export const TUTORIAL_TRACKS: {
  id: TutorialTrackId;
  label: string;
  badge: string;
  description: string;
}[] = [
  {
    id: "all",
    label: "Обзор платформы",
    badge: "17 шагов",
    description: "Все разделы: обучение, мастерские, командные задания и инструменты авторов.",
  },
  {
    id: "learner",
    label: "Путь участника",
    badge: "9 шагов",
    description: "Первые шаги: стартовые задания, курсы, карта навыков, питомцы, ИИ-помощник и миссии.",
  },
  {
    id: "mastery",
    label: "Навыки и мастерская",
    badge: "4 шага",
    description: "Повторение материала, работа над ошибками, командные бои, проекты и оценивание по критериям.",
  },
  {
    id: "creator",
    label: "Инструменты автора и преподавателя",
    badge: "3 шага",
    description: "Импорт курсов, оформление мира, редактор карт, оценивание и статистика класса.",
  },
];

export const TUTORIAL_FEATURES: TutorialFeatureStep[] = [
  {
    id: "discover",
    stepNumber: 1,
    pillarId: "path",
    pillarLabel: "Обучение и путь",
    tracks: ["all", "learner"],
    icon: "🚀",
    title: "Знакомство и быстрый старт",
    tagline: "Выберите направление, войдите в демо или попробуйте инструменты прямо на странице.",
    route: "#/discover",
    whatItIs:
      "Стартовая страница помогает выбрать направление, попробовать демоверсию и изучить интерактивные материалы без регистрации.",
    whyItExists:
      "Так проще познакомиться с платформой до регистрации и выбрать подходящий следующий шаг.",
    howToUse: [
      "Посмотрите доступные направления и попробуйте интерактивный урок.",
      "Для знакомства с платформой выберите тестовую роль в демо-разделе.",
      "Откройте карточку направления, чтобы узнать о нём подробнее.",
    ],
    capabilities: ["Демо-доступ", "Карточки направлений", "Предпросмотр урока", "Проверка черновика"],
    connectsTo: "Выбранное направление ведёт к подходящим курсам и материалам.",
    highlightSelector: "main",
  },
  {
    id: "prologue",
    stepNumber: 2,
    pillarId: "hero_ai",
    pillarLabel: "Персонаж, ИИ и знакомство",
    tracks: ["all", "learner"],
    icon: "🧭",
    title: "Стартовые задания",
    tagline: "Несколько коротких заданий помогут определить, с чего начать.",
    route: "#/prologue",
    whatItIs:
      "Вводные задания помогают оценить начальный уровень и подобрать подходящие материалы.",
    whyItExists:
      "Можно начать с подходящих тем, не тратя время на уже знакомый материал.",
    howToUse: [
      "Ответьте на вопросы вводного задания.",
      "Следите за ходом выполнения по индикатору.",
      "После завершения откройте рекомендованные курсы.",
    ],
    capabilities: ["Вводные задания", "Подбор уровня", "Рекомендации по курсам", "Игровой персонаж"],
    connectsTo: "Результат поможет выбрать материалы для дальнейшего обучения.",
    highlightSelector: ".prologue-card, main",
  },
  {
    id: "dashboard",
    stepNumber: 3,
    pillarId: "path",
    pillarLabel: "Обучение и путь",
    tracks: ["all", "learner"],
    icon: "📚",
    title: "Моё обучение",
    tagline: "Главная страница с курсами, прогрессом и следующими шагами.",
    route: "#/dashboard",
    whatItIs:
      "В кабинете собраны текущие курсы, прогресс и действия, которые помогут продолжить обучение.",
    whyItExists:
      "Здесь удобно посмотреть, что уже сделано и какой материал открыть дальше.",
    howToUse: [
      "Посмотрите список курсов и текущий прогресс.",
      "Откройте курс, чтобы продолжить с нужного места.",
      "Используйте быстрые ссылки для перехода к другим разделам.",
    ],
    capabilities: ["Текущие курсы", "Прогресс обучения", "Быстрые переходы", "Рекомендации"],
    connectsTo: "Завершённые уроки учитываются в прогрессе курса.",
    highlightSelector: "main",
  },
  {
    id: "catalog",
    stepNumber: 4,
    pillarId: "path",
    pillarLabel: "Обучение и путь",
    tracks: ["all", "learner", "creator"],
    icon: "🗂️",
    title: "Каталог курсов и уроки",
    tagline: "Курсы включают видео, тексты, пояснения и практические задания.",
    route: "#/catalog",
    whatItIs:
      "В каталоге собраны курсы, разделённые на темы и уроки. Внутри курса доступны задания и пояснения к терминам.",
    whyItExists:
      "Небольшие уроки помогают изучать тему последовательно и проверять понимание на практике.",
    howToUse: [
      "Выберите курс в каталоге и откройте его описание.",
      "Перейдите к уроку, изучите материал и выполните задание.",
      "Проверьте прогресс курса в личном кабинете.",
    ],
    capabilities: ["Разделы и уроки", "Практические задания", "Пояснения к терминам", "Отслеживание прогресса"],
    connectsTo: "Результаты заданий помогают видеть освоенные темы и то, что стоит повторить.",
    highlightSelector: "main",
  },
  {
    id: "training-camp",
    stepNumber: 5,
    pillarId: "path",
    pillarLabel: "Обучение и путь",
    tracks: ["all", "learner"],
    icon: "⛺",
    title: "Тренировочный лагерь",
    tagline: "Короткие упражнения и задания для практики навыков.",
    route: "#/training",
    whatItIs:
      "В этом разделе можно выполнять упражнения и отрабатывать отдельные навыки вне основных уроков.",
    whyItExists:
      "Регулярная практика помогает лучше освоить материал и сразу увидеть результат.",
    howToUse: [
      "Выберите упражнение по интересующей теме.",
      "Выполните задание и ознакомьтесь с обратной связью.",
      "Возвращайтесь к тренировкам, чтобы закрепить навык.",
    ],
    capabilities: ["Тематические упражнения", "Обратная связь", "Повторная практика", "Подготовка к урокам"],
    connectsTo: "Тренировки помогают закрепить навыки, изученные на курсах.",
    highlightSelector: "main",
  },
  {
    id: "constellation",
    stepNumber: 6,
    pillarId: "path",
    pillarLabel: "Обучение и путь",
    tracks: ["all", "learner"],
    icon: "🌌",
    title: "Карта навыков",
    tagline: "Узнайте, какие навыки уже освоены и что нужно изучить дальше.",
    route: "#/constellation",
    whatItIs:
      "Карта показывает связи между навыками и отмечает доступные, изученные и требующие повторения темы.",
    whyItExists:
      "Она помогает понять, как темы связаны между собой, и выбрать следующий шаг.",
    howToUse: [
      "Нажмите на звезду, чтобы увидеть навык и связанные с ним уроки.",
      "Откройте доступную проверку, если уже знаете эту тему.",
      "Следите за прогрессом по разным направлениям.",
    ],
    capabilities: ["Связи между навыками", "Проверка знаний", "Прогресс по темам", "Переход к урокам"],
    connectsTo: "Результаты помогают отслеживать освоенные темы и планировать обучение.",
    highlightSelector: "main",
  },
  {
    id: "alchemy-pets",
    stepNumber: 7,
    pillarId: "deck_pets",
    pillarLabel: "Карты, питомцы и память",
    tracks: ["all", "learner"],
    icon: "🧪",
    title: "Алхимия и питомцы ошибок",
    tagline: "Используйте игровой прогресс, чтобы вернуться к сложным темам и ошибкам.",
    route: "#/alchemy-pets",
    whatItIs:
      "Раздел объединяет работу над ошибками и игровую механику с питомцами.",
    whyItExists:
      "Так проще заметить сложные темы и вернуться к ним, а не пропустить повторяющиеся ошибки.",
    howToUse: [
      "Посмотрите на своего питомца и его игровой прогресс.",
      "Выполняйте задания по ошибкам и используйте полученные награды.",
      "Повторите сложную тему и проверьте, стало ли задание понятнее.",
    ],
    capabilities: ["Игровые питомцы", "Работа над ошибками", "Повторение тем", "Награды за задания"],
    connectsTo: "Раздел помогает закрепить материал и продолжить обучение.",
    highlightSelector: "main",
  },
  {
    id: "review",
    stepNumber: 8,
    pillarId: "deck_pets",
    pillarLabel: "Карты, питомцы и память",
    tracks: ["all", "mastery"],
    icon: "🧠",
    title: "Повторение материала",
    tagline: "Возвращайтесь к карточкам и темам, чтобы лучше их запомнить.",
    route: "#/review",
    whatItIs:
      "Список показывает карточки, которые пора повторить после прохождения уроков.",
    whyItExists:
      "Небольшие регулярные повторения помогают закрепить знания.",
    howToUse: [
      "Откройте карточки, которые нужно повторить сегодня.",
      "Попробуйте вспомнить ответ до того, как откроете его.",
      "Отметьте, насколько легко далось повторение.",
    ],
    capabilities: ["Карточки для повторения", "Ежедневный список", "Самопроверка", "Закрепление знаний"],
    connectsTo: "Повторение помогает сохранить знания, полученные на курсах.",
    highlightSelector: "main",
  },
  {
    id: "mistake-forge",
    stepNumber: 9,
    pillarId: "deck_pets",
    pillarLabel: "Карты, питомцы и память",
    tracks: ["all", "mastery"],
    icon: "🔨",
    title: "Работа над ошибками",
    tagline: "Разберите ошибки и повторите темы, которые пока даются трудно.",
    route: "#/mistakes",
    whatItIs:
      "В этом разделе собраны вопросы и задания, в которых возникли затруднения.",
    whyItExists:
      "Разбор помогает понять причину ошибки и попробовать ещё раз.",
    howToUse: [
      "Откройте список ошибок из уроков и проверочных заданий.",
      "Прочитайте подсказку и выполните упражнение по теме.",
      "После разбора вернитесь к заданию и проверьте себя.",
    ],
    capabilities: ["Список ошибок", "Пояснения", "Повторные упражнения", "Самопроверка"],
    connectsTo: "Раздел помогает закрепить темы, которые требуют дополнительной практики.",
    highlightSelector: "main",
  },
  {
    id: "raid-deck",
    stepNumber: 10,
    pillarId: "guild_missions",
    pillarLabel: "Команда и миссии",
    tracks: ["all", "mastery"],
    icon: "🃏",
    title: "Карты навыков и командные бои",
    tagline: "Объединяйтесь с другими участниками и используйте карточки в игровых заданиях.",
    route: "#/raid/demo/cards",
    whatItIs:
      "Командный режим, в котором используются карточки, полученные за прохождение уроков.",
    whyItExists:
      "Игровой формат помогает вместе повторять материал и применять изученные навыки.",
    howToUse: [
      "Посмотрите карточки, полученные за уроки.",
      "Используйте карточки в командном задании.",
      "Обсудите с участниками, как лучше выполнить задачу.",
    ],
    capabilities: ["Карточки навыков", "Игровые комбинации", "Командные задания", "Общие цели"],
    connectsTo: "Карточки связаны с темами, которые вы изучаете на курсах.",
    highlightSelector: "main",
  },
  {
    id: "atelier",
    stepNumber: 11,
    pillarId: "studio",
    pillarLabel: "Цех и тренажёр",
    tracks: ["all", "mastery"],
    icon: "🎨",
    title: "Цех",
    tagline: "Делайте работы по брифам и получайте разбор от класса.",
    route: "#/studio",
    whatItIs:
      "Каждый день — короткая разминка, каждую неделю — бриф побольше. Работу показывают классу и разбирают по линзам направления.",
    whyItExists:
      "Ремесло растёт от практики и честного разбора, а не от лайков.",
    howToUse: [
      "Откройте бриф дня или недели.",
      "Сделайте работу и опишите, что пробовали.",
      "Дайте разбор чужой работе и сделайте вторую версию своей.",
    ],
    capabilities: ["Брифы", "Разбор по линзам", "Вторая версия", "Без лайков и рейтингов"],
    connectsTo: "Брифы цеха берут темы из направления вашего курса.",
    highlightSelector: "main",
  },
  {
    id: "partner-missions",
    stepNumber: 12,
    pillarId: "guild_missions",
    pillarLabel: "Команда и миссии",
    tracks: ["all", "learner"],
    icon: "🏆",
    title: "Задания партнёров",
    tagline: "Практические задания от представителей индустрии и образовательных организаций.",
    route: "#/partner-missions",
    whatItIs:
      "В этом разделе публикуются практические задания от партнёров лиги.",
    whyItExists:
      "Такие задания помогают применить знания и познакомиться с задачами из профессиональной среды.",
    howToUse: [
      "Посмотрите доступные задания и требования к участию.",
      "Откройте описание, подготовьте решение и отправьте его на проверку.",
      "Следите за статусом отправленной работы.",
    ],
    capabilities: ["Задания партнёров", "Требования к участию", "Отправка решения", "Статус проверки"],
    connectsTo: "Выполненные задания можно добавить в портфолио.",
    highlightSelector: "main",
  },
  {
    id: "messages",
    stepNumber: 13,
    pillarId: "guild_missions",
    pillarLabel: "Команда и миссии",
    tracks: ["all"],
    icon: "💬",
    title: "Сообщения и обсуждения",
    tagline: "Общайтесь с участниками команды, наставниками и преподавателями.",
    route: "#/messages",
    whatItIs:
      "Встроенные обсуждения для объявлений курса, командной работы и вопросов наставникам.",
    whyItExists:
      "Обсуждения помогают координировать совместную работу и получать обратную связь.",
    howToUse: [
      "Откройте обсуждение курса или команды.",
      "Расскажите о прогрессе или задайте вопрос по уроку.",
      "Обсудите с командой совместное задание.",
    ],
    capabilities: ["Обсуждения курсов", "Командные чаты", "Вопросы наставникам", "Объявления"],
    connectsTo: "Раздел связывает участников, преподавателей и наставников.",
    highlightSelector: "main",
  },
  {
    id: "hero-profile",
    stepNumber: 14,
    pillarId: "hero_ai",
    pillarLabel: "Персонаж, ИИ и знакомство",
    tracks: ["all"],
    icon: "🦸",
    title: "Профиль персонажа и достижения",
    tagline: "Настройте внешний вид персонажа и просматривайте свои достижения.",
    route: "#/hero",
    whatItIs:
      "В профиле персонажа отображаются игровой уровень, предметы и полученные достижения.",
    whyItExists:
      "Профиль помогает следить за игровым прогрессом во время обучения.",
    howToUse: [
      "Посмотрите характеристики и текущий уровень персонажа.",
      "Настройте внешний вид и выберите доступные предметы.",
      "Откройте список достижений и сертификатов.",
    ],
    capabilities: ["Персонаж", "Настройка внешнего вида", "Игровой прогресс", "Список достижений"],
    connectsTo: "Достижения появляются по мере прохождения курсов и заданий.",
    highlightSelector: "main",
  },
  {
    id: "ai-assistant",
    stepNumber: 15,
    pillarId: "hero_ai",
    pillarLabel: "Персонаж, ИИ и знакомство",
    tracks: ["all", "learner"],
    icon: "🤖",
    title: "ИИ-помощник в обучении",
    tagline: "Задавайте вопросы и получайте подсказки по изучаемой теме.",
    route: "#/assistant",
    whatItIs:
      "Помощник помогает разобраться в теме, опираясь на контекст обучения.",
    whyItExists:
      "Подсказки помогают самостоятельно пройти путь от вопроса к решению.",
    howToUse: [
      "Попросите объяснить понятие или подсказать следующий шаг.",
      "Опишите задачу, над которой работаете.",
      "Используйте подсказку, чтобы продолжить самостоятельно.",
    ],
    capabilities: ["Ответы на вопросы", "Подсказки по теме", "Объяснение понятий", "Помощь в обучении"],
    connectsTo: "Помощник доступен в разделах платформы, где включена эта функция.",
    highlightSelector: "main",
  },
  {
    id: "course-import",
    stepNumber: 16,
    pillarId: "author_studio",
    pillarLabel: "Инструменты авторов и преподавателей",
    tracks: ["all", "creator"],
    icon: "📥",
    title: "Импорт учебных материалов",
    tagline: "Подготовьте материалы курса для размещения на платформе.",
    route: "#/course-import",
    whatItIs:
      "Инструменты автора помогают добавлять и оформлять материалы курса.",
    whyItExists:
      "Используйте уже подготовленные материалы как основу курса.",
    howToUse: [
      "Добавьте материалы курса или план занятий.",
      "Проверьте структуру и содержание перед публикацией.",
      "Сохраните курс и настройте доступ участникам.",
    ],
    capabilities: ["Материалы курса", "Структура уроков", "Предпросмотр", "Публикация в каталоге"],
    connectsTo: "Опубликованные курсы появляются в каталоге платформы.",
    highlightSelector: "main",
  },
  {
    id: "world-campaign-teacher",
    stepNumber: 17,
    pillarId: "author_studio",
    pillarLabel: "Инструменты авторов и преподавателей",
    tracks: ["all", "creator"],
    icon: "🎨",
    title: "Оформление мира и инструменты преподавателя",
    tagline: "Настраивайте оформление, создавайте игровые карты и ведите занятия.",
    route: "#/world-forge",
    whatItIs:
      "Раздел объединяет настройки оформления, редактор игровых карт и кабинет преподавателя.",
    whyItExists:
      "Инструменты позволяют подготовить учебное пространство и управлять материалами курса.",
    howToUse: [
      "Откройте настройки оформления и выберите доступную тему.",
      "Используйте редактор карт, чтобы подготовить игровое пространство.",
      "Перейдите в кабинет преподавателя для работы с классами и курсами.",
    ],
    capabilities: ["Настройки оформления", "Редактор карт", "Кабинет преподавателя", "Управление курсами"],
    connectsTo: "Сохранённые настройки применяются к соответствующим разделам платформы.",
    highlightSelector: "main",
  },
];

export const UNIFIED_LOOP_STAGES = [
  {
    stage: 1,
    title: "1. Начните",
    subtitle: "Знакомство и выбор направления",
    icon: "🧭",
    stepId: "prologue",
    summary: "Пройдите вводные задания или выберите направление для старта.",
  },
  {
    stage: 2,
    title: "2. Учитесь и практикуйтесь",
    subtitle: "Курсы и тренировки",
    icon: "📚",
    stepId: "catalog",
    summary: "Проходите интерактивные уроки и закрепляйте навыки упражнениями.",
  },
  {
    stage: 3,
    title: "3. Отслеживайте навыки",
    subtitle: "Карта навыков и карточки",
    icon: "🌌",
    stepId: "constellation",
    summary: "Следите за изученными темами и получайте карточки за выполненные уроки.",
  },
  {
    stage: 4,
    title: "4. Повторяйте и закрепляйте",
    subtitle: "Ошибки и игровые питомцы",
    icon: "🧪",
    stepId: "alchemy-pets",
    summary: "Разбирайте ошибки, возвращайтесь к сложным темам и повторяйте материал.",
  },
  {
    stage: 5,
    title: "5. Создавайте и улучшайте",
    subtitle: "Студия и обратная связь",
    icon: "🏛️",
    stepId: "atelier",
    summary: "Создавайте проекты и получайте обратную связь по понятным критериям.",
  },
  {
    stage: 6,
    title: "6. Выполняйте командные задания",
    subtitle: "Игровые задания и миссии",
    icon: "🏆",
    stepId: "partner-missions",
    summary: "Объединяйтесь с участниками и пробуйте задания от партнёров.",
  },
];

const VISITED_STORAGE_KEY = "saitory.tutorial.visited.v1";

function loadVisitedIds(): string[] {
  try {
    const raw = localStorage.getItem(VISITED_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((x) => typeof x === "string") : [];
  } catch {
    return [];
  }
}

function saveVisitedIds(ids: string[]): void {
  try {
    localStorage.setItem(VISITED_STORAGE_KEY, JSON.stringify(Array.from(new Set(ids))));
  } catch {
    /* ignore storage quota errors */
  }
}

export interface StartTourOptions {
  track?: TutorialTrackId;
  stepId?: string;
  autoNavigate?: boolean;
}

export function dispatchStartTutorialTour(opts: StartTourOptions = {}): void {
  window.dispatchEvent(new CustomEvent<StartTourOptions>("saitory:tutorial-start", { detail: opts }));
}

export interface PlatformTutorialHubProps {
  onStartTour: (opts: StartTourOptions) => void;
}

export function PlatformTutorialHub({ onStartTour }: PlatformTutorialHubProps) {
  const [selectedPillar, setSelectedPillar] = useState<"all" | TutorialPillarId>("all");
  const [searchQuery, setSearchQuery] = useState("");
  const [activeLoopStage, setActiveLoopStage] = useState<number>(1);
  const [visitedIds, setVisitedIds] = useState<string[]>(() => loadVisitedIds());

  useEffect(() => {
    const onVisitedUpdate = () => setVisitedIds(loadVisitedIds());
    window.addEventListener("saitory:tutorial-visited-updated", onVisitedUpdate);
    return () => window.removeEventListener("saitory:tutorial-visited-updated", onVisitedUpdate);
  }, []);

  const markVisited = (id: string) => {
    const next = Array.from(new Set([...visitedIds, id]));
    setVisitedIds(next);
    saveVisitedIds(next);
    window.dispatchEvent(new Event("saitory:tutorial-visited-updated"));
  };

  const handleResetProgress = () => {
    setVisitedIds([]);
    saveVisitedIds([]);
    window.dispatchEvent(new Event("saitory:tutorial-visited-updated"));
  };

  const handleMarkAllVisited = () => {
    const allIds = TUTORIAL_FEATURES.map((f) => f.id);
    setVisitedIds(allIds);
    saveVisitedIds(allIds);
    window.dispatchEvent(new Event("saitory:tutorial-visited-updated"));
  };

  const filteredFeatures = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return TUTORIAL_FEATURES.filter((f) => {
      if (selectedPillar !== "all" && f.pillarId !== selectedPillar) return false;
      if (!q) return true;
      return (
        f.title.toLowerCase().includes(q) ||
        f.tagline.toLowerCase().includes(q) ||
        f.whatItIs.toLowerCase().includes(q) ||
        f.whyItExists.toLowerCase().includes(q) ||
        f.pillarLabel.toLowerCase().includes(q) ||
        f.capabilities.some((c) => c.toLowerCase().includes(q))
      );
    });
  }, [selectedPillar, searchQuery]);

  const currentStageObj =
    UNIFIED_LOOP_STAGES.find((s) => s.stage === activeLoopStage) ?? UNIFIED_LOOP_STAGES[0]!;
  const currentStageFeature =
    TUTORIAL_FEATURES.find((f) => f.id === currentStageObj.stepId) ?? TUTORIAL_FEATURES[0]!;

  const progressPct = Math.round((visitedIds.length / TUTORIAL_FEATURES.length) * 100);

  return (
    <div className="tutorial-hub" data-testid="platform-tutorial-hub">
      {/* Hero Banner */}
      <section className="card tutorial-hero-card">
        <div className="tutorial-hero-top">
          <div>
            <span className="tutorial-eyebrow">🎓 ПУТЕВОДИТЕЛЬ ПО ПЛАТФОРМЕ</span>
            <h1 style={{ margin: "6px 0 8px" }}>Как устроена платформа МОЛВА</h1>
            <p className="muted" style={{ fontSize: 15, maxWidth: 820, margin: 0 }}>
              Изучите 18 разделов платформы. Запустите пошаговую интерактивную экскурсию по экранам или откройте описание нужной функции.
            </p>
          </div>
          <div className="tutorial-progress-box" data-testid="tutorial-progress-box">
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
              <span style={{ fontWeight: 800, fontSize: 14 }}>Прогресс знакомства</span>
              <span className="badge">{visitedIds.length} / {TUTORIAL_FEATURES.length} ({progressPct}%)</span>
            </div>
            <div className="tutorial-progress-track" aria-label="Прогресс знакомства с разделами">
              <div className="tutorial-progress-fill" style={{ width: `${progressPct}%` }} />
            </div>
            <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginTop: 6 }}>
              <button
                type="button"
                className="ghost"
                style={{ padding: "4px 10px", fontSize: 12, margin: 0 }}
                onClick={handleMarkAllVisited}
              >
                ✓ Отметить всё прочитанным
              </button>
              {visitedIds.length > 0 && (
                <button
                  type="button"
                  className="ghost"
                  style={{ padding: "4px 10px", fontSize: 12, margin: 0 }}
                  onClick={handleResetProgress}
                >
                  ↺ Сбросить прогресс
                </button>
              )}
            </div>
          </div>
        </div>

        {/* Guided Tour Track Launchers */}
        <div className="tutorial-track-grid" data-testid="tutorial-track-launchers">
          {TUTORIAL_TRACKS.map((tr) => (
            <div key={tr.id} className="tutorial-track-card">
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
                <strong style={{ fontSize: 16 }}>{tr.label}</strong>
                <span className="badge">{tr.badge}</span>
              </div>
              <p className="muted" style={{ margin: "6px 0 12px", fontSize: 13, flex: 1 }}>
                {tr.description}
              </p>
              <button
                type="button"
                data-testid={`start-tour-${tr.id}`}
                style={{ width: "100%", margin: 0 }}
                onClick={() => onStartTour({ track: tr.id, autoNavigate: true })}
              >
                ▶ Начать: {tr.label}
              </button>
            </div>
          ))}
        </div>
      </section>

      {/* Interactive Unified Learning Loop Visualizer */}
      <section className="card" data-testid="tutorial-unified-loop">
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: " baseline", flexWrap: "wrap", gap: 8 }}>
          <div>
            <h2 style={{ margin: "0 0 4px" }}>🔄 Шесть этапов обучения</h2>
            <p className="muted" style={{ margin: 0 }}>
              Все разделы платформы связаны между собой. Нажмите на этап, чтобы узнать больше.
            </p>
          </div>
          <span className="badge">Нажмите на этап</span>
        </div>

        <div className="tutorial-loop-steps" role="tablist" aria-label="Этапы обучения">
          {UNIFIED_LOOP_STAGES.map((st) => {
            const active = st.stage === activeLoopStage;
            return (
              <button
                key={st.stage}
                type="button"
                role="tab"
                aria-selected={active}
                data-testid={`loop-stage-${st.stage}`}
                className={`tutorial-loop-node${active ? " active" : ""}`}
                onClick={() => setActiveLoopStage(st.stage)}
              >
                <span className="tutorial-loop-icon">{st.icon}</span>
                <span className="tutorial-loop-title">{st.title}</span>
                <span className="tutorial-loop-sub">{st.subtitle}</span>
              </button>
            );
          })}
        </div>

        <div className="tutorial-loop-detail" data-testid="tutorial-loop-detail">
          <div style={{ flex: 1, minWidth: 240 }}>
            <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
              <span style={{ fontSize: 24 }}>{currentStageObj.icon}</span>
              <h3 style={{ margin: 0 }}>{currentStageObj.title}: {currentStageFeature.title}</h3>
              <span className="badge">{currentStageFeature.route}</span>
            </div>
            <p style={{ margin: "8px 0 6px", fontSize: 15 }}>{currentStageObj.summary}</p>
            <p className="muted" style={{ margin: 0 }}>
              <b>Зачем это нужно:</b> {currentStageFeature.whyItExists}
            </p>
          </div>
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
            <button
              type="button"
              onClick={() => {
                markVisited(currentStageFeature.id);
                onStartTour({ track: "all", stepId: currentStageFeature.id, autoNavigate: true });
              }}
            >
              🎯 Показать этот этап
            </button>
            <button
              type="button"
              className="ghost"
              onClick={() => {
                markVisited(currentStageFeature.id);
                location.hash = currentStageFeature.route;
              }}
            >
              ↗ Открыть: {currentStageFeature.title}
            </button>
          </div>
        </div>
      </section>

      {/* Pillar Filter & Search */}
      <section className="card" style={{ paddingBottom: 16 }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 12 }}>
          <h2 style={{ margin: 0 }}>🗂️ Все разделы платформы (18)</h2>
          <div style={{ minWidth: 260, flex: "0 1 360px" }}>
            <input
              type="search"
              data-testid="tutorial-search-input"
              placeholder="Поиск по разделам и описаниям"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              style={{ margin: 0 }}
            />
          </div>
        </div>

        <div className="tutorial-pillar-tabs" role="tablist" aria-label="Фильтр по разделам платформы">
          {TUTORIAL_PILLARS.map((p) => {
            const active = selectedPillar === p.id;
            return (
              <button
                key={p.id}
                type="button"
                role="tab"
                aria-selected={active}
                data-testid={`pillar-filter-${p.id}`}
                className={`tutorial-pillar-tab${active ? " active" : ""}`}
                onClick={() => setSelectedPillar(p.id)}
              >
                <span>{p.icon}</span>
                <span>{p.label}</span>
              </button>
            );
          })}
        </div>
      </section>

      {/* Feature Cards Grid */}
      <div className="tutorial-feature-grid" data-testid="tutorial-feature-grid">
        {filteredFeatures.map((feat) => {
          const isVisited = visitedIds.includes(feat.id);
          return (
            <article
              key={feat.id}
              data-testid={`tutorial-card-${feat.id}`}
              className={`card tutorial-feature-card${isVisited ? " visited" : ""}`}
            >
              <div className="tutorial-card-header">
                <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                  <span className="tutorial-card-icon" aria-hidden="true">{feat.icon}</span>
                  <div>
                    <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
                      <span className="badge">Шаг {feat.stepNumber}</span>
                      <span className="badge" style={{ opacity: 0.85 }}>{feat.pillarLabel}</span>
                      {isVisited && (
                        <span className="badge" style={{ background: "var(--success)", color: "#fff" }}>
                          ✓ Изучено
                        </span>
                      )}
                    </div>
                    <h3 style={{ margin: "4px 0 0" }}>{feat.title}</h3>
                  </div>
                </div>
                <code className="tutorial-route-pill">{feat.route}</code>
              </div>

              <p className="tutorial-tagline">{feat.tagline}</p>

              <div className="tutorial-explain-block">
                <div className="tutorial-explain-item">
                  <strong>⚙️ Что делает раздел:</strong>
                  <p>{feat.whatItIs}</p>
                </div>
                <div className="tutorial-explain-item why">
                  <strong>💡 Зачем он нужен:</strong>
                  <p>{feat.whyItExists}</p>
                </div>
              </div>

              <div className="tutorial-howto">
                <strong style={{ fontSize: 13, display: "block", marginBottom: 4 }}>▶️ Как пользоваться:</strong>
                <ol style={{ margin: 0, paddingInlineStart: 18, fontSize: 13, lineHeight: 1.5 }}>
                  {feat.howToUse.map((step, i) => (
                    <li key={i}>{step}</li>
                  ))}
                </ol>
              </div>

              <div className="tutorial-cap-row">
                {feat.capabilities.map((cap) => (
                  <span key={cap} className="tutorial-cap-chip">{cap}</span>
                ))}
              </div>

              <p className="muted" style={{ margin: "6px 0 12px", fontSize: 12 }}>
                🔗 <b>Связь с обучением:</b> {feat.connectsTo}
              </p>

              <div className="tutorial-card-actions">
                <button
                  type="button"
                  data-testid={`tour-step-btn-${feat.id}`}
                  onClick={() => {
                    markVisited(feat.id);
                    onStartTour({ track: "all", stepId: feat.id, autoNavigate: true });
                  }}
                >
                  🎯 Показать экран
                </button>
                <button
                  type="button"
                  className="ghost"
                  data-testid={`open-route-btn-${feat.id}`}
                  onClick={() => {
                    markVisited(feat.id);
                    location.hash = feat.route;
                  }}
                >
                  ↗ Открыть раздел
                </button>
              </div>
            </article>
          );
        })}
      </div>

      {filteredFeatures.length === 0 && (
        <div className="card" style={{ textAlign: "center", padding: 32 }}>
          <h3>Ничего не найдено</h3>
          <p className="muted">Измените запрос или выберите другой раздел.</p>
          <button
            type="button"
            onClick={() => {
              setSelectedPillar("all");
              setSearchQuery("");
            }}
          >
            Показать все 18 разделов
          </button>
        </div>
      )}
    </div>
  );
}

export interface PlatformTourOverlayProps {
  active: boolean;
  track: TutorialTrackId;
  currentStepId: string;
  autoNavigate: boolean;
  onChangeStep: (stepId: string, navigateNow?: boolean) => void;
  onChangeTrack: (track: TutorialTrackId) => void;
  onToggleAutoNavigate: () => void;
  onClose: () => void;
}

export function PlatformTourOverlay({
  active,
  track,
  currentStepId,
  autoNavigate,
  onChangeStep,
  onChangeTrack,
  onToggleAutoNavigate,
  onClose,
}: PlatformTourOverlayProps) {
  const [minimized, setMinimized] = useState(false);

  const stepsForTrack = useMemo(() => {
    const filtered = TUTORIAL_FEATURES.filter((f) => f.tracks.includes(track));
    return filtered.length > 0 ? filtered : TUTORIAL_FEATURES;
  }, [track]);

  const currentIndex = useMemo(() => {
    const idx = stepsForTrack.findIndex((s) => s.id === currentStepId);
    return idx >= 0 ? idx : 0;
  }, [stepsForTrack, currentStepId]);

  const step = stepsForTrack[currentIndex] ?? stepsForTrack[0]!;

  // Mark visited & pulse target area when step changes
  useEffect(() => {
    if (!active || !step) return;
    const visited = loadVisitedIds();
    if (!visited.includes(step.id)) {
      saveVisitedIds([...visited, step.id]);
      window.dispatchEvent(new Event("saitory:tutorial-visited-updated"));
    }

    const timer = window.setTimeout(() => {
      const sel = step.highlightSelector || "main";
      const el = document.querySelector(sel) as HTMLElement | null;
      if (el) {
        el.classList.add("tutorial-spotlight-pulse");
        setTimeout(() => el.classList.remove("tutorial-spotlight-pulse"), 1800);
      }
    }, 180);
    return () => window.clearTimeout(timer);
  }, [active, step]);

  if (!active || !step) return null;

  if (minimized) {
    return (
      <div className="tutorial-overlay-pill" data-testid="tutorial-overlay-minimized">
        <span>
          🎓 <b>Шаг {currentIndex + 1}/{stepsForTrack.length}:</b> {step.icon} {step.title}
        </span>
        <button
          type="button"
          style={{ padding: "4px 12px", fontSize: 13, margin: 0 }}
          onClick={() => setMinimized(false)}
        >
          Развернуть экскурсию ▴
        </button>
        <button
          type="button"
          className="ghost"
          style={{ padding: "4px 10px", fontSize: 13, margin: 0 }}
          onClick={onClose}
          aria-label="Закрыть экскурсию"
        >
          ✕
        </button>
      </div>
    );
  }

  const prevStep = currentIndex > 0 ? stepsForTrack[currentIndex - 1] : null;
  const nextStep = currentIndex < stepsForTrack.length - 1 ? stepsForTrack[currentIndex + 1] : null;
  const pct = Math.round(((currentIndex + 1) / stepsForTrack.length) * 100);

  return (
    <aside
      className="tutorial-coach-overlay"
      data-testid="platform-tour-overlay"
      aria-label="Интерактивная экскурсия по платформе"
    >
      {/* Top Bar */}
      <div className="tutorial-coach-header">
        <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
          <span className="badge" style={{ background: "var(--mor)", color: "var(--on-mor)" }}>
            🎓 Экскурсия {currentIndex + 1} / {stepsForTrack.length}
          </span>
          <span className="badge">{step.pillarLabel}</span>
          <code className="tutorial-route-pill">{step.route}</code>
        </div>
        <div style={{ display: "flex", alignItems: "center", gap: 4 }}>
          <button
            type="button"
            className="ghost"
            style={{ padding: "3px 9px", fontSize: 12, margin: 0 }}
            onClick={() => setMinimized(true)}
            title="Свернуть панель, чтобы пользоваться экраном"
          >
            _ Свернуть
          </button>
          <button
            type="button"
            className="ghost"
            data-testid="tour-close-btn"
            style={{ padding: "3px 9px", fontSize: 12, margin: 0 }}
            onClick={onClose}
            title="Закрыть экскурсию"
          >
            ✕ Закрыть
          </button>
        </div>
      </div>

      {/* Progress bar */}
      <div className="tutorial-progress-track" style={{ margin: "6px 0 10px" }}>
        <div className="tutorial-progress-fill" style={{ width: `${pct}%` }} />
      </div>

      {/* Track & Step Switcher Row */}
      <div style={{ display: "flex", gap: 8, marginBottom: 10, flexWrap: "wrap" }}>
        <select
          aria-label="Выберите маршрут экскурсии"
          data-testid="tour-track-select"
          value={track}
          onChange={(e) => onChangeTrack(e.target.value as TutorialTrackId)}
          style={{ flex: "1 1 140px", padding: "5px 8px", fontSize: 13, margin: 0 }}
        >
          {TUTORIAL_TRACKS.map((t) => (
            <option key={t.id} value={t.id}>
              {t.label} ({t.badge})
            </option>
          ))}
        </select>

        <select
          aria-label="Перейти к шагу экскурсии"
          data-testid="tour-step-select"
          value={step.id}
          onChange={(e) => onChangeStep(e.target.value, autoNavigate)}
          style={{ flex: "1.4 1 180px", padding: "5px 8px", fontSize: 13, margin: 0 }}
        >
          {stepsForTrack.map((s, idx) => (
            <option key={s.id} value={s.id}>
              {idx + 1}. {s.icon} {s.title}
            </option>
          ))}
        </select>
      </div>

      {/* Main Feature Explanation */}
      <div className="tutorial-coach-body">
        <h3 style={{ margin: "0 0 4px", fontSize: 18 }}>
          {step.icon} {step.title}
        </h3>
        <p style={{ margin: "0 0 8px", fontWeight: 600, fontSize: 13, color: "var(--mor)" }}>
          {step.tagline}
        </p>

        <div className="tutorial-coach-section">
          <strong>⚙️ Что это за раздел:</strong>
          <p>{step.whatItIs}</p>
        </div>

        <div className="tutorial-coach-section why">
          <strong>💡 Зачем он нужен:</strong>
          <p>{step.whyItExists}</p>
        </div>

        <div className="tutorial-coach-section">
          <strong>▶️ Попробуйте на этом экране:</strong>
          <ol style={{ margin: "4px 0 0", paddingInlineStart: 18, fontSize: 13, lineHeight: 1.45 }}>
            {step.howToUse.map((h, i) => (
              <li key={i}>{h}</li>
            ))}
          </ol>
        </div>

        <p className="muted" style={{ margin: "8px 0 0", fontSize: 12 }}>
          🔗 <b>Связь с обучением:</b> {step.connectsTo}
        </p>
      </div>

      {/* Controls Footer */}
      <div className="tutorial-coach-footer">
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8, flexWrap: "wrap", marginBottom: 8 }}>
          <label style={{ display: "inline-flex", alignItems: "center", gap: 6, fontSize: 12, cursor: "pointer" }}>
            <input
              type="checkbox"
              checked={autoNavigate}
              onChange={onToggleAutoNavigate}
              style={{ width: 15, height: 15, margin: 0 }}
            />
            Открывать раздел при переходе к шагу
          </label>
          <div style={{ display: "flex", gap: 6 }}>
            <button
              type="button"
              className="ghost"
              style={{ padding: "4px 10px", fontSize: 12, margin: 0 }}
              onClick={() => {
                location.hash = step.route;
              }}
            >
              ↗ Перейти: {step.route}
            </button>
            <button
              type="button"
              className="ghost"
              style={{ padding: "4px 10px", fontSize: 12, margin: 0 }}
              onClick={() => {
                location.hash = "#/tutorial";
              }}
            >
              📖 Все разделы
            </button>
          </div>
        </div>

        <div style={{ display: "flex", gap: 8 }}>
          <button
            type="button"
            className="ghost"
            data-testid="tour-prev-btn"
            disabled={!prevStep}
            style={{ flex: 1, margin: 0, padding: "8px 12px", fontSize: 14 }}
            onClick={() => prevStep && onChangeStep(prevStep.id, autoNavigate)}
          >
            ← Назад
          </button>
          {nextStep ? (
            <button
              type="button"
              data-testid="tour-next-btn"
              title={`Далее: ${nextStep.title}`}
              style={{ flex: 1.4, margin: 0, padding: "8px 14px", fontSize: 14 }}
              onClick={() => onChangeStep(nextStep.id, autoNavigate)}
            >
              Далее ({currentIndex + 2}/{stepsForTrack.length}) →
            </button>
          ) : (
            <button
              type="button"
              data-testid="tour-finish-btn"
              style={{ flex: 1.4, margin: 0, padding: "8px 14px", fontSize: 14, background: "var(--success)" }}
              onClick={() => {
                onClose();
                location.hash = "#/tutorial";
              }}
            >
              ✓ Завершить экскурсию
            </button>
          )}
        </div>
      </div>
    </aside>
  );
}
