-- 0070_campaign_dungeons_arenas.sql — Hero's Path Campaign Builder, Multi-Room Dungeon Architect & Arena Ruleset Designer (#/campaign-architect)

CREATE TABLE IF NOT EXISTS hero_path_campaigns (
  id TEXT PRIMARY KEY,
  course_id TEXT NOT NULL DEFAULT 'global',
  title TEXT NOT NULL,
  subtitle TEXT NOT NULL,
  theme_style TEXT NOT NULL DEFAULT 'high_fantasy',
  difficulty_tier TEXT NOT NULL DEFAULT 'heroic',
  nodes_json TEXT NOT NULL DEFAULT '[]',
  edges_json TEXT NOT NULL DEFAULT '[]',
  total_xp_reward INTEGER NOT NULL DEFAULT 1500,
  updated_at BIGINT NOT NULL
);

CREATE TABLE IF NOT EXISTS custom_dungeon_blueprints (
  id TEXT PRIMARY KEY,
  course_id TEXT NOT NULL DEFAULT 'global',
  title TEXT NOT NULL,
  biome_style TEXT NOT NULL DEFAULT 'ancient_crypt',
  floors_count INTEGER NOT NULL DEFAULT 3,
  party_size_recommended INTEGER NOT NULL DEFAULT 4,
  modifiers_json TEXT NOT NULL DEFAULT '[]',
  rooms_json TEXT NOT NULL DEFAULT '[]',
  updated_at BIGINT NOT NULL
);

CREATE TABLE IF NOT EXISTS custom_arena_blueprints (
  id TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  arena_mode TEXT NOT NULL DEFAULT '1v1_duel',
  environment_style TEXT NOT NULL DEFAULT 'archimedes_colosseum',
  rounds_count INTEGER NOT NULL DEFAULT 5,
  time_per_question_sec INTEGER NOT NULL DEFAULT 20,
  hazard_rule TEXT NOT NULL DEFAULT 'none',
  allowed_mechanics_json TEXT NOT NULL DEFAULT '["quiz","matching","order","cloze","explorable"]',
  allow_stances_and_potions INTEGER NOT NULL DEFAULT 1,
  prize_pool_tokens INTEGER NOT NULL DEFAULT 250,
  trophy_title TEXT NOT NULL,
  updated_at BIGINT NOT NULL
);

INSERT INTO hero_path_campaigns (
  id,
  course_id,
  title,
  subtitle,
  theme_style,
  difficulty_tier,
  nodes_json,
  edges_json,
  total_xp_reward,
  updated_at
) VALUES
(
  'campaign-fantasy-math-citadel',
  'course-math-5',
  '⚔️ Путь Героя: Цитадель Архимеда и Тайны Дробей',
  'Сюжетная RPG-кампания с развилками: хардкор-срез через Элитного Стража или подготовка у Костра и в Лагере',
  'high_fantasy',
  'heroic',
  '[
    {"id":"node-1","stepOrder":1,"lane":"main","nodeType":"lesson_gate","title":"🎬 Врата Аксиом: Понятие Дроби","subtitle":"Видеоурок с 3D VRM-наставником и входным рубежом","prerequisiteIds":[],"minScorePct":70,"enemyCount":2,"rewardXp":150,"rewardCoins":30,"rewardLootName":"Амулет Числителя"},
    {"id":"node-2","stepOrder":2,"lane":"lower_branch","nodeType":"training_camp","title":"⛺ Тренировочный Лагерь: Приведение к знаменателю","subtitle":"Нижняя ветка: отработка комбо на манекенах без риска HP","prerequisiteIds":["node-1"],"minScorePct":75,"enemyCount":3,"rewardXp":180,"rewardCoins":35,"rewardLootName":"Перчатки Точного Счёта"},
    {"id":"node-3","stepOrder":2,"lane":"upper_branch","nodeType":"dungeon_delve","title":"🗝️ Хардкор-срез: Крипта Неправильных Дробей","subtitle":"Верхняя ветка: срез через Элитного Стража с двойным лутом","prerequisiteIds":["node-1"],"minScorePct":90,"enemyCount":6,"rewardXp":320,"rewardCoins":75,"rewardLootName":"Клинок Золотого Сечения"},
    {"id":"node-4","stepOrder":3,"lane":"main","nodeType":"lesson_gate","title":"🎬 Умножение и Деление Смешанных Чисел","subtitle":"Центральный бастион: интерактивные моменты и формулы","prerequisiteIds":["node-2","node-3"],"minScorePct":80,"enemyCount":4,"rewardXp":220,"rewardCoins":45,"rewardLootName":"Кольцо Равновесия"},
    {"id":"node-5","stepOrder":4,"lane":"lower_branch","nodeType":"campfire_merchant","title":"🔥 Привал у Костра и Лавка Алхимика","subtitle":"Нижняя ветка: восстановление щита отряда и покупка свитков","prerequisiteIds":["node-4"],"minScorePct":60,"enemyCount":1,"rewardXp":120,"rewardCoins":50,"rewardLootName":"Эликсир Ясного Ума"},
    {"id":"node-6","stepOrder":4,"lane":"upper_branch","nodeType":"arena_clash","title":"⚔️ Колизей Пропорций: Дуэль Отрядов","subtitle":"Верхняя ветка: блиц-схватка 4v4 на скорость вычислений","prerequisiteIds":["node-4"],"minScorePct":88,"enemyCount":5,"rewardXp":290,"rewardCoins":80,"rewardLootName":"Знамя Триумфатора"},
    {"id":"node-7","stepOrder":5,"lane":"main","nodeType":"top100_trial","title":"🏆 Рубеж Топ-100: Спринт Архимеда","subtitle":"Квалификационное испытание перед тронным залом","prerequisiteIds":["node-5","node-6"],"minScorePct":85,"enemyCount":5,"rewardXp":300,"rewardCoins":90,"rewardLootName":"Печать Гранд-Мастера"},
    {"id":"node-8","stepOrder":6,"lane":"main","nodeType":"boss_raid","title":"🐉 Финальный Босс-Рейд: Хроно-Титан Дробей","subtitle":"Кооперативный рейд: 3 фазы и защита щита класса","prerequisiteIds":["node-7"],"minScorePct":90,"enemyCount":8,"rewardXp":500,"rewardCoins":150,"rewardLootName":"Корона Цитадели Архимеда"}
  ]',
  '[
    {"from":"node-1","to":"node-2","branchLabel":"Нижняя ветка: Лагерь"},
    {"from":"node-1","to":"node-3","branchLabel":"Верхняя ветка: Хардкор-срез"},
    {"from":"node-2","to":"node-4","branchLabel":"Основной путь"},
    {"from":"node-3","to":"node-4","branchLabel":"Слияние со среза"},
    {"from":"node-4","to":"node-5","branchLabel":"Путь Привала и Торговца"},
    {"from":"node-4","to":"node-6","branchLabel":"Путь Боевой Арены"},
    {"from":"node-5","to":"node-7","branchLabel":"К Рубежу Топ-100"},
    {"from":"node-6","to":"node-7","branchLabel":"К Рубежу Топ-100"},
    {"from":"node-7","to":"node-8","branchLabel":"Финальный Штурм"}
  ]',
  2080,
  1762251000000
),
(
  'campaign-cyberpunk-python-net',
  'course-imported-python-alg',
  '🌐 Кибер-Протокол: Нейросеть Алгоритмов и Графов',
  'Неоновая кампания для курса Python: обход брандмауэров, взлом узлов рекурсии и рейд на ИИ-Архонта',
  'cyberpunk_netrunner',
  'mythic_olympiad',
  '[
    {"id":"cp-1","stepOrder":1,"lane":"main","nodeType":"lesson_gate","title":"🎬 Инициализация: Циклы и Сложность O(N)","subtitle":"Вход в матрицу кода и разбор инвариантов","prerequisiteIds":[],"minScorePct":75,"enemyCount":3,"rewardXp":180,"rewardCoins":40,"rewardLootName":"Нейро-Чип Быстрого Цикла"},
    {"id":"cp-2","stepOrder":2,"lane":"upper_branch","nodeType":"dungeon_delve","title":"🗝️ Хардкор-срез: Мейнфрейм Рекурсии","subtitle":"Верхняя ветка: глубокий стек вызовов без подсказок","prerequisiteIds":["cp-1"],"minScorePct":92,"enemyCount":7,"rewardXp":350,"rewardCoins":95,"rewardLootName":"Декодер Квантового Стека"},
    {"id":"cp-3","stepOrder":2,"lane":"lower_branch","nodeType":"training_camp","title":"⛺ Кибер-Полигон: Структуры Данных","subtitle":"Нижняя ветка: тренировка списков, словарей и очередей","prerequisiteIds":["cp-1"],"minScorePct":78,"enemyCount":3,"rewardXp":200,"rewardCoins":45,"rewardLootName":"Модуль Кэш-Памяти"},
    {"id":"cp-4","stepOrder":3,"lane":"main","nodeType":"lesson_gate","title":"🎬 Алгоритмы Поиска в Ширину и Глубину (BFS/DFS)","subtitle":"Интерактивный граф маршрутизации пакетов","prerequisiteIds":["cp-2","cp-3"],"minScorePct":82,"enemyCount":4,"rewardXp":250,"rewardCoins":60,"rewardLootName":"Визор Топологии Графа"},
    {"id":"cp-5","stepOrder":4,"lane":"upper_branch","nodeType":"arena_clash","title":"⚔️ Кибер-Купол: Блиц-Хакатон 1v1","subtitle":"Скоростная отладка алгоритмов под сжатием таймера","prerequisiteIds":["cp-4"],"minScorePct":88,"enemyCount":5,"rewardXp":310,"rewardCoins":85,"rewardLootName":"Плащ Главного Нетраннера"},
    {"id":"cp-6","stepOrder":4,"lane":"lower_branch","nodeType":"campfire_merchant","title":"🔥 Неоновый Хаб и Чёрный Рынок Эксплойтов","subtitle":"Перезарядка нейро-щита и обмен токенов на бустеры","prerequisiteIds":["cp-4"],"minScorePct":65,"enemyCount":1,"rewardXp":140,"rewardCoins":55,"rewardLootName":"Стимулятор Синхронизации"},
    {"id":"cp-7","stepOrder":5,"lane":"main","nodeType":"boss_raid","title":"🐉 Босс-Рейд: Ядро Архитектора Сингулярности","subtitle":"Финальный взлом 3-уровневого ИИ-босса всем классом","prerequisiteIds":["cp-5","cp-6"],"minScorePct":90,"enemyCount":9,"rewardXp":550,"rewardCoins":180,"rewardLootName":"Ключ Корневого Доступа"}
  ]',
  '[
    {"from":"cp-1","to":"cp-2","branchLabel":"Верхняя ветка: Хардкор-срез"},
    {"from":"cp-1","to":"cp-3","branchLabel":"Нижняя ветка: Кибер-Полигон"},
    {"from":"cp-2","to":"cp-4","branchLabel":"Слияние в узел BFS/DFS"},
    {"from":"cp-3","to":"cp-4","branchLabel":"Основной канал"},
    {"from":"cp-4","to":"cp-5","branchLabel":"Арена Хакатона"},
    {"from":"cp-4","to":"cp-6","branchLabel":"Неоновый Хаб"},
    {"from":"cp-5","to":"cp-7","branchLabel":"Штурм Ядра"},
    {"from":"cp-6","to":"cp-7","branchLabel":"Штурм Ядра"}
  ]',
  1980,
  1762251500000
),
(
  'campaign-scifi-physics-odyssey',
  'course-imported-physics-circuits',
  '🚀 Звёздная Одиссея: Орбитальный Реактор и Законы Поля',
  'Научно-фантастическая экспедиция по электрическим цепям, магнетизму и квантовому резонансу',
  'scifi_starfleet',
  'story',
  '[
    {"id":"sf-1","stepOrder":1,"lane":"main","nodeType":"lesson_gate","title":"🎬 Отсек Навигации: Закон Ома и Сила Тока","subtitle":"Запуск бортовых систем и расчёт сопротивления","prerequisiteIds":[],"minScorePct":70,"enemyCount":2,"rewardXp":160,"rewardCoins":35,"rewardLootName":"Батарея Плазменного Контура"},
    {"id":"sf-2","stepOrder":2,"lane":"lower_branch","nodeType":"training_camp","title":"⛺ Симулятор Экипажа: Сборка Цепей","subtitle":"Безопасная калибровка последовательных и параллельных узлов","prerequisiteIds":["sf-1"],"minScorePct":75,"enemyCount":3,"rewardXp":190,"rewardCoins":40,"rewardLootName":"Мультиметр Инженера"},
    {"id":"sf-3","stepOrder":2,"lane":"upper_branch","nodeType":"dungeon_delve","title":"🗝️ Хардкор-срез: Перегруженный Реактор Сектора-9","subtitle":"Экстремальная стабилизация магнитного потока","prerequisiteIds":["sf-1"],"minScorePct":90,"enemyCount":6,"rewardXp":330,"rewardCoins":85,"rewardLootName":"Ядро Сверхпроводника"},
    {"id":"sf-4","stepOrder":3,"lane":"main","nodeType":"lesson_gate","title":"🎬 Магнитная Индукция и Правило Ленца","subtitle":"Защита станции от солнечного шторма","prerequisiteIds":["sf-2","sf-3"],"minScorePct":80,"enemyCount":4,"rewardXp":230,"rewardCoins":50,"rewardLootName":"Щит Токамака"},
    {"id":"sf-5","stepOrder":4,"lane":"lower_branch","nodeType":"campfire_merchant","title":"🔥 Кают-Компания и Арсенал Нано-Модулей","subtitle":"Отдых экипажа перед выходом в открытый космос","prerequisiteIds":["sf-4"],"minScorePct":60,"enemyCount":1,"rewardXp":130,"rewardCoins":45,"rewardLootName":"Капсула Антигравитации"},
    {"id":"sf-6","stepOrder":4,"lane":"upper_branch","nodeType":"top100_trial","title":"🏆 Олимпиадный Рубеж: Квантовый Спринт Топ-100","subtitle":"Решение нестандартных задач на скорость в невесомости","prerequisiteIds":["sf-4"],"minScorePct":88,"enemyCount":5,"rewardXp":320,"rewardCoins":95,"rewardLootName":"Знак Командора Звёздного Флота"},
    {"id":"sf-7","stepOrder":5,"lane":"main","nodeType":"boss_raid","title":"🐉 Босс-Рейд: Левиафан Магнитной Бури","subtitle":"Синхронный залп отряда по энергетическим узлам босса","prerequisiteIds":["sf-5","sf-6"],"minScorePct":88,"enemyCount":8,"rewardXp":480,"rewardCoins":140,"rewardLootName":"Звёздный Компас Гиперпрыжка"}
  ]',
  '[
    {"from":"sf-1","to":"sf-2","branchLabel":"Нижняя ветка: Симулятор"},
    {"from":"sf-1","to":"sf-3","branchLabel":"Верхняя ветка: Реактор-срез"},
    {"from":"sf-2","to":"sf-4","branchLabel":"К Магнитной Индукции"},
    {"from":"sf-3","to":"sf-4","branchLabel":"Слияние со среза"},
    {"from":"sf-4","to":"sf-5","branchLabel":"Кают-Компания"},
    {"from":"sf-4","to":"sf-6","branchLabel":"Рубеж Топ-100"},
    {"from":"sf-5","to":"sf-7","branchLabel":"Финальный Бой"},
    {"from":"sf-6","to":"sf-7","branchLabel":"Финальный Бой"}
  ]',
  1840,
  1762252000000
)
ON CONFLICT (id) DO NOTHING;

INSERT INTO custom_dungeon_blueprints (
  id,
  course_id,
  title,
  biome_style,
  floors_count,
  party_size_recommended,
  modifiers_json,
  rooms_json,
  updated_at
) VALUES
(
  'dungeon-ancient-crypt-fractions',
  'course-math-5',
  '🏰 Древняя Крипта Расколотых Теорем',
  'ancient_crypt',
  3,
  4,
  '["fog_of_war","double_loot"]',
  '[
    {"roomOrder":1,"roomType":"monster_wave","title":"Авангард Костяных Счетоводов","monsterArchetype":"Скелет-Арифмометр","monsterCount":4,"questionMechanic":"matching","trapPenaltyHp":10,"lootDropChancePct":45,"rewardSummary":"+120 XP · 35 монет"},
    {"roomOrder":2,"roomType":"trap_puzzle","title":"Плиты Пропорционального Равновесия","monsterArchetype":"Механизм Маятника","monsterCount":2,"questionMechanic":"order","trapPenaltyHp":25,"lootDropChancePct":60,"rewardSummary":"+150 XP · Свиток Прозрения"},
    {"roomOrder":3,"roomType":"shrine_blessing","title":"Алтарь Золотой Пропорции","monsterArchetype":"Дух Хранителя Аксиом","monsterCount":1,"questionMechanic":"cloze","trapPenaltyHp":5,"lootDropChancePct":85,"rewardSummary":"Благословение +20% к криту отряда"},
    {"roomOrder":4,"roomType":"monster_wave","title":"Зал Теневых Иллюзионистов","monsterArchetype":"Фантом Ложного Знаменателя","monsterCount":6,"questionMechanic":"explorable","trapPenaltyHp":18,"lootDropChancePct":70,"rewardSummary":"+210 XP · 60 монет"},
    {"roomOrder":5,"roomType":"treasure_chest","title":"Сокровищница Александрийской Библиотеки","monsterArchetype":"Мимик Древнего Фолианта","monsterCount":2,"questionMechanic":"matching","trapPenaltyHp":15,"lootDropChancePct":95,"rewardSummary":"Редкий артефакт: Перстень Евклида"},
    {"roomOrder":6,"roomType":"floor_boss","title":"Тронный Свод: Голем Несократимой Дроби","monsterArchetype":"Архи-Голем Знаменателей","monsterCount":8,"questionMechanic":"explorable","trapPenaltyHp":30,"lootDropChancePct":100,"rewardSummary":"+400 XP · 120 монет · Сундук Легенды"}
  ]',
  1762252500000
),
(
  'dungeon-neon-mainframe-alg',
  'course-imported-python-alg',
  '🌐 Неоновый Мейнфрейм: Лабиринт Бесконечной Рекурсии',
  'neon_mainframe',
  4,
  4,
  '["no_hints_hardcore","chrono_anomaly","double_loot"]',
  '[
    {"roomOrder":1,"roomType":"monster_wave","title":"Шлюз Брандмауэра: Рой Синтаксических Багов","monsterArchetype":"Дрон-Перехватчик O(N²)","monsterCount":5,"questionMechanic":"order","trapPenaltyHp":15,"lootDropChancePct":50,"rewardSummary":"+160 XP · 45 кибер-кредитов"},
    {"roomOrder":2,"roomType":"trap_puzzle","title":"Ловушка Переполнения Стека (Stack Overflow)","monsterArchetype":"Лазерный Узел Вызова","monsterCount":3,"questionMechanic":"cloze","trapPenaltyHp":28,"lootDropChancePct":65,"rewardSummary":"+180 XP · Патч Оптимизации"},
    {"roomOrder":3,"roomType":"treasure_chest","title":"Крипто-Хранилище Хеш-Таблиц","monsterArchetype":"Страж Коллизий","monsterCount":2,"questionMechanic":"matching","trapPenaltyHp":12,"lootDropChancePct":92,"rewardSummary":"Легендарный чип: Квантовый Дешифратор"},
    {"roomOrder":4,"roomType":"monster_wave","title":"Серверный Кластер: Волна Дедлоков","monsterArchetype":"Кибер-Страж Блокировки","monsterCount":7,"questionMechanic":"explorable","trapPenaltyHp":22,"lootDropChancePct":75,"rewardSummary":"+240 XP · 75 кибер-кредитов"},
    {"roomOrder":5,"roomType":"floor_boss","title":"Центральное Ядро: Нейро-Демон Графов","monsterArchetype":"Владыка Направленных Циклов","monsterCount":9,"questionMechanic":"explorable","trapPenaltyHp":35,"lootDropChancePct":100,"rewardSummary":"+480 XP · 160 кибер-кредитов · Корона Архитектора"}
  ]',
  1762253000000
),
(
  'dungeon-orbital-reactor-physics',
  'course-imported-physics-circuits',
  '🛰️ Орбитальный Реактор «Гелиос-IX»: Плазменный Контур',
  'orbital_reactor',
  3,
  3,
  '["fog_of_war","chrono_anomaly"]',
  '[
    {"roomOrder":1,"roomType":"monster_wave","title":"Шлюз Декомпрессии: Ионные Аномалии","monsterArchetype":"Плазменный Элементаль","monsterCount":4,"questionMechanic":"matching","trapPenaltyHp":14,"lootDropChancePct":55,"rewardSummary":"+140 XP · 40 энерго-ячеек"},
    {"roomOrder":2,"roomType":"trap_puzzle","title":"Короткое Замыкание Магнитной Катушки","monsterArchetype":"Импульсный Разрядник","monsterCount":2,"questionMechanic":"explorable","trapPenaltyHp":24,"lootDropChancePct":68,"rewardSummary":"+175 XP · Изолятор Поля"},
    {"roomOrder":3,"roomType":"shrine_blessing","title":"Криогенная Станция Подзарядки","monsterArchetype":"Голограмма Главного Инженера","monsterCount":1,"questionMechanic":"cloze","trapPenaltyHp":5,"lootDropChancePct":88,"rewardSummary":"Щит отряда +25% · Сброс перезарядки"},
    {"roomOrder":4,"roomType":"treasure_chest","title":"Контейнер Сверхпроводников","monsterArchetype":"Автономная Турель Охраны","monsterCount":3,"questionMechanic":"order","trapPenaltyHp":16,"lootDropChancePct":90,"rewardSummary":"Редкий модуль: Резонатор Теслы"},
    {"roomOrder":5,"roomType":"floor_boss","title":"Зал Сингулярности: Титан Лоренца","monsterArchetype":"Колосс Электромагнитного Вихря","monsterCount":7,"questionMechanic":"explorable","trapPenaltyHp":32,"lootDropChancePct":100,"rewardSummary":"+440 XP · 135 энерго-ячеек · Ядро Гелиоса"}
  ]',
  1762253500000
)
ON CONFLICT (id) DO NOTHING;

INSERT INTO custom_arena_blueprints (
  id,
  title,
  arena_mode,
  environment_style,
  rounds_count,
  time_per_question_sec,
  hazard_rule,
  allowed_mechanics_json,
  allow_stances_and_potions,
  prize_pool_tokens,
  trophy_title,
  updated_at
) VALUES
(
  'arena-archimedes-colosseum-1v1',
  '🏛️ Колизей Архимеда: Гладиаторская Дуэль 1v1',
  '1v1_duel',
  'archimedes_colosseum',
  5,
  20,
  'sudden_death_combo',
  '["quiz","matching","order","cloze"]',
  1,
  250,
  '🏆 Чемпион Колизея Архимеда',
  1762254000000
),
(
  'arena-cyber-dome-squad-4v4',
  '⚡ Кибер-Купол Матрицы: Битва Отрядов 4v4',
  'squad_clash_4v4',
  'cyber_grid_dome',
  7,
  18,
  'shrinking_timer',
  '["matching","order","explorable"]',
  1,
  450,
  '🌐 Гранд-Легион Неоновой Матрицы',
  1762254500000
),
(
  'arena-zero-g-station-royale',
  '🛸 Орбитальная Станция 0-G: Королевская Битва Класса',
  'class_battle_royale',
  'zero_g_station',
  10,
  15,
  'boss_interference',
  '["quiz","matching","order","cloze","explorable"]',
  1,
  600,
  '🚀 Повелитель Орбитального Сектора 0-G',
  1762255000000
),
(
  'arena-alchemist-hall-olympiad-blitz',
  '⚗️ Зал Великих Алхимиков: Олимпиадный Спринт Топ-100',
  'olympiad_speed_blitz',
  'grand_alchemist_hall',
  8,
  12,
  'mirror_damage',
  '["order","cloze","explorable"]',
  0,
  800,
  '👑 Магистр Олимпиадного Блица Топ-100',
  1762255500000
)
ON CONFLICT (id) DO NOTHING;
