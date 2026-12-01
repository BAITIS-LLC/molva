import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { generateKeyPairSync } from "node:crypto";
import { makeApi } from "../src/api";
import { memStore } from "../src/store";
import { createCourse, enroll, memCourseStore, publishCourse } from "../src/courses";
import { memProgressStore } from "../src/progress";
import { memPackageStore, signPackage } from "../src/teacher";
import { memGamifyStore } from "../src/gamify";
import { answerMoment, evaluateMechanicAnswer, publicMoments, seekLimitSec, validateMoments, type LessonMoment } from "../src/player";
import { DEMO_MOMENTS } from "../src/demo-seed";

// V-6 «Плеер»: in-video moments — server-enforced, never skippable by seeking;
// XP only from server-verified events (synthetic data only).

const M: LessonMoment[] = [
  { id: "m1", atSec: 60, kind: "question", prompt: "2+2?", options: ["3", "4"], correct: 1 },
  { id: "m2", atSec: 240, kind: "keyword", prompt: "Pick the keyword", options: ["orbit", "sugar", "rain"], correct: 0 },
];

describe("V-6 moments model", () => {
  it("validates shape; dense moments are a warning, not an error", () => {
    expect(validateMoments(M, 600).errors).toEqual([]);
    expect(validateMoments([{ ...M[0], correct: 5 }], 600).errors[0]).toMatch(/MOMENT_INVALID/);
    expect(validateMoments([{ ...M[0], atSec: 700 }], 600).errors[0]).toMatch(/MOMENT_INVALID/);
    expect(validateMoments("x", 600).errors).toEqual(["MOMENTS_NOT_ARRAY"]);
    expect(validateMoments([M[0], { ...M[0] }], 600).errors[0]).toMatch(/MOMENT_INVALID/); // duplicate id
    const dense = validateMoments([M[0], { ...M[1], atSec: 100 }], 600);
    expect(dense.errors).toEqual([]);
    expect(dense.warnings).toContain("MOMENTS_DENSE");
  });
  it("public view hides the answer; seek limit = first unfinished moment", () => {
    expect(JSON.stringify(publicMoments(M))).not.toContain("correct");
    expect(seekLimitSec(M, new Set(), 600)).toBe(60);
    expect(seekLimitSec(M, new Set(["m1"]), 600)).toBe(240);
    expect(seekLimitSec(M, new Set(["m1", "m2"]), 600)).toBe(600);
  });
  it("two wrong answers finish the moment and reveal the answer (nobody gets stuck)", () => {
    const a = answerMoment(undefined, M[0]!, "u", "l", 0);
    expect(a.correct).toBe(false); expect(a.next.doneAt).toBeNull(); expect(a.reveal).toBeNull();
    const b = answerMoment(a.next, M[0]!, "u", "l", 0);
    expect(b.next.doneAt).not.toBeNull(); expect(b.reveal).toBe(1); expect(b.firstSolve).toBe(false);
    const c = answerMoment(b.next, M[0]!, "u", "l", 1); // finished — no late XP
    expect(c.firstSolve).toBe(false);
  });
  it("validates, sanitizes, and scores interactive mechanics (matching, order, cloze, explorable) + DEMO_MOMENTS", () => {
    for (const rawList of Object.values(DEMO_MOMENTS)) {
      const v = validateMoments(rawList, 420);
      expect(v.errors).toEqual([]);
      const pub = JSON.stringify(publicMoments(v.moments));
      expect(pub).not.toContain('"correct"');
      expect(pub).not.toContain('"pairs"');
      expect(pub).not.toContain('"solutionOrder"');
      expect(pub).not.toContain('"blankIndices"');
    }
    const richMoments: LessonMoment[] = [
      {
        id: "mm",
        atSec: 30,
        kind: "matching",
        prompt: "Match pairs",
        options: ["A", "B"],
        correct: 0,
        mechanic: { type: "matching", left: ["1/2", "1/4"], right: ["0.25", "0.5"], pairs: [1, 0], hint: "Half is 0.5" },
      },
      {
        id: "mo",
        atSec: 160,
        kind: "order",
        prompt: "Order steps",
        options: ["A", "B"],
        correct: 1,
        mechanic: { type: "order", items: ["Second", "First"], solutionOrder: [1, 0] },
      },
      {
        id: "mc",
        atSec: 290,
        kind: "cloze",
        prompt: "Fill blanks",
        options: ["A", "B"],
        correct: 0,
        mechanic: { type: "cloze", template: "2 + [___] = [___]", tokens: ["3", "5", "9"], blankIndices: [0, 1] },
      },
      {
        id: "me",
        atSec: 420,
        kind: "explorable",
        prompt: "Tune slider",
        options: ["A", "B"],
        correct: 1,
        mechanic: { type: "explorable", paramLabel: "Input", outputLabel: "Output", min: 0, max: 10, step: 1, initial: 2, target: 7, tolerance: 1 },
      },
    ];
    expect(validateMoments(richMoments, 600).errors).toEqual([]);
    // invalid mechanic rejected
    expect(validateMoments([{ ...richMoments[0], mechanic: { type: "matching", left: ["a"], right: ["b"], pairs: [0] } }], 600).errors[0]).toMatch(/MOMENT_INVALID/);
    expect(evaluateMechanicAnswer(richMoments[0]!.mechanic!, [1, 0])).toBe(true);
    expect(evaluateMechanicAnswer(richMoments[1]!.mechanic!, [1, 0])).toBe(true);
    expect(evaluateMechanicAnswer(richMoments[2]!.mechanic!, [0, 1])).toBe(true);
    expect(evaluateMechanicAnswer(richMoments[3]!.mechanic!, 7)).toBe(true);
    const ansOk = answerMoment(undefined, richMoments[0]!, "u", "l", -1, Date.now(), [1, 0]);
    expect(ansOk.correct).toBe(true);
    expect(ansOk.firstSolve).toBe(true);
    expect(ansOk.mechanicReveal).toEqual([1, 0]);
  });
});

describe("V-6 moments API + XP hardening", () => {
  const store = memStore(), cs = memCourseStore(), ps = memProgressStore(), pk = memPackageStore(), gamify = memGamifyStore();
  const { publicKey, privateKey } = generateKeyPairSync("ed25519");
  const pubPem = publicKey.export({ type: "spki", format: "pem" }) as string;
  const privPem = privateKey.export({ type: "pkcs8", format: "pem" }) as string;
  const sig = signPackage({ packageUri: "pkg://k", manifest: {} }, privPem, pubPem);
  const keys = { [sig.keyId]: pubPem };
  let srv: ReturnType<ReturnType<typeof makeApi>["listen"]>, base = "", tok = "", tTok = "", sid = "", courseId = "", l1 = "", l2 = "";
  const req = async (m: string, p: string, b?: unknown, t?: string) => {
    const r = await fetch(base + p, { method: m, headers: { "content-type": "application/json", ...(t ? { authorization: `Bearer ${t}` } : {}) }, body: b ? JSON.stringify(b) : null });
    return { status: r.status, body: (await r.json()) as any };
  };
  const login = async (email: string, birthYear: number) => {
    await req("POST", "/auth/register", { region: "in", email, displayName: email, password: "secret-pw1", birthYear });
    return (await req("POST", "/auth/login", { region: "in", email, password: "secret-pw1" })).body.token as string;
  };
  beforeAll(async () => {
    srv = makeApi(store, cs, ps, pk, keys, gamify).listen(0);
    await new Promise((r) => setTimeout(r, 50));
    base = `http://127.0.0.1:${(srv.address() as { port: number }).port}`;
    tTok = await login("teacher@x.io", 1985);
    tok = await login("kid@x.io", 1990);
    const teacher = store.userByEmail("in", "teacher@x.io")!; sid = store.userByEmail("in", "kid@x.io")!.id;
    const c = createCourse(cs, teacher.id, { title: "Orbits", region: "in" });
    publishCourse(cs, c, [{ title: "L1", durationSec: 600, packageUri: "pkg://1" }, { title: "L2", durationSec: 300, packageUri: "pkg://2" }]);
    courseId = c.id; l1 = c.lessons[0]!.id; l2 = c.lessons[1]!.id;
    enroll(cs, sid, c.id, "in");
  });
  afterAll(() => srv?.close());

  const upload = (manifest: Record<string, unknown>, lessonId: string) => {
    const s = signPackage({ packageUri: "pkg://k", manifest }, privPem, pubPem);
    return req("POST", `/courses/${courseId}/packages`, { packageUri: "pkg://k", manifest, lessonId, ...s }, tTok);
  };

  it("upload: malformed moments rejected; dense moments accepted with a Studio warning", async () => {
    const bad = await upload({ moments: [{ ...M[0], correct: 9 }] }, l1);
    expect(bad.status).toBe(400); expect(bad.body.error).toBe("BAD_MOMENTS");
    const dense = await upload({ moments: [M[0], { ...M[1], atSec: 90 }] }, l2);
    expect(dense.status).toBe(201); expect(dense.body.warnings).toContain("MOMENTS_DENSE");
    const ok = await upload({ moments: M }, l1);
    expect(ok.status).toBe(201); expect(ok.body.warnings).toEqual([]);
  });

  it("/play: moments without answers + seek limit", async () => {
    const r = await req("GET", `/courses/${courseId}/lessons/${l1}/play`, undefined, tok);
    expect(r.status).toBe(200);
    expect(r.body.moments).toHaveLength(2);
    expect(JSON.stringify(r.body.moments)).not.toContain("correct");
    expect(r.body.seekLimitSec).toBe(60);
  });

  it("🔴 cannot skip a moment by seeking or by marking the lesson watched", async () => {
    const seek = await req("POST", "/progress", { courseId, lessonId: l1, state: "started", positionSec: 500 }, tok);
    expect(seek.status).toBe(200);
    expect(seek.body.progress.positionSec).toBe(60); // clamped to the first pending moment
    const w = await req("POST", "/progress", { courseId, lessonId: l1, state: "watched", positionSec: 600 }, tok);
    expect(w.status).toBe(409); expect(w.body.error).toBe("MOMENTS_PENDING");
    // out of order: m2 before m1
    expect((await req("POST", `/courses/${courseId}/lessons/${l1}/moments/m2`, { answer: 0 }, tok)).status).toBe(409);
  });

  it("answering moves the limit; XP only on a correct answer, once", async () => {
    const xp0 = (await req("GET", "/gamify", undefined, tok)).body.xp as number;
    const r1 = await req("POST", `/courses/${courseId}/lessons/${l1}/moments/m1`, { answer: 1 }, tok);
    expect(r1.body).toMatchObject({ correct: true, done: true, xp: 5, seekLimitSec: 240 });
    const again = await req("POST", `/courses/${courseId}/lessons/${l1}/moments/m1`, { answer: 1 }, tok);
    expect(again.body.xp).toBe(0);
    const w1 = await req("POST", `/courses/${courseId}/lessons/${l1}/moments/m2`, { answer: 2 }, tok);
    expect(w1.body).toMatchObject({ correct: false, done: false, reveal: null });
    const w2 = await req("POST", `/courses/${courseId}/lessons/${l1}/moments/m2`, { answer: 2 }, tok);
    expect(w2.body).toMatchObject({ done: true, reveal: 0, xp: 0, seekLimitSec: 600 });
    expect((await req("GET", "/gamify", undefined, tok)).body.xp).toBe(xp0 + 5);
    const w = await req("POST", "/progress", { courseId, lessonId: l1, state: "watched", positionSec: 600 }, tok);
    expect(w.status).toBe(200);
    expect(w.body.xp).toBe(10);
    expect((await req("GET", "/gamify", undefined, tok)).body.xp).toBe(xp0 + 5 + 10); // lesson_watched, once
    const watchedAgain = await req("POST", "/progress", { courseId, lessonId: l1, state: "watched", positionSec: 600 }, tok);
    expect(watchedAgain.body.xp).toBe(0);
    expect((await req("GET", "/gamify", undefined, tok)).body.xp).toBe(xp0 + 15);
  });

  it("🔴 SEC: client cannot award itself XP, bump quests, claim quiz scores or touch foreign courses", async () => {
    expect((await req("POST", "/xp", { kind: "course_complete" }, tok)).status).toBe(410);
    const q = await req("POST", "/quests", { kind: "watch_3_lessons" }, tok);
    expect(q.status).toBe(201);
    expect((await req("POST", "/quests", { kind: "watch_3_lessons" }, tok)).status).toBe(409); // one open per kind
    expect((await req("POST", "/quests", { kind: "nope" }, tok)).status).toBe(400);
    expect((await req("POST", `/quests/${q.body.quest.id}/bump`, { by: 1000 }, tok)).status).toBe(410);
    expect((await req("POST", "/progress", { courseId, lessonId: l1, state: "skipped" }, tok)).status).toBe(400);
    expect((await req("POST", "/progress", { courseId, lessonId: "nope", state: "watched" }, tok)).status).toBe(404);
    const stranger = await login("other@x.io", 1990);
    expect((await req("POST", "/progress", { courseId, lessonId: l1, state: "watched" }, stranger)).status).toBe(403);
    expect((await req("POST", `/courses/${courseId}/lessons/${l1}/moments/m1`, { answer: 1 }, stranger)).status).toBe(403);
    // watched is reported by the client; the quest moves with that verified event
    const w = await req("POST", "/progress", { courseId, lessonId: l2, state: "started", positionSec: 0 }, tok);
    expect(w.status).toBe(200);
    expect(gamify.quests.find((x) => x.id === q.body.quest.id)!.count).toBe(0);
  });

  it("POST /courses/:cid/lessons/:lid/moments/:mid accepts structured mechanicAnswer and scores it on the server", async () => {
    const mechMoments: LessonMoment[] = [
      {
        id: "m_match",
        atSec: 60,
        kind: "matching",
        prompt: "Match the fractions",
        options: ["1/2", "3/4"],
        correct: 0,
        mechanic: { type: "matching", left: ["1/2", "1/4"], right: ["0.25", "0.5"], pairs: [1, 0] },
      },
      {
        id: "m_exp",
        atSec: 200,
        kind: "explorable",
        prompt: "Set slider to 50",
        options: ["50", "10"],
        correct: 0,
        mechanic: { type: "explorable", paramLabel: "X", outputLabel: "Y", min: 0, max: 100, step: 5, initial: 10, target: 50, tolerance: 5 },
      },
    ];
    const up = await upload({ moments: mechMoments }, l2);
    expect(up.status).toBe(201);
    const badShape = await req("POST", `/courses/${courseId}/lessons/${l2}/moments/m_match`, { mechanicAnswer: "invalid" }, tok);
    expect(badShape.status).toBe(400);
    const okMatch = await req("POST", `/courses/${courseId}/lessons/${l2}/moments/m_match`, { mechanicAnswer: [1, 0] }, tok);
    expect(okMatch.status).toBe(200);
    expect(okMatch.body).toMatchObject({ correct: true, done: true, xp: 5, mechanicReveal: [1, 0] });
    const okExp = await req("POST", `/courses/${courseId}/lessons/${l2}/moments/m_exp`, { mechanicAnswer: 50 }, tok);
    expect(okExp.status).toBe(200);
    expect(okExp.body).toMatchObject({ correct: true, done: true, xp: 5, mechanicReveal: 50 });
  });
});
