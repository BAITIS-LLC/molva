/**
 * Words of the header and the dashboard that were written in English in the
 * components. A Russian build needs them in Russian; the rest of these two places
 * already goes through @saitory/i18n. The English text is the key.
 */
const RU: Record<string, string> = {
  "Path": "Путь", "🎓 Platform tutorial": "🎓 Как устроена платформа", "Platform tutorial": "Как устроена платформа",
  "Atelier": "Цех", "Workbench": "Тренажёр", "Camp": "Лагерь", "Skill map": "Карта навыков", "Internships": "Программы стажировок",
  "Deck and pets": "Колода и питомцы", "Cards and pets": "Карты и питомцы", "Team": "Команда", "Alchemy and pets": "Алхимия и питомцы",
  "Workshop": "Мастерская", "Guild and missions": "Гильдия и миссии", "Partner missions": "Миссии партнёров",
  "Hero": "Герой", "Author workshop": "Мастерская автора", "Import courses": "Импорт курсов", "World forge": "Кузница миров", "Map and arenas": "Карта и арены",
  "preview": "обзор", "🎓 Tutorial": "🎓 О платформе", "Learn": "Учёба", "Battle": "Бой", "Cards": "Карты", "More": "Ещё",
  // the dashboard's own labels
  "Your next step": "Следующий шаг", "Start here": "Начните здесь", "Your path": "Ваш путь", "More places": "Другие разделы", "Today": "Сегодня",
  "Squad, team quest, class arena": "Отряд, командный квест, арена класса", "Cards & pets": "Карты и питомцы", "Your collection": "Ваша коллекция",
  "Briefs, critique, your work": "Брифы, критика, ваши работы", "Train your eye and ear": "Тренируйте глаз и слух", "Practice, campfire, merchant": "Тренировки, костёр, торговец",
  "Boss strength {n}% — help your team": "Сила босса {n}% — помогите команде", "Today's warm-up": "Разминка дня", "Give a critique": "Дайте критику",
  "{n} work is waiting in your class": "Работ ждёт отзыва в классе: {n}", "{n} works are waiting in your class": "Работ ждёт отзыва в классе: {n}",
  "Review": "Повторение", "Team quest": "Командный квест", "Your team is waiting": "Команда ждёт",
  "Guided tour": "Экскурсия по платформе", "League": "Лига", "Quick navigation": "Быстрые разделы", "Main": "Главные разделы",
  "Your classes": "Мои классы", "No classes yet.": "Пока нет классов.", "Your courses": "Мои курсы", "No courses yet.": "Пока нет курсов.",
  "Open the teacher cabinet": "Открыть кабинет преподавателя", "Alchemy": "Алхимия",
};

/** The label in Russian. A label missing from the table shows as is: tests catch it (navText.test). */
export function useNavText(): (en: string) => string {
  return (en) => RU[en] ?? en;
}

export const NAV_RU = RU;
