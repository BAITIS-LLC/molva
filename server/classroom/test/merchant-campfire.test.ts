import { describe, expect, it, beforeAll, afterAll } from "vitest";
import type { Server } from "node:http";
import { makeApi } from "../src/api";
import { memStore } from "../src/store";
import { memCourseStore, createCourse, publishCourse } from "../src/courses";
import { memProgressStore } from "../src/progress";
import { memSchoolStore } from "../src/schools";
import { memGamifyStore, streakOf } from "../src/gamify";
import { itemsOf } from "../src/items";
import { DEFAULT_HERO_COINS, memHeroStore } from "../src/hero";
import { memPackageStore } from "../src/teacher";
import {
  CAMPFIRE_SPARK_QUESTION,
  HAGGLE_XP,
  MERCHANT_CATALOG,
  MINDFUL_BREAK_COINS,
  MINDFUL_BREAK_XP,
  MYSTERY_SCROLL_XP,
  SPARK_COINS_BASE,
  SPARK_COINS_CORRECT,
  SPARK_XP,
  STEW_DEFAULT_TARGET,
  discountedPriceFor,
  memMerchantCampfireStore,
} from "../src/merchant-campfire";
import { hydrate, wireWriteThrough, PgWriter, type Q } from "../src/pg";

describe("Proposal #7 — Knowledge Merchant & Interactive Campfire Rest (unit)", () => {
  it("exposes 7 merchant catalog items without leaking riddle correctIndex and starts hero with 60 coins", () => {
    const heroes = memHeroStore();
    const mc = heroes.merchantCampfire;
    const view = mc.getMerchant("u1", heroes, "2026-04-19");

    expect(view.coins).toBe(DEFAULT_HERO_COINS);
    expect(view.items).toHaveLength(7);
    for (const item of view.items) {
      expect(item.effectivePrice).toBe(item.basePrice);
      expect(item.discountedPrice).toBe(discountedPriceFor(item.basePrice));
      expect("correctIndex" in item.riddle).toBe(false);
    }
  });

  it("haggle: wrong answer keeps basePrice, correct answer unlocks 40% discount + 5 XP, and rejects bad inputs", () => {
    const heroes = memHeroStore();
    const mc = heroes.merchantCampfire;
    const target = MERCHANT_CATALOG.find((x) => x.id === "streak_freeze")!;
    const wrongIdx = (target.riddle.correctIndex + 1) % target.riddle.options.length;

    expect(mc.haggle("u1", "unknown_item", 0, "2026-04-19")).toEqual({
      ok: false,
      code: 404,
      error: "ITEM_NOT_FOUND",
    });
    expect(mc.haggle("u1", "streak_freeze", 99, "2026-04-19")).toEqual({
      ok: false,
      code: 400,
      error: "BAD_ANSWER",
    });

    const miss = mc.haggle("u1", "streak_freeze", wrongIdx, "2026-04-19");
    expect(miss.ok).toBe(true);
    if (miss.ok) {
      expect(miss.correct).toBe(false);
      expect(miss.effectivePrice).toBe(35);
      expect(miss.xpAwarded).toBe(0);
    }

    const hit = mc.haggle("u1", "streak_freeze", target.riddle.correctIndex, "2026-04-19");
    expect(hit.ok).toBe(true);
    if (hit.ok) {
      expect(hit.correct).toBe(true);
      expect(hit.effectivePrice).toBe(21);
      expect(hit.discountPct).toBe(40);
      expect(hit.xpAwarded).toBe(HAGGLE_XP);
    }

    const repeat = mc.haggle("u1", "streak_freeze", target.riddle.correctIndex, "2026-04-19");
    expect(repeat.ok).toBe(true);
    if (repeat.ok) {
      expect(repeat.alreadyHaggled).toBe(true);
      expect(repeat.xpAwarded).toBe(0);
    }
  });

  it("buy: applies haggled discount, grants charges/items, prevents duplicate daily buy, and carries charges across days", () => {
    const heroes = memHeroStore();
    const mc = heroes.merchantCampfire;
    const day1 = "2026-04-19";
    const day2 = "2026-04-20";

    const freezeCatalog = MERCHANT_CATALOG.find((x) => x.id === "streak_freeze")!;
    mc.haggle("u1", "streak_freeze", freezeCatalog.riddle.correctIndex, day1);

    const b1 = mc.buy("u1", "streak_freeze", heroes, day1);
    expect(b1.ok).toBe(true);
    if (b1.ok) {
      expect(b1.pricePaid).toBe(21);
      expect(b1.haggled).toBe(true);
      expect(b1.coins).toBe(60 - 21);
      expect(b1.streakFreezes).toBe(1);
    }

    // Duplicate purchase on same day is blocked with 409 ALREADY_PURCHASED
    const dup = mc.buy("u1", "streak_freeze", heroes, day1);
    expect(dup).toEqual({ ok: false, code: 409, error: "ALREADY_PURCHASED" });

    // Buy focus_elixir at full price (30) -> remaining coins = 9
    const b2 = mc.buy("u1", "focus_elixir", heroes, day1);
    expect(b2.ok).toBe(true);
    if (b2.ok) {
      expect(b2.pricePaid).toBe(30);
      expect(b2.xpBoostCharges).toBe(1);
      expect(b2.coins).toBe(9);
    }

    // Insufficient coins for mystery_scroll (40)
    const broke = mc.buy("u1", "mystery_scroll", heroes, day1);
    expect(broke.ok).toBe(false);
    if (!broke.ok) {
      expect(broke.code).toBe(400);
      expect(broke.error).toBe("INSUFFICIENT_COINS");
    }

    // Next day: streakFreezes & xpBoostCharges carry over, purchasedIds reset
    const nextDayView = mc.getMerchant("u1", heroes, day2);
    expect(nextDayView.streakFreezes).toBe(1);
    expect(nextDayView.xpBoostCharges).toBe(1);
    expect(nextDayView.items.every((i) => !i.purchased && !i.haggled)).toBe(true);
  });

  it("campfire: igniteSpark once per day, contributeStew unlocks squad buff at 45 coins, and mindfulBreak awards coins + charges", () => {
    const heroes = memHeroStore();
    const mc = heroes.merchantCampfire;
    const day1 = "2026-04-19";

    expect(mc.igniteSpark("u1", { mood: "invalid_mood" }, heroes, day1)).toEqual({
      ok: false,
      code: 400,
      error: "BAD_MOOD",
    });

    const spark = mc.igniteSpark(
      "u1",
      { answerIndex: CAMPFIRE_SPARK_QUESTION.correctIndex, mood: "energized" },
      heroes,
      day1,
    );
    expect(spark.ok).toBe(true);
    if (spark.ok) {
      expect(spark.correct).toBe(true);
      expect(spark.coinsAwarded).toBe(SPARK_COINS_CORRECT);
      expect(spark.xpAwarded).toBe(SPARK_XP);
      expect(spark.rest.wellRestedCharges).toBe(1);
      expect(spark.rest.sparkStreak).toBe(1);
      expect(spark.rest.lastMood).toBe("energized");
    }

    // Second spark same day is rejected
    expect(mc.igniteSpark("u1", { answerIndex: 0, mood: "calm" }, heroes, day1)).toEqual({
      ok: false,
      code: 409,
      error: "ALREADY_RESTED_TODAY",
    });

    // Wrong answer on another user still ignites campfire with base coins (5)
    const sparkWrong = mc.igniteSpark("u2", { answerIndex: 0, mood: "curious" }, heroes, day1);
    expect(sparkWrong.ok).toBe(true);
    if (sparkWrong.ok) {
      expect(sparkWrong.correct).toBe(false);
      expect(sparkWrong.coinsAwarded).toBe(SPARK_COINS_BASE);
    }

    // Contribute stew across squad members until target (45) reached
    const c1 = mc.contributeStew("u1", "squad_alpha", 25, heroes, ["u1", "u2"]);
    expect(c1.ok).toBe(true);
    if (c1.ok) {
      expect(c1.justActivated).toBe(false);
      expect(c1.stew.potCoins).toBe(25);
      expect(c1.stew.targetCoins).toBe(STEW_DEFAULT_TARGET);
    }

    const c2 = mc.contributeStew("u2", "squad_alpha", 20, heroes, ["u1", "u2"]);
    expect(c2.ok).toBe(true);
    if (c2.ok) {
      expect(c2.justActivated).toBe(true);
      expect(c2.stew.buffActive).toBe(true);
      expect(c2.rewardedMembers).toEqual(["u2", "u1"]);
    }
    expect(heroes.items("u1").shield).toBe(1);
    expect(heroes.items("u1").potion).toBe(1);
    expect(heroes.items("u2").shield).toBe(1);
    expect(heroes.items("u2").potion).toBe(1);

    // Mindful break grants +10 coins, +10 XP, +1 wellRestedCharges
    const mb = mc.completeMindfulBreak("u1", heroes);
    expect(mb.ok).toBe(true);
    expect(mb.coinsAwarded).toBe(MINDFUL_BREAK_COINS);
    expect(mb.xpAwarded).toBe(MINDFUL_BREAK_XP);
    expect(mb.mindfulBreaksCount).toBe(1);
    expect(mb.wellRestedCharges).toBe(2);
  });
});

describe("Proposal #7 — Knowledge Merchant & Campfire HTTP API + PG persistence", () => {
  const store = memStore();
  const courses = memCourseStore();
  const progress = memProgressStore();
  const schools = memSchoolStore();
  const gamify = memGamifyStore();
  const heroes = memHeroStore();

  process.env.RATE_LIMIT_PER_MIN = "5000";
  let srv: Server, port: number;

  beforeAll(async () => {
    srv = makeApi(
      store,
      courses,
      progress,
      undefined,
      undefined,
      gamify, // 6
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      schools, // 27
      undefined,
      undefined,
      heroes, // 30
    ).listen(0);
    await new Promise((r) => srv.once("listening", r));
    port = (srv.address() as { port: number }).port;
  });

  afterAll(() => srv.close());

  const req = async (method: string, p: string, b?: object, t?: string) =>
    fetch(`http://localhost:${port}${p}`, {
      method,
      headers: { "content-type": "application/json", ...(t ? { authorization: `Bearer ${t}` } : {}) },
      ...(b ? { body: JSON.stringify(b) } : {}),
    });

  const reg = async (email: string) => {
    const u = (await (
      await req("POST", "/auth/register", {
        region: "in",
        email,
        displayName: "Learner",
        password: "pw-123456",
        birthYear: 1995,
      })
    ).json()) as any;
    const l = (await (await req("POST", "/auth/login", { region: "in", email, password: "pw-123456" })).json()) as any;
    return { token: l.token as string, userId: u.user.id as string };
  };

  it("serves /merchant, /merchant/haggle, /merchant/buy, /campfire, /campfire/spark, /campfire/stew, /campfire/mindful-break", async () => {
    const unauth = await req("GET", "/merchant");
    expect(unauth.status).toBe(401);

    const teacher = await reg("merch-teacher@x.in");
    store.putRole({ userId: teacher.userId, kind: "teacher", scope: {} });
    const c = createCourse(courses, teacher.userId, { title: "Maths 7", region: "in" });
    publishCourse(courses, c, [{ title: "Fractions", durationSec: 300, packageUri: "demo://1" }]);

    const learner = await reg("merch-learner@x.in");
    await req("POST", `/courses/${c.id}/enroll`, {}, learner.token);

    // 1. GET /merchant
    const mRes = await req("GET", "/merchant", undefined, learner.token);
    expect(mRes.status).toBe(200);
    const mJson = (await mRes.json()) as any;
    expect(mJson.coins).toBe(60);
    expect(mJson.items).toHaveLength(7);

    // 2. POST /merchant/haggle on streak_freeze (correct answer = 0) and sage_lantern (correct answer = 1)
    const h1 = await req("POST", "/merchant/haggle", { itemId: "streak_freeze", answerIndex: 0 }, learner.token);
    expect(h1.status).toBe(200);
    const h1Json = (await h1.json()) as any;
    expect(h1Json.correct).toBe(true);
    expect(h1Json.effectivePrice).toBe(21);

    const h2 = await req("POST", "/merchant/haggle", { itemId: "sage_lantern", answerIndex: 1 }, learner.token);
    expect(h2.status).toBe(200);

    // 3. POST /merchant/buy streak_freeze -> syncs streak freezes in gamify
    const buyFreeze = await req("POST", "/merchant/buy", { itemId: "streak_freeze" }, learner.token);
    expect(buyFreeze.status).toBe(200);
    expect(streakOf(gamify, learner.userId).freezes).toBeGreaterThanOrEqual(1);

    // 4. POST /merchant/buy sage_lantern -> syncs tactical item into course items bag
    const buyLantern = await req("POST", "/merchant/buy", { itemId: "sage_lantern" }, learner.token);
    expect(buyLantern.status).toBe(200);
    const insightItems = itemsOf(gamify, learner.userId, c.id).filter((x) => x.kind === "insight");
    expect(insightItems.length).toBeGreaterThanOrEqual(1);

    // 5. GET /campfire & POST /campfire/spark
    const cRes = await req("GET", "/campfire", undefined, learner.token);
    expect(cRes.status).toBe(200);
    const cJson = (await cRes.json()) as any;
    expect(cJson.restedToday).toBe(false);

    const sparkRes = await req(
      "POST",
      "/campfire/spark",
      { answerIndex: CAMPFIRE_SPARK_QUESTION.correctIndex, mood: "focused" },
      learner.token,
    );
    expect(sparkRes.status).toBe(200);
    const sparkJson = (await sparkRes.json()) as any;
    expect(sparkJson.correct).toBe(true);
    expect(sparkJson.campfire.restedToday).toBe(true);
    expect(sparkJson.campfire.wellRestedCharges).toBe(1);

    // 6. POST /campfire/mindful-break
    const breakRes = await req("POST", "/campfire/mindful-break", {}, learner.token);
    expect(breakRes.status).toBe(200);
    const breakJson = (await breakRes.json()) as any;
    expect(breakJson.mindfulBreaksCount).toBe(1);
    expect(breakJson.wellRestedCharges).toBe(2);

    // 7. POST /campfire/stew
    const stewRes = await req("POST", "/campfire/stew", { amount: 15 }, learner.token);
    expect(stewRes.status).toBe(200);
    const stewJson = (await stewRes.json()) as any;
    expect(stewJson.stew.potCoins).toBe(15);

    // Verify XP events were awarded into gamify
    const learnerXp = gamify.xpEvents
      .filter((e) => e.userId === learner.userId)
      .reduce((acc, e) => acc + e.xp, 0);
    expect(learnerXp).toBeGreaterThanOrEqual(HAGGLE_XP * 2 + SPARK_XP + MINDFUL_BREAK_XP);
  });

  it("persists and hydrates merchant_daily_state, campfire_rest_state, and squad_campfire_stew via PG", async () => {
    const calls: { sql: string; params: unknown[] }[] = [];
    const rows: Record<string, any[]> = {};
    const q: Q = {
      async query(sql: string, params: unknown[] = []) {
        calls.push({ sql, params });
        const key = Object.keys(rows).find((k) => sql.includes(k));
        return { rows: (key ? rows[key] : []) ?? [] };
      },
    };

    const hWrite = memHeroStore();
    const w = new PgWriter(q);
    wireWriteThrough(
      w,
      memStore(),
      memCourseStore(),
      memProgressStore(),
      memPackageStore(),
      undefined, // 6 gamify
      undefined, // 7 projects
      undefined, // 8 programs
      undefined, // 9 gates
      undefined, // 10 artifacts
      undefined, // 11 interests
      undefined, // 12 exams
      undefined, // 13 tracked
      undefined, // 14 signals
      undefined, // 15 packs
      undefined, // 16 runs
      undefined, // 17 books
      undefined, // 18 units
      undefined, // 19 cardStore
      undefined, // 20 assemblies
      undefined, // 21 tests
      undefined, // 22 notes
      undefined, // 23 spaces
      undefined, // 24 certs
      undefined, // 25 aiCalls
      undefined, // 26 schools
      undefined, // 27 classServer
      undefined, // 28 tutor
      hWrite,    // 29 heroes
    );

    hWrite.merchantCampfire.haggle("u_pg", "streak_freeze", 0, "2026-04-19");
    hWrite.merchantCampfire.buy("u_pg", "streak_freeze", hWrite, "2026-04-19");
    hWrite.merchantCampfire.igniteSpark("u_pg", { answerIndex: 1, mood: "calm" }, hWrite, "2026-04-19");
    hWrite.merchantCampfire.contributeStew("u_pg", "sq_pg", 15, hWrite, ["u_pg"]);
    await w.drain();

    const sqls = calls.map((c) => c.sql);
    expect(sqls.some((s) => s.includes("insert into merchant_daily_state"))).toBe(true);
    expect(sqls.some((s) => s.includes("insert into campfire_rest_state"))).toBe(true);
    expect(sqls.some((s) => s.includes("insert into squad_campfire_stew"))).toBe(true);
    expect(w.errors).toBe(0);

    // Hydrate into a fresh HeroStore
    rows["from merchant_daily_state"] = [
      {
        user_id: "u_pg",
        day_key: "2026-04-19",
        purchased_ids_json: ["streak_freeze"],
        haggled_ids_json: ["streak_freeze"],
        streak_freezes: 1,
        xp_boost_charges: 2,
        updated_at: 1710000000000,
      },
    ];
    rows["from campfire_rest_state"] = [
      {
        user_id: "u_pg",
        last_rest_day: "2026-04-19",
        well_rested_charges: 3,
        mindful_breaks_count: 2,
        spark_streak: 4,
        last_mood: "calm",
        updated_at: 1710000000000,
      },
    ];
    rows["from squad_campfire_stew"] = [
      {
        squad_id: "sq_pg",
        pot_coins: 45,
        target_coins: 45,
        contributors_json: ["u_pg"],
        buff_active: true,
        buff_kind: "raid_shield_boost",
        updated_at: 1710000000000,
      },
    ];

    const hRead = memHeroStore();
    const mcRead = memMerchantCampfireStore();
    await hydrate(
      q,
      memStore(),
      memCourseStore(),
      memProgressStore(),
      memPackageStore(),
      undefined, // 6 gamify
      undefined, // 7 projects
      undefined, // 8 programs
      undefined, // 9 gates
      undefined, // 10 artifacts
      undefined, // 11 interests
      undefined, // 12 exams
      undefined, // 13 tracked
      undefined, // 14 signals
      undefined, // 15 packs
      undefined, // 16 runs
      undefined, // 17 books
      undefined, // 18 units
      undefined, // 19 cardStore
      undefined, // 20 assemblies
      undefined, // 21 tests
      undefined, // 22 notes
      undefined, // 23 spaces
      undefined, // 24 certs
      undefined, // 25 aiCalls
      undefined, // 26 schools
      undefined, // 27 classServer
      undefined, // 28 tutor
      hRead,     // 29 heroes
      undefined, // 30 quests
      undefined, // 31 collection
      undefined, // 32 reminders
      undefined, // 33 mechanics
      undefined, // 34 messaging
      undefined, // 35 teamQuests
      undefined, // 36 qrCards
      undefined, // 37 prologue
      undefined, // 38 squad
      undefined, // 39 dungeons
      undefined, // 40 bestiary
      undefined, // 41 mistakes
      undefined, // 42 gameMaster
      mcRead,    // 43 merchantCampfire
    );

    const ds = mcRead.getDailyState("u_pg", "2026-04-19");
    expect(ds.purchasedIds).toEqual(["streak_freeze"]);
    expect(ds.streakFreezes).toBe(1);
    expect(ds.xpBoostCharges).toBe(2);

    const rs = mcRead.getRestState("u_pg");
    expect(rs.lastRestDay).toBe("2026-04-19");
    expect(rs.wellRestedCharges).toBe(3);
    expect(rs.sparkStreak).toBe(4);
    expect(rs.lastMood).toBe("calm");

    const stew = mcRead.getStew("sq_pg");
    expect(stew.potCoins).toBe(45);
    expect(stew.buffActive).toBe(true);
    expect(stew.contributors).toEqual(["u_pg"]);
  });
});
