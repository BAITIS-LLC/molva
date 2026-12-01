import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { generateKeyPairSync } from "node:crypto";
import { makeApi } from "../src/api";
import { memStore } from "../src/store";
import { createCourse, enroll, memCourseStore, publishCourse } from "../src/courses";
import { memProgressStore } from "../src/progress";
import { memPackageStore, signPackage } from "../src/teacher";
import { memGamifyStore, XP } from "../src/gamify";
import { memMistakeStore, buildScaffolding, mentionsAnswer } from "../src/mistakes";
import { hydrate, PgWriter, wireWriteThrough, type Q } from "../src/pg";

describe("Mistake Forge hints never name the answer", () => {
  it("does not leak the answer through the matched unit title (demo bug)", () => {
    const units = [{ id: "u2", title: "2 · Third Person template", objective: "Pick the Third Person template for a playable character.", summary: "" }] as any;
    const sc = buildScaffolding("Which template provides a playable character?", ["Third Person", "Blank", "Material"], 1, 0, units);
    expect(mentionsAnswer(sc.hint, "Third Person")).toBe(false);
    expect(mentionsAnswer(sc.explanation, "Third Person")).toBe(false);
    expect(sc.hint.toLowerCase()).not.toContain("third person");
  });

  it("mentionsAnswer matches whole answers and all key words, not fragments", () => {
    expect(mentionsAnswer("Use the third-person view", "Third Person")).toBe(true);
    expect(mentionsAnswer("A blanket statement", "Blank")).toBe(false);
    expect(mentionsAnswer("Leave it blank", "Blank")).toBe(true);
    expect(mentionsAnswer("anything", "ok")).toBe(false);
  });
});

describe("V-13 Mistake Forge («Кузница ошибок») store & scaffolding", () => {
  it("generates scaffolding hint & trap explanation without leaking the answer", () => {
    const sc = buildScaffolding(
      "Half a kilo of tomatoes plus a quarter kilo — how much?",
      ["1/4 kg", "3/4 kg", "2/6 kg"],
      2,
      1,
    );
    expect(sc.hint.length).toBeGreaterThan(15);
    expect(sc.explanation).toContain("2/6 kg");
    expect(sc.hint.toLowerCase()).not.toContain("3/4 kg");
  });

  it("deduplicates open mistakes by (userId, courseId, prompt) and sorts by missCount DESC", () => {
    const store = memMistakeStore();
    const m1 = store.recordMistake({
      userId: "u1",
      courseId: "c1",
      lessonId: "l1",
      source: "moment",
      prompt: "What is 1/2 + 1/4?",
      options: ["1/4", "3/4", "2/6"],
      chosenIndex: 2,
      correctIndex: 1,
      createdAt: 1000,
    });
    expect(m1.missCount).toBe(1);
    expect(m1.status).toBe("open");

    // Second miss on the same (userId, courseId, prompt) while open increments missCount
    const m1Again = store.recordMistake({
      userId: "u1",
      courseId: "c1",
      lessonId: "l1",
      source: "quiz",
      prompt: "  What is 1/2 + 1/4? ",
      options: ["1/4", "3/4", "2/6"],
      chosenIndex: 0,
      correctIndex: 1,
      createdAt: 2000,
    });
    expect(m1Again.id).toBe(m1.id);
    expect(m1Again.missCount).toBe(2);
    expect(m1Again.chosenIndex).toBe(0);

    // Another distinct mistake with 1 miss
    const m2 = store.recordMistake({
      userId: "u1",
      courseId: "c1",
      lessonId: "l2",
      source: "raid",
      prompt: "₹12.50 + ₹7.75 = ?",
      options: ["₹19.25", "₹20.25", "₹20.75"],
      chosenIndex: 0,
      correctIndex: 1,
      createdAt: 3000,
    });
    expect(m2.missCount).toBe(1);

    const listed = store.listForUser("u1");
    expect(listed.stats).toEqual({
      openCount: 2,
      resolvedCount: 0,
      streakRepairedCount: 0,
    });
    // m1Again has missCount=2 so it leads the list ahead of m2 (missCount=1)
    expect(listed.open.map((x) => x.id)).toEqual([m1.id, m2.id]);
  });

  it("resolveMistake: wrong retry increments missCount; right retry resolves, awards +15 XP and battle item", () => {
    const store = memMistakeStore();
    const gamify = memGamifyStore();
    const entry = store.recordMistake({
      userId: "u1",
      courseId: "c1",
      lessonId: "l1",
      source: "moment",
      prompt: "Which word names the bottom number of a fraction?",
      options: ["numerator", "denominator", "divisor"],
      chosenIndex: 0,
      correctIndex: 1,
    });

    // Wrong retry
    const wrong = store.resolveMistake(entry.id, "u1", 2, gamify);
    expect(wrong.ok).toBe(false);
    if (!wrong.ok && "correct" in wrong) {
      expect(wrong.correct).toBe(false);
      expect(wrong.missCount).toBe(2);
      expect(wrong.mistake.chosenIndex).toBe(2);
      expect(wrong.hint).toBeTruthy();
    }
    expect(gamify.xpEvents).toHaveLength(0);
    expect(gamify.items).toHaveLength(0);

    // Correct retry
    const right = store.resolveMistake(entry.id, "u1", 1, gamify);
    expect(right.ok).toBe(true);
    if (right.ok) {
      expect(right.correct).toBe(true);
      expect(right.xpAwarded).toBe(XP.mistake_resolved);
      expect(right.xpAwarded).toBe(15);
      expect(["potion", "shield", "insight"]).toContain(right.itemGranted);
      expect(right.mistake.status).toBe("resolved");
      expect(right.mistake.resolvedAt).not.toBeNull();
    }

    expect(gamify.xpEvents).toHaveLength(1);
    expect(gamify.xpEvents[0]?.xp).toBe(15);
    expect(gamify.xpEvents[0]?.kind).toBe("mistake_resolved");
    expect(gamify.items).toHaveLength(1);
    expect(gamify.items[0]?.sourceId).toBe(`mistake:${entry.id}`);

    const after = store.listForUser("u1");
    expect(after.stats).toEqual({
      openCount: 0,
      resolvedCount: 1,
      streakRepairedCount: 1,
    });
  });
});

describe("V-13 Mistake Forge HTTP API + auto-recording + PG persistence", () => {
  const store = memStore(),
    cs = memCourseStore(),
    ps = memProgressStore(),
    pk = memPackageStore(),
    gamify = memGamifyStore(),
    mistakes = memMistakeStore();
  const { publicKey, privateKey } = generateKeyPairSync("ed25519");
  const pubPem = publicKey.export({ type: "spki", format: "pem" }) as string;
  const privPem = privateKey.export({ type: "pkcs8", format: "pem" }) as string;
  const sig = signPackage({ packageUri: "pkg://k", manifest: {} }, privPem, pubPem);
  const keys = { [sig.keyId]: pubPem };

  let srv: ReturnType<ReturnType<typeof makeApi>["listen"]>;
  let base = "";
  let studentTok = "";
  let teacherTok = "";
  let courseId = "";
  let lessonId = "";

  const req = async (m: string, p: string, b?: unknown, t?: string) => {
    const r = await fetch(base + p, {
      method: m,
      headers: {
        "content-type": "application/json",
        ...(t ? { authorization: `Bearer ${t}` } : {}),
      },
      body: b ? JSON.stringify(b) : null,
    });
    return { status: r.status, body: (await r.json()) as any };
  };

  const login = async (email: string, birthYear: number) => {
    await req("POST", "/auth/register", {
      region: "in",
      email,
      displayName: email,
      password: "secret-pw1",
      birthYear,
    });
    return (await req("POST", "/auth/login", { region: "in", email, password: "secret-pw1" })).body
      .token as string;
  };

  beforeAll(async () => {
    srv = makeApi(
      store,
      cs,
      ps,
      pk,
      keys,
      gamify,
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
      mistakes,
    ).listen(0);
    await new Promise((r) => setTimeout(r, 40));
    base = `http://127.0.0.1:${(srv.address() as { port: number }).port}`;
    teacherTok = await login("t-forge@x.io", 1985);
    studentTok = await login("s-forge@x.io", 1990);
    const teacher = store.userByEmail("in", "t-forge@x.io")!;
    const student = store.userByEmail("in", "s-forge@x.io")!;
    const c = createCourse(cs, teacher.id, { title: "Fractions Mastery", region: "in" });
    publishCourse(cs, c, [{ title: "Market Fractions", durationSec: 300, packageUri: "pkg://1" }]);
    courseId = c.id;
    lessonId = c.lessons[0]!.id;
    enroll(cs, student.id, c.id, "in");

    const manifest = {
      moments: [
        {
          id: "m1",
          atSec: 60,
          kind: "question",
          prompt: "Half a kilo plus a quarter kilo?",
          options: ["1/4 kg", "3/4 kg", "2/6 kg"],
          correct: 1,
        },
      ],
      quiz: {
        passScore: 0.5,
        questions: [
          {
            id: "q1",
            prompt: "Which fraction equals 0.5?",
            options: ["1/2", "1/5", "2/5"],
            correct: 0,
          },
        ],
      },
    };
    const s = signPackage({ packageUri: "pkg://k", manifest }, privPem, pubPem);
    await req(
      "POST",
      `/courses/${courseId}/packages`,
      { packageUri: "pkg://k", manifest, lessonId, ...s },
      teacherTok,
    );
  });

  afterAll(() => srv?.close());

  it("auto-records mistakes on wrong moment and quiz answers, then resolves via API", async () => {
    // 1. Answer moment m1 wrong (pick index 2 instead of 1)
    const mRes = await req(
      "POST",
      `/courses/${courseId}/lessons/${lessonId}/moments/m1`,
      { answer: 2 },
      studentTok,
    );
    expect(mRes.status).toBe(200);
    expect(mRes.body.correct).toBe(false);

    // 2. Finish moment m1 correctly so quiz unlocks
    await req(
      "POST",
      `/courses/${courseId}/lessons/${lessonId}/moments/m1`,
      { answer: 1 },
      studentTok,
    );

    // 3. Submit lesson quiz with a wrong answer (pick index 1 instead of 0)
    const qRes = await req(
      "POST",
      `/courses/${courseId}/lessons/${lessonId}/quiz`,
      { answers: [1] },
      studentTok,
    );
    expect(qRes.status).toBe(200);

    // 4. GET /mistakes returns both open mistakes without exposing correctIndex
    const listRes = await req("GET", "/mistakes", undefined, studentTok);
    expect(listRes.status).toBe(200);
    expect(listRes.body.stats.openCount).toBe(2);
    expect(listRes.body.open).toHaveLength(2);
    expect(listRes.body.open[0].correctIndex).toBeUndefined();

    // 5. Resolve one mistake via POST /mistakes/:id/resolve
    const target = listRes.body.open.find((x: any) => x.source === "moment");
    expect(target).toBeDefined();

    // Wrong attempt first
    const wrongTry = await req(
      "POST",
      `/mistakes/${target.id}/resolve`,
      { answerIndex: 0 },
      studentTok,
    );
    expect(wrongTry.status).toBe(200);
    expect(wrongTry.body.correct).toBe(false);
    expect(wrongTry.body.missCount).toBe(2);

    // Correct attempt
    const rightTry = await req(
      "POST",
      `/mistakes/${target.id}/resolve`,
      { answerIndex: 1 },
      studentTok,
    );
    expect(rightTry.status).toBe(200);
    expect(rightTry.body.correct).toBe(true);
    expect(rightTry.body.xpAwarded).toBe(15);
    expect(["potion", "shield", "insight"]).toContain(rightTry.body.itemGranted);
    expect(rightTry.body.stats).toEqual({
      openCount: 1,
      resolvedCount: 1,
      streakRepairedCount: 1,
    });
  });

  it("persists and hydrates mistake_entries via PG write-through", async () => {
    const calls: { sql: string; params: unknown[] }[] = [];
    const q: Q = {
      async query(sql: string, params: unknown[] = []) {
        calls.push({ sql, params });
        if (sql.includes("from mistake_entries")) {
          return {
            rows: [
              {
                id: "m-pg-1",
                region: "in",
                user_id: "u-pg",
                course_id: "c-pg",
                lesson_id: "l-pg",
                source: "raid",
                prompt: "2/3 vs 3/5?",
                options: JSON.stringify(["2/3", "3/5"]),
                chosen_index: 1,
                correct_index: 0,
                hint: "Common denominator 15",
                explanation: "9/15 vs 10/15",
                miss_count: 3,
                status: "open",
                created_at: "1700000000000",
                resolved_at: null,
              },
            ],
          };
        }
        return { rows: [] };
      },
    };

    const mStore = memMistakeStore();
    await hydrate(
      q,
      memStore(),
      memCourseStore(),
      memProgressStore(),
      memPackageStore(),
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
      mStore,
    );
    expect(mStore.byId("m-pg-1")?.missCount).toBe(3);

    const w = new PgWriter(q);
    wireWriteThrough(
      w,
      memStore(),
      memCourseStore(),
      memProgressStore(),
      memPackageStore(),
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
      mStore,
    );
    mStore.resolveMistake("m-pg-1", "u-pg", 0);
    await w.drain();

    const insertCall = calls.find((c) => c.sql.includes("insert into mistake_entries"));
    expect(insertCall).toBeDefined();
    expect(insertCall?.params[13]).toBe("resolved");
    expect(w.errors).toBe(0);
  });
});
