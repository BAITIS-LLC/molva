import { describe, expect, it, beforeAll, afterAll } from "vitest";
import type { Server } from "node:http";
import { makeApi } from "../src/api";
import { memStore } from "../src/store";
import { memCourseStore } from "../src/courses";
import { memProgressStore } from "../src/progress";
import { memGamifyStore } from "../src/gamify";
import { boostsOf, feedBonusXp, petArt, petOf, stageFor } from "../src/pets";

const store = memStore();
const courses = memCourseStore();
const progress = memProgressStore();
const gamify = memGamifyStore();
process.env.RATE_LIMIT_PER_MIN = "5000";
let srv: Server, port: number;
beforeAll(async () => {
  srv = makeApi(store, courses, progress, undefined, undefined, gamify).listen(0);
  await new Promise((r) => srv.once("listening", r));
  port = (srv.address() as { port: number }).port;
});
afterAll(() => srv.close());

const req = async (method: string, p: string, b?: object, t?: string) =>
  fetch(`http://localhost:${port}${p}`, {
    method, headers: { "content-type": "application/json", ...(t ? { authorization: `Bearer ${t}` } : {}) },
    ...(b ? { body: JSON.stringify(b) } : {}),
  });
const reg = async (email: string) => {
  const u = (await (await req("POST", "/auth/register", { region: "in", email, displayName: "Adult", password: "pw-123456", birthYear: 1990 })).json()) as any;
  const l = (await (await req("POST", "/auth/login", { region: "in", email, password: "pw-123456" })).json()) as any;
  return { token: l.token as string, userId: u.user.id as string };
};

describe("IN-7 «Питомцы знаний»", () => {
  it("pet = review card; stage follows FSRS stability; feeding = review; adult+ grants +10 % XP; resting = overdue, never punished", async () => {
    const teacher = await reg("pteacher@x.in"), student = await reg("pstu@x.in"), other = await reg("pother@x.in");
    store.putRole({ userId: teacher.userId, kind: "teacher", scope: {} });
    const teacherT = teacher.token, studentT = student.token, otherT = other.token;
    const c = (await (await req("POST", "/courses", { title: "Geo", description: "d", region: "in" }, teacherT)).json() as any).course;
    const pub = ((await (await req("POST", `/courses/${c.id}/publish`, { lessons: [{ title: "Rivers", durationSec: 60, packageUri: "pkg://x" }] }, teacherT)).json()) as any).course;
    await req("POST", `/courses/${c.id}/enroll`, {}, studentT);
    const rc = (await (await req("POST", "/review/cards", { courseId: c.id, lessonId: pub.lessons[0].id }, studentT)).json() as any).card;
    // unauth + isolation negatives
    expect((await req("GET", "/me/pets")).status).toBe(401);
    expect(((await (await req("GET", "/me/pets", undefined, otherT)).json()) as any).pets).toHaveLength(0);
    // a fresh card: egg stage, naps until first feed
    let pets = ((await (await req("GET", "/me/pets", undefined, studentT)).json()) as any).pets;
    expect(pets).toHaveLength(1);
    expect(pets[0].stage).toBe("egg");
    expect(pets[0].resting).toBe(true); // due == now → waiting to be fed; no penalty
    // feed it: first Good review → stability grows, due pushes out → awake
    const g = (await (await req("POST", `/review/${rc.id}/grade`, { grade: 3 }, studentT)).json()) as any;
    expect(g.pet.stage).not.toBe("egg");
    pets = ((await (await req("GET", "/me/pets", undefined, studentT)).json()) as any).pets;
    expect(pets[0].resting).toBe(false);
    expect(pets[0].boosts).toContain("extra_hint");
    // climb to adult (simulate elapsed stability) → next feed pays the +10 % boost
    const xpBefore = gamify.xpEvents.length;
    gamify.cards.find((x) => x.id === rc.id)!.card.stability = 10;
    const g2 = (await (await req("POST", `/review/${rc.id}/grade`, { grade: 3 }, studentT)).json()) as any;
    expect(g2.pet.boostXp).toBe(feedBonusXp("adult", 5));
    const ev = gamify.xpEvents[xpBefore]!;
    expect(ev.kind === "pet_boost" || gamify.xpEvents.some((e) => e.kind === "pet_boost")).toBe(true);
    // legendary threshold + boosts list
    gamify.cards.find((x) => x.id === rc.id)!.card.stability = 45;
    pets = ((await (await req("GET", "/me/pets", undefined, studentT)).json()) as any).pets;
    expect(pets[0].stage).toBe("legendary");
    expect(pets[0].boosts).toEqual(["extra_hint", "xp_plus10"]);
    // BAD_REQUEST on out-of-range grade
    expect((await req("POST", `/review/${rc.id}/grade`, { grade: 9 }, studentT)).status).toBe(400);
  });

  it("pure guards: stage ladder thresholds, study-only boosts, model art always labelled", () => {
    expect(stageFor(0)).toBe("egg");
    expect(stageFor(1.5)).toBe("baby");
    expect(stageFor(30)).toBe("legendary");
    expect(boostsOf("egg")).toEqual([]);
    expect(feedBonusXp("egg", 5)).toBe(0);
    expect(feedBonusXp("legendary", 5)).toBe(1);
    // art: procedural by default; model art always carries the AI picture label
    expect(petArt("x", "baby", false).kind).toBe("procedural");
    expect(petArt("x", "baby", true)).toEqual({ kind: "ai", label: "AI picture", seed: "x" });
    // petOf never emits sickness/death states — resting only
    const rc = { id: "p1", userId: "u", courseId: "c", lessonId: "l", card: { stability: 100, due: new Date(0) } as never };
    const p = petOf(rc, new Date("2024-01-01"));
    expect(Object.keys(p)).not.toContain("sick");
    expect(Object.keys(p)).not.toContain("dead");
    expect(p.resting).toBe(true);
    expect(p.stage).toBe("legendary");
  });
});
