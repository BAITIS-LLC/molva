/**
 * Launch Package 2A: 3 Flagship Day-1 Curriculum Tracks
 *  1. track-code-mage («Код-Маг: Full-Stack Web, SQL & AI Инжиниринг»)
 *  2. track-visual-architect («Визуал: UI/UX Дизайн, Композиция, 3D и Моушн»)
 *  3. track-sound-narrator («Звукарь и Нарратор: Саунд-дизайн, Афробитс/OST и Сторителлинг»)
 */

import type { Course, CourseLesson, CourseSection, CourseStore, Enrollment } from "./courses";
import type { HeroCreativeClassId, PartnerMissionsEconomyStore } from "./partner-missions";
import { dropKnowledgeCard, verifyUnitCard, type CollectionStore, type UnitCard } from "./rpg";
import type { Region } from "./store";

export type FlagshipTrackId = "track-code-mage" | "track-visual-architect" | "track-sound-narrator";

export interface FlagshipInteractiveMoment {
  id: string;
  atSec: number;
  kind: "code_sandbox" | "socratic_check" | "rhythm_tap" | "visual_critique";
  prompt: string;
  expectedOutcome: string;
}

export interface FlagshipLessonSpec {
  id: string;
  ordinal: number;
  title: string;
  durationSec: number;
  packageUri: string;
  sectionId: string;
  summary: string;
  gateTask: string;
  criteria: string[];
  interactiveMoments: FlagshipInteractiveMoment[];
  curriculumTags: Record<string, string>;
}

export interface FlagshipStarterCardTemplate {
  unitId: string;
  title: string;
  lessonId: string;
}

export interface FlagshipTrackSpec {
  id: FlagshipTrackId;
  trackId: FlagshipTrackId;
  courseId: string;
  title: string;
  subtitle: string;
  description: string;
  primaryClass: HeroCreativeClassId;
  secondaryClass: HeroCreativeClassId;
  regionCode: Region;
  creationToTheoryRatio: string;
  sections: CourseSection[];
  lessons: FlagshipLessonSpec[];
  starterCardTemplates: FlagshipStarterCardTemplate[];
  linkedPartnerMissionIds: string[];
  updatedAt: number;
}

export const FLAGSHIP_DAY1_TRACKS: FlagshipTrackSpec[] = [
  {
    id: "track-code-mage",
    trackId: "track-code-mage",
    courseId: "course-flagship-code-mage",
    title: "Код-Маг: Full-Stack Web, SQL & AI Инжиниринг",
    subtitle: "6 практических модулей (70% кода / 30% теории): React, SQL, Безопасность API, Офлайн-очереди и Аудит ИИ",
    description:
      "Флагманский трек Фазы 1 для будущих Full-Stack и AI-инженеров: от реактивных компонентов и индексации БД до защищённых вебхуков и офлайн-синхронизации для развивающихся рынков.",
    primaryClass: "code_mage",
    secondaryClass: "producer",
    regionCode: "in",
    creationToTheoryRatio: "70% созидания / 30% теории",
    sections: [
      { id: "sec-cm-1", ordinal: 1, title: "Ядро Web и Реляционных Данных" },
      { id: "sec-cm-2", ordinal: 2, title: "Надёжность, Офлайн и ИИ-Аудит в Продакшене" },
    ],
    lessons: [
      {
        id: "les-cm-1-react-state",
        ordinal: 1,
        title: "React State & Hooks: Реактивный интерфейс без лишних ререндеров",
        durationSec: 1200,
        packageUri: "saitory://packages/flagship/code-mage/les-1",
        sectionId: "sec-cm-1",
        summary: "Управление состоянием через useState/useMemo, однонаправленный поток данных и чистые функции рендера.",
        gateTask: "Реализовать компонент корзины микро-платежей с детерминированным пересчётом итоговой суммы и скидки.",
        criteria: ["Иммутабельное обновление состояния", "Отсутствие мутаций входных пропсов", "Корректная обработка пустого списка"],
        interactiveMoments: [
          { id: "mom-cm-1a", atSec: 180, kind: "socratic_check", prompt: "Почему мутация массива напрямую через push не вызывает ререндер?", expectedOutcome: "Object.is сравнение ссылок" },
          { id: "mom-cm-1b", atSec: 540, kind: "code_sandbox", prompt: "Напишите чистую функцию calcCartTotal(items)", expectedOutcome: "Проходит 3 тест-кейса" },
        ],
        curriculumTags: { track: "code_mage", skill: "react_hooks" },
      },
      {
        id: "les-cm-2-sql-joins",
        ordinal: 2,
        title: "SQL Joins & Indexing: Оптимизация запросов и планов выполнения",
        durationSec: 1350,
        packageUri: "saitory://packages/flagship/code-mage/les-2",
        sectionId: "sec-cm-1",
        summary: "INNER/LEFT JOIN, агрегация GROUP BY и составные B-Tree индексы для быстрых выборок.",
        gateTask: "Написать SQL-запрос выборки топ-учеников по сумме XP с фильтрацией активных курсов.",
        criteria: ["Корректный JOIN таблиц", "Точная фильтрация WHERE", "Группировка и сортировка без дублей"],
        interactiveMoments: [
          { id: "mom-cm-2a", atSec: 240, kind: "code_sandbox", prompt: "Выполните SELECT с JOIN и WHERE в безопасном SQL-раннере", expectedOutcome: "Возвращает отфильтрованные строки" },
          { id: "mom-cm-2b", atSec: 610, kind: "socratic_check", prompt: "В каком порядке поля должны идти в составном индексе (student_id, status)?", expectedOutcome: "Сначала поле с высокой селективностью равенства" },
        ],
        curriculumTags: { track: "code_mage", skill: "sql_indexing" },
      },
      {
        id: "les-cm-3-rest-auth",
        ordinal: 3,
        title: "REST/Auth Security: Идемпотентность, HMAC-вебхуки и защита от IDOR",
        durationSec: 1260,
        packageUri: "saitory://packages/flagship/code-mage/les-3",
        sectionId: "sec-cm-1",
        summary: "Проверка прав доступа на уровне объекта, криптографическая верификация HMAC-SHA256 и ключи идемпотентности.",
        gateTask: "Защитить эндпоинт приёма платежей проверкой подписи HMAC-SHA256 и защитой от повторной обработки eventId.",
        criteria: ["Сравнение HMAC в постоянное время", "Отклонение поддельных подписей (401)", "Идемпотентный ответ при дубле eventId"],
        interactiveMoments: [
          { id: "mom-cm-3a", atSec: 300, kind: "socratic_check", prompt: "Что произойдёт, если платёжный шлюз пришлёт один и тот же вебхук дважды?", expectedOutcome: "Ключ идемпотентности предотвратит двойное списание" },
          { id: "mom-cm-3b", atSec: 690, kind: "code_sandbox", prompt: "Проверьте константное время сравнения HMAC-подписи", expectedOutcome: "Защита от timing attack" },
        ],
        curriculumTags: { track: "code_mage", skill: "rest_security" },
      },
      {
        id: "les-cm-4-offline-queues",
        ordinal: 4,
        title: "Async Queues & Offline Sync: Устойчивость к обрывам связи и отключениям света",
        durationSec: 1320,
        packageUri: "saitory://packages/flagship/code-mage/les-4",
        sectionId: "sec-cm-2",
        summary: "Локальная очередь событий в IndexedDB/Storage, экспоненциальный backoff и бесконфликтное слияние пакетов.",
        gateTask: "Спроектировать дедупликацию батча офлайн-ответов ученика после восстановления сети.",
        criteria: ["Сохранение порядка событий по timestamp", "Идемпотентное слияние батча", "Нулевая потеря черновиков при обрыве"],
        interactiveMoments: [
          { id: "mom-cm-4a", atSec: 420, kind: "code_sandbox", prompt: "Отфильтруйте дубликаты пакетов синхронизации по batchId", expectedOutcome: "Уникальный список событий" },
          { id: "mom-cm-4b", atSec: 780, kind: "socratic_check", prompt: "Зачем нужен экспоненциальный backoff при восстановлении сети после блекаута?", expectedOutcome: "Предотвращает лавинообразную перегрузку сервера" },
        ],
        curriculumTags: { track: "code_mage", skill: "offline_sync" },
      },
      {
        id: "les-cm-5-prompt-audit",
        ordinal: 5,
        title: "Prompt Engineering & Hallucination Audit: Критическая верификация ИИ-кода",
        durationSec: 1140,
        packageUri: "saitory://packages/flagship/code-mage/les-5",
        sectionId: "sec-cm-2",
        summary: "Обнаружение выдуманных API в ответах LLM, проверка граничных условий и защита от prompt injection.",
        gateTask: "Найти и исправить 3 скрытые ошибки и галлюцинацию метода в сгенерированном ИИ алгоритме маршрутизации.",
        criteria: ["Выявлен несуществующий метод API", "Добавлена проверка пустого входа", "Покрытие граничных случаев тестами"],
        interactiveMoments: [
          { id: "mom-cm-5a", atSec: 360, kind: "socratic_check", prompt: "Почему нельзя принимать код ИИ без запуска в песочнице с граничными тестами?", expectedOutcome: "ИИ может галлюцинировать методы и пропускать edge cases" },
          { id: "mom-cm-5b", atSec: 710, kind: "code_sandbox", prompt: "Исправьте галлюцинацию метода в функции расчёта маршрута", expectedOutcome: "Все граничные тесты зелёные" },
        ],
        curriculumTags: { track: "code_mage", skill: "ai_audit" },
      },
      {
        id: "les-cm-6-fintech-capstone",
        ordinal: 6,
        title: "Capstone FinTech Micro-App: Защищённый микро-кошелёк с Process Proof",
        durationSec: 1800,
        packageUri: "saitory://packages/flagship/code-mage/les-6",
        sectionId: "sec-cm-2",
        summary: "Сборка полного микро-приложения: SQL-баланс, HMAC-вебхук пополнения, офлайн-очередь и устная защита архитектуры.",
        gateTask: "Сдать рабочий прототип FinTech микро-кошелька с историей коммитов Process Proof и пройти 60-секундную защиту.",
        criteria: ["Код проходит автотесты в песочнице <= 2.5с", "Целостность Process Proof >= 85/100", "Успешная защита граничного условия"],
        interactiveMoments: [
          { id: "mom-cm-6a", atSec: 600, kind: "code_sandbox", prompt: "Финальная проверка транзакционного инварианта кошелька", expectedOutcome: "Баланс неотрицателен и точен" },
          { id: "mom-cm-6b", atSec: 1080, kind: "socratic_check", prompt: "Как защитить микро-кошелёк от гонки запросов (race condition) при списании?", expectedOutcome: "Атомарная транзакция и проверка баланса в UPDATE" },
        ],
        curriculumTags: { track: "code_mage", skill: "fintech_capstone" },
      },
    ],
    starterCardTemplates: [
      { unitId: "unit-cm-react-hooks", title: "Чистые React-хуки и иммутабельный стейт", lessonId: "les-cm-1-react-state" },
      { unitId: "unit-cm-sql-index", title: "SQL JOIN и составной B-Tree индекс", lessonId: "les-cm-2-sql-joins" },
      { unitId: "unit-cm-rest-hmac", title: "HMAC-SHA256 подпись и идемпотентность", lessonId: "les-cm-3-rest-auth" },
      { unitId: "unit-cm-offline-queue", title: "Офлайн-очередь синхронизации без потерь", lessonId: "les-cm-4-offline-queues" },
    ],
    linkedPartnerMissionIds: ["mission-paystack-offline-pos", "mission-startup-landing-lagos"],
    updatedAt: 1762350000000,
  },
  {
    id: "track-visual-architect",
    trackId: "track-visual-architect",
    courseId: "course-flagship-visual-architect",
    title: "Визуал: UI/UX Дизайн, Композиция, 3D и Моушн",
    subtitle: "6 практических модулей (70% дизайна / 30% теории): Сетки, Контраст WCAG, Mobile-First UI, 3D Силуэт и Моушн",
    description:
      "Флагманский трек Фазы 1 для UI/UX-архитекторов, 2D/3D-художников и моушн-дизайнеров: создание выразительных и доступных интерфейсов, работающих даже на бюджетных экранах.",
    primaryClass: "visual_architect",
    secondaryClass: "narrator",
    regionCode: "in",
    creationToTheoryRatio: "70% созидания / 30% теории",
    sections: [
      { id: "sec-va-1", ordinal: 1, title: "Композиция, Доступность и Mobile-First Системы" },
      { id: "sec-va-2", ordinal: 2, title: "3D-Свет, Моушн-Динамика и Дизайн-Система" },
    ],
    lessons: [
      {
        id: "les-va-1-hierarchy-grids",
        ordinal: 1,
        title: "Visual Hierarchy & Grids: Модульные сетки и управление вниманием",
        durationSec: 1140,
        packageUri: "saitory://packages/flagship/visual-architect/les-1",
        sectionId: "sec-va-1",
        summary: "Правило 8px-шага, 12-колоночные и мобильные 4-колоночные сетки, фокусные точки и ритм отступов.",
        gateTask: "Сверстать макет главного экрана образовательного хаба по модульной сетке 8px с чёткой иерархией 3 уровней.",
        criteria: ["Выравнивание по базовой сетке 8px", "Соблюдение визуальной иерархии H1/H2/Body", "Баланс пустого пространства (whitespace)"],
        interactiveMoments: [
          { id: "mom-va-1a", atSec: 210, kind: "visual_critique", prompt: "Найдите нарушение модульной сетки на карточке миссии", expectedOutcome: "Исправлен отступ до кратного 8px" },
          { id: "mom-va-1b", atSec: 520, kind: "socratic_check", prompt: "Какой элемент первым притягивает взгляд и почему?", expectedOutcome: "Выделен главный CTA за счёт размера и контраста" },
        ],
        curriculumTags: { track: "visual_architect", skill: "grids_hierarchy" },
      },
      {
        id: "les-va-2-color-contrast",
        ordinal: 2,
        title: "Color Harmony & Accessibility Contrast: Палитры WCAG AAA и дальтонизм",
        durationSec: 1200,
        packageUri: "saitory://packages/flagship/visual-architect/les-2",
        sectionId: "sec-va-1",
        summary: "Контрастность >= 4.5:1 (AA) и >= 7:1 (AAA), безопасные палитры для дейтеранопии/протанопии и семантические токены.",
        gateTask: "Подобрать цветовую схему интерфейса с контрастом >= 7.0 и проверить читаемость в режиме дейтеранопии.",
        criteria: ["Контраст основного текста >= 7.0:1", "Дублирование цветовых статусов иконками", "Корректная работа в теме High-Contrast"],
        interactiveMoments: [
          { id: "mom-va-2a", atSec: 300, kind: "visual_critique", prompt: "Проверьте коэффициент контраста кнопки действия на ярком солнце", expectedOutcome: "Contrast ratio >= 7.1" },
          { id: "mom-va-2b", atSec: 640, kind: "socratic_check", prompt: "Как отличить ошибку от успеха без опоры только на красный/зелёный цвет?", expectedOutcome: "Использованы иконки и текстовые метки" },
        ],
        curriculumTags: { track: "visual_architect", skill: "wcag_color" },
      },
      {
        id: "les-va-3-emerging-mobile-ui",
        ordinal: 3,
        title: "Mobile-First Emerging Market UI: Дизайн для 2–3 ГБ RAM и маленьких экранов",
        durationSec: 1260,
        packageUri: "saitory://packages/flagship/visual-architect/les-3",
        sectionId: "sec-va-1",
        summary: "Зоны досягаемости большого пальца (48x48dp), лёгкие SVG вместо тяжёлых растров и понятные офлайн-индикаторы.",
        gateTask: "Спроектировать экран быстрой оплаты и офлайн-очереди для экрана 360x640 с весом всех SVG-ассетов < 25 КБ.",
        criteria: ["Тач-мишени >= 48x48dp", "Суммарный размер векторных иконок < 25 КБ", "Наглядный статус офлайн-синхронизации"],
        interactiveMoments: [
          { id: "mom-va-3a", atSec: 360, kind: "socratic_check", prompt: "Почему векторные SVG предпочтительнее PNG-спрайтов на дешёвых смартфонах?", expectedOutcome: "Малый вес в КБ и чёткость на любом DPI" },
          { id: "mom-va-3b", atSec: 720, kind: "visual_critique", prompt: "Проверьте размер области нажатия нижних кнопок навигации", expectedOutcome: "Все интерактивные зоны >= 48x48dp" },
        ],
        curriculumTags: { track: "visual_architect", skill: "mobile_first_ui" },
      },
      {
        id: "les-va-4-3d-silhouette-vrm",
        ordinal: 4,
        title: "3D Silhouette & VRM Lighting: Читаемый силуэт персонажа и бюджет полигонов",
        durationSec: 1380,
        packageUri: "saitory://packages/flagship/visual-architect/les-4",
        sectionId: "sec-va-2",
        summary: "Проверка 3D-модели в чёрном силуэте, трёхточечное освещение (Key/Fill/Rim) и оптимизация под <= 3000 треугольников.",
        gateTask: "Настроить силуэт и Rim-контровой свет для VRM-аватара наставника при бюджете <= 2500 полигонов.",
        criteria: ["Узнаваемый силуэт при заливке #000", "Полигонаж <= 2500 tris", "Контровой свет отделяет фигуру от фона"],
        interactiveMoments: [
          { id: "mom-va-4a", atSec: 450, kind: "visual_critique", prompt: "Проверьте 3D-модель в Silhouette Inspector", expectedOutcome: "PolyCount в рамках мобильного бюджета" },
          { id: "mom-va-4b", atSec: 810, kind: "socratic_check", prompt: "Зачем нужен Rim-источник света позади 3D-персонажа на тёмном фоне?", expectedOutcome: "Отделяет контур фигуры от тёмного окружения" },
        ],
        curriculumTags: { track: "visual_architect", skill: "3d_silhouette" },
      },
      {
        id: "les-va-5-motion-vfx",
        ordinal: 5,
        title: "Motion Keyframes & Shorts VFX: Кривые Безье, тайминг и микро-анимации",
        durationSec: 1200,
        packageUri: "saitory://packages/flagship/visual-architect/les-5",
        sectionId: "sec-va-2",
        summary: "12 принципов анимации в UI, cubic-bezier кривые ускорения, уважение к prefers-reduced-motion и 60 FPS.",
        gateTask: "Создать анимацию раскрытия карточки знаний с cubic-bezier и мгновенным фоллбэком для prefers-reduced-motion.",
        criteria: ["Плавность 60 FPS (только transform/opacity)", "Естественная кривая easing", "Поддержка prefers-reduced-motion"],
        interactiveMoments: [
          { id: "mom-va-5a", atSec: 300, kind: "visual_critique", prompt: "Сравните линейную анимацию и ease-out cubic-bezier", expectedOutcome: "Выбрана физически естественная кривая" },
          { id: "mom-va-5b", atSec: 690, kind: "socratic_check", prompt: "Какие CSS-свойства не вызывают дорогой Layout Reflow на мобильном GPU?", expectedOutcome: "transform и opacity" },
        ],
        curriculumTags: { track: "visual_architect", skill: "motion_keyframes" },
      },
      {
        id: "les-va-6-brand-kit-capstone",
        ordinal: 6,
        title: "Capstone Brand & App Kit: Полная дизайн-система и интерактивный прототип",
        durationSec: 1800,
        packageUri: "saitory://packages/flagship/visual-architect/les-6",
        sectionId: "sec-va-2",
        summary: "Финальная сборка UI-кита, токенов цвета/типографики, 3D-маскота и презентация с Process Proof.",
        gateTask: "Защитить полный Brand & UI Kit партнёрского приложения с проверкой доступности WCAG AAA.",
        criteria: ["Полный набор дизайн-токенов", "Прохождение автопроверки контраста и сетки", "Подписанная лицензия автора CC-BY-4.0"],
        interactiveMoments: [
          { id: "mom-va-6a", atSec: 540, kind: "visual_critique", prompt: "Финальный аудит дизайн-системы в Cloud Inspector", expectedOutcome: "Оценка >= 90/100" },
          { id: "mom-va-6b", atSec: 1020, kind: "socratic_check", prompt: "Обоснуйте выбор палитры и модульной сетки для защиты перед заказчиком", expectedOutcome: "Записан аргументированный ответ" },
        ],
        curriculumTags: { track: "visual_architect", skill: "brand_kit_capstone" },
      },
    ],
    starterCardTemplates: [
      { unitId: "unit-va-grid-system", title: "Модульная сетка 8px и визуальная иерархия", lessonId: "les-va-1-hierarchy-grids" },
      { unitId: "unit-va-wcag-contrast", title: "Гармония цвета и контраст WCAG AAA (7:1)", lessonId: "les-va-2-color-contrast" },
      { unitId: "unit-va-3d-silhouette", title: "3D-силуэт и трёхточечный Rim-свет", lessonId: "les-va-4-3d-silhouette-vrm" },
      { unitId: "unit-va-motion-curve", title: "Кривые Безье и 60 FPS микро-моушн", lessonId: "les-va-5-motion-vfx" },
    ],
    linkedPartnerMissionIds: ["mission-manila-vector-ui", "mission-shenzhen-3d-shader"],
    updatedAt: 1762350000000,
  },
  {
    id: "track-sound-narrator",
    trackId: "track-sound-narrator",
    courseId: "course-flagship-sound-narrator",
    title: "Звукарь и Нарратор: Саунд-дизайн, Афробитс/OST и Сторителлинг",
    subtitle: "6 практических модулей (70% звука и текста / 30% теории): Ритм, EQ/Компрессия, SFX, Нарратив и Ветвящиеся диалоги",
    description:
      "Флагманский трек Фазы 1 для саунд-дизайнеров, композиторов и нарративных сценаристов: создание полиритмичных лупов, чистого сведения, игровых SFX и нелинейных историй.",
    primaryClass: "sound_alchemist",
    secondaryClass: "narrator",
    regionCode: "global",
    creationToTheoryRatio: "70% созидания / 30% теории",
    sections: [
      { id: "sec-sn-1", ordinal: 1, title: "Ритмика, Частотный Баланс и Интерактивный Саунд-Дизайн" },
      { id: "sec-sn-2", ordinal: 2, title: "Драматургия Мира, Ветвящиеся Диалоги и Сборка Аудио-Пака" },
    ],
    lessons: [
      {
        id: "les-sn-1-rhythm-sequencer",
        ordinal: 1,
        title: "Rhythm & Step-Sequencing (Afrobeats/Lo-Fi): Полиритмия и грув в DAW-lite",
        durationSec: 1140,
        packageUri: "saitory://packages/flagship/sound-narrator/les-1",
        sectionId: "sec-sn-1",
        summary: "Построение 16-шаговых паттернов, синкопа, клаве 3-2 в Afrobeats и свинговое смещение в Lo-Fi.",
        gateTask: "Собрать 16-шаговый полиритмичный паттерн ударных и перкуссии (108 BPM) без клиппинга.",
        criteria: ["Устойчивый грув и синкопирование", "Согласованность бочки и баса", "Экспорт легковесного паттерна"],
        interactiveMoments: [
          { id: "mom-sn-1a", atSec: 200, kind: "rhythm_tap", prompt: "Отстучите синкопированный паттерн шестнадцатыми в секвенсоре", expectedOutcome: "Попадание в долю +/- 35 мс" },
          { id: "mom-sn-1b", atSec: 540, kind: "socratic_check", prompt: "Как пауза перед сильной долей усиливает ощущение грува?", expectedOutcome: "Создаёт ритмическое ожидание и контраст" },
        ],
        curriculumTags: { track: "sound_alchemist", skill: "rhythm_sequencer" },
      },
      {
        id: "les-sn-2-eq-compression",
        ordinal: 2,
        title: "Frequency Balance & EQ/Compression: Чистый микс и запас по громкости (Headroom)",
        durationSec: 1260,
        packageUri: "saitory://packages/flagship/sound-narrator/les-2",
        sectionId: "sec-sn-1",
        summary: "Срез саб-гула (High-Pass), разделение частотных ниш голоса и инструментов, мягкая компрессия и -6 dB headroom.",
        gateTask: "Свести голосовой рассказ и фоновый синт-луп так, чтобы речь читалась на динамике бюджетного телефона.",
        criteria: ["Запас по пикам (Headroom) >= 3.5 dB", "Отсутствие конфликта частот на 200–400 Гц", "Разборчивость голоса на моно-динамике"],
        interactiveMoments: [
          { id: "mom-sn-2a", atSec: 340, kind: "socratic_check", prompt: "Зачем проверять сведение в моно-режиме перед публикацией урока?", expectedOutcome: "Большинство учеников слушают с моно-динамика смартфона" },
          { id: "mom-sn-2b", atSec: 710, kind: "rhythm_tap", prompt: "Настройте порог компрессора и High-Pass фильтр для чистого голоса", expectedOutcome: "Пики не превышают -6 dB" },
        ],
        curriculumTags: { track: "sound_alchemist", skill: "eq_compression" },
      },
      {
        id: "les-sn-3-interactive-sfx",
        ordinal: 3,
        title: "Interactive Game/Film SFX: Слоистый синтез звуковых эффектов и Foley",
        durationSec: 1200,
        packageUri: "saitory://packages/flagship/sound-narrator/les-3",
        sectionId: "sec-sn-1",
        summary: "Три фазы звукового эффекта (Attack / Body / Tail), рандомизация питча и эмоциональная обратная связь в UI.",
        gateTask: "Создать набор из 4 интерактивных SFX (открытие карты, критический ответ, исцеление у костра, победа).",
        criteria: ["Чёткая атака (Attack) без задержки", "Вариативность питча против усталости слуха", "Длительность UI-эффектов <= 800 мс"],
        interactiveMoments: [
          { id: "mom-sn-3a", atSec: 280, kind: "rhythm_tap", prompt: "Синхронизируйте удар SFX с кадром вспышки карты", expectedOutcome: "Точная синхронизация с визуальным событием" },
          { id: "mom-sn-3b", atSec: 620, kind: "socratic_check", prompt: "Зачем слегка варьировать высоту тона (pitch) при повторных кликах?", expectedOutcome: "Убирает эффект механического пулемёта и усталость слуха" },
        ],
        curriculumTags: { track: "sound_alchemist", skill: "interactive_sfx" },
      },
      {
        id: "les-sn-4-narrative-arc",
        ordinal: 4,
        title: "Narrative Arc & Worldbuilding: Структура экспедиции и культурно-уважительный лор",
        durationSec: 1200,
        packageUri: "saitory://packages/flagship/sound-narrator/les-4",
        sectionId: "sec-sn-2",
        summary: "Драматургическая дуга (Зов → Испытание → Озарение → Возвращение), живые детали мира и этика мультикультурного сторителлинга.",
        gateTask: "Написать лор-бриф игровой локации и персонажа-проводника с ясными ставками и учебной метафорой.",
        criteria: ["Ясный конфликт и мотивация героя", "Интеграция учебной задачи в сюжет", "Уважительный тон без стереотипов"],
        interactiveMoments: [
          { id: "mom-sn-4a", atSec: 320, kind: "socratic_check", prompt: "Как связать механику босса с реальным жизненным применением навыка?", expectedOutcome: "Победа над боссом требует применения изученного принципа" },
          { id: "mom-sn-4b", atSec: 700, kind: "visual_critique", prompt: "Проверьте карточку персонажа на наличие конкретной мотивации и детали мира", expectedOutcome: "Мотивация и деталь мира явно прописаны" },
        ],
        curriculumTags: { track: "narrator", skill: "narrative_worldbuilding" },
      },
      {
        id: "les-sn-5-branching-dialogue",
        ordinal: 5,
        title: "Branching Dialogue & Voice Acting: Нелинейные выборы и режиссура озвучки",
        durationSec: 1320,
        packageUri: "saitory://packages/flagship/sound-narrator/les-5",
        sectionId: "sec-sn-2",
        summary: "Графы диалогов с осмысленными последствинными узлами, лаконичность реплик и интонационная разметка для актеров озвучки.",
        gateTask: "Спроектировать ветвящийся диалог из 6 узлов с проверкой знаний ученика и записать 30-секундную голосовую реплику.",
        criteria: ["Отсутствие тупиковых узлов графа", "Каждый выбор меняет состояние или подсказку", "Чистая дикция и эмоциональный темп"],
        interactiveMoments: [
          { id: "mom-sn-5a", atSec: 400, kind: "socratic_check", prompt: "Чем отличается ложный выбор в диалоге от по-настоящему значимого?", expectedOutcome: "Значимый выбор учитывает предыдущие действия игрока" },
          { id: "mom-sn-5b", atSec: 840, kind: "rhythm_tap", prompt: "Проверьте темпо-ритм голосовой реплики с паузами для осмысления", expectedOutcome: "Реплика укладывается в хронометраж без спешки" },
        ],
        curriculumTags: { track: "narrator", skill: "branching_dialogue" },
      },
      {
        id: "les-sn-6-indie-pack-capstone",
        ordinal: 6,
        title: "Capstone Indie Game Audio-Narrative Pack: Финальный саундтрек и интерактивный сценарий",
        durationSec: 1800,
        packageUri: "saitory://packages/flagship/sound-narrator/les-6",
        sectionId: "sec-sn-2",
        summary: "Объединение адаптивного лупа, пакета SFX и ветвящегося сценария в единый релизный бандл с Process Proof.",
        gateTask: "Опубликовать полный Audio-Narrative Pack для инди-игры/урока и пройти живую защиту проекта.",
        criteria: ["Адаптивный трек + 4 SFX + граф диалогов", "Проверка микса и читаемости текста >= 90/100", "Лицензирование ассетов в портфолио"],
        interactiveMoments: [
          { id: "mom-sn-6a", atSec: 580, kind: "rhythm_tap", prompt: "Финальный прогон адаптивного перехода темы исследования в тему босса", expectedOutcome: "Бесшовный переход по тактовой сетке" },
          { id: "mom-sn-6b", atSec: 1120, kind: "socratic_check", prompt: "Как музыкальный лейтмотив помогает ученику запомнить ключевую концепцию?", expectedOutcome: "Аудио-якорь связывает эмоцию и правило" },
        ],
        curriculumTags: { track: "sound_alchemist", skill: "indie_pack_capstone" },
      },
    ],
    starterCardTemplates: [
      { unitId: "unit-sn-polyrhythm", title: "Полиритмия Afrobeats и 16-шаговый секвенсор", lessonId: "les-sn-1-rhythm-sequencer" },
      { unitId: "unit-sn-eq-headroom", title: "Частотный баланс EQ и запас -6 dB Headroom", lessonId: "les-sn-2-eq-compression" },
      { unitId: "unit-sn-foley-sfx", title: "Трёхфазный синтез интерактивных SFX (Attack/Body/Tail)", lessonId: "les-sn-3-interactive-sfx" },
      { unitId: "unit-sn-branching-arc", title: "Драматургическая дуга и граф нелинейных диалогов", lessonId: "les-sn-5-branching-dialogue" },
    ],
    linkedPartnerMissionIds: ["mission-lagos-afrobeats-ost", "mission-nairobi-interactive-folklore"],
    updatedAt: 1762350000000,
  },
];

export interface FlagshipEnrollmentResult {
  enrolled: boolean;
  trackId: FlagshipTrackId;
  courseId: string;
  lessonsCount: number;
  track: FlagshipTrackSpec;
  course: Course;
  enrollment: Enrollment;
  starterCards: UnitCard[];
  droppedCards: UnitCard[];
  allCardsEd25519Verified: boolean;
  allSignaturesVerified: boolean;
  multiclassProfile: ReturnType<PartnerMissionsEconomyStore["updateMulticlass"]>;
}

/** Ensure all 3 Flagship Day-1 Tracks exist as published courses inside `CourseStore`. */
export function ensureFlagshipCoursesSeeded(courses: CourseStore): Course[] {
  const seeded: Course[] = [];
  for (const track of FLAGSHIP_DAY1_TRACKS) {
    let existing = courses.courseById(track.courseId);
    if (!existing) {
      const courseLessons: CourseLesson[] = track.lessons.map((l) => ({
        id: l.id,
        ordinal: l.ordinal,
        title: l.title,
        durationSec: l.durationSec,
        packageUri: l.packageUri,
        sectionId: l.sectionId,
        curriculumTags: l.curriculumTags,
        summary: l.summary,
        gateTask: l.gateTask,
        criteria: l.criteria,
      }));
      existing = {
        id: track.courseId,
        ownerUserId: "saitory-flagship-faculty",
        title: track.title,
        description: track.description,
        locale: "ru",
        curriculumTags: { flagship: "day1", trackId: track.trackId, primaryClass: track.primaryClass },
        regionCode: track.regionCode,
        status: "published",
        lessons: courseLessons,
        sections: track.sections.map((s) => ({ ...s })),
        glossary: [],
        changelog: [],
        createdAt: track.updatedAt,
      };
      courses.putCourse(existing);
    }
    seeded.push(existing);
  }
  return seeded;
}

/** Enroll a student in one of the 3 Flagship Day-1 Tracks, drop Ed25519-signed starter UnitCards, and set multiclass. */
export function enrollInFlagshipTrack(opts: {
  trackId: string;
  userId: string;
  displayName?: string | undefined;
  courses: CourseStore;
  collection: CollectionStore;
  partnerMissions: PartnerMissionsEconomyStore;
}): FlagshipEnrollmentResult | null {
  ensureFlagshipCoursesSeeded(opts.courses);
  const track = FLAGSHIP_DAY1_TRACKS.find((t) => t.trackId === opts.trackId || t.courseId === opts.trackId);
  if (!track) {
    return null;
  }
  const course = opts.courses.courseById(track.courseId)!;
  const enrollment: Enrollment = {
    userId: opts.userId,
    courseId: course.id,
    regionCode: track.regionCode,
    enrolledAt: Date.now(),
    status: "active",
  };
  opts.courses.putEnrollment(enrollment);

  const starterCards: UnitCard[] = [];
  for (const tmpl of track.starterCardTemplates) {
    const dropped = dropKnowledgeCard(opts.collection, opts.userId, course.id, tmpl.lessonId, {
      id: tmpl.unitId,
      title: tmpl.title,
    });
    starterCards.push(dropped.card);
  }

  const allCardsEd25519Verified = starterCards.every((c) => verifyUnitCard(c));

  const multiclassProfile = opts.partnerMissions.updateMulticlass({
    userId: opts.userId,
    ...(opts.displayName ? { displayName: opts.displayName } : {}),
    primaryClass: track.primaryClass,
    secondaryClass: track.secondaryClass,
  });

  return {
    enrolled: true,
    trackId: track.trackId,
    courseId: track.trackId,
    lessonsCount: course.lessons.length,
    track,
    course,
    enrollment,
    starterCards,
    droppedCards: starterCards,
    allCardsEd25519Verified,
    allSignaturesVerified: allCardsEd25519Verified,
    multiclassProfile,
  };
}
