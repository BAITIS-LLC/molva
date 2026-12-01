/**
 * Synthetic demo content adapted from the supplied Unreal Engine Level 1 program.
 * The full level has 53 lessons; this demo covers onboarding and the first route.
 * Все тексты для участников на русском. Данные вымышленные, внешние материалы не используются.
 */
import type { Region } from "./store";
import type { AuthoredCardQuestion } from "./card-questions";
import type { SubmissionRequirements } from "./artifacts";
import type { BattleCardGrade, BattleCardStore, BattleCardTemplate } from "./battle-cards";
import { validateBattleCard } from "./battle-cards";
import {
  addSection,
  assignLessonToSection,
  createCourse,
  publishCourse,
  setGlossary,
  type Course,
  type CourseStore,
} from "./courses";
import { addGate, type GateStore } from "./gates";
import type { QuestionType } from "./rpg";

export const DEMO_COURSE_TITLE = "Unreal Engine, уровень 1: Почта невозможных вещей (демо)";
export const LEGACY_DEMO_COURSE_TITLES = ["Математика, 7 класс: числа в повседневной жизни", "Естествознание, 7 класс: как питаются растения"] as const;

interface DemoLesson {
  no: string;
  title: string;
  min: number;
  summary: string;
  gateTask?: string;
  criteria?: string[];
}

export const DEMO_COURSE_LESSONS: DemoLesson[] = [
  { no: "0.1", title: "Аккаунт Epic Games", min: 5, summary: "Создайте аккаунт Epic Games или войдите в него. Выберите надёжное личное место для хранения данных доступа." },
  { no: "0.2", title: "Установка Epic Games Launcher", min: 10, summary: "Установите программу запуска Epic Games, выберите согласованную с преподавателем версию движка и понятное место для проекта." },
  { no: "0.3", title: "Шаблоны и настройки", min: 15, summary: "Сравните пустой шаблон и шаблон с игровыми механиками. Перед созданием проекта проверьте качество графики, целевую платформу и стартовые материалы." },
  { no: "0.4", title: "Первый проект от третьего лица", min: 10, summary: "Создайте проект с видом от третьего лица, проверьте управление персонажем и найдите папку проекта на компьютере." },
  {
    no: "0.5", title: "Проверка готовности", min: 5, summary: "Сохраните проект, закройте редактор и откройте его снова: так вы проверите, что изменения сохранились.",
    gateTask: "Движок не кусается: запишите короткое видео, как открывается проект и движется персонаж.",
    criteria: ["Проект открывается повторно.", "Персонаж управляется в режиме запуска.", "Настройки качества подходят компьютеру участника."],
  },
  { no: "1", title: "Что мы будем создавать", min: 5, summary: "Рассмотрите готовую сцену «Почта невозможных вещей» и подготовьте отдельную папку для своей версии." },
  { no: "2", title: "Шаблон «От третьего лица»", min: 10, summary: "Начните с управляемого персонажа и выберите настройки графики, подходящие вашему компьютеру." },
  {
    no: "3", title: "Редактор и сохранение", min: 10, summary: "Найдите объект в списке объектов, измените его параметр и сохраните уровень.",
    gateTask: "Потерянная марка: найдите отмеченный объект, переименуйте и переместите его. Приложите снимок редактора с выделенным объектом.",
    criteria: ["Выбран и переименован нужный объект.", "Объект перемещён.", "Изменения остались после повторного открытия уровня."],
  },
  { no: "4", title: "Перемещение и сетка", min: 15, summary: "Используйте простые формы, перемещение и привязку к сетке, чтобы построить пол, стены, препятствия и короткий понятный маршрут." },
  { no: "5", title: "Масштаб и столкновения", min: 10, summary: "Пройдите маршрут персонажем, расширьте узкий проход и исправьте границы столкновений, если они блокируют открытый путь." },
  {
    no: "6", title: "Черновая сцена и ориентир", min: 10, summary: "Обозначьте направление и цель композицией и заметным ориентиром, а не стрелками.",
    gateTask: "Мост из смешных коробок: запишите прохождение короткого маршрута от старта до цели.",
    criteria: ["Персонаж достигает цели без режима полёта редактора.", "Персонаж нигде не застревает.", "Цель понятна без указателей."],
  },
];

const DEMO_SECTIONS: { title: string; from: number; to: number; gate: string; requires: SubmissionRequirements }[] = [
  { title: "Этап 0: знакомство с движком", from: 0, to: 4, gate: "Проверка 0: Движок не кусается", requires: { video: true } },
  { title: "Этап 1а: основы редактора", from: 5, to: 7, gate: "Проверка 1: Потерянная марка", requires: { images: 1 } },
  { title: "Этап 1б: первый игровой маршрут", from: 8, to: 10, gate: "Проверка 2: Мост из смешных коробок", requires: { video: true } },
];

export function ensureUnrealDemoCourse(courses: CourseStore, teacherId: string, gates?: GateStore, region: Region = "in"): Course {
  const existing = courses.coursesOf(teacherId).find((course) => course.title === DEMO_COURSE_TITLE);
  if (existing) return existing;
  const course = createCourse(courses, teacherId, {
    title: DEMO_COURSE_TITLE,
    description: "Первые 11 занятий курса по Unreal Engine: установка движка, знакомство с редактором и создание проверенного маршрута для сцены «Почта невозможных вещей».",
    locale: "ru",
    region,
    curriculumTags: { subject: "unreal-engine", level: "1", demo: "true" },
  });
  publishCourse(courses, course, DEMO_COURSE_LESSONS.map((lesson) => ({
    title: `${lesson.no} · ${lesson.title}`,
    durationSec: lesson.min * 60,
    packageUri: `demo://unreal/${lesson.no}`,
    summary: lesson.summary,
    ...(lesson.gateTask ? { gateTask: lesson.gateTask } : {}),
    ...(lesson.criteria ? { criteria: lesson.criteria } : {}),
  })));
  for (const sectionDefinition of DEMO_SECTIONS) {
    const section = addSection(courses, course, sectionDefinition.title);
    for (let index = sectionDefinition.from; index <= sectionDefinition.to; index += 1) {
      assignLessonToSection(courses, course, course.lessons[index]!.id, section.id);
    }
    if (gates) addGate(gates, course, section.id, sectionDefinition.gate, sectionDefinition.requires);
  }
  setGlossary(courses, course, [
    { term: "Объект сцены", definition: "Элемент, размещённый на уровне Unreal Engine." },
    { term: "Список объектов", definition: "Панель со всеми объектами текущего уровня." },
    { term: "Параметры объекта", definition: "Панель для просмотра и изменения свойств выбранного объекта." },
    { term: "Столкновение", definition: "Физические границы, которые определяют блокировку, попадания и пересечения объектов." },
    { term: "Черновая геометрия", definition: "Ранний макет уровня из простых форм для проверки масштаба и маршрутов." },
    { term: "Режим запуска", definition: "Режим редактора для проверки уровня от лица игрового персонажа." },
  ]);
  return course;
}

/** One moment per prepared lesson; timestamps respect each source lesson's duration. */
export const DEMO_MOMENTS: Record<number, unknown[]> = {
  0: [{ id: "account-safety", atSec: 90, kind: "creature", prompt: "Где безопасно хранить данные доступа к аккаунту Epic Games?", options: ["В личном менеджере паролей", "В открытом чате класса", "На общем снимке экрана"], correct: 0 }],
  1: [{
    id: "install-order", atSec: 180, kind: "order", prompt: "Расположите этапы установки в правильном порядке:", options: ["Программа запуска → версия движка → папка проекта", "Папка проекта → программа запуска → версия движка", "Версия движка → папка проекта → программа запуска"], correct: 0,
    mechanic: { type: "order", items: ["Выбрать папку для проекта", "Установить и открыть Epic Games Launcher", "Установить согласованную с преподавателем версию движка"], solutionOrder: [1, 2, 0], hint: "Сначала нужна программа запуска, через которую устанавливается Unreal Engine." },
  }],
  2: [{ id: "template-choice", atSec: 300, kind: "creature", prompt: "Какой шаблон поможет сразу начать проект с управляемым персонажем?", options: ["Шаблон «От третьего лица»", "Пустой шаблон без игровых настроек", "Материал"], correct: 0 }],
  3: [{ id: "play-test", atSec: 180, kind: "creature", prompt: "Как проверить, что стандартный персонаж умеет двигаться?", options: ["Запустить уровень и проверить управление", "Переименовать папку проекта", "Изменить цвет материала"], correct: 0 }],
  4: [{ id: "reopen-check", atSec: 120, kind: "creature", prompt: "Как убедиться, что первый проект сохранён правильно?", options: ["Открыть его снова и проверить, что изменения остались", "Никогда не закрывать редактор", "Сфотографировать программу запуска"], correct: 0 }],
  5: [{ id: "project-goal", atSec: 120, kind: "creature", prompt: "Какова главная цель сцены «Почта невозможных вещей»?", options: ["Доставить маленькую Луну через игровую станцию", "Собрать непроверенную груду объектов", "Создать только главное меню"], correct: 0 }],
  6: [{ id: "quality-choice", atSec: 240, kind: "creature", prompt: "Какое качество графики выбрать для проекта курса?", options: ["Настройку, которая стабильно работает на вашем компьютере", "Всегда самую высокую настройку", "Настройку для другого компьютера"], correct: 0 }],
  7: [{
    id: "editor-panels", atSec: 300, kind: "matching", prompt: "Соотнесите задачу в редакторе с нужной панелью или действием:", options: ["Список объектов / Параметры / Сохранить", "Параметры / Список объектов / Сохранить", "Сохранить / Параметры / Список объектов"], correct: 0,
    mechanic: { type: "matching", left: ["Найти объект на уровне", "Изменить свойства объекта", "Сохранить изменения уровня"], right: ["Сохранить текущий уровень", "Список объектов", "Параметры"], pairs: [1, 2, 0], hint: "Список объектов помогает найти объект, панель параметров — изменить его, а сохранение фиксирует результат." },
  }],
  8: [{
    id: "route-order", atSec: 300, kind: "order", prompt: "Расположите этапы создания чернового уровня в удобном порядке:", options: ["Пол и стены → маршрут и препятствия → проверка персонажем", "Проверка персонажем → пол и стены → маршрут", "Маршрут → проверка → пол и стены"], correct: 0,
    mechanic: { type: "order", items: ["Проверить маршрут персонажем", "Построить пол и внешние стены", "Добавить препятствия и сформировать путь"], solutionOrder: [1, 2, 0], hint: "Сначала создайте основу пространства, затем сформируйте и проверьте маршрут." },
  }],
  9: [{ id: "collision-test", atSec: 240, kind: "creature", prompt: "Проём кажется достаточно широким, но персонаж не проходит. Что проверить?", options: ["Границы столкновений и реальную ширину прохода", "Только цвет проёма", "Название проекта"], correct: 0 }],
  10: [{ id: "landmark-test", atSec: 240, kind: "creature", prompt: "Как направить игрока к цели без стрелок?", options: ["Показать заметную цель и понятный маршрут", "Спрятать цель за одинаковыми стенами", "Расставить случайные объекты на пути"], correct: 0 }],
};

const grade = (
  level: number,
  questionType: QuestionType,
  power: number,
  question: AuthoredCardQuestion,
  effects: Partial<Pick<BattleCardGrade, "shield" | "heal" | "rider">> = {},
): BattleCardGrade => ({
  id: `grade-${level}`,
  label: ["Узнай", "Вспомни", "Примени", "Найди ошибку"][level - 1] ?? `Уровень ${level}`,
  questionType,
  power,
  shield: effects.shield ?? 0,
  heal: effects.heal ?? 0,
  rider: effects.rider ?? null,
  values: {},
  question,
});

interface DemoBattleCard {
  key: string;
  title: string;
  description: string;
  type: string;
  rarity: BattleCardTemplate["rarity"];
  compatibility?: BattleCardTemplate["compatibility"];
  grades: BattleCardGrade[];
}

export const DEMO_BATTLE_CARDS: DemoBattleCard[] = [
  {
    key: "launcher", title: "Установка движка", description: "Установите согласованную версию Unreal Engine и не потеряйте папку проекта.", type: "knowledge", rarity: "common",
    grades: [
      grade(1, "truefalse", 1, { prompt: "Для занятий нужно использовать версию Unreal Engine, согласованную с преподавателем.", options: ["Верно", "Неверно"], correctIndex: 0 }),
      grade(2, "choice2", 1, { prompt: "Через какую программу устанавливают Unreal Engine?", options: ["Epic Games Launcher", "Sequencer"], correctIndex: 0 }),
      grade(3, "choice3", 2, { prompt: "Что нужно решить до создания первого проекта?", options: ["Версию движка и папку проекта", "Случайную версию и неизвестную папку", "Только финальный ракурс камеры"], correctIndex: 0 }),
      grade(4, "freetext", 2, { prompt: "Как называется программа Epic для установки и запуска Unreal Engine?", answer: "Epic Games Launcher", hint: "В названии есть слово Launcher." }),
    ],
  },
  {
    key: "third-person", title: "Первый проект от третьего лица", description: "Создайте на основе шаблона первый проект с управляемым персонажем и проверьте его.", type: "unit", rarity: "common",
    grades: [
      grade(1, "truefalse", 1, { prompt: "Шаблон «От третьего лица» уже содержит управляемого персонажа.", options: ["Верно", "Неверно"], correctIndex: 0 }),
      grade(2, "choice2", 1, { prompt: "В каком режиме редактора проверяют движение персонажа?", options: ["Режим запуска", "Браузер ресурсов"], correctIndex: 0 }),
      grade(3, "choice3", 2, { prompt: "Какая настройка первого проекта готова к практической проверке?", options: ["Согласованная версия, подходящее качество, известная папка проекта", "Максимальное качество на любом компьютере", "Без папки проекта и проверки запуска"], correctIndex: 0 }),
      grade(4, "riddle", 2, { prompt: "Как называется шаблон с персонажем для первого проекта?", answer: "От третьего лица", hint: "Так же называется ракурс камеры." }),
    ],
  },
  {
    key: "editor", title: "Инструменты редактора", description: "Найдите объекты, измените их параметры и проверьте, что уровень сохраняется.", type: "support", rarity: "uncommon",
    grades: [
      grade(1, "truefalse", 1, { prompt: "Список объектов помогает найти и выделить объекты текущего уровня.", options: ["Верно", "Неверно"], correctIndex: 0 }),
      grade(2, "choice2", 1, { prompt: "В какой панели изменяют параметры выбранного объекта?", options: ["Параметры", "Секвенсор"], correctIndex: 0 }),
      grade(3, "choice3", 2, { prompt: "Как убедиться, что уровень сохранён правильно?", options: ["Открыть его снова и проверить, что изменения остались", "Оставить редактор открытым без сохранения", "Изменить миниатюру проекта"], correctIndex: 0 }, { shield: 1 }),
      grade(4, "freetext", 2, { prompt: "Как называется панель со списком объектов открытого уровня?", answer: "Список объектов", hint: "В этой панели собраны элементы сцены." }, { shield: 1 }),
    ],
  },
  {
    key: "transform", title: "Перемещение и сетка", description: "Соберите понятный маршрут из простых модульных форм.", type: "attack", rarity: "common",
    grades: [
      grade(1, "truefalse", 1, { prompt: "Привязка к сетке помогает ровно размещать модульные элементы.", options: ["Верно", "Неверно"], correctIndex: 0 }),
      grade(2, "choice2", 1, { prompt: "Как переместить объект, не поворачивая и не меняя его размер?", options: ["Перемещение", "Масштаб"], correctIndex: 0 }),
      grade(3, "choice3", 2, { prompt: "Какой черновой уровень готов к проверке маршрута?", options: ["Пол, стены, препятствия и короткий понятный путь", "Случайная груда без пола", "Только спрятанная цель"], correctIndex: 0 }),
      grade(4, "solve", 2, { prompt: "Длина прямой стены — 200 см. Сколько модулей по 100 см нужно, чтобы заполнить её без наложения?", answer: "2", hint: "Разделите общую длину на длину одного модуля." }),
    ],
  },
  {
    key: "collision", title: "Стражи столкновений", description: "Находите невидимые преграды и проверяйте маршрут для персонажа.", type: "defense", rarity: "uncommon", compatibility: { kind: "specialized", actions: ["defense", "support"] },
    grades: [
      grade(1, "truefalse", 1, { prompt: "Видимый маршрут может блокировать персонажа из-за границ столкновений.", options: ["Верно", "Неверно"], correctIndex: 0 }),
      grade(2, "choice2", 1, { prompt: "Как надёжно проверить узкий проход?", options: ["Пройти через него персонажем в режиме запуска", "Посмотреть только на его цвет"], correctIndex: 0 }),
      grade(3, "choice3", 2, { prompt: "Персонаж застревает в открытом проходе. Как исправить ситуацию?", options: ["Расширить проход или изменить границы столкновений", "Спрятать персонажа", "Добавить в проём больше объектов"], correctIndex: 0 }, { shield: 1 }),
      grade(4, "riddle", 2, { prompt: "Какие невидимые границы могут остановить персонажа, даже если сетка выглядит проходимой?", answer: "Столкновения", hint: "Эти границы также определяют попадания и пересечения." }, { shield: 1 }),
    ],
  },
  {
    key: "landmark", title: "Маяк-ориентир", description: "Направьте игрока композицией и заметной целью, а не стрелками.", type: "scout", rarity: "rare",
    grades: [
      grade(1, "truefalse", 1, { prompt: "Ориентир может показать цель без указателей.", options: ["Верно", "Неверно"], correctIndex: 0 }),
      grade(2, "choice2", 1, { prompt: "Какой ориентир поможет найти цель доставки?", options: ["Заметная цель над маршрутом", "Спрятанный объект за стартовой стеной"], correctIndex: 0 }),
      grade(3, "choice3", 2, { prompt: "Как сохранить читаемость маршрута?", options: ["Расположить крупные, средние и мелкие детали в стороне от пути", "Закрыть весь путь декорациями", "Спрятать цели за одинаковыми стенами"], correctIndex: 0 }, { rider: "scout" }),
      grade(4, "freetext", 2, { prompt: "Как называется ранний макет уровня из простых форм для проверки масштаба и маршрутов?", answer: "Черновая геометрия", hint: "Термин объясняется в словаре курса." }, { rider: "scout" }),
    ],
  },
];

/** Stable template ids make repeated demo boots idempotent and preserve personal mastery. */
export function seedUnrealDemoBattleCards(store: BattleCardStore, teacherId: string, courseId: string): void {
  for (const definition of DEMO_BATTLE_CARDS) {
    const id = `demo-unreal-${definition.key}`;
    if (store.byId(id)) continue;
    const checked = validateBattleCard({
      scope: "course",
      courseId,
      title: definition.title,
      description: definition.description,
      type: definition.type,
      rarity: definition.rarity,
      compatibility: definition.compatibility ?? { kind: "universal", actions: [] },
      scenarios: ["raid", "dungeon", "training"],
      conditions: [{ kind: "always", value: 0 }],
      parameters: { staminaCost: 1, tags: ["unreal", "level-1"], values: {} },
      grades: definition.grades,
    });
    if ("error" in checked) throw new Error(`demo battle card ${definition.key}: ${checked.error}`);
    const now = Date.now();
    store.put({ ...checked.value, id, createdByUserId: teacherId, createdAt: now, updatedAt: now, version: 1 });
  }
}
