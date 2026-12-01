import { useEffect, useState } from "react";
import { Hint } from "./Hint";
import {
  activateWorldForgeTheme,
  getWorldForgeOverview,
  saveWorldForgeLoot,
  saveWorldForgeMonster,
  simulateWorldForgeMonsterDrops,
  spawnWorldForgeMonsterRaid,
  type AggressionAi,
  type CustomLootItem,
  type CustomMonsterBoss,
  type DropSimulationResult,
  type EntityRank,
  type LootCategory,
  type LootDropRule,
  type LootRarity,
  type LootStatType,
  type MonsterPhase,
  type NarrativeThemeId,
  type PlatformNarrativeTheme,
  type ThemeLexicon,
  type ThemePalette,
  type VisualArchetype,
  type WeaknessQuestionKind,
  type WorldForgeOverview,
} from "./api";

type StudioTab = "themes" | "monsters" | "loot";

const RANK_LABELS: Record<EntityRank, { label: string; color: string }> = {
  minion_swarm: { label: "Прислужник / рой", color: "var(--neel)" },
  elite_guardian: { label: "Элитный страж", color: "#a855f7" },
  chapter_boss: { label: "Босс главы", color: "#f59e0b" },
  world_megaboss: { label: "Мировой мегабосс", color: "#ef4444" },
};

const ARCHETYPE_LABELS: Record<VisualArchetype, string> = {
  dragon_wyrm: "🐉 Дракон / виверна",
  cyber_daemon: "🤖 Сетевой кибердемон",
  quantum_leviathan: "🌌 Квантовый левиафан",
  clockwork_colossus: "⚙️ Заводной колосс",
  shadow_sphinx: "🦁 Теневая сфинкс",
  glitch_swarm: "👾 Рой глитч-аномалий",
};

const AI_LABELS: Record<AggressionAi, { title: string; desc: string }> = {
  balanced_tactician: {
    title: "🧠 Сбалансированный тактик",
    desc: "Чередует типы вопросов и постепенно повышает давление между фазами.",
  },
  berserk_enrage: {
    title: "🔥 Ярость берсерка (здоровье <30%)",
    desc: "Когда здоровье падает ниже 30%, таймер ускоряется, а ошибки наносят двойной урон.",
  },
  shield_regenerator: {
    title: "🛡️ Восстановление энергетического щита",
    desc: "Восстанавливает броню при разрыве серии; пробивается чередой точных ответов.",
  },
  swarm_multiplier: {
    title: "🐝 Разделение роя",
    desc: "Атакует группой: каждая ошибка призывает ещё одного прислужника.",
  },
  time_warper: {
    title: "⏳ Искажатель времени",
    desc: "Сокращает время на ход, но за быстрый ответ даёт дополнительный урон.",
  },
};

const WEAKNESS_LABELS: Record<WeaknessQuestionKind, string> = {
  quiz: "Классическая викторина",
  matching: "Сопоставление пар",
  order: "Порядок шагов / алгоритма",
  cloze: "Заполнение пропусков в формуле",
  explorable: "Интерактивная схема / поиск точки",
};

const RARITY_STYLES: Record<LootRarity, { label: string; color: string; bg: string }> = {
  common: { label: "Обычный", color: "#94a3b8", bg: "rgba(148,163,184,0.14)" },
  rare: { label: "Редкий", color: "var(--neel)", bg: "rgba(56,189,248,0.15)" },
  epic: { label: "Эпический", color: "var(--neel)", bg: "rgba(192,132,252,0.16)" },
  legendary: { label: "Легендарный", color: "var(--neel)", bg: "rgba(251,191,36,0.18)" },
  mythic: { label: "Мифический", color: "#f43f5e", bg: "rgba(244,63,94,0.20)" },
};

const CATEGORY_LABELS: Record<LootCategory, string> = {
  weapon_artifact: "⚔️ Оружие / артефакт знаний",
  armor_relic: "🛡️ Броня / эгида",
  consumable_buff: "🧪 Эликсир / свиток усиления",
  cyber_implant: "🦾 Кибермодуль / нейрочип",
  pet_companion: "🐾 Питомец / дрон-спутник",
  title_badge: "👑 Титул / знамя чемпиона",
};

const STAT_LABELS: Record<LootStatType, string> = {
  boss_dmg_pct: "% к урону по боссам и монстрам",
  xp_boost_pct: "% к получаемому опыту",
  timer_bonus_sec: "с дополнительного времени в «Топ-100» и рейдах",
  party_shield_hp: "ед. здоровья щита всей команды",
  combo_shield: "защита от ошибки при серии ответов",
  coin_multiplier: "% к награде монетами и жетонами",
};

const LEXICON_FIELDS: { key: keyof ThemeLexicon; label: string }[] = [
  { key: "hero", label: "Ученик / герой" },
  { key: "squad", label: "Отряд / команда" },
  { key: "boss", label: "Босс главы" },
  { key: "monster", label: "Обычные враги" },
  { key: "loot", label: "Добыча / награды" },
  { key: "dungeon", label: "Подземелье" },
  { key: "arena", label: "Боевая арена" },
  { key: "camp", label: "Тренировочный лагерь" },
  { key: "currency", label: "Игровая валюта" },
  { key: "xp", label: "Опыт" },
  { key: "mistakeForge", label: "Мастерская ошибок" },
  { key: "merchant", label: "Торговец" },
  { key: "campfire", label: "Привал / отдых" },
];

export function WorldForge() {
  const [overview, setOverview] = useState<WorldForgeOverview | null>(null);
  const [tab, setTab] = useState<StudioTab>("themes");
  const [loading, setLoading] = useState(true);
  const [statusMsg, setStatusMsg] = useState<string>("");
  const [errMsg, setErrMsg] = useState<string>("");

  // Theme editing state
  const [selectedThemeId, setSelectedThemeId] = useState<NarrativeThemeId>("high_fantasy");
  const [themeTitle, setThemeTitle] = useState("");
  const [themeSubtitle, setThemeSubtitle] = useState("");
  const [narratorTone, setNarratorTone] = useState("");
  const [paletteDraft, setPaletteDraft] = useState<ThemePalette>({
    primary: "#f59e0b",
    secondary: "#8b5cf6",
    glow: "rgba(245, 158, 11, 0.35)",
    badgeBg: "rgba(245, 158, 11, 0.16)",
    badgeBorder: "#f59e0b",
    bgGradient: "linear-gradient(135deg, #1e1b4b 0%, #0f172a 100%)",
  });
  const [lexiconDraft, setLexiconDraft] = useState<ThemeLexicon>({
    hero: "Герой знаний",
    squad: "Боевой отряд",
    boss: "Древний босс",
    monster: "Монстры бестиария",
    loot: "Магическая добыча",
    dungeon: "Подземелье испытаний",
    arena: "Колизей славы",
    camp: "Тренировочный лагерь",
    currency: "Золотые монеты",
    xp: "Опыт освоения",
    mistakeForge: "Мастерская ошибок",
    merchant: "Лавка странствующего торговца",
    campfire: "Привал у костра",
  });

  // Monster / Boss editor state
  const [selectedMonsterId, setSelectedMonsterId] = useState<string>("");
  const [monsterDraft, setMonsterDraft] = useState<CustomMonsterBoss | null>(null);
  const [spawnedRaidLink, setSpawnedRaidLink] = useState<{ url: string; title: string } | null>(null);

  // Loot & Drop Simulator state
  const [selectedLootId, setSelectedLootId] = useState<string>("");
  const [lootDraft, setLootDraft] = useState<CustomLootItem | null>(null);
  const [simTargetMonsterId, setSimTargetMonsterId] = useState<string>("");
  const [simKills, setSimKills] = useState<number>(10);
  const [simResult, setSimResult] = useState<DropSimulationResult | null>(null);

  const syncThemeSelection = (theme: PlatformNarrativeTheme) => {
    setSelectedThemeId(theme.id);
    setThemeTitle(theme.title);
    setThemeSubtitle(theme.subtitle);
    setNarratorTone(theme.narratorTone);
    setPaletteDraft({ ...theme.palette });
    setLexiconDraft({ ...theme.lexicon });
  };

  useEffect(() => {
    setLoading(true);
    getWorldForgeOverview()
      .then((data) => {
        setOverview(data);
        syncThemeSelection(data.activeTheme);
        if (data.monsters.length > 0) {
          const firstMob = data.monsters[0]!;
          setSelectedMonsterId(firstMob.id);
          setMonsterDraft(structuredClone(firstMob));
          setSimTargetMonsterId(firstMob.id);
          simulateWorldForgeMonsterDrops(firstMob.id, { kills: 10, seed: "initial-preview" })
            .then(setSimResult)
            .catch(() => {});
        }
        if (data.lootCatalog.length > 0) {
          const firstLoot = data.lootCatalog[0]!;
          setSelectedLootId(firstLoot.id);
          setLootDraft(structuredClone(firstLoot));
        }
      })
      .catch((e) => setErrMsg((e as Error).message))
      .finally(() => setLoading(false));
  }, []);

  const handleSelectThemeCard = (t: PlatformNarrativeTheme) => {
    syncThemeSelection(t);
    setStatusMsg("");
  };

  const handleActivateTheme = async () => {
    setErrMsg("");
    setStatusMsg("");
    try {
      const res = await activateWorldForgeTheme({
        themeId: selectedThemeId,
        title: themeTitle,
        subtitle: themeSubtitle,
        narratorTone,
        palette: paletteDraft,
        lexicon: lexiconDraft,
      });
      setOverview(res.overview);
      syncThemeSelection(res.activeTheme);
      window.dispatchEvent(
        new CustomEvent("saitory:world-theme-changed", { detail: res.activeTheme }),
      );
      setStatusMsg(
        `✅ Стиль «${res.activeTheme.title}» включён для всей платформы. Словарь и палитра обновлены.`,
      );
    } catch (e) {
      setErrMsg((e as Error).message);
    }
  };

  const handleSelectMonster = (m: CustomMonsterBoss) => {
    setSelectedMonsterId(m.id);
    setMonsterDraft(structuredClone(m));
    setSimTargetMonsterId(m.id);
    setSpawnedRaidLink(null);
  };

  const handleNewMonster = () => {
    const firstLootId = overview?.lootCatalog[0]?.id ?? "loot-chronicle-quill";
    const fresh: CustomMonsterBoss = {
      id: `mob-author-${Date.now().toString(36)}`,
      courseId: "global",
      name: "Архонт нейроуравнений",
      titleEpithet: "Повелитель сингулярности и высшей алгебры",
      entityRank: "chapter_boss",
      visualArchetype: "quantum_leviathan",
      iconEmoji: "🌌",
      auraColor: "#ec4899",
      scaleFactor: 1.35,
      spawnCount: 1,
      baseHp: 1200,
      armorPct: 25,
      turnTimerSec: 25,
      aggressionAi: "berserk_enrage",
      phases: [
        {
          hpThresholdPct: 100,
          phaseName: "Фаза 1: квантовый барьер",
          mechanicRule: "Обычная защита: каждый правильный ответ отнимает 150 ед. здоровья.",
          damageMultiplier: 1.0,
          weaknessQuestionKind: "matching",
        },
        {
          hpThresholdPct: 50,
          phaseName: "Фаза 2: распад формулы",
          mechanicRule: "Босс поднимает щит с пропусками — задания на заполнение пропусков наносят двойной урон.",
          damageMultiplier: 1.5,
          weaknessQuestionKind: "cloze",
        },
      ],
      battleCry: "«Докажите теорему до конца времени, иначе ваш отряд исчезнет за горизонтом событий!»",
      lootTable: [
        {
          lootId: firstLootId,
          dropChancePct: 75,
          minQty: 1,
          maxQty: 2,
          guaranteedFirstKill: true,
        },
      ],
      createdAt: Date.now(),
    };
    setSelectedMonsterId(fresh.id);
    setMonsterDraft(fresh);
  };

  const handleSaveMonster = async () => {
    if (!monsterDraft) return;
    setErrMsg("");
    setStatusMsg("");
    try {
      const res = await saveWorldForgeMonster(monsterDraft);
      setOverview(res.overview);
      setSelectedMonsterId(res.monster.id);
      setMonsterDraft(structuredClone(res.monster));
      setSimTargetMonsterId(res.monster.id);
      setStatusMsg(
        `✅ Монстр / босс «${res.monster.iconEmoji} ${res.monster.name} (×${res.monster.spawnCount})» сохранён в бестиарии.`,
      );
    } catch (e) {
      setErrMsg((e as Error).message);
    }
  };

  const handleSpawnRaid = async (monsterId: string) => {
    setErrMsg("");
    setStatusMsg("");
    try {
      const res = await spawnWorldForgeMonsterRaid(monsterId);
      setSpawnedRaidLink({ url: res.raidUrl, title: res.raid.title });
      setStatusMsg(
        `⚔️ Босс «${res.monster.name}» добавлен в активные рейды класса. Откройте ${res.raidUrl}, чтобы начать бой.`,
      );
    } catch (e) {
      setErrMsg((e as Error).message);
    }
  };

  const handleRunSimulation = async (targetId?: string) => {
    const idToSim = targetId ?? simTargetMonsterId ?? monsterDraft?.id;
    if (!idToSim) return;
    setErrMsg("");
    try {
      const out = await simulateWorldForgeMonsterDrops(idToSim, {
        kills: simKills,
        seed: `sim-${Date.now()}`,
      });
      setSimResult(out);
      setStatusMsg(
        `🎲 Симуляция завершена: ${out.killsSimulated} побед над «${out.monsterName} (×${out.spawnCount})».`,
      );
    } catch (e) {
      setErrMsg((e as Error).message);
    }
  };

  const handleNewLoot = () => {
    const fresh: CustomLootItem = {
      id: `loot-author-${Date.now().toString(36)}`,
      name: "Клинок квантовых аксиом",
      rarity: "mythic",
      category: "weapon_artifact",
      iconEmoji: "🗡️",
      statType: "boss_dmg_pct",
      statValue: 35,
      loreDescription:
        "Создан автором курса для победителей самых сложных рейдов: увеличивает урон по боссам на 35%.",
      createdAt: Date.now(),
    };
    setSelectedLootId(fresh.id);
    setLootDraft(fresh);
  };

  const handleSaveLoot = async () => {
    if (!lootDraft) return;
    setErrMsg("");
    setStatusMsg("");
    try {
      const res = await saveWorldForgeLoot(lootDraft);
      setOverview(res.overview);
      setSelectedLootId(res.lootItem.id);
      setLootDraft(structuredClone(res.lootItem));
      setStatusMsg(`💎 Предмет «${res.lootItem.iconEmoji} ${res.lootItem.name}» сохранён в каталоге.`);
    } catch (e) {
      setErrMsg((e as Error).message);
    }
  };

  if (loading && !overview) {
    return (
      <div className="card" style={{ padding: "2rem" }}>
        <h2>Загрузка</h2>
      </div>
    );
  }

  const activeTheme = overview?.activeTheme;

  return (
    <div data-testid="world-forge-page" style={{ display: "flex", flexDirection: "column", gap: "1.25rem" }}>
      {/* Hero Banner */}
      <div
        className="card"
        style={{
          background: "var(--surface)",
          border: `1px solid ${activeTheme?.palette.primary ?? "#f59e0b"}`,
          boxShadow: `0 0 28px ${activeTheme?.palette.glow ?? "rgba(245,158,11,0.2)"}`,
          padding: "1.35rem 1.5rem",
        }}
      >
        <div
          style={{
            display: "flex",
            justifyContent: "space-between",
            alignItems: "flex-start",
            gap: "1rem",
            flexWrap: "wrap",
          }}
        >
          <div>
            <div style={{ display: "flex", alignItems: "center", gap: ".6rem", flexWrap: "wrap" }}>
              <span
                style={{
                  background: "var(--surface-sunk)",
                  border: "1px solid var(--hairline)",
                  color: "var(--neel)",
                  padding: ".2rem .65rem",
                  borderRadius: "var(--radius-pill)",
                  fontSize: "13px",
                  fontWeight: 700,
                }}
              >
                Активный мир: {activeTheme?.title ?? "Фэнтези"}
              </span>
              <span className="muted" style={{ fontSize: ".82rem" }}>
                Герой: <b>{activeTheme?.lexicon.hero}</b> · Босс: <b>{activeTheme?.lexicon.boss}</b> · Добыча:{" "}
                <b>{activeTheme?.lexicon.loot}</b> · Валюта: <b>{activeTheme?.lexicon.currency}</b>
              </span>
            </div>
            <h1 style={{ margin: ".45rem 0 .25rem", fontSize: "1.55rem" }}>
              Кузница миров <Hint text="Настройте облик, фазы, волны монстров и добычу. Выберите фэнтези, киберпанк, космос, стимпанк или создайте собственный мир." />
            </h1>
          </div>
          <div style={{ display: "flex", gap: ".6rem", flexWrap: "wrap" }}>
            <a href="#/campaign-architect">
              <button className="ghost" type="button">
                Карта и арены
              </button>
            </a>
            <a href="#/training">
              <button className="ghost" type="button">
                Тренировочный лагерь
              </button>
            </a>
          </div>
        </div>

        {/* Summary KPI Strip */}
        <div
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(auto-fit, minmax(175px, 1fr))",
            gap: ".75rem",
            marginTop: "1rem",
          }}
        >
          <div style={{ padding: "var(--space-3) 0" }}>
            <div className="muted" style={{ fontSize: "13px" }}>
              Миры
            </div>
            <div style={{ fontSize: "1.25rem", fontWeight: 700 }}>
              {overview?.stats.totalThemes ?? 5} шаблонов + свой мир
            </div>
          </div>
          <div style={{ padding: "var(--space-3) 0" }}>
            <div className="muted" style={{ fontSize: "13px" }}>
              Бестиарий
            </div>
            <div style={{ fontSize: "1.25rem", fontWeight: 700, color: "var(--neel)" }}>
              {overview?.stats.totalMonsters ?? 0} ({overview?.stats.totalBosses ?? 0} боссов)
            </div>
          </div>
          <div style={{ padding: "var(--space-3) 0" }}>
            <div className="muted" style={{ fontSize: "13px" }}>
              Число врагов в волнах
            </div>
            <div style={{ fontSize: "1.25rem", fontWeight: 700, color: "var(--neel)" }}>
              {overview?.stats.totalSwarmUnits ?? 0} ед.
            </div>
          </div>
          <div style={{ padding: "var(--space-3) 0" }}>
            <div className="muted" style={{ fontSize: "13px" }}>
              Каталог добычи
            </div>
            <div style={{ fontSize: "1.25rem", fontWeight: 700, color: "var(--neel)" }}>
              {overview?.stats.totalLootItems ?? 0} ({overview?.stats.mythicAndLegendaryCount ?? 0} легендарных / мифических)
            </div>
          </div>
        </div>
      </div>

      {/* Mode Switch Tabs */}
      <div style={{ display: "flex", gap: ".6rem", flexWrap: "wrap" }}>
        <button
          type="button"
          data-testid="wf-tab-themes"
          className={tab === "themes" ? "" : "ghost"}
          onClick={() => setTab("themes")}
        >
          🎨 1. Мир и стиль
        </button>
        <button
          type="button"
          data-testid="wf-tab-monsters"
          className={tab === "monsters" ? "" : "ghost"}
          onClick={() => setTab("monsters")}
        >
          🐉 2. Монстры и боссы ({overview?.monsters.length ?? 0})
        </button>
        <button
          type="button"
          data-testid="wf-tab-loot"
          className={tab === "loot" ? "" : "ghost"}
          onClick={() => setTab("loot")}
        >
          💎 3. Добыча и награды ({overview?.lootCatalog.length ?? 0})
        </button>
      </div>

      {statusMsg && (
        <div
          className="card"
          data-testid="wf-status-banner"
          style={{
            border: "1px solid #10b981",
            background: "rgba(16, 185, 129, 0.12)",
            padding: ".75rem 1rem",
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            gap: "1rem",
            flexWrap: "wrap",
          }}
        >
          <span>{statusMsg}</span>
          {spawnedRaidLink && (
            <a href={spawnedRaidLink.url}>
              <button type="button">Открыть рейд</button> <Hint text={`Создан рейд с боссом: ${spawnedRaidLink.title}.`} />
            </a>
          )}
        </div>
      )}
      {errMsg && (
        <div className="card err" style={{ padding: ".75rem 1rem" }}>
          {errMsg}
        </div>
      )}

      {/* ==================== TAB 1: NARRATIVE THEMES & CUSTOM LEXICON ==================== */}
      {tab === "themes" && (
        <div className="resp-two-col">
          {/* Preset Theme Selector */}
          <div className="card" style={{ display: "flex", flexDirection: "column", gap: ".8rem" }}>
            <h3 style={{ margin: 0 }}>Настройки мира <Hint text="Выберите готовый мир или создайте собственный." /></h3>
            <p className="muted" style={{ margin: 0, fontSize: ".85rem" }}>
              При смене стиля обновятся палитра, тон ИИ-ведущего и словарь игровых терминов на платформе.
            </p>
            {(overview?.themes ?? []).map((t) => {
              const isSelected = t.id === selectedThemeId;
              return (
                <div
                  key={t.id}
                  data-testid={`theme-card-${t.id}`}
                  onClick={() => handleSelectThemeCard(t)}
                  style={{
                    cursor: "pointer",
                    padding: ".9rem 1rem",
                    borderRadius: "var(--radius-sm)",
                    background: "var(--surface)",
                    color: "var(--neel)",
                    border: isSelected
                      ? "2px solid var(--mor)"
                      : "1px solid var(--hairline)",
                    boxShadow: isSelected ? `0 0 18px ${t.palette.glow}` : "none",
                  }}
                >
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                    <strong style={{ fontSize: "1rem", color: "var(--neel)" }}>{t.title}</strong>
                    {t.isActive && (
                      <span
                        style={{
                          fontSize: "13px",
                          padding: ".15rem .5rem",
                          borderRadius: "var(--radius-pill)",
                          background: "rgba(16,185,129,0.2)",
                          color: "#34d399",
                          border: "1px solid #10b981",
                        }}
                      >
                        ✓ Сейчас активен
                      </span>
                    )}
                  </div>
                  <div className="muted" style={{ fontSize: ".82rem", marginTop: ".25rem" }}>
                    {t.subtitle}
                  </div>
                  <div
                    style={{
                      display: "flex",
                      gap: ".4rem",
                      flexWrap: "wrap",
                      marginTop: ".55rem",
                      fontSize: "13px",
                    }}
                  >
                    <span className="badge">{t.lexicon.hero}</span>
                    <span className="badge">{t.lexicon.boss}</span>
                    <span className="badge">{t.lexicon.dungeon}</span>
                    <span className="badge">{t.lexicon.currency}</span>
                  </div>
                </div>
              );
            })}
          </div>

          {/* Customizer Form for Selected Theme */}
          <div className="card" style={{ display: "flex", flexDirection: "column", gap: "1rem" }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap" }}>
              <h3 style={{ margin: 0 }}>Словарь <Hint text="Настройте мир и используемые в нём термины." /></h3>
              <button type="button" data-testid="btn-activate-theme" onClick={handleActivateTheme}>
                Применить
              </button>
              <Hint text="Настройки мира изменят палитру, тон и словарь всей платформы." />
            </div>

            <div className="resp-3-col">
              <label>
                <div className="muted" style={{ fontSize: "13px" }}>
                  Название игрового мира
                </div>
                <input
                  value={themeTitle}
                  onChange={(e) => setThemeTitle(e.target.value)}
                  placeholder="Например: Киберпанк — нейросеть 2099"
                />
              </label>
              <label>
                <div className="muted" style={{ fontSize: "13px" }}>
                  Подзаголовок / девиз мира
                </div>
                <input
                  value={themeSubtitle}
                  onChange={(e) => setThemeSubtitle(e.target.value)}
                  placeholder="Опишите атмосферу курса"
                />
              </label>
            </div>

            <label>
              <div className="muted" style={{ fontSize: "13px" }}>
                Характер и манера речи ИИ-помощника / рассказчика
              </div>
              <input
                value={narratorTone}
                onChange={(e) => setNarratorTone(e.target.value)}
                placeholder="Например: тактический ИИ корабля обращается к ученику «кадет»"
              />
            </label>

            {/* Palette Pickers */}
            <div className="resp-3-col">
              <label>
                <div className="muted" style={{ fontSize: "13px" }}>
                  Основной цвет
                </div>
                <div style={{ display: "flex", gap: ".4rem", alignItems: "center" }}>
                  <input
                    type="color"
                    value={paletteDraft.primary}
                    onChange={(e) => setPaletteDraft({ ...paletteDraft, primary: e.target.value })}
                    style={{ width: "42px", height: "34px", padding: "2px" }}
                  />
                  <input
                    value={paletteDraft.primary}
                    onChange={(e) => setPaletteDraft({ ...paletteDraft, primary: e.target.value })}
                  />
                </div>
              </label>
              <label>
                <div className="muted" style={{ fontSize: "13px" }}>
                  Дополнительный цвет
                </div>
                <div style={{ display: "flex", gap: ".4rem", alignItems: "center" }}>
                  <input
                    type="color"
                    value={paletteDraft.secondary}
                    onChange={(e) => setPaletteDraft({ ...paletteDraft, secondary: e.target.value })}
                    style={{ width: "42px", height: "34px", padding: "2px" }}
                  />
                  <input
                    value={paletteDraft.secondary}
                    onChange={(e) => setPaletteDraft({ ...paletteDraft, secondary: e.target.value })}
                  />
                </div>
              </label>
              <label>
                <div className="muted" style={{ fontSize: "13px" }}>
                  Градиент фона карточек
                </div>
                <input
                  value={paletteDraft.bgGradient}
                  onChange={(e) => setPaletteDraft({ ...paletteDraft, bgGradient: e.target.value })}
                />
              </label>
            </div>

            {/* Lexicon Grid */}
            <div>
              <div style={{ fontWeight: 600, marginBottom: ".5rem", fontSize: ".9rem" }}>
                📖 Игровой словарь (как элементы называются для учеников):
              </div>
              <div
                style={{
                  display: "grid",
                  gridTemplateColumns: "repeat(auto-fit, minmax(min(210px, 100%), 1fr))",
                  gap: ".6rem",
                }}
              >
                {LEXICON_FIELDS.map((lf) => (
                  <label key={lf.key}>
                    <div className="muted" style={{ fontSize: "13px" }}>
                      {lf.label}
                    </div>
                    <input
                      value={lexiconDraft[lf.key]}
                      onChange={(e) =>
                        setLexiconDraft({
                          ...lexiconDraft,
                          [lf.key]: e.target.value,
                        })
                      }
                    />
                  </label>
                ))}
              </div>
            </div>

            {/* Live Narrative Preview Box */}
            <div
              style={{
                padding: "1rem",
                borderRadius: "var(--radius-sm)",
                background: "var(--surface)",
                color: "var(--neel)",
                border: "1px solid var(--hairline)",
              }}
            >
              <div style={{ fontSize: "13px", color: "var(--neel)", fontWeight: 700 }}>
                ПРЕДПРОСМОТР:
              </div>
              <p style={{ margin: ".4rem 0 0", fontSize: ".9rem", lineHeight: 1.5 }}>
                «Внимание, <b>{lexiconDraft.hero}</b>! Ваш <b>{lexiconDraft.squad}</b> входит в{" "}
                <b>{lexiconDraft.dungeon}</b>. Победите врага — <b>{lexiconDraft.boss}</b>, соберите{" "}
                <b>{lexiconDraft.loot}</b> и получите <b>+250 {lexiconDraft.currency}</b> и{" "}
                <b>{lexiconDraft.xp}</b>. Перед боем загляните в <b>{lexiconDraft.camp}</b> или отдохните у{" "}
                <b>{lexiconDraft.campfire}</b>.»
              </p>
            </div>
          </div>
        </div>
      )}

      {/* ==================== TAB 2: MONSTER & BOSS EDITOR ==================== */}
      {tab === "monsters" && monsterDraft && (
        <div className="resp-sidebar-left">
          {/* Left Monster Roster */}
          <div className="card" style={{ display: "flex", flexDirection: "column", gap: ".65rem" }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
              <h3 style={{ margin: 0, fontSize: "1rem" }}>👹 Бестиарий</h3>
              <button type="button" data-testid="btn-new-monster" onClick={handleNewMonster}>
                + Создать
              </button>
            </div>
            {(overview?.monsters ?? []).map((m) => {
              const active = m.id === selectedMonsterId;
              const rInfo = RANK_LABELS[m.entityRank];
              return (
                <div
                  key={m.id}
                  data-testid={`monster-item-${m.id}`}
                  onClick={() => handleSelectMonster(m)}
                  style={{
                    cursor: "pointer",
                    padding: ".75rem .85rem",
                    borderRadius: "var(--radius-sm)",
                    border: active ? `2px solid ${m.auraColor}` : "1px solid rgba(148,163,184,0.22)",
                    background: active ? "var(--surface-sunk)" : "var(--surface)",
                  }}
                >
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                    <span style={{ fontWeight: 700 }}>
                      {m.iconEmoji} {m.name}
                    </span>
                    <span
                      style={{
                        fontSize: "13px",
                        padding: ".1rem .45rem",
                        borderRadius: "var(--radius-pill)",
                        background: "var(--surface)",
                        color: rInfo.color,
                        border: `1px solid ${rInfo.color}`,
                      }}
                    >
                      x{m.spawnCount}
                    </span>
                  </div>
                  <div className="muted" style={{ fontSize: "13px", marginTop: ".2rem" }}>
                    {rInfo.label} · {m.baseHp} ед. здоровья · Броня {m.armorPct}% · Фаз: {m.phases.length}
                  </div>
                </div>
              );
            })}
          </div>

          {/* Right Monster Designer & Visual Preview */}
          <div className="card" style={{ display: "flex", flexDirection: "column", gap: "1rem" }}>
            {/* Visual Preview Header Card */}
            <div
              style={{
                padding: "1.1rem 1.25rem",
                borderRadius: "var(--radius-md)",
                background: "transparent",
                border: "0",
                boxShadow: "none",
                display: "flex",
                justifyContent: "space-between",
                alignItems: "center",
                gap: "1rem",
                flexWrap: "wrap",
              }}
            >
              <div style={{ display: "flex", alignItems: "center", gap: "1rem" }}>
                <div
                  style={{
                    width: "72px",
                    height: "72px",
                    borderRadius: "var(--radius-md)",
                    background: "var(--surface-sunk)",
                    border: "2px solid var(--hairline)",
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                    fontSize: `${Math.min(2.6, 1.8 * monsterDraft.scaleFactor)}rem`,
                  }}
                >
                  {monsterDraft.iconEmoji}
                </div>
                <div>
                  <div style={{ display: "flex", gap: ".5rem", alignItems: "center", flexWrap: "wrap" }}>
                    <span
                      style={{
                        fontSize: "13px",
                        fontWeight: 700,
                        padding: ".15rem .55rem",
                        borderRadius: "var(--radius-pill)",
                        color: RANK_LABELS[monsterDraft.entityRank].color,
                        border: `1px solid ${RANK_LABELS[monsterDraft.entityRank].color}`,
                      }}
                    >
                      {RANK_LABELS[monsterDraft.entityRank].label}
                    </span>
                    <span className="badge">Число врагов: ×{monsterDraft.spawnCount}</span>
                    <span className="badge">{ARCHETYPE_LABELS[monsterDraft.visualArchetype]}</span>
                  </div>
                  <h2 style={{ margin: ".3rem 0 .15rem" }}>
                    {monsterDraft.name} — <span className="muted">{monsterDraft.titleEpithet}</span>
                  </h2>
                  <div style={{ fontSize: ".83rem", fontStyle: "italic", color: "var(--neel-muted)" }}>
                    {monsterDraft.battleCry}
                  </div>
                </div>
              </div>

              <div style={{ display: "flex", gap: ".5rem", flexWrap: "wrap" }}>
                <button type="button" data-testid="btn-save-monster" onClick={handleSaveMonster}>
                  💾 Сохранить
                </button>
                <button
                  type="button"
                  className="ghost"
                  data-testid="btn-sim-monster-drops"
                  onClick={() => {
                    handleRunSimulation(monsterDraft.id);
                    setTab("loot");
                  }}
                >
                  🎲 Симулировать 10 сражений
                </button>
                <button
                  type="button"
                  className="ghost"
                  data-testid="btn-spawn-boss-raid"
                  onClick={() => handleSpawnRaid(monsterDraft.id)}
                >
                  Создать рейд
                </button>
              </div>
            </div>

            {/* Parameters Grid */}
            <div className="resp-3-col">
              <label>
                <div className="muted" style={{ fontSize: "13px" }}>
                  Имя монстра / босса
                </div>
                <input
                  data-testid="input-monster-name"
                  value={monsterDraft.name}
                  onChange={(e) => setMonsterDraft({ ...monsterDraft, name: e.target.value })}
                />
              </label>
              <label>
                <div className="muted" style={{ fontSize: "13px" }}>
                  Титул / прозвище
                </div>
                <input
                  value={monsterDraft.titleEpithet}
                  onChange={(e) => setMonsterDraft({ ...monsterDraft, titleEpithet: e.target.value })}
                />
              </label>
              <label>
                <div className="muted" style={{ fontSize: "13px" }}>
                  Уровень угрозы
                </div>
                <select
                  value={monsterDraft.entityRank}
                  onChange={(e) =>
                    setMonsterDraft({ ...monsterDraft, entityRank: e.target.value as EntityRank })
                  }
                >
                  {Object.entries(RANK_LABELS).map(([k, v]) => (
                    <option key={k} value={k}>
                      {v.label}
                    </option>
                  ))}
                </select>
              </label>

              <label>
                <div className="muted" style={{ fontSize: "13px" }}>
                  Тип внешности (3D / спрайт)
                </div>
                <select
                  value={monsterDraft.visualArchetype}
                  onChange={(e) =>
                    setMonsterDraft({
                      ...monsterDraft,
                      visualArchetype: e.target.value as VisualArchetype,
                    })
                  }
                >
                  {Object.entries(ARCHETYPE_LABELS).map(([k, label]) => (
                    <option key={k} value={k}>
                      {label}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                <div className="muted" style={{ fontSize: "13px" }}>
                  Значок и цвет ауры
                </div>
                <div style={{ display: "flex", gap: ".4rem" }}>
                  <input
                    value={monsterDraft.iconEmoji}
                    onChange={(e) => setMonsterDraft({ ...monsterDraft, iconEmoji: e.target.value })}
                    style={{ width: "58px", textAlign: "center" }}
                  />
                  <input
                    type="color"
                    value={monsterDraft.auraColor}
                    onChange={(e) => setMonsterDraft({ ...monsterDraft, auraColor: e.target.value })}
                    style={{ width: "44px", height: "36px", padding: "2px" }}
                  />
                  <input
                    value={monsterDraft.auraColor}
                    onChange={(e) => setMonsterDraft({ ...monsterDraft, auraColor: e.target.value })}
                  />
                </div>
              </label>
              <label>
                <div className="muted" style={{ fontSize: "13px" }}>
                  Профиль поведения ИИ
                </div>
                <select
                  value={monsterDraft.aggressionAi}
                  onChange={(e) =>
                    setMonsterDraft({
                      ...monsterDraft,
                      aggressionAi: e.target.value as AggressionAi,
                    })
                  }
                >
                  {Object.entries(AI_LABELS).map(([k, v]) => (
                    <option key={k} value={k}>
                      {v.title}
                    </option>
                  ))}
                </select>
              </label>
            </div>

            {/* Numeric Sliders: Spawn Quantity, Base HP, Armor, Timer, Scale */}
            <div
              className="resp-5-col"
              style={{
                padding: ".85rem",
                borderRadius: "var(--radius-sm)",
                background: "var(--surface)",
              }}
            >
              <label>
                <div className="muted" style={{ fontSize: "13px" }}>
                  Число врагов: <b>×{monsterDraft.spawnCount}</b>
                </div>
                <input
                  type="range"
                  min={1}
                  max={20}
                  value={monsterDraft.spawnCount}
                  onChange={(e) =>
                    setMonsterDraft({ ...monsterDraft, spawnCount: Number(e.target.value) })
                  }
                />
              </label>
              <label>
                <div className="muted" style={{ fontSize: "13px" }}>
                  Базовое здоровье: <b>{monsterDraft.baseHp}</b>
                </div>
                <input
                  type="range"
                  min={100}
                  max={5000}
                  step={50}
                  value={monsterDraft.baseHp}
                  onChange={(e) =>
                    setMonsterDraft({ ...monsterDraft, baseHp: Number(e.target.value) })
                  }
                />
              </label>
              <label>
                <div className="muted" style={{ fontSize: "13px" }}>
                  Броня / щит: <b>{monsterDraft.armorPct}%</b>
                </div>
                <input
                  type="range"
                  min={0}
                  max={80}
                  step={5}
                  value={monsterDraft.armorPct}
                  onChange={(e) =>
                    setMonsterDraft({ ...monsterDraft, armorPct: Number(e.target.value) })
                  }
                />
              </label>
              <label>
                <div className="muted" style={{ fontSize: "13px" }}>
                  Таймер хода: <b>{monsterDraft.turnTimerSec} с</b>
                </div>
                <input
                  type="range"
                  min={10}
                  max={90}
                  step={5}
                  value={monsterDraft.turnTimerSec}
                  onChange={(e) =>
                    setMonsterDraft({ ...monsterDraft, turnTimerSec: Number(e.target.value) })
                  }
                />
              </label>
              <label>
                <div className="muted" style={{ fontSize: "13px" }}>
                  Масштаб: <b>×{monsterDraft.scaleFactor.toFixed(2)}</b>
                </div>
                <input
                  type="range"
                  min={0.7}
                  max={2.0}
                  step={0.05}
                  value={monsterDraft.scaleFactor}
                  onChange={(e) =>
                    setMonsterDraft({ ...monsterDraft, scaleFactor: Number(e.target.value) })
                  }
                />
              </label>
            </div>

            <label>
              <div className="muted" style={{ fontSize: "13px" }}>
                Боевой клич / фраза в начале боя
              </div>
              <input
                value={monsterDraft.battleCry}
                onChange={(e) => setMonsterDraft({ ...monsterDraft, battleCry: e.target.value })}
              />
            </label>

            {/* Boss Phases Editor */}
            <div>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: ".5rem" }}>
                <strong style={{ fontSize: ".92rem" }}>
                  ⚡ Фазы босса и уязвимости в заданиях ({monsterDraft.phases.length})
                </strong>
                <button
                  type="button"
                  className="ghost"
                  onClick={() => {
                    const nextPhase: MonsterPhase = {
                      hpThresholdPct: 25,
                       phaseName: `Фаза ${monsterDraft.phases.length + 1}: последний бой`,
                       mechanicRule: "Критическая фаза: нужна цепочка ответов без ошибок.",
                      damageMultiplier: 2.0,
                      weaknessQuestionKind: "order",
                    };
                    setMonsterDraft({
                      ...monsterDraft,
                      phases: [...monsterDraft.phases, nextPhase],
                    });
                  }}
                >
                  + Добавить фазу боя
                </button>
              </div>
              <div style={{ display: "flex", flexDirection: "column", gap: ".6rem" }}>
                {monsterDraft.phases.map((ph, idx) => (
                  <div
                    key={idx}
                    className="wf-phase-row"
                    style={{
                      padding: ".65rem",
                      borderRadius: "8px",
                      background: "var(--surface)",
                      border: "1px solid rgba(148,163,184,0.2)",
                    }}
                  >
                    <label>
                      <div className="muted" style={{ fontSize: ".7rem" }}>
                        Порог здоровья (%)
                      </div>
                      <input
                        type="number"
                        min={5}
                        max={100}
                        value={ph.hpThresholdPct}
                        onChange={(e) => {
                          const next = [...monsterDraft.phases];
                          next[idx] = { ...ph, hpThresholdPct: Number(e.target.value) };
                          setMonsterDraft({ ...monsterDraft, phases: next });
                        }}
                      />
                    </label>
                    <label>
                      <div className="muted" style={{ fontSize: ".7rem" }}>
                        Название фазы
                      </div>
                      <input
                        value={ph.phaseName}
                        onChange={(e) => {
                          const next = [...monsterDraft.phases];
                          next[idx] = { ...ph, phaseName: e.target.value };
                          setMonsterDraft({ ...monsterDraft, phases: next });
                        }}
                      />
                    </label>
                    <label>
                      <div className="muted" style={{ fontSize: ".7rem" }}>
                        Правило / атака фазы
                      </div>
                      <input
                        value={ph.mechanicRule}
                        onChange={(e) => {
                          const next = [...monsterDraft.phases];
                          next[idx] = { ...ph, mechanicRule: e.target.value };
                          setMonsterDraft({ ...monsterDraft, phases: next });
                        }}
                      />
                    </label>
                    <label>
                      <div className="muted" style={{ fontSize: ".7rem" }}>
                        Уязвимость к типу задания
                      </div>
                      <select
                        value={ph.weaknessQuestionKind}
                        onChange={(e) => {
                          const next = [...monsterDraft.phases];
                          next[idx] = {
                            ...ph,
                            weaknessQuestionKind: e.target.value as WeaknessQuestionKind,
                          };
                          setMonsterDraft({ ...monsterDraft, phases: next });
                        }}
                      >
                        {Object.entries(WEAKNESS_LABELS).map(([k, label]) => (
                          <option key={k} value={k}>
                            {label}
                          </option>
                        ))}
                      </select>
                    </label>
                    <label>
                      <div className="muted" style={{ fontSize: ".7rem" }}>
                        Множитель урона
                      </div>
                      <input
                        type="number"
                        step={0.25}
                        min={0.5}
                        max={4}
                        value={ph.damageMultiplier}
                        onChange={(e) => {
                          const next = [...monsterDraft.phases];
                          next[idx] = { ...ph, damageMultiplier: Number(e.target.value) };
                          setMonsterDraft({ ...monsterDraft, phases: next });
                        }}
                      />
                    </label>
                  </div>
                ))}
              </div>
            </div>

            {/* Monster Drop Table Editor */}
            <div>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: ".5rem" }}>
                <strong style={{ fontSize: ".92rem" }}>
                  🎁 Loot drop table for this Boss/Monster ({monsterDraft.lootTable.length})
                </strong>
                <button
                  type="button"
                  className="ghost"
                  onClick={() => {
                    const fallbackLootId = overview?.lootCatalog[0]?.id ?? "loot-chronicle-quill";
                    const nextRule: LootDropRule = {
                      lootId: fallbackLootId,
                      dropChancePct: 45,
                      minQty: 1,
                      maxQty: 2,
                      guaranteedFirstKill: false,
                    };
                    setMonsterDraft({
                      ...monsterDraft,
                      lootTable: [...monsterDraft.lootTable, nextRule],
                    });
                  }}
                >
                  + Add item to drop
                </button>
              </div>
              <div style={{ display: "flex", flexDirection: "column", gap: ".5rem" }}>
                {monsterDraft.lootTable.map((rule, rIdx) => (
                  <div
                    key={rIdx}
                    className="wf-loot-row"
                    style={{
                      padding: ".55rem .7rem",
                      borderRadius: "8px",
                      background: "var(--surface)",
                    }}
                  >
                    <select
                      value={rule.lootId}
                      onChange={(e) => {
                        const next = [...monsterDraft.lootTable];
                        next[rIdx] = { ...rule, lootId: e.target.value };
                        setMonsterDraft({ ...monsterDraft, lootTable: next });
                      }}
                    >
                      {(overview?.lootCatalog ?? []).map((item) => (
                        <option key={item.id} value={item.id}>
                          {item.iconEmoji} {item.name} ({RARITY_STYLES[item.rarity].label})
                        </option>
                      ))}
                    </select>
                    <label>
                      <span className="muted" style={{ fontSize: ".7rem" }}>
                        Вероятность: {rule.dropChancePct}%
                      </span>
                      <input
                        type="number"
                        min={1}
                        max={100}
                        value={rule.dropChancePct}
                        onChange={(e) => {
                          const next = [...monsterDraft.lootTable];
                          next[rIdx] = { ...rule, dropChancePct: Number(e.target.value) };
                          setMonsterDraft({ ...monsterDraft, lootTable: next });
                        }}
                      />
                    </label>
                    <label>
                      <span className="muted" style={{ fontSize: ".7rem" }}>
                        Мин. количество
                      </span>
                      <input
                        type="number"
                        min={1}
                        max={10}
                        value={rule.minQty}
                        onChange={(e) => {
                          const next = [...monsterDraft.lootTable];
                          next[rIdx] = { ...rule, minQty: Number(e.target.value) };
                          setMonsterDraft({ ...monsterDraft, lootTable: next });
                        }}
                      />
                    </label>
                    <label>
                      <span className="muted" style={{ fontSize: ".7rem" }}>
                        Макс. количество
                      </span>
                      <input
                        type="number"
                        min={1}
                        max={20}
                        value={rule.maxQty}
                        onChange={(e) => {
                          const next = [...monsterDraft.lootTable];
                          next[rIdx] = { ...rule, maxQty: Number(e.target.value) };
                          setMonsterDraft({ ...monsterDraft, lootTable: next });
                        }}
                      />
                    </label>
                    <label style={{ display: "flex", alignItems: "center", gap: ".4rem", fontSize: "13px" }}>
                      <input
                        type="checkbox"
                        checked={rule.guaranteedFirstKill}
                        onChange={(e) => {
                          const next = [...monsterDraft.lootTable];
                          next[rIdx] = { ...rule, guaranteedFirstKill: e.target.checked };
                          setMonsterDraft({ ...monsterDraft, lootTable: next });
                        }}
                      />
                      100% при первом сражении
                    </label>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ==================== TAB 3: LOOT CATALOG & 10x DROP SIMULATOR ==================== */}
      {tab === "loot" && (
        <div className="resp-equal-col">
          {/* Left Column: Loot Catalog & Item Creator */}
          <div className="card" style={{ display: "flex", flexDirection: "column", gap: ".9rem" }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
              <h3 style={{ margin: 0 }}>Добыча</h3>
              <button type="button" data-testid="btn-new-loot" onClick={handleNewLoot}>
                + Создать предмет
              </button>
            </div>

            <div
              style={{
                display: "grid",
                gridTemplateColumns: "repeat(auto-fit, minmax(min(220px, 100%), 1fr))",
                gap: ".65rem",
              }}
            >
              {(overview?.lootCatalog ?? []).map((item) => {
                const rStyle = RARITY_STYLES[item.rarity];
                const isSelected = item.id === selectedLootId;
                return (
                  <div
                    key={item.id}
                    data-testid={`loot-card-${item.id}`}
                    onClick={() => {
                      setSelectedLootId(item.id);
                      setLootDraft(structuredClone(item));
                    }}
                    style={{
                      cursor: "pointer",
                      padding: ".75rem",
                      borderRadius: "var(--radius-sm)",
                      background: rStyle.bg,
                      border: isSelected ? `2px solid ${rStyle.color}` : `1px solid ${rStyle.color}55`,
                    }}
                  >
                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                      <strong>
                        {item.iconEmoji} {item.name}
                      </strong>
                      <span
                        style={{
                          fontSize: ".7rem",
                          color: rStyle.color,
                          fontWeight: 700,
                        }}
                      >
                        {rStyle.label}
                      </span>
                    </div>
                    <div style={{ fontSize: "13px", color: "#e2e8f0", marginTop: ".3rem" }}>
                      +{item.statValue} {STAT_LABELS[item.statType]}
                    </div>
                    <div className="muted" style={{ fontSize: "13px", marginTop: ".2rem" }}>
                      {item.loreDescription}
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Selected Loot Item Editor */}
            {lootDraft && (
              <div
                style={{
                  padding: "1rem",
                  borderRadius: "var(--radius-sm)",
                  background: "var(--surface)",
                  border: "1px solid rgba(148,163,184,0.25)",
                  display: "flex",
                  flexDirection: "column",
                  gap: ".75rem",
                }}
              >
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: ".5rem" }}>
                  <strong>🛠️ Редактор предмета: {lootDraft.iconEmoji} {lootDraft.name}</strong>
                  <button type="button" data-testid="btn-save-loot" onClick={handleSaveLoot}>
                    💾 Сохранить предмет
                  </button>
                </div>
                <div className="resp-3-col">
                  <label>
                    <div className="muted" style={{ fontSize: "13px" }}>
                      Значок
                    </div>
                    <input
                      value={lootDraft.iconEmoji}
                      onChange={(e) => setLootDraft({ ...lootDraft, iconEmoji: e.target.value })}
                    />
                  </label>
                  <label>
                    <div className="muted" style={{ fontSize: "13px" }}>
                      Название предмета
                    </div>
                    <input
                      data-testid="input-loot-name"
                      value={lootDraft.name}
                      onChange={(e) => setLootDraft({ ...lootDraft, name: e.target.value })}
                    />
                  </label>
                  <label>
                    <div className="muted" style={{ fontSize: "13px" }}>
                      Редкость
                    </div>
                    <select
                      value={lootDraft.rarity}
                      onChange={(e) => setLootDraft({ ...lootDraft, rarity: e.target.value as LootRarity })}
                    >
                      {Object.entries(RARITY_STYLES).map(([k, v]) => (
                        <option key={k} value={k}>
                          {v.label}
                        </option>
                      ))}
                    </select>
                  </label>
                </div>

                <div className="resp-3-col">
                  <label>
                    <div className="muted" style={{ fontSize: "13px" }}>
                      Категория снаряжения
                    </div>
                    <select
                      value={lootDraft.category}
                      onChange={(e) =>
                        setLootDraft({ ...lootDraft, category: e.target.value as LootCategory })
                      }
                    >
                      {Object.entries(CATEGORY_LABELS).map(([k, label]) => (
                        <option key={k} value={k}>
                          {label}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label>
                    <div className="muted" style={{ fontSize: "13px" }}>
                      Боевой / учебный бонус
                    </div>
                    <select
                      value={lootDraft.statType}
                      onChange={(e) =>
                        setLootDraft({ ...lootDraft, statType: e.target.value as LootStatType })
                      }
                    >
                      {Object.entries(STAT_LABELS).map(([k, label]) => (
                        <option key={k} value={k}>
                          {label}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label>
                    <div className="muted" style={{ fontSize: "13px" }}>
                      Размер бонуса (+N)
                    </div>
                    <input
                      type="number"
                      min={1}
                      max={500}
                      value={lootDraft.statValue}
                      onChange={(e) => setLootDraft({ ...lootDraft, statValue: Number(e.target.value) })}
                    />
                  </label>
                </div>

                <label>
                  <div className="muted" style={{ fontSize: "13px" }}>
                    Описание и эффект для ученика
                  </div>
                  <input
                    value={lootDraft.loreDescription}
                    onChange={(e) => setLootDraft({ ...lootDraft, loreDescription: e.target.value })}
                  />
                </label>
              </div>
            )}
          </div>

          {/* Right Column: Interactive 10x Drop Roll Simulator */}
          <div className="card" style={{ display: "flex", flexDirection: "column", gap: ".9rem" }}>
            <h3 style={{ margin: 0 }}>Награды <Hint text="Проверьте, как выпадает добыча." /></h3>
            <p className="muted" style={{ margin: 0, fontSize: ".83rem" }}>
              Проверьте, сколько артефактов и какой редкости получат ученики за серию побед над выбранным боссом или волной монстров.
            </p>

            <div className="wf-sim-bar">
              <label>
                <div className="muted" style={{ fontSize: "13px" }}>
                  Целевой монстр / босс
                </div>
                <select
                  value={simTargetMonsterId}
                  onChange={(e) => setSimTargetMonsterId(e.target.value)}
                >
                  {(overview?.monsters ?? []).map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.iconEmoji} {m.name} (x{m.spawnCount})
                    </option>
                  ))}
                </select>
              </label>
              <label>
                <div className="muted" style={{ fontSize: "13px" }}>
                  Число сражений
                </div>
                <input
                  type="number"
                  min={1}
                  max={50}
                  value={simKills}
                  onChange={(e) => setSimKills(Number(e.target.value))}
                />
              </label>
              <button
                type="button"
                data-testid="btn-run-drop-sim"
                onClick={() => handleRunSimulation(simTargetMonsterId)}
              >
                🎲 Бросить кубик ({simKills} раз)
              </button>
            </div>

            {simResult && (
              <div
                data-testid="drop-sim-results"
                style={{ display: "flex", flexDirection: "column", gap: ".8rem" }}
              >
                <div
                  style={{
                    display: "grid",
                    gridTemplateColumns: "repeat(auto-fit, minmax(min(180px, 100%), 1fr))",
                    gap: ".6rem",
                    padding: ".75rem",
                    borderRadius: "var(--radius-sm)",
                    background: "var(--surface)",
                  }}
                >
                  <div>
                    <div className="muted" style={{ fontSize: "13px" }}>
                      Средняя добыча за бой
                    </div>
                    <strong style={{ fontSize: "1.1rem", color: "var(--neel)" }}>
                      {simResult.expectedValuePerEncounter.avgItemsPerKill} предметов
                    </strong>
                  </div>
                  <div>
                    <div className="muted" style={{ fontSize: "13px" }}>
                      Бонус шанса за размер отряда (×{simResult.spawnCount})
                    </div>
                    <strong style={{ fontSize: "1.1rem", color: "var(--neel)" }}>
                      +{simResult.swarmChanceBonusPct}%
                    </strong>
                  </div>
                  <div>
                    <div className="muted" style={{ fontSize: "13px" }}>
                      Средний прирост характеристик
                    </div>
                    <strong style={{ fontSize: "1.1rem", color: "#34d399" }}>
                      +{simResult.expectedValuePerEncounter.avgStatPowerPerKill} баллов
                    </strong>
                  </div>
                </div>

                {/* Per-item aggregated drops */}
                <div style={{ display: "flex", flexDirection: "column", gap: ".45rem" }}>
                  <strong style={{ fontSize: ".85rem" }}>
                    Предметы за {simResult.killsSimulated} смоделированных побед:
                  </strong>
                  {simResult.dropsByItem.map((d) => {
                    const rStyle = RARITY_STYLES[d.rarity];
                    return (
                      <div
                        key={d.lootId}
                        style={{
                          display: "flex",
                          justifyContent: "space-between",
                          alignItems: "center",
                          padding: ".55rem .75rem",
                          borderRadius: "8px",
                          background: rStyle.bg,
                          border: `1px solid ${rStyle.color}55`,
                        }}
                      >
                        <div>
                          <strong>
                            {d.iconEmoji} {d.name}
                          </strong>{" "}
                          <span style={{ fontSize: "13px", color: rStyle.color }}>({rStyle.label})</span>
                          <div className="muted" style={{ fontSize: "13px" }}>
                            Фактический шанс: {d.dropChancePct}% · Выпало в боях: {d.timesDropped}/
                            {simResult.killsSimulated}
                          </div>
                        </div>
                        <div style={{ fontWeight: 700, fontSize: "1rem", color: rStyle.color }}>
                          ×{d.totalQuantity} шт.
                        </div>
                      </div>
                    );
                  })}
                </div>

                {/* Kill-by-kill log */}
                <div
                  style={{
                    maxHeight: "200px",
                    overflowY: "auto",
                    padding: ".65rem",
                    borderRadius: "8px",
                    background: "var(--surface)",
                    fontSize: "13px",
                    display: "flex",
                    flexDirection: "column",
                    gap: ".35rem",
                  }}
                >
                  {simResult.killLog.map((kl) => (
                    <div key={kl.killNumber} style={{ display: "flex", justifyContent: "space-between" }}>
                      <span className="muted">Победа №{kl.killNumber}:</span>
                      <span>
                        {kl.itemsDropped.length === 0
                          ? "Без трофеев"
                          : kl.itemsDropped
                              .map((it) => `${it.iconEmoji} ${it.name} (x${it.qty})`)
                              .join(" · ")}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
