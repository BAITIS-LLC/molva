import { describe, expect, it, beforeAll, afterAll } from "vitest";
import type { Server } from "node:http";
import { makeApi } from "../src/api";
import { memStore } from "../src/store";
import { memCourseStore } from "../src/courses";
import { memProgressStore } from "../src/progress";
import { memPackageStore } from "../src/teacher";
import { memCampaignArchitectStore } from "../src/campaign-architect";
import { hydrate, wireWriteThrough, PgWriter, type Q } from "../src/pg";

describe("Campaign Architect: Hero's Path, Dungeons & Arenas (unit)", () => {
  it("loads seeded Hero's Path campaigns, multi-room dungeons, and custom arenas", () => {
    const ca = memCampaignArchitectStore();
    const ov = ca.getOverview();
    expect(ov.heroPaths.length).toBeGreaterThanOrEqual(3);
    expect(ov.dungeons.length).toBeGreaterThanOrEqual(3);
    expect(ov.arenas.length).toBeGreaterThanOrEqual(4);
    expect(ov.telemetry.totalBranchingNodes).toBeGreaterThanOrEqual(20);
    expect(ov.telemetry.totalDungeonRooms).toBeGreaterThanOrEqual(15);
  });

  it("saves a branching Hero's Path campaign and runs balance simulation", () => {
    const ca = memCampaignArchitectStore();
    const saved = ca.saveHeroPath({
      id: "campaign-custom-steampunk",
      courseId: "course-math-5",
      title: "⚙️ Паровая Академия: Шестерни Пропорций",
      subtitle: "Авторский маршрут с хардкор-срезом",
      themeStyle: "steampunk_academy",
      difficultyTier: "heroic",
      nodes: [
        {
          id: "sp-1",
          stepOrder: 1,
          lane: "main",
          nodeType: "lesson_gate",
          title: "🎬 Введение в пропорции",
          subtitle: "Урок 1",
          prerequisiteIds: [],
          minScorePct: 75,
          enemyCount: 2,
          rewardXp: 150,
          rewardCoins: 30,
          rewardLootName: "Медный Циркуль",
        },
        {
          id: "sp-2",
          stepOrder: 2,
          lane: "upper_branch",
          nodeType: "dungeon_delve",
          title: "🗝️ Срез через Часовой Свод",
          subtitle: "Хардкор-ветка",
          prerequisiteIds: ["sp-1"],
          minScorePct: 92,
          enemyCount: 7,
          rewardXp: 350,
          rewardCoins: 90,
          rewardLootName: "Хронометр Мастера",
        },
        {
          id: "sp-3",
          stepOrder: 3,
          lane: "main",
          nodeType: "boss_raid",
          title: "🐉 Босс: Паровой Колосс",
          subtitle: "Финал",
          prerequisiteIds: ["sp-2"],
          minScorePct: 88,
          enemyCount: 8,
          rewardXp: 500,
          rewardCoins: 150,
          rewardLootName: "Сердце Механизма",
        },
      ],
    });

    expect(saved.totalXpReward).toBe(1000);
    expect(saved.edges.length).toBe(2);

    const sim = ca.simulateHeroPath(saved.id);
    expect(sim.campaignId).toBe("campaign-custom-steampunk");
    expect(sim.totalXpYield).toBe(1000);
    expect(sim.estimatedDurationMin).toBeGreaterThan(15);
    expect(sim.bottleneckWarnings.length).toBeGreaterThan(0);
  });

  it("saves custom multi-room dungeon and custom arena blueprints", () => {
    const ca = memCampaignArchitectStore();
    const dg = ca.saveDungeon({
      id: "dungeon-clockwork-test",
      courseId: "course-math-5",
      title: "⚙️ Часовой Свод Алгебры",
      biomeStyle: "clockwork_vault",
      floorsCount: 4,
      partySizeRecommended: 4,
      modifiers: ["fog_of_war", "double_loot", "chrono_anomaly"],
      rooms: [
        {
          roomOrder: 1,
          roomType: "monster_wave",
          title: "Зал Маятников",
          monsterArchetype: "Часовой Автоматон",
          monsterCount: 6,
          questionMechanic: "order",
          trapPenaltyHp: 15,
          lootDropChancePct: 75,
          rewardSummary: "+200 XP",
        },
        {
          roomOrder: 2,
          roomType: "floor_boss",
          title: "Трон Хроноса",
          monsterArchetype: "Архи-Хронометр",
          monsterCount: 9,
          questionMechanic: "explorable",
          trapPenaltyHp: 30,
          lootDropChancePct: 100,
          rewardSummary: "+500 XP",
        },
      ],
    });
    expect(dg.rooms.length).toBe(2);
    expect(dg.rooms[0]!.monsterCount).toBe(6);

    const ar = ca.saveArena({
      id: "arena-custom-blitz",
      title: "⚡ Олимпиадный Купол Спринта",
      arenaMode: "olympiad_speed_blitz",
      environmentStyle: "cyber_grid_dome",
      roundsCount: 9,
      timePerQuestionSec: 14,
      hazardRule: "shrinking_timer",
      allowedMechanics: ["matching", "order", "explorable"],
      allowStancesAndPotions: false,
      prizePoolTokens: 700,
      trophyTitle: "👑 Гранд-Магистр Блица",
    });
    expect(ar.roundsCount).toBe(9);
    expect(ar.hazardRule).toBe("shrinking_timer");
  });
});

describe("Campaign Architect HTTP API & PG Write-Through", () => {
  let srv: Server;
  let baseUrl = "";
  let token = "";

  beforeAll(async () => {
    const store = memStore();
    const courses = memCourseStore();
    const progress = memProgressStore();
    const api = makeApi(store, courses, progress);
    srv = await new Promise<Server>((resolve) => {
      const s = api.listen(0, "127.0.0.1", () => resolve(s));
    });
    const addr = srv.address();
    const port = typeof addr === "object" && addr ? addr.port : 0;
    baseUrl = `http://127.0.0.1:${port}`;
    await fetch(`${baseUrl}/auth/register`, { method: "POST", headers: { "content-type": "application/json", authorization: `Bearer ${token}` }, body: JSON.stringify({ region: "eu", email: "architect@example.com", displayName: "Architect", password: "password123", birthYear: 1990 }) });
    const login = await fetch(`${baseUrl}/auth/login`, { method: "POST", headers: { "content-type": "application/json", authorization: `Bearer ${token}` }, body: JSON.stringify({ region: "eu", email: "architect@example.com", password: "password123" }) });
    const session = (await login.json()) as { token: string; user: { id: string } };
    store.putRole({ userId: session.user.id, kind: "teacher", scope: {} });
    token = session.token;
  });

  afterAll(async () => {
    await new Promise<void>((resolve) => srv.close(() => resolve()));
  });

  it("serves GET /campaign-architect/overview, saves hero paths, simulates balance, saves dungeons & arenas", async () => {
    const ovRes = await fetch(`${baseUrl}/campaign-architect/overview`, { headers: { authorization: `Bearer ${token}` } });
    expect(ovRes.status).toBe(200);
    const ov = (await ovRes.json()) as any;
    expect(ov.heroPaths.length).toBeGreaterThanOrEqual(3);
    expect(ov.dungeons.length).toBeGreaterThanOrEqual(3);
    expect(ov.arenas.length).toBeGreaterThanOrEqual(4);

    const hpRes = await fetch(`${baseUrl}/campaign-architect/hero-paths/save`, {
      method: "POST",
      headers: { "content-type": "application/json", authorization: `Bearer ${token}` },
      body: JSON.stringify({
        id: "http-campaign-1",
        courseId: "course-math-5",
        title: "🗺️ HTTP-Кампания Героев",
        themeStyle: "high_fantasy",
        difficultyTier: "heroic",
      }),
    });
    expect(hpRes.status).toBe(200);
    const hpJson = (await hpRes.json()) as any;
    expect(hpJson.heroPath.id).toBe("http-campaign-1");
    expect(hpJson.simulation.estimatedDurationMin).toBeGreaterThan(10);

    const simRes = await fetch(`${baseUrl}/campaign-architect/hero-paths/http-campaign-1/simulate`, {
      method: "POST",
      headers: { "content-type": "application/json", authorization: `Bearer ${token}` },
      body: JSON.stringify({}),
    });
    expect(simRes.status).toBe(200);
    const simJson = (await simRes.json()) as any;
    expect(simJson.simulation.campaignId).toBe("http-campaign-1");

    const dgRes = await fetch(`${baseUrl}/campaign-architect/dungeons/save`, {
      method: "POST",
      headers: { "content-type": "application/json", authorization: `Bearer ${token}` },
      body: JSON.stringify({
        id: "http-dungeon-1",
        title: "🏰 HTTP-Крипта Испытаний",
        biomeStyle: "ancient_crypt",
        modifiers: ["fog_of_war", "double_loot"],
      }),
    });
    expect(dgRes.status).toBe(200);
    const dgJson = (await dgRes.json()) as any;
    expect(dgJson.dungeon.id).toBe("http-dungeon-1");

    const arRes = await fetch(`${baseUrl}/campaign-architect/arenas/save`, {
      method: "POST",
      headers: { "content-type": "application/json", authorization: `Bearer ${token}` },
      body: JSON.stringify({
        id: "http-arena-1",
        title: "🏟️ HTTP-Арена Отрядов",
        arenaMode: "squad_clash_4v4",
        environmentStyle: "archimedes_colosseum",
        roundsCount: 6,
        timePerQuestionSec: 18,
        hazardRule: "sudden_death_combo",
        prizePoolTokens: 400,
        trophyTitle: "🏆 Чемпион HTTP-Арены",
        spawnChallenge: true,
      }),
    });
    expect(arRes.status).toBe(200);
    const arJson = (await arRes.json()) as any;
    expect(arJson.arena.id).toBe("http-arena-1");
    expect(arJson.spawnedDuel).toBeTruthy();
    expect(arJson.spawnedDuel.duelType).toBe("squad_clash");
  });

  it("hydrates and persists Hero's Path campaigns, dungeons, and arenas via pg write-through", async () => {
    const queries: { sql: string; params?: readonly unknown[] | undefined }[] = [];
    const fakeQ: Q = {
      async query(sql: string, params?: readonly unknown[]) {
        queries.push({ sql, params });
        if (sql.includes("from hero_path_campaigns")) {
          return {
            rows: [
              {
                id: "pg-camp-1",
                course_id: "course-math-5",
                title: "PG Кампания",
                subtitle: "Из базы",
                theme_style: "high_fantasy",
                difficulty_tier: "heroic",
                nodes_json: "[]",
                edges_json: "[]",
                total_xp_reward: 1600,
                updated_at: 1762255000000,
              },
            ],
          };
        }
        return { rows: [] };
      },
    };

    const s = memStore();
    const cs = memCourseStore();
    const ps = memProgressStore();
    const pk = memPackageStore();
    const ca = memCampaignArchitectStore();

    const emptyArgs = Array.from({ length: 41 }, () => undefined);
    await (hydrate as any)(fakeQ, s, cs, ps, pk, ...emptyArgs, ca);
    expect(ca.getHeroPath("pg-camp-1")?.title).toBe("PG Кампания");

    const writer = new PgWriter(fakeQ);
    (wireWriteThrough as any)(writer, s, cs, ps, pk, ...emptyArgs, ca);

    ca.saveHeroPath({ id: "pg-camp-write", title: "Запись Кампании" });
    ca.saveDungeon({ id: "pg-dungeon-write", title: "Запись Подземелья" });
    ca.saveArena({ id: "pg-arena-write", title: "Запись Арены" });

    await writer.drain();
    expect(queries.some((q) => q.sql.includes("insert into hero_path_campaigns"))).toBe(true);
    expect(queries.some((q) => q.sql.includes("insert into custom_dungeon_blueprints"))).toBe(true);
    expect(queries.some((q) => q.sql.includes("insert into custom_arena_blueprints"))).toBe(true);
  });
});
