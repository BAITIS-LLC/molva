-- 0069_world_forge_bestiary_themes.sql
-- World Forge (#/world-forge): Platform Narrative Style / Setting Engine,
-- Monster & Boss Designer, and Loot Item & Drop Table Studio.

CREATE TABLE IF NOT EXISTS platform_narrative_themes (
  id TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  subtitle TEXT NOT NULL,
  is_active INTEGER NOT NULL DEFAULT 0,
  palette_json TEXT NOT NULL DEFAULT '{}',
  lexicon_json TEXT NOT NULL DEFAULT '{}',
  narrator_tone TEXT NOT NULL DEFAULT '',
  updated_at BIGINT NOT NULL
);

CREATE TABLE IF NOT EXISTS custom_monsters_bosses (
  id TEXT PRIMARY KEY,
  course_id TEXT NOT NULL DEFAULT 'global',
  name TEXT NOT NULL,
  title_epithet TEXT NOT NULL,
  entity_rank TEXT NOT NULL,
  visual_archetype TEXT NOT NULL,
  icon_emoji TEXT NOT NULL,
  aura_color TEXT NOT NULL,
  scale_factor REAL NOT NULL DEFAULT 1.0,
  spawn_count INTEGER NOT NULL DEFAULT 1,
  base_hp INTEGER NOT NULL DEFAULT 500,
  armor_pct INTEGER NOT NULL DEFAULT 15,
  turn_timer_sec INTEGER NOT NULL DEFAULT 30,
  aggression_ai TEXT NOT NULL DEFAULT 'balanced_tactician',
  phases_json TEXT NOT NULL DEFAULT '[]',
  battle_cry TEXT NOT NULL DEFAULT '',
  loot_table_json TEXT NOT NULL DEFAULT '[]',
  created_at BIGINT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_custom_monsters_course
  ON custom_monsters_bosses(course_id, entity_rank);

CREATE TABLE IF NOT EXISTS custom_loot_catalog (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  rarity TEXT NOT NULL,
  category TEXT NOT NULL,
  icon_emoji TEXT NOT NULL,
  stat_type TEXT NOT NULL,
  stat_value INTEGER NOT NULL DEFAULT 10,
  lore_description TEXT NOT NULL DEFAULT '',
  created_at BIGINT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_custom_loot_rarity
  ON custom_loot_catalog(rarity, category);

-- Seed 5 Platform Narrative Themes
INSERT INTO platform_narrative_themes (
  id, title, subtitle, is_active, palette_json, lexicon_json, narrator_tone, updated_at
) VALUES
(
  'high_fantasy',
  '🏰 Фэнтези: Королевство Знаний',
  'Рыцарские ордена, древние гримуары, драконы теорем и магические кузницы рун',
  1,
  '{"primary":"#f59e0b","secondary":"#8b5cf6","glow":"rgba(245,158,11,0.38)","badgeBg":"rgba(245,158,11,0.16)","badgeBorder":"rgba(245,158,11,0.45)","bgGradient":"linear-gradient(135deg, #0f172a 0%, #1e1b4b 55%, #31102f 100%)"}',
  '{"hero":"Герой-Следопыт","squad":"Рыцарский Орден","boss":"Архидракон Главы","monster":"Бестия Тумана","loot":"Трофейная Реликвия","dungeon":"Древнее Подземелье","arena":"Колизей Доблести","camp":"Походный Лагерь","currency":"Золотые дублоны","xp":"Опыт Мастерства","mistakeForge":"Кузница Ошибок","merchant":"Караванщик Мудрости","campfire":"Костёр Привала"}',
  'Эпический летописец Академии Света: торжественный, вдохновляющий тон рыцарской саги и поиска древней мудрости.',
  1762300000000
),
(
  'cyberpunk_netrunner',
  '🦾 Киберпанк: Нейросеть 2099',
  'Нетраннеры, взлом квантовых кластеров, демоны-файрволы и нейро-импланты знаний',
  0,
  '{"primary":"#06b6d4","secondary":"#ec4899","glow":"rgba(6,182,212,0.42)","badgeBg":"rgba(6,182,212,0.16)","badgeBorder":"rgba(6,182,212,0.48)","bgGradient":"linear-gradient(135deg, #050816 0%, #0f172a 55%, #2e1065 100%)"}',
  '{"hero":"Нетраннер","squad":"Кибер-Ячейка","boss":"Квантовое ИИ-Ядро","monster":"Сторожевой Демон ICE","loot":"Нейро-Имплант","dungeon":"Серверный Кластер","arena":"Неоновый Полигон","camp":"Симулятор Матрицы","currency":"Крипто-кредиты","xp":"Нейро-трафик","mistakeForge":"Отладчик Багов","merchant":"Подпольный Техно-Дилер","campfire":"Станция Перезарядки"}',
  'ИИ-Оператор Синдиката «Нео-Токио 2099»: динамичный кибернетический брифинг с телеметрией и кодовыми протоколами.',
  1762300000000
),
(
  'scifi_starfleet',
  '🚀 Космическая Одиссея: Звёздный Флот',
  'Звёздные кадеты, экспедиции к пульсарам, космические левиафаны и плазменные реакторы',
  0,
  '{"primary":"#38bdf8","secondary":"#34d399","glow":"rgba(56,189,248,0.40)","badgeBg":"rgba(56,189,248,0.16)","badgeBorder":"rgba(56,189,248,0.45)","bgGradient":"linear-gradient(135deg, #020617 0%, #0c4a6e 55%, #064e3b 100%)"}',
  '{"hero":"Звёздный Кадет","squad":"Экипаж Крейсера","boss":"Астральный Левиафан","monster":"Рой Астероидных Дронов","loot":"Квантовый Модуль","dungeon":"Орбитальный Сектор","arena":"Тактический Голодек","camp":"Орбитальный Полигон","currency":"Энерго-ячейки","xp":"Ранг Навигатора","mistakeForge":"Лаборатория Калибровки","merchant":"Интендант Флота","campfire":"Кают-компания Крейсера"}',
  'Бортовой ИИ Флагмана «Аврора-9»: чёткий научно-исследовательский рапорт астронавигатора дальнего космоса.',
  1762300000000
),
(
  'steampunk_academy',
  '⚙️ Стимпанк: Академия Механиков',
  'Паровые дирижабли, часовые колоссы, эфирные конденсаторы и гильдия изобретателей',
  0,
  '{"primary":"#fb923c","secondary":"#facc15","glow":"rgba(251,146,60,0.40)","badgeBg":"rgba(251,146,60,0.16)","badgeBorder":"rgba(251,146,60,0.45)","bgGradient":"linear-gradient(135deg, #1c1917 0%, #431407 55%, #27272a 100%)"}',
  '{"hero":"Инженер-Изобретатель","squad":"Цех Воздухоплавателей","boss":"Заводной Автоматон","monster":"Паровой Голем","loot":"Латунный Хронометр","dungeon":"Катакомбы Часовой Башни","arena":"Испытательный Ангар","camp":"Мастерская Шестерён","currency":"Медные талеры","xp":"Патенты Мастера","mistakeForge":"Верстак Переплавки","merchant":"Антиквар Механизмов","campfire":"Паровой Салон Дирижабля"}',
  'Главный Архивариус Королевского Механического Общества: живой стиль викторианских открытий и инженерных чертежей.',
  1762300000000
),
(
  'custom_universe',
  '✨ Кастомная Вселенная Автора',
  'Авторский мир учителя: собственные названия сущностей, палитра свечения и голос рассказчика',
  0,
  '{"primary":"#a855f7","secondary":"#22d3ee","glow":"rgba(168,85,247,0.42)","badgeBg":"rgba(168,85,247,0.18)","badgeBorder":"rgba(168,85,247,0.50)","bgGradient":"linear-gradient(135deg, #090d16 0%, #2e1065 55%, #0f172a 100%)"}',
  '{"hero":"Искатель Истины","squad":"Братство Первооткрывателей","boss":"Хранитель Врат","monster":"Страж Лабиринта","loot":"Артефакт Эпохи","dungeon":"Чертоги Загадок","arena":"Турнирный Зал","camp":"Академия Закалки","currency":"Кристаллы Света","xp":"Искры Мудрости","mistakeForge":"Алтарь Ясности","merchant":"Хранитель Редкостей","campfire":"Очаг Единства"}',
  'Авторский голос Мастера Игры: полностью настраиваемый стиль повествования под уникальную легенду вашего курса.',
  1762300000000
)
ON CONFLICT (id) DO NOTHING;

-- Seed 8 Loot Items across all 5 rarities (common, rare, epic, legendary, mythic)
INSERT INTO custom_loot_catalog (
  id, name, rarity, category, icon_emoji, stat_type, stat_value, lore_description, created_at
) VALUES
(
  'loot-chronicle-quill',
  'Перо Мгновенного Вывода',
  'common',
  'weapon_artifact',
  '🪶',
  'timer_bonus_sec',
  5,
  'Зачарованное перо писцов Академии: даёт +5 дополнительных секунд на каждый ход в бою с боссом и спринте Топ-100.',
  1762300100000
),
(
  'loot-copper-astrolabe',
  'Латунная Астролябия Точности',
  'common',
  'armor_relic',
  '🧭',
  'xp_boost_pct',
  8,
  'Старинный прибор навигаторов: повышает получаемый опыт за безошибочные серии на +8%.',
  1762300110000
),
(
  'loot-runic-aegis',
  'Рунический Щит Общего Знаменателя',
  'rare',
  'armor_relic',
  '🛡️',
  'party_shield_hp',
  25,
  'Поглощает одну критическую ошибку в рейде и укрепляет броню всего отряда на +25 ед.',
  1762300120000
),
(
  'loot-elixir-hyperfocus',
  'Эликсир Кристального Фокуса',
  'rare',
  'consumable_buff',
  '🧪',
  'combo_shield',
  2,
  'Сохраняет множитель комбо при двух промахах подряд в Тренировочном Лагере и Подземельях.',
  1762300130000
),
(
  'loot-cyber-synapse-mk4',
  'Нейро-Синапс «Оверклок МК-IV»',
  'epic',
  'cyber_implant',
  '🧬',
  'boss_dmg_pct',
  18,
  'Ускоряет обработку формул и алгоритмов: +18% к урону по боссам при ответе быстрее 10 секунд.',
  1762300140000
),
(
  'loot-familiar-cyber-owl',
  'Фамильяр: Астральная Кибер-Сова',
  'epic',
  'pet_companion',
  '🦉',
  'coin_multiplier',
  20,
  'Верный спутник героя, подсвечивающий ложные дистракторы и приносящий +20% монет из сундуков.',
  1762300150000
),
(
  'loot-blade-archimedes',
  'Клинок Архимеда: Рычаг Светил',
  'legendary',
  'weapon_artifact',
  '⚔️',
  'boss_dmg_pct',
  30,
  'Легендарное оружие геометров: пробивает энергетическую броню боссов и увеличивает урон отряда на +30%.',
  1762300160000
),
(
  'loot-crown-omniscient-navigator',
  'Корона Всеведущего Навигатора Созвездий',
  'mythic',
  'title_badge',
  '👑',
  'xp_boost_pct',
  45,
  'Мифическая регалия гранд-мастеров: дарует золотую ауру в Топ-100, +45% XP и гарантированный пропуск одной фазы ярости босса.',
  1762300170000
)
ON CONFLICT (id) DO NOTHING;

-- Seed 6 diverse Monsters & Bosses (from swarms of 6 minions to 3-phase World Megabosses)
INSERT INTO custom_monsters_bosses (
  id, course_id, name, title_epithet, entity_rank, visual_archetype, icon_emoji, aura_color,
  scale_factor, spawn_count, base_hp, armor_pct, turn_timer_sec, aggression_ai,
  phases_json, battle_cry, loot_table_json, created_at
) VALUES
(
  'mob-glitch-gremlins-swarm',
  'global',
  'Рой Глитч-Гремлинов Деления',
  'Исказители Запятых и Остатков',
  'minion_swarm',
  'glitch_swarm',
  '👾',
  '#22d3ee',
  0.85,
  6,
  240,
  10,
  20,
  'swarm_multiplier',
  '[{"hpThresholdPct":100,"phaseName":"Фаза 1: Синхронный Шум","mechanicRule":"Атакуют стаей по 6 особей; быстрый устный счёт уничтожает сразу двух гремлинов за ход.","damageMultiplier":1.0,"weaknessQuestionKind":"quiz"},{"hpThresholdPct":50,"phaseName":"Фаза 2: Деление Роя","mechanicRule":"При ошибке в знаке гремлин пытается раздвоиться — используйте механику сопоставления (Matching).","damageMultiplier":1.2,"weaknessQuestionKind":"matching"}]',
  '«Мы перемешаем числители со знаменателями и сдвинем запятую на три разряда!»',
  '[{"lootId":"loot-chronicle-quill","dropChancePct":65,"minQty":1,"maxQty":2,"guaranteedFirstKill":true},{"lootId":"loot-copper-astrolabe","dropChancePct":45,"minQty":1,"maxQty":1,"guaranteedFirstKill":false}]',
  1762300200000
),
(
  'mob-shadow-sphinx-paradox',
  'global',
  'Теневой Сфинкс Парадоксов',
  'Хранитель Логических Тупиков',
  'elite_guardian',
  'shadow_sphinx',
  '🦁',
  '#a855f7',
  1.15,
  2,
  520,
  22,
  25,
  'balanced_tactician',
  '[{"hpThresholdPct":100,"phaseName":"Фаза 1: Загадка Трёх Врат","mechanicRule":"Проверяет знание необходимых и достаточных условий теорем.","damageMultiplier":1.1,"weaknessQuestionKind":"cloze"},{"hpThresholdPct":45,"phaseName":"Фаза 2: Зеркальный Лабиринт","mechanicRule":"Меняет местами шаги доказательства — требуется точная сборка цепочки (Order).","damageMultiplier":1.35,"weaknessQuestionKind":"order"}]',
  '«Назови инвариант до того, как песок в моих часах обратится в тень!»',
  '[{"lootId":"loot-runic-aegis","dropChancePct":50,"minQty":1,"maxQty":1,"guaranteedFirstKill":true},{"lootId":"loot-elixir-hyperfocus","dropChancePct":40,"minQty":1,"maxQty":2,"guaranteedFirstKill":false}]',
  1762300210000
),
(
  'mob-clockwork-colossus-vieta',
  'global',
  'Часовой Колосс Виета',
  'Паровой Автоматон Корней и Квадратов',
  'chapter_boss',
  'clockwork_colossus',
  '🤖',
  '#f59e0b',
  1.30,
  1,
  900,
  30,
  28,
  'shield_regenerator',
  '[{"hpThresholdPct":100,"phaseName":"Фаза 1: Латунный Панцирь","mechanicRule":"Броня снижает базовый урон на 30%, пока не подобрана сумма и произведение корней.","damageMultiplier":1.0,"weaknessQuestionKind":"matching"},{"hpThresholdPct":66,"phaseName":"Фаза 2: Выброс Перегретого Пара","mechanicRule":"Регенерирует 40 HP щита при медленном ответе (>15 сек).","damageMultiplier":1.25,"weaknessQuestionKind":"cloze"},{"hpThresholdPct":33,"phaseName":"Фаза 3: Маятник Овердрайва","mechanicRule":"Финальный блиц: уязвим к пошаговому алгоритму разложения на множители.","damageMultiplier":1.5,"weaknessQuestionKind":"order"}]',
  '«Мои шестерни вращаются по законам дискриминанта — ни один неверный корень не пройдёт!»',
  '[{"lootId":"loot-runic-aegis","dropChancePct":55,"minQty":1,"maxQty":1,"guaranteedFirstKill":true},{"lootId":"loot-cyber-synapse-mk4","dropChancePct":32,"minQty":1,"maxQty":1,"guaranteedFirstKill":false},{"lootId":"loot-chronicle-quill","dropChancePct":70,"minQty":1,"maxQty":3,"guaranteedFirstKill":false}]',
  1762300220000
),
(
  'mob-cyber-daemon-recursion',
  'global',
  'Кибер-Демон Бесконечной Рекурсии',
  'Владыка Переполнения Стека O(2^n)',
  'chapter_boss',
  'cyber_daemon',
  '👹',
  '#ec4899',
  1.35,
  1,
  1150,
  25,
  22,
  'time_warper',
  '[{"hpThresholdPct":100,"phaseName":"Фаза 1: Захват Потока","mechanicRule":"Сжимает таймер хода на 4 секунды, если не указан базовый случай рекурсии.","damageMultiplier":1.15,"weaknessQuestionKind":"order"},{"hpThresholdPct":60,"phaseName":"Фаза 2: Квантовое Ветвление","mechanicRule":"Создаёт 3 фантомных процесса — сопоставьте сложность алгоритмов O(log n), O(n), O(n^2).","damageMultiplier":1.35,"weaknessQuestionKind":"matching"},{"hpThresholdPct":25,"phaseName":"Фаза 3: Аварийный Дамп Ядра","mechanicRule":"Двойной урон по боссу при безошибочном заполнении пропусков в коде (Cloze).","damageMultiplier":1.65,"weaknessQuestionKind":"cloze"}]',
  '«Ваш стек вызовов никогда не достигнет базового случая! Добро пожаловать в вечный цикл!»',
  '[{"lootId":"loot-cyber-synapse-mk4","dropChancePct":48,"minQty":1,"maxQty":1,"guaranteedFirstKill":true},{"lootId":"loot-familiar-cyber-owl","dropChancePct":35,"minQty":1,"maxQty":1,"guaranteedFirstKill":false},{"lootId":"loot-blade-archimedes","dropChancePct":18,"minQty":1,"maxQty":1,"guaranteedFirstKill":false}]',
  1762300230000
),
(
  'mob-dragon-wyrm-proportionality',
  'global',
  'Архидракон Золотого Сечения',
  'Крылатый Суверен Пропорций и Рядов',
  'world_megaboss',
  'dragon_wyrm',
  '🐉',
  '#ef4444',
  1.50,
  1,
  1600,
  35,
  30,
  'berserk_enrage',
  '[{"hpThresholdPct":100,"phaseName":"Фаза 1: Чешуя Гармонических Дробей","mechanicRule":"Требует приведения дробей к общему знаменателю для пробития чешуи.","damageMultiplier":1.1,"weaknessQuestionKind":"quiz"},{"hpThresholdPct":66,"phaseName":"Фаза 2: Огненная Спираль Фибоначчи","mechanicRule":"Босс взмывает над ареной — работают только точные сопоставления формул и графиков.","damageMultiplier":1.4,"weaknessQuestionKind":"matching"},{"hpThresholdPct":30,"phaseName":"Фаза 3: Ярость Сверхновой (<30% HP)","mechanicRule":"Режим Берсерка: атака босса максимальна, но точная сборка доказательства наносит x2.5 критического урона!","damageMultiplier":1.8,"weaknessQuestionKind":"order"}]',
  '«Склонитесь перед совершенством пропорции! Лишь тот, чья логика безупречна, устоит в пламени!»',
  '[{"lootId":"loot-blade-archimedes","dropChancePct":42,"minQty":1,"maxQty":1,"guaranteedFirstKill":true},{"lootId":"loot-crown-omniscient-navigator","dropChancePct":15,"minQty":1,"maxQty":1,"guaranteedFirstKill":false},{"lootId":"loot-familiar-cyber-owl","dropChancePct":40,"minQty":1,"maxQty":1,"guaranteedFirstKill":false}]',
  1762300240000
),
(
  'mob-quantum-leviathan-singularity',
  'global',
  'Квантовый Левиафан Сингулярности',
  'Мега-Босс Олимпиадного Горизонта Событий',
  'world_megaboss',
  'quantum_leviathan',
  '🐋',
  '#38bdf8',
  1.60,
  1,
  2000,
  40,
  35,
  'time_warper',
  '[{"hpThresholdPct":100,"phaseName":"Фаза 1: Гравитационная Линза","mechanicRule":"Искривляет условия задач: проверяйте размерности и граничные случаи.","damageMultiplier":1.2,"weaknessQuestionKind":"cloze"},{"hpThresholdPct":65,"phaseName":"Фаза 2: Суперпозиция Состояний","mechanicRule":"Одновременно активны две учебные механики (Matching + Order).","damageMultiplier":1.5,"weaknessQuestionKind":"matching"},{"hpThresholdPct":30,"phaseName":"Фаза 3: Коллапс Волновой Функции","mechanicRule":"Финальный рубеж: каждый точный ответ всего отряда вызывает цепной резонанс и дроп мифических реликвий.","damageMultiplier":2.0,"weaknessQuestionKind":"explorable"}]',
  '«За горизонтом событий классические шаблоны бессильны — докажите теорему в общем виде!»',
  '[{"lootId":"loot-crown-omniscient-navigator","dropChancePct":28,"minQty":1,"maxQty":1,"guaranteedFirstKill":true},{"lootId":"loot-blade-archimedes","dropChancePct":45,"minQty":1,"maxQty":1,"guaranteedFirstKill":true},{"lootId":"loot-cyber-synapse-mk4","dropChancePct":60,"minQty":1,"maxQty":2,"guaranteedFirstKill":false}]',
  1762300250000
)
ON CONFLICT (id) DO NOTHING;
