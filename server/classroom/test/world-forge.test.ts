import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Server } from "node:http";
import { makeApi } from "../src/api";
import { memCourseStore } from "../src/courses";
import { memProgressStore } from "../src/progress";
import { memStore } from "../src/store";

describe("World Forge: Bestiary, Boss AI, Loot Catalog & Narrative Themes (#/world-forge)", () => {
  let srv: Server;
  let baseUrl = "";
  let token = "";

  beforeAll(async () => {
    const store = memStore();
    const api = makeApi(store, memCourseStore(), memProgressStore());
    srv = await new Promise<Server>((resolve) => {
      const s = api.listen(0, "127.0.0.1", () => resolve(s));
    });
    const addr = srv.address();
    const port = typeof addr === "object" && addr ? addr.port : 0;
    baseUrl = `http://127.0.0.1:${port}`;
    await fetch(`${baseUrl}/auth/register`, { method: "POST", headers: { "content-type": "application/json", authorization: `Bearer ${token}` }, body: JSON.stringify({ region: "eu", email: "forge@example.com", displayName: "Forge", password: "password123", birthYear: 1990 }) });
    const login = await fetch(`${baseUrl}/auth/login`, { method: "POST", headers: { "content-type": "application/json", authorization: `Bearer ${token}` }, body: JSON.stringify({ region: "eu", email: "forge@example.com", password: "password123" }) });
    const session = (await login.json()) as { token: string; user: { id: string } };
    store.putRole({ userId: session.user.id, kind: "teacher", scope: {} });
    token = session.token;
  });

  afterAll(async () => {
    await new Promise<void>((resolve) => srv.close(() => resolve()));
  });

  it("returns seeded narrative themes, custom monsters/bosses, and loot catalog via GET /world-forge/overview", async () => {
    const res = await fetch(`${baseUrl}/world-forge/overview`, { headers: { authorization: `Bearer ${token}` } });
    expect(res.status).toBe(200);
    const body = (await res.json()) as any;
    expect(body.themes.length).toBeGreaterThanOrEqual(5);
    expect(body.activeTheme.id).toBe("high_fantasy");
    expect(body.monsters.length).toBeGreaterThanOrEqual(6);
    expect(body.lootCatalog.length).toBeGreaterThanOrEqual(8);
    expect(body.stats.totalSwarmUnits).toBeGreaterThan(body.monsters.length);
  });

  it("activates the cyber-fantasy skin with its own lexicon", async () => {
    const res = await fetch(`${baseUrl}/world-forge/theme/activate`, {
      method: "POST",
      headers: { "content-type": "application/json", authorization: `Bearer ${token}` },
      body: JSON.stringify({ themeId: "cyber_fantasy" }),
    });
    expect(res.status).toBe(200);
    const body = (await res.json()) as any;
    expect(body.activeTheme.id).toBe("cyber_fantasy");
    expect(body.activeTheme.lexicon.monster).toBe("Глитч");
    expect(body.activeTheme.lexicon.boss).toBe("Повелитель Шума");
  });

  it("activates Cyberpunk or Custom Narrative Theme and updates custom lexicon & palette", async () => {
    const res = await fetch(`${baseUrl}/world-forge/theme/activate`, {
      method: "POST",
      headers: { "content-type": "application/json", authorization: `Bearer ${token}` },
      body: JSON.stringify({
        themeId: "cyberpunk_netrunner",
        lexicon: {
          hero: "Кибер-Кадет",
          boss: "Квантовый Фаервол",
          currency: "Нейро-биты",
        },
        palette: {
          primary: "#06b6d4",
        },
      }),
    });
    expect(res.status).toBe(200);
    const body = (await res.json()) as any;
    expect(body.ok).toBe(true);
    expect(body.activeTheme.id).toBe("cyberpunk_netrunner");
    expect(body.activeTheme.lexicon.hero).toBe("Кибер-Кадет");
    expect(body.activeTheme.lexicon.boss).toBe("Квантовый Фаервол");
    expect(body.activeTheme.palette.primary).toBe("#06b6d4");
  });

  it("creates/updates a custom Monster/Boss with multi-phase AI, spawn count, and loot table, then simulates 10 kills and spawns a live raid", async () => {
    const saveLootRes = await fetch(`${baseUrl}/world-forge/loot/save`, {
      method: "POST",
      headers: { "content-type": "application/json", authorization: `Bearer ${token}` },
      body: JSON.stringify({
        id: "loot-test-starblade",
        name: "Звёздный Клинок Теорем",
        rarity: "mythic",
        category: "weapon_artifact",
        iconEmoji: "⚔️",
        statType: "boss_dmg_pct",
        statValue: 45,
        loreDescription: "Тестовый мифический клинок",
      }),
    });
    expect(saveLootRes.status).toBe(200);
    const saveLoot = (await saveLootRes.json()) as any;
    expect(saveLoot.lootItem.rarity).toBe("mythic");

    const saveMobRes = await fetch(`${baseUrl}/world-forge/monsters/save`, {
      method: "POST",
      headers: { "content-type": "application/json", authorization: `Bearer ${token}` },
      body: JSON.stringify({
        id: "mob-test-hydra",
        name: "Гидра Нелинейных Систем",
        titleEpithet: "Хранительница Трёх Переменных",
        entityRank: "world_megaboss",
        visualArchetype: "dragon_wyrm",
        iconEmoji: "🐉",
        auraColor: "#ef4444",
        scaleFactor: 1.5,
        spawnCount: 4,
        baseHp: 2400,
        armorPct: 35,
        turnTimerSec: 20,
        aggressionAi: "swarm_multiplier",
        phases: [
          {
            hpThresholdPct: 100,
            phaseName: "Фаза 1: Тройной Барьер",
            mechanicRule: "Атака парами формул",
            damageMultiplier: 1.0,
            weaknessQuestionKind: "matching",
          },
          {
            hpThresholdPct: 40,
            phaseName: "Фаза 2: Регенерация Голов",
            mechanicRule: "Пробивается только заполненными пропусками",
            damageMultiplier: 1.8,
            weaknessQuestionKind: "cloze",
          },
        ],
        lootTable: [
          {
            lootId: "loot-test-starblade",
            dropChancePct: 80,
            minQty: 1,
            maxQty: 2,
            guaranteedFirstKill: true,
          },
        ],
      }),
    });
    expect(saveMobRes.status).toBe(200);
    const saveMob = (await saveMobRes.json()) as any;
    expect(saveMob.monster.spawnCount).toBe(4);
    expect(saveMob.monster.phases).toHaveLength(2);

    const simRes = await fetch(`${baseUrl}/world-forge/monsters/mob-test-hydra/simulate-drops`, {
      method: "POST",
      headers: { "content-type": "application/json", authorization: `Bearer ${token}` },
      body: JSON.stringify({
        kills: 10,
        seed: "unit-test-seed",
      }),
    });
    expect(simRes.status).toBe(200);
    const sim = (await simRes.json()) as any;
    expect(sim.killsSimulated).toBe(10);
    expect(sim.swarmChanceBonusPct).toBeGreaterThan(0);
    expect(sim.dropsByItem[0].guaranteedFirstKillTriggered).toBe(true);
    expect(sim.dropsByItem[0].totalQuantity).toBeGreaterThanOrEqual(1);

    const raidRes = await fetch(`${baseUrl}/world-forge/monsters/mob-test-hydra/spawn-raid`, {
      method: "POST",
      headers: { "content-type": "application/json", authorization: `Bearer ${token}` },
      body: JSON.stringify({}),
    });
    expect(raidRes.status).toBe(200);
    const raidBody = (await raidRes.json()) as any;
    expect(raidBody.ok).toBe(true);
    expect(raidBody.raidUrl).toContain("#/raid/");
  });
});
