import { describe, expect, it, beforeAll, afterAll } from "vitest";
import type { Server } from "node:http";
import { makeApi } from "../src/api";
import { memStore } from "../src/store";
import { memCourseStore } from "../src/courses";
import { memProgressStore } from "../src/progress";
import { memBestiaryStore, checkCard, BESTIARY_CREATURES } from "../src/bestiary";
import { bannedStoryText } from "../src/storyworlds";

const store = memStore();
const courses = memCourseStore();
const bestiary = memBestiaryStore();
process.env.RATE_LIMIT_PER_MIN = "5000";
let srv: Server, port: number;
beforeAll(async () => {
  srv = makeApi(
    store, courses, memProgressStore(),
    undefined, undefined, undefined, undefined, undefined, undefined, undefined, undefined,
    undefined, undefined, undefined, undefined,
    undefined, undefined,
    undefined, undefined, undefined,
    undefined, undefined, undefined, undefined, undefined,
    undefined,
    undefined,          // 27 schools
    undefined, undefined, undefined,
    undefined,
    undefined, undefined, undefined,
    undefined,
    undefined,          // 36 messaging
    undefined,          // 37 teamQuests
    undefined,          // 38 qrCards
    undefined,          // 39 prologue
    undefined,          // 40 squad
    undefined,          // 41 dungeons
    undefined,          // 42 use
    bestiary,           // 43 bestiary
  ).listen(0);
  await new Promise((r) => srv.once("listening", r));
  port = (srv.address() as { port: number }).port;
});
afterAll(() => srv.close());

const req = async (m: string, p: string, b?: object, t?: string) => {
  const r = await fetch(`http://localhost:${port}${p}`, {
    method: m, headers: { "content-type": "application/json", ...(t ? { authorization: `Bearer ${t}` } : {}) },
    body: b ? JSON.stringify(b) : null,
  });
  return { status: r.status, json: (await r.json()) as any };
};
const reg = async (email: string) => {
  const u = await req("POST", "/auth/register", { region: "in", email, displayName: "Adult", password: "pw-123456", birthYear: 1990 });
  const l = await req("POST", "/auth/login", { region: "in", email, password: "pw-123456" });
  return { token: l.json.token as string, userId: u.json.user.id as string };
};
let seq = 0;
const mkCourse = async () => {
  const n = ++seq;
  const t1 = await reg(`bsteach${n}@x.in`);
  store.putRole({ userId: t1.userId, kind: "teacher", scope: {} });
  const course = (await req("POST", "/courses", { title: `C${n}`, description: "d" }, t1.token)).json.course;
  return { t1, course };
};

describe("IN-13 «Бестиарий» (LORE.md)", () => {
  it("whitelist roster + UE pilot public; card creation: named/original; banned stop-list", async () => {
    const { t1, course } = await mkCourse();
    const roster = await req("GET", "/bestiary/creatures", undefined, t1.token);
    expect(roster.json.creatures.length).toBe(BESTIARY_CREATURES.length);
    const pilot = await req("GET", "/bestiary/ue-pilot", undefined, t1.token);
    expect(pilot.json.pilot.length).toBe(7); // LORE UE pilot fill
    expect(pilot.json.pilot.every((p: any) => ["exam", "final"].includes(p.targetType))).toBe(true); // named only on exams/finals

    // owner-only negatives
    const s = await reg(`bststr${seq}@x.in`);
    expect((await req("POST", `/courses/${course.id}/bestiary`, { creatureId: "manticore", attack: "a", level: 1 }, s.token)).status).toBe(403);
    expect((await req("POST", `/courses/${course.id}/bestiary`, { creatureId: "manticore", attack: "a", level: 1 })).status).toBe(401);
    expect((await req("GET", `/courses/nope/bestiary`, undefined, s.token)).status).toBe(404);

    // BAD_CREATURE: outside the whitelist; BAD_LEVEL
    expect((await req("POST", `/courses/${course.id}/bestiary`, { creatureId: "ravana", attack: "a", level: 1 }, t1.token)).json).toMatchObject({ error: "BAD_CREATURE" });
    expect((await req("POST", `/courses/${course.id}/bestiary`, { creatureId: "manticore", attack: "a", level: 11 }, t1.token)).json).toMatchObject({ error: "BAD_LEVEL" });

    // BANNED_CREATURE: LORE «не берём» in free text (original generator)
    const banned = await req("POST", `/courses/${course.id}/bestiary`, { parts: { body: "naga", head: "wolf", tail: "fire" }, attack: "answer the riddle", level: 1 }, t1.token);
    expect(banned.status).toBe(400);
    expect(banned.json.error).toBe("BANNED_CREATURE");

    // BANNED_MONSTER: religious/epic term in attack text
    const epic = await req("POST", `/courses/${course.id}/bestiary`, { creatureId: "manticore", attack: "defeat it like Ravana did", level: 1 }, t1.token);
    expect(epic.json).toMatchObject({ error: "BANNED_MONSTER" });

    // named card + original card
    const named = (await req("POST", `/courses/${course.id}/bestiary`, { creatureId: "crocotta", attack: "find the light path", level: 1 }, t1.token)).json.card;
    expect(named.kind).toBe("named");
    expect(named.imageNote).toBe("ai-picture");
    const orig = (await req("POST", `/courses/${course.id}/bestiary`, { parts: { body: "moth", head: "owl", tail: "ribbon" }, attack: "label the diagram", level: 2 }, t1.token)).json.card;
    expect(orig.kind).toBe("original");
    expect(orig.name).toBe("owl-moth-ribbon");
  });

  it("distribution rules: named only on exam/final/dungeon; ≤3/level; ≤1/spec; no route repeat", async () => {
    const { t1, course } = await mkCourse();
    const mk = (creatureId: string, level: number, spec?: string) =>
      req("POST", `/courses/${course.id}/bestiary`, { creatureId, attack: "task", level, ...(spec ? { specialization: spec } : {}) }, t1.token).then((r) => r.json.card);
    const m1 = await mk("manticore", 1);
    // NAMED_ON_QUIZ: named creature on a quiz target refused
    const q = await req("POST", `/courses/${course.id}/bestiary/${m1.id}/bind`, { targetType: "quiz", targetId: "quiz1" }, t1.token);
    expect(q.json).toMatchObject({ error: "NAMED_ON_QUIZ" });
    // exam + dungeon ok
    expect((await req("POST", `/courses/${course.id}/bestiary/${m1.id}/bind`, { targetType: "exam", targetId: "e1" }, t1.token)).status).toBe(201);
    // ROUTE_REPEAT: same creature on a second target in the same course
    const m2 = await mk("manticore", 2);
    const rep = await req("POST", `/courses/${course.id}/bestiary/${m2.id}/bind`, { targetType: "exam", targetId: "e2" }, t1.token);
    expect(rep.json).toMatchObject({ error: "ROUTE_REPEAT" });
    // original (unnamed) may sit on a quiz — checks keep minor spirits only
    const orig = (await req("POST", `/courses/${course.id}/bestiary`, { parts: { body: "imp", head: "post", tail: "stamp" }, attack: "sort the mail", level: 1 }, t1.token)).json.card;
    expect((await req("POST", `/courses/${course.id}/bestiary/${orig.id}/bind`, { targetType: "quiz", targetId: "quiz1" }, t1.token)).status).toBe(201);
    // LEVEL_FULL: 4th named creature on level 1 refused
    await mk("crocotta", 1); await mk("naale-baa", 1);
    const m4 = await mk("gold-ants", 1);
    const lf = await req("POST", `/courses/${course.id}/bestiary/${m4.id}/bind`, { targetType: "exam", targetId: "e9" }, t1.token);
    expect(lf.json).toMatchObject({ error: "LEVEL_FULL" });
    // SPEC_FULL: second named creature in the same specialization refused
    const s1 = await mk("back-feet-ghost", 5, "lighting");
    expect((await req("POST", `/courses/${course.id}/bestiary/${s1.id}/bind`, { targetType: "exam", targetId: "e10" }, t1.token)).status).toBe(201);
    const s2 = await mk("mirror-ghost", 5, "lighting");
    const sf = await req("POST", `/courses/${course.id}/bestiary/${s2.id}/bind`, { targetType: "exam", targetId: "e11" }, t1.token);
    expect(sf.json).toMatchObject({ error: "SPEC_FULL" });
  });

  it("stop-list matches whole tokens only: device/Rahul/Sunday/Ahmednagar pass, Rahu/Naga/Devi rejected (claude #117)", () => {
    const card = (f: Partial<{ name: string; source: string; mechanics: string; attack: string }>) =>
      ({ name: "x", source: "y", mechanics: "m", attack: "a", ...f });
    // false positives that substring matching used to ban
    for (const safe of [
      "sensor device on the camera rig", // devi ⊄ device
      "Rahul explains the sensor",       // rahu ⊄ Rahul
      "every Sunday we feed the ants",   // sunda ⊄ Sunday
      "a fort in Ahmednagar",            // naga ⊄ Ahmednagar
      "trip through Nagaland",           // naga ⊄ Nagaland
    ]) expect(checkCard(card({ attack: safe }), bannedStoryText)).toBeNull();
    // true positives still rejected (standalone tokens)
    for (const bad of [
      "the device summoned by Devi",     // devi as its own word
      "eclipse of Rahu",                 // rahu
      "a Naga king appears",             // naga
      "the Samudra Manthan churn",       // multi-word ban
      "a fire mare runs",                // multi-word ban
    ]) expect(checkCard(card({ attack: bad }), bannedStoryText)).toBe("BANNED_CREATURE");
  });

  it("Indic text: devanagari card text is legit, devanagari stop-list catches deity names whole-token (muse #108/#117)", () => {
    const card = (f: Partial<{ name: string; source: string; mechanics: string; attack: string }>) =>
      ({ name: "x", source: "y", mechanics: "m", attack: "a", ...f });
    // legit Hindi fields now pass the charset (FREE_RE lifted for Devanagari)
    for (const safe of [
      "पेड़ के नीचे बैठा जादुई जीव", // a magical creature under the tree
      "नागरिक योद्धा किले की रखवाली करता है", // नागरिक (citizen) ⊄ नाग
      "नागपुर का बाजार",              // Nagpur ⊄ नाग
      "सोमवार को दास खेत में काम करता है", // दास in a normal word — fine
    ]) expect(checkCard(card({ attack: safe }), bannedStoryText)).toBeNull();
    // true positives in devanagari — whole tokens still caught
    for (const bad of [
      "नाग राजा प्रकट हुआ",            // नाग (naga)
      "राहु ग्रहण खा गया",             // राहु
      "पिशाच जंगल में",                // पिशाच
      "समुद्र मंथन की कथा",            // multi-word devanagari ban
      "देवी का मंदिर",                 // देवी + मंदिर (shared indic list via BANNED_MONSTER path)
    ]) expect(["BANNED_CREATURE", "BANNED_MONSTER"]).toContain(checkCard(card({ attack: bad }), bannedStoryText));
  });
});

// claude #122+#126: one Unicode tokenizer for cards AND dungeon free text
import { checkCreatureText as cct } from "../src/bestiary";
describe("checkCreatureText — shared Unicode stop-list", () => {
  it("Devanagari whole tokens: नाग banned, नागरिक/नागपुर fine; Latin unchanged", () => {
    expect(cct("एक नाग आया")).toBe("BANNED_CREATURE");
    expect(cct("नाग्")).toBe("BANNED_CREATURE"); // virama-final spelling
    expect(cct("हर नागरिक नागपुर में")).toBeNull();
    expect(cct("Rahu waits")).toBe("BANNED_CREATURE");
    expect(cct("Rahul's device on Sunday")).toBeNull();
    expect(cct("the samudra manthan")).toBe("BANNED_CREATURE");
  });
});
