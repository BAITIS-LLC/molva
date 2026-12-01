/**
 * Hero Path, Dungeon, and Arena Architect (#/campaign-architect)
 * Cross-linked with #/world-forge, #/teacher, #/training, and #/hero.
 */
import { useEffect, useState } from "react";
import { get, post } from "./api";
import { Hint } from "./Hint";

type NodeLane = "main" | "upper_branch" | "lower_branch";
type NodeType = "lesson_gate" | "training_camp" | "dungeon_delve" | "campfire_merchant" | "arena_clash" | "boss_raid" | "top100_trial";

interface MilestoneNode {
  id: string;
  stepOrder: number;
  lane: NodeLane;
  nodeType: NodeType;
  title: string;
  subtitle: string;
  prerequisiteIds: string[];
  minScorePct: number;
  enemyCount: number;
  rewardXp: number;
  rewardCoins: number;
  rewardLootName: string;
}

interface HeroPathCampaign {
  id: string;
  courseId: string;
  title: string;
  subtitle: string;
  themeStyle: string;
  difficultyTier: string;
  nodes: MilestoneNode[];
  edges: { from: string; to: string; branchLabel: string }[];
  totalXpReward: number;
}

interface DungeonRoom {
  roomOrder: number;
  roomType: "monster_wave" | "trap_puzzle" | "treasure_chest" | "shrine_blessing" | "floor_boss";
  title: string;
  monsterArchetype: string;
  monsterCount: number;
  questionMechanic: "matching" | "order" | "cloze" | "explorable";
  trapPenaltyHp: number;
  lootDropChancePct: number;
  rewardSummary: string;
}

interface DungeonBlueprint {
  id: string;
  courseId: string;
  title: string;
  biomeStyle: string;
  floorsCount: number;
  partySizeRecommended: number;
  modifiers: string[];
  rooms: DungeonRoom[];
}

interface ArenaBlueprint {
  id: string;
  title: string;
  arenaMode: string;
  environmentStyle: string;
  roundsCount: number;
  timePerQuestionSec: number;
  hazardRule: string;
  allowedMechanics: string[];
  allowStancesAndPotions: boolean;
  prizePoolTokens: number;
  trophyTitle: string;
}

interface SimulationReport {
  campaignId: string;
  campaignTitle: string;
  estimatedDurationMin: number;
  mainPathDurationMin: number;
  upperShortcutDurationMin: number;
  lowerSafeDurationMin: number;
  totalXpYield: number;
  totalCoinYield: number;
  totalEnemyWaves: number;
  recommendedStudentLevel: number;
  balanceRating: "optimal" | "intense" | "extreme";
  difficultyCurve: { nodeId: string; stepOrder: number; lane: NodeLane; title: string; difficultyScore: number; estimatedMin: number; minScorePct: number; enemyCount: number }[];
  bottleneckWarnings: string[];
  studentPreviewRoute: string;
}

const NODE_TYPE_LABELS: Record<NodeType, string> = {
  lesson_gate: "Видеоурок",
  training_camp: "Тренировочный лагерь",
  dungeon_delve: "Подземелье",
  campfire_merchant: "Привал / торговец",
  arena_clash: "Арена",
  boss_raid: "Рейд с боссом",
  top100_trial: "Испытание «Топ-100»",
};

const LANE_LABELS: Record<NodeLane, string> = {
  upper_branch: "Верхняя ветка: сложный путь в обход элитного стража",
  main: "Основной путь",
  lower_branch: "Нижняя ветка: лагерь и костёр",
};

const BIOME_LABELS: Record<string, string> = {
  ancient_crypt: "Древний склеп",
  neon_mainframe: "Неоновый мейнфрейм",
  orbital_reactor: "Орбитальный реактор",
  clockwork_vault: "Заводное хранилище",
  crystal_observatory: "Кристальная обсерватория",
};

const MODIFIER_LABELS: Record<string, string> = {
  fog_of_war: "Туман войны",
  double_loot: "Двойная добыча ×2",
  no_hints_hardcore: "Сложный режим без подсказок",
  chrono_anomaly: "Временная аномалия",
};

const ROOM_TYPE_LABELS: Record<DungeonRoom["roomType"], string> = {
  monster_wave: "Волна монстров",
  trap_puzzle: "Ловушка-загадка",
  treasure_chest: "Сокровищница",
  shrine_blessing: "Святилище благословения",
  floor_boss: "Логово босса этажа",
};

const ARENA_MODE_LABELS: Record<string, string> = {
  "1v1_duel": "Дуэль 1 на 1",
  squad_clash_4v4: "Командный бой 4 на 4",
  class_battle_royale: "Королевская битва класса",
  olympiad_speed_blitz: "Скоростной блиц олимпиады",
};

const ARENA_ENV_LABELS: Record<string, string> = {
  archimedes_colosseum: "Колизей Архимеда",
  cyber_grid_dome: "Купол киберсети",
  zero_g_station: "Орбитальная станция в невесомости",
  grand_alchemist_hall: "Зал великих алхимиков",
};

const HAZARD_LABELS: Record<string, string> = {
  none: "Без особых условий",
  sudden_death_combo: "Мгновенное поражение при разрыве серии",
  shrinking_timer: "Уменьшающийся таймер",
  mirror_damage: "Отражение урона",
  boss_interference: "Вмешательство босса",
};

export function CampaignArchitect() {
  const [tab, setTab] = useState<"hero_path" | "dungeons" | "arenas">("hero_path");
  const [heroPaths, setHeroPaths] = useState<HeroPathCampaign[]>([]);
  const [dungeons, setDungeons] = useState<DungeonBlueprint[]>([]);
  const [arenas, setArenas] = useState<ArenaBlueprint[]>([]);
  const [telemetry, setTelemetry] = useState<any>(null);
  const [selectedCampaign, setSelectedCampaign] = useState<HeroPathCampaign | null>(null);
  const [selectedNodeIdx, setSelectedNodeIdx] = useState<number>(0);
  const [simReport, setSimReport] = useState<SimulationReport | null>(null);
  const [selectedDungeon, setSelectedDungeon] = useState<DungeonBlueprint | null>(null);
  const [selectedArena, setSelectedArena] = useState<ArenaBlueprint | null>(null);
  const [statusMsg, setStatusMsg] = useState<string>("");

  const loadOverview = async () => {
    const res = await get<{ heroPaths: HeroPathCampaign[]; dungeons: DungeonBlueprint[]; arenas: ArenaBlueprint[]; telemetry: any }>("/campaign-architect/overview");
    setHeroPaths(res.heroPaths);
    setDungeons(res.dungeons);
    setArenas(res.arenas);
    setTelemetry(res.telemetry);
    if (!selectedCampaign && res.heroPaths[0]) setSelectedCampaign(structuredClone(res.heroPaths[0]));
    if (!selectedDungeon && res.dungeons[0]) setSelectedDungeon(structuredClone(res.dungeons[0]));
    if (!selectedArena && res.arenas[0]) setSelectedArena(structuredClone(res.arenas[0]));
  };

  useEffect(() => {
    loadOverview().catch(() => {});
  }, []);

  const saveCurrentCampaign = async () => {
    if (!selectedCampaign) return;
    const res = await post<{ heroPath: HeroPathCampaign; simulation: SimulationReport; overview: any }>("/campaign-architect/hero-paths/save", selectedCampaign);
    setSelectedCampaign(structuredClone(res.heroPath));
    setSimReport(res.simulation);
    setHeroPaths(res.overview.heroPaths);
    setTelemetry(res.overview.telemetry);
    setStatusMsg(`Маршрут «${res.heroPath.title}» сохранён и сбалансирован.`);
  };

  const runSimulation = async () => {
    if (!selectedCampaign) return;
    const res = await post<{ simulation: SimulationReport }>(`/campaign-architect/hero-paths/${selectedCampaign.id}/simulate`, {});
    setSimReport(res.simulation);
    setStatusMsg(`Симуляция завершена: около ${res.simulation.estimatedDurationMin} мин · ${res.simulation.totalXpYield} ед. опыта`);
  };

  const addCampaignNode = () => {
    if (!selectedCampaign) return;
    const nextStep = (selectedCampaign.nodes.reduce((m, n) => Math.max(m, n.stepOrder), 0) || 1) + 1;
    const prevNode = selectedCampaign.nodes[selectedCampaign.nodes.length - 1];
    const newNode: MilestoneNode = {
      id: `node-${Date.now().toString().slice(-4)}`,
      stepOrder: nextStep,
      lane: "main",
      nodeType: "dungeon_delve",
      title: `Новый этап №${selectedCampaign.nodes.length + 1}`,
      subtitle: "Испытание на карте маршрута героя",
      prerequisiteIds: prevNode ? [prevNode.id] : [],
      minScorePct: 80,
      enemyCount: 4,
      rewardXp: 250,
      rewardCoins: 60,
      rewardLootName: "Сундук архитектора",
    };
    const nextNodes = [...selectedCampaign.nodes, newNode];
    setSelectedCampaign({ ...selectedCampaign, nodes: nextNodes });
    setSelectedNodeIdx(nextNodes.length - 1);
  };

  const updateSelectedNode = (patch: Partial<MilestoneNode>) => {
    if (!selectedCampaign) return;
    const nextNodes = selectedCampaign.nodes.map((n, i) => (i === selectedNodeIdx ? { ...n, ...patch } : n));
    setSelectedCampaign({ ...selectedCampaign, nodes: nextNodes });
  };

  const saveCurrentDungeon = async () => {
    if (!selectedDungeon) return;
    const res = await post<{ dungeon: DungeonBlueprint; overview: any }>("/campaign-architect/dungeons/save", selectedDungeon);
    setSelectedDungeon(structuredClone(res.dungeon));
    setDungeons(res.overview.dungeons);
    setTelemetry(res.overview.telemetry);
    setStatusMsg(`Подземелье «${res.dungeon.title}» (${res.dungeon.rooms.length} залов) сохранено.`);
  };

  const saveCurrentArena = async (spawnChallenge = false) => {
    if (!selectedArena) return;
    const res = await post<{ arena: ArenaBlueprint; spawnedDuel: any; overview: any }>("/campaign-architect/arenas/save", {
      ...selectedArena,
      spawnChallenge,
    });
    setSelectedArena(structuredClone(res.arena));
    setArenas(res.overview.arenas);
    setTelemetry(res.overview.telemetry);
    setStatusMsg(
      spawnChallenge
        ? `Арена «${res.arena.title}» сохранена, открытый вызов опубликован в лагере.`
        : `Правила арены «${res.arena.title}» сохранены.`,
    );
  };

  const activeNode = selectedCampaign?.nodes[selectedNodeIdx] ?? selectedCampaign?.nodes[0];

  const nodeCoords = (n: MilestoneNode) => {
    const x = 90 + (n.stepOrder - 1) * 145;
    const y = n.lane === "upper_branch" ? 55 : n.lane === "lower_branch" ? 205 : 130;
    return { x, y };
  };

  return (
    <div className="campaign-architect" style={{ display: "grid", gridTemplateColumns: "minmax(0, 1fr)", gap: "1rem", minWidth: 0 }}>
      <header className="card" style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: "0.75rem", border: "1px solid color-mix(in srgb, var(--neel) 40%, transparent)" }}>
        <div>
          <h1 style={{ margin: "0.25rem 0" }}>Маршруты <Hint text="Пути героев с развилками, подземелья с волнами монстров и турнирные арены." /></h1>
        </div>
        <div className="row" style={{ gap: "0.5rem", flexWrap: "wrap" }}>
          <a href="#/world-forge" data-testid="crosslink-world-forge">
            <button className="ghost">Кузница миров</button>
          </a>
          <a href="#/teacher">
            <button className="ghost">Кабинет преподавателя</button>
          </a>
        </div>
      </header>

      {telemetry && (
        <div className="row" style={{ gap: "0.75rem", flexWrap: "wrap" }}>
          <span className="badge green">Маршрутов героев: {telemetry.totalCampaigns}</span>
          <span className="badge">Этапов и развилок: {telemetry.totalBranchingNodes}</span>
          <span className="badge">Подземелий: {telemetry.totalDungeonBlueprints} ({telemetry.totalDungeonRooms} залов)</span>
          <span className="badge amber">Волн монстров: {telemetry.totalMonsterWavesCount}</span>
          <span className="badge">Наборов правил арены: {telemetry.totalArenaRulesets}</span>
        </div>
      )}

      {statusMsg && <div className="card" style={{ padding: "0.65rem 1rem", borderLeft: "4px solid var(--success)" }}>{statusMsg}</div>}

      <div className="tabs" role="tablist">
        <button className={tab === "hero_path" ? "on" : ""} onClick={() => setTab("hero_path")} data-testid="tab-hero-path">
          Маршрут героя
        </button>
        <button className={tab === "dungeons" ? "on" : ""} onClick={() => setTab("dungeons")} data-testid="tab-dungeons">
          Подземелья
        </button>
        <button className={tab === "arenas" ? "on" : ""} onClick={() => setTab("arenas")} data-testid="tab-arenas">
          Арены
        </button>
      </div>

      {tab === "hero_path" && selectedCampaign && (
        <div style={{ display: "grid", gridTemplateColumns: "minmax(0, 1fr)", gap: "1rem", minWidth: 0 }}>
          <div className="card" style={{ display: "grid", gridTemplateColumns: "minmax(0, 1fr)", gap: "0.75rem", minWidth: 0 }}>
            <div className="row" style={{ gap: "0.75rem", flexWrap: "wrap", justifyContent: "space-between" }}>
              <select
                style={{ flex: "1 1 220px", minWidth: 0 }}
                value={selectedCampaign.id}
                onChange={(e) => {
                  const found = heroPaths.find((c) => c.id === e.target.value);
                  if (found) {
                    setSelectedCampaign(structuredClone(found));
                    setSelectedNodeIdx(0);
                    setSimReport(null);
                  }
                }}
              >
                {heroPaths.map((c) => (
                  <option key={c.id} value={c.id}>{c.title}</option>
                ))}
              </select>
              <div className="row" style={{ gap: "0.5rem", flexWrap: "wrap" }}>
                <button className="ghost" onClick={addCampaignNode} data-testid="btn-add-campaign-node">
                  + Добавить этап
                </button>
                <button className="ghost" onClick={runSimulation} data-testid="btn-simulate-campaign">
                  Запустить симуляцию
                </button>
                <button onClick={saveCurrentCampaign} data-testid="btn-save-campaign">
                  Сохранить
                </button>
              </div>
            </div>

            <div className="row" style={{ gap: "0.75rem", flexWrap: "wrap" }}>
              <input
                style={{ flex: "2 1 200px", minWidth: 0 }}
                value={selectedCampaign.title}
                onChange={(e) => setSelectedCampaign({ ...selectedCampaign, title: e.target.value })}
                placeholder="Название маршрута"
              />
              <select
                style={{ flex: "1 1 180px", minWidth: 0 }}
                value={selectedCampaign.themeStyle}
                onChange={(e) => setSelectedCampaign({ ...selectedCampaign, themeStyle: e.target.value })}
              >
                <option value="high_fantasy">Фэнтези (Цитадель)</option>
                <option value="cyberpunk_netrunner">Киберпанк: нетраннер</option>
                <option value="scifi_starfleet">Космическая опера / Звёздный флот</option>
                <option value="steampunk_academy">Стимпанк-академия</option>
              </select>
              <select
                style={{ flex: "1 1 180px", minWidth: 0 }}
                value={selectedCampaign.difficultyTier}
                onChange={(e) => setSelectedCampaign({ ...selectedCampaign, difficultyTier: e.target.value })}
              >
                <option value="story">Сюжетный режим</option>
                <option value="heroic">Героический маршрут</option>
                <option value="mythic_olympiad">Сложная олимпиада «Топ-100»</option>
              </select>
            </div>

            {/* Interactive SVG Branching Campaign Canvas */}
            <div style={{ overflowX: "auto", maxWidth: "100%", minWidth: 0, background: "var(--surface)", borderRadius: 12, padding: "0.75rem", border: "1px solid var(--hairline)" }}>
              <div className="row" style={{ justifyContent: "space-between", marginBottom: 6, fontSize: "0.8rem", color: "var(--neel)" }}>
                <span>Верхняя ветка: сложный путь в обход элитного стража</span>
                <span>Основной путь</span>
                <span>Нижняя ветка: лагерь и костёр</span>
              </div>
              <svg width={Math.max(880, selectedCampaign.nodes.length * 140)} height={260} data-testid="campaign-svg-canvas">
                {selectedCampaign.nodes.map((n) =>
                  n.prerequisiteIds.map((preId) => {
                    const pre = selectedCampaign.nodes.find((x) => x.id === preId);
                    if (!pre) return null;
                    const p1 = nodeCoords(pre);
                    const p2 = nodeCoords(n);
                    const stroke = n.lane === "upper_branch" ? "var(--genda-deep)" : n.lane === "lower_branch" ? "var(--success)" : "var(--neel)";
                    return (
                      <line
                        key={`${pre.id}->${n.id}`}
                        x1={p1.x}
                        y1={p1.y}
                        x2={p2.x}
                        y2={p2.y}
                        stroke={stroke}
                        strokeWidth={3}
                        strokeDasharray={n.lane === "upper_branch" ? "6 4" : undefined}
                      />
                    );
                  }),
                )}
                {selectedCampaign.nodes.map((n, idx) => {
                  const { x, y } = nodeCoords(n);
                  const active = idx === selectedNodeIdx;
                  const fill = n.lane === "upper_branch" ? "var(--genda-deep)" : n.lane === "lower_branch" ? "var(--success)" : "var(--neel)";
                  return (
                    <g key={n.id} style={{ cursor: "pointer" }} onClick={() => setSelectedNodeIdx(idx)}>
                      <circle cx={x} cy={y} r={active ? 26 : 21} fill={fill} stroke={active ? "var(--genda-deep)" : "var(--neel)"} strokeWidth={active ? 4 : 2} />
                      <text x={x} y={y + 5} textAnchor="middle" fill="#fff" fontSize={12} fontWeight="bold">
                        #{n.stepOrder}
                      </text>
                      <text x={x} y={y + 42} textAnchor="middle" fill="var(--neel)" fontSize={11}>
                        {n.title.slice(0, 18)}
                      </text>
                    </g>
                  );
                })}
              </svg>
            </div>

            {activeNode && (
              <div className="card" style={{ display: "grid", gap: "0.65rem", background: "var(--surface-sunk)" }}>
                <h4>Этап {activeNode.stepOrder}. {activeNode.title}</h4>
                <div className="row" style={{ gap: "0.75rem", flexWrap: "wrap" }}>
                  <label style={{ flex: 2, minWidth: 220 }}>
                    Название этапа
                    <input value={activeNode.title} onChange={(e) => updateSelectedNode({ title: e.target.value })} />
                  </label>
                  <label style={{ flex: 1, minWidth: 180 }}>
                    Тип этапа
                    <select value={activeNode.nodeType} onChange={(e) => updateSelectedNode({ nodeType: e.target.value as NodeType })}>
                      {Object.entries(NODE_TYPE_LABELS).map(([k, label]) => (
                        <option key={k} value={k}>{label}</option>
                      ))}
                    </select>
                  </label>
                  <label style={{ flex: 1, minWidth: 210 }}>
                    Ветка маршрута
                    <select value={activeNode.lane} onChange={(e) => updateSelectedNode({ lane: e.target.value as NodeLane })}>
                      {Object.entries(LANE_LABELS).map(([k, label]) => (
                        <option key={k} value={k}>{label}</option>
                      ))}
                    </select>
                  </label>
                </div>
                <div className="row" style={{ gap: "0.75rem", flexWrap: "wrap" }}>
                  <label>
                    Порядок этапа
                    <input type="number" min={1} max={20} value={activeNode.stepOrder} onChange={(e) => updateSelectedNode({ stepOrder: Number(e.target.value) })} />
                  </label>
                  <label>
                    Минимальный результат для прохождения (%)
                    <input type="number" min={50} max={100} value={activeNode.minScorePct} onChange={(e) => updateSelectedNode({ minScorePct: Number(e.target.value) })} />
                  </label>
                  <label>
                    Волны врагов (1–15)
                    <input type="number" min={1} max={15} value={activeNode.enemyCount} onChange={(e) => updateSelectedNode({ enemyCount: Number(e.target.value) })} />
                  </label>
                  <label>
                    Награда опытом
                    <input type="number" min={50} max={2000} value={activeNode.rewardXp} onChange={(e) => updateSelectedNode({ rewardXp: Number(e.target.value) })} />
                  </label>
                  <label>
                    Золотые монеты
                    <input type="number" min={0} max={1000} value={activeNode.rewardCoins} onChange={(e) => updateSelectedNode({ rewardCoins: Number(e.target.value) })} />
                  </label>
                  <label style={{ flex: 1, minWidth: 180 }}>
                    Гарантированный трофей / добыча
                    <input value={activeNode.rewardLootName} onChange={(e) => updateSelectedNode({ rewardLootName: e.target.value })} />
                  </label>
                </div>
              </div>
            )}

            {simReport && (
              <div className="card" data-testid="campaign-simulation-report" style={{ border: "1px solid color-mix(in srgb, var(--success) 45%, transparent)", display: "grid", gap: "0.5rem" }}>
                <div className="row" style={{ justifyContent: "space-between", flexWrap: "wrap" }}>
                  <h4>Баланс</h4>
                  <a href={simReport.studentPreviewRoute}>
                    <button className="ghost">Предпросмотр для ученика (#/hero)</button>
                  </a>
                </div>
                <div className="row" style={{ gap: "0.75rem", flexWrap: "wrap" }}>
                  <span className="badge green">Среднее время: около {simReport.estimatedDurationMin} мин</span>
                  <span className="badge amber">Сложная ветка: {simReport.upperShortcutDurationMin} мин</span>
                  <span className="badge">Безопасная ветка: {simReport.lowerSafeDurationMin} мин</span>
                  <span className="badge">Всего: {simReport.totalXpYield} ед. опыта · {simReport.totalCoinYield} монет</span>
                  <span className="badge">Рекомендуемый уровень героя: {simReport.recommendedStudentLevel}</span>
                </div>
                <ul style={{ margin: "0.25rem 0", paddingLeft: "1.2rem" }}>
                  {simReport.bottleneckWarnings.map((w, i) => (
                    <li key={i} className="muted">{w}</li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        </div>
      )}

      {tab === "dungeons" && selectedDungeon && (
        <div className="card" style={{ display: "grid", gridTemplateColumns: "minmax(0, 1fr)", gap: "0.85rem", minWidth: 0 }}>
          <div className="row" style={{ justifyContent: "space-between", flexWrap: "wrap", gap: "0.5rem" }}>
            <select
              value={selectedDungeon.id}
              onChange={(e) => {
                const found = dungeons.find((d) => d.id === e.target.value);
                if (found) setSelectedDungeon(structuredClone(found));
              }}
            >
              {dungeons.map((d) => (
                <option key={d.id} value={d.id}>{d.title}</option>
              ))}
            </select>
            <div className="row" style={{ gap: "0.5rem", flexWrap: "wrap" }}>
              <a href="#/dungeon" data-testid="btn-open-dungeon-game">
                <button className="ghost">Открыть подземелье</button>
              </a>
              <button
                className="ghost"
                onClick={() =>
                  setSelectedDungeon({
                    ...selectedDungeon,
                    rooms: [
                      ...selectedDungeon.rooms,
                      {
                        roomOrder: selectedDungeon.rooms.length + 1,
                        roomType: "monster_wave",
                         title: `Зал №${selectedDungeon.rooms.length + 1}: Засада стража`,
                         monsterArchetype: "Элитный страж формул",
                        monsterCount: 4,
                        questionMechanic: "matching",
                        trapPenaltyHp: 15,
                        lootDropChancePct: 75,
                         rewardSummary: "+180 ед. опыта · 50 монет",
                      },
                    ],
                  })
                }
              >
                + Добавить зал
              </button>
              <button onClick={saveCurrentDungeon} data-testid="btn-save-dungeon">
                Сохранить подземелье
              </button>
            </div>
          </div>

          <div className="row" style={{ gap: "0.75rem", flexWrap: "wrap" }}>
            <input
              style={{ flex: 2, minWidth: 240 }}
              value={selectedDungeon.title}
              onChange={(e) => setSelectedDungeon({ ...selectedDungeon, title: e.target.value })}
            />
            <select
              value={selectedDungeon.biomeStyle}
              onChange={(e) => setSelectedDungeon({ ...selectedDungeon, biomeStyle: e.target.value })}
            >
              {Object.entries(BIOME_LABELS).map(([k, label]) => (
                <option key={k} value={k}>{label}</option>
              ))}
            </select>
          </div>

          <div className="row" style={{ gap: "0.5rem", flexWrap: "wrap" }}>
            {Object.entries(MODIFIER_LABELS).map(([modId, label]) => {
              const active = selectedDungeon.modifiers.includes(modId);
              return (
                <button
                  key={modId}
                  className={active ? "on" : "ghost"}
                  onClick={() => {
                    const next = active
                      ? selectedDungeon.modifiers.filter((m) => m !== modId)
                      : [...selectedDungeon.modifiers, modId];
                    setSelectedDungeon({ ...selectedDungeon, modifiers: next });
                  }}
                >
                  {label}
                </button>
              );
            })}
          </div>

          <div style={{ display: "grid", gap: "0.65rem" }}>
            {selectedDungeon.rooms.map((r, idx) => (
              <div key={idx} className="card" style={{ display: "grid", gap: "0.5rem", background: "var(--surface-sunk)" }}>
                <div className="row" style={{ justifyContent: "space-between", flexWrap: "wrap", gap: "0.5rem" }}>
                  <b>Зал №{r.roomOrder}: {r.title}</b>
                  <span className="badge">{ROOM_TYPE_LABELS[r.roomType]} · Монстров: {r.monsterCount}</span>
                </div>
                <div className="row" style={{ gap: "0.65rem", flexWrap: "wrap" }}>
                  <input
                    style={{ flex: 2, minWidth: 200 }}
                    value={r.title}
                    onChange={(e) => {
                      const rooms = selectedDungeon.rooms.map((rm, i) => (i === idx ? { ...rm, title: e.target.value } : rm));
                      setSelectedDungeon({ ...selectedDungeon, rooms });
                    }}
                  />
                  <select
                    value={r.roomType}
                    onChange={(e) => {
                      const rooms = selectedDungeon.rooms.map((rm, i) => (i === idx ? { ...rm, roomType: e.target.value as DungeonRoom["roomType"] } : rm));
                      setSelectedDungeon({ ...selectedDungeon, rooms });
                    }}
                  >
                    {Object.entries(ROOM_TYPE_LABELS).map(([k, label]) => (
                      <option key={k} value={k}>{label}</option>
                    ))}
                  </select>
                  <select
                    value={r.questionMechanic}
                    onChange={(e) => {
                      const rooms = selectedDungeon.rooms.map((rm, i) => (i === idx ? { ...rm, questionMechanic: e.target.value as DungeonRoom["questionMechanic"] } : rm));
                      setSelectedDungeon({ ...selectedDungeon, rooms });
                    }}
                  >
                    <option value="matching">Сопоставление</option>
                    <option value="order">Порядок шагов</option>
                    <option value="cloze">Пропуски в формулах</option>
                    <option value="explorable">Интерактивный симулятор</option>
                  </select>
                </div>
                <div className="row" style={{ gap: "1rem", flexWrap: "wrap" }}>
                  <label>
                    Монстров в зале (1–10): <b>{r.monsterCount}</b>
                    <input
                      type="range"
                      min={1}
                      max={10}
                      value={r.monsterCount}
                      onChange={(e) => {
                        const rooms = selectedDungeon.rooms.map((rm, i) => (i === idx ? { ...rm, monsterCount: Number(e.target.value) } : rm));
                        setSelectedDungeon({ ...selectedDungeon, rooms });
                      }}
                    />
                  </label>
                  <label>
                    Урон от ловушки (−здоровье): <b>{r.trapPenaltyHp}</b>
                    <input
                      type="number"
                      min={0}
                      max={50}
                      value={r.trapPenaltyHp}
                      onChange={(e) => {
                        const rooms = selectedDungeon.rooms.map((rm, i) => (i === idx ? { ...rm, trapPenaltyHp: Number(e.target.value) } : rm));
                        setSelectedDungeon({ ...selectedDungeon, rooms });
                      }}
                    />
                  </label>
                  <label>
                    Вероятность найти сундук (%): <b>{r.lootDropChancePct}%</b>
                    <input
                      type="number"
                      min={0}
                      max={100}
                      value={r.lootDropChancePct}
                      onChange={(e) => {
                        const rooms = selectedDungeon.rooms.map((rm, i) => (i === idx ? { ...rm, lootDropChancePct: Number(e.target.value) } : rm));
                        setSelectedDungeon({ ...selectedDungeon, rooms });
                      }}
                    />
                  </label>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {tab === "arenas" && selectedArena && (
        <div className="card" style={{ display: "grid", gap: "0.85rem" }}>
          <div className="row" style={{ justifyContent: "space-between", flexWrap: "wrap", gap: "0.5rem" }}>
            <select
              value={selectedArena.id}
              onChange={(e) => {
                const found = arenas.find((a) => a.id === e.target.value);
                if (found) setSelectedArena(structuredClone(found));
              }}
            >
              {arenas.map((a) => (
                <option key={a.id} value={a.id}>{a.title}</option>
              ))}
            </select>
            <div className="row" style={{ gap: "0.5rem", flexWrap: "wrap" }}>
              <button className="ghost" onClick={() => saveCurrentArena(true)} data-testid="btn-spawn-arena-duel">
                Сохранить и открыть вызов 1 на 1 / командный бой
              </button>
              <button onClick={() => saveCurrentArena(false)} data-testid="btn-save-arena">
                Сохранить правила арены
              </button>
            </div>
          </div>

          <div className="row" style={{ gap: "0.75rem", flexWrap: "wrap" }}>
            <label style={{ flex: 2, minWidth: 240 }}>
              Название арены
              <input value={selectedArena.title} onChange={(e) => setSelectedArena({ ...selectedArena, title: e.target.value })} />
            </label>
            <label style={{ flex: 1, minWidth: 200 }}>
              Режим боя
              <select value={selectedArena.arenaMode} onChange={(e) => setSelectedArena({ ...selectedArena, arenaMode: e.target.value })}>
                {Object.entries(ARENA_MODE_LABELS).map(([k, label]) => (
                  <option key={k} value={k}>{label}</option>
                ))}
              </select>
            </label>
            <label style={{ flex: 1, minWidth: 200 }}>
              Оформление арены
              <select value={selectedArena.environmentStyle} onChange={(e) => setSelectedArena({ ...selectedArena, environmentStyle: e.target.value })}>
                {Object.entries(ARENA_ENV_LABELS).map(([k, label]) => (
                  <option key={k} value={k}>{label}</option>
                ))}
              </select>
            </label>
          </div>

          <div className="row" style={{ gap: "0.75rem", flexWrap: "wrap" }}>
            <label>
              Раунды (3–15): <b>{selectedArena.roundsCount}</b>
              <input
                type="range"
                min={3}
                max={15}
                value={selectedArena.roundsCount}
                onChange={(e) => setSelectedArena({ ...selectedArena, roundsCount: Number(e.target.value) })}
              />
            </label>
            <label>
              Таймер вопроса (10–60 с): <b>{selectedArena.timePerQuestionSec} с</b>
              <input
                type="range"
                min={10}
                max={60}
                value={selectedArena.timePerQuestionSec}
                onChange={(e) => setSelectedArena({ ...selectedArena, timePerQuestionSec: Number(e.target.value) })}
              />
            </label>
            <label style={{ flex: 1, minWidth: 240 }}>
              Особое правило / опасность арены
              <select value={selectedArena.hazardRule} onChange={(e) => setSelectedArena({ ...selectedArena, hazardRule: e.target.value })}>
                {Object.entries(HAZARD_LABELS).map(([k, label]) => (
                  <option key={k} value={k}>{label}</option>
                ))}
              </select>
            </label>
          </div>

          <div className="row" style={{ gap: "0.75rem", flexWrap: "wrap" }}>
            <label>
              Призовой фонд (жетоны дуэлянта)
              <input
                type="number"
                min={50}
                max={5000}
                value={selectedArena.prizePoolTokens}
                onChange={(e) => setSelectedArena({ ...selectedArena, prizePoolTokens: Number(e.target.value) })}
              />
            </label>
            <label style={{ flex: 2, minWidth: 240 }}>
              Титул чемпиона арены
              <input value={selectedArena.trophyTitle} onChange={(e) => setSelectedArena({ ...selectedArena, trophyTitle: e.target.value })} />
            </label>
          </div>
        </div>
      )}
    </div>
  );
}
