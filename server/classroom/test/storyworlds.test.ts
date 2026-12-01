import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Server } from "node:http";
import { makeApi } from "../src/api";
import { memStore } from "../src/store";
import { memCourseStore, publishCourse, createCourse } from "../src/courses";
import { memProgressStore } from "../src/progress";
import { STORYWORLDS, bannedStoryText } from "../src/storyworlds";

const users = memStore(), courses = memCourseStore(), progress = memProgressStore();
let srv: Server, port: number;
beforeAll(async () => {
  srv = makeApi(users, courses, progress).listen(0);
  await new Promise((r) => srv.once("listening", r));
  port = (srv.address() as { port: number }).port;
});
afterAll(() => srv.close());

const post = (p: string, b: object, token?: string) =>
  fetch(`http://localhost:${port}${p}`, {
    method: "POST",
    headers: { "content-type": "application/json", ...(token ? { authorization: `Bearer ${token}` } : {}) },
    body: JSON.stringify(b),
  });
const put = (p: string, b: object, token?: string) =>
  fetch(`http://localhost:${port}${p}`, {
    method: "PUT",
    headers: { "content-type": "application/json", ...(token ? { authorization: `Bearer ${token}` } : {}) },
    body: JSON.stringify(b),
  });
const get = (p: string, token?: string) =>
  fetch(`http://localhost:${port}${p}`, { headers: token ? { authorization: `Bearer ${token}` } : {} });
const loginTok = async (email: string) =>
  (await (await post("/auth/login", { region: "us", email, password: "pw123456" })).json()).token as string;
const ADULT = { region: "us", password: "pw123456", birthYear: 1990, birthMonth: 3 };

const mkTeacher = async (email: string) => {
  const r = await (await post("/auth/register", { ...ADULT, email, displayName: email, roles: ["teacher"] })).json();
  users.putRole({ userId: r.user.id, kind: "teacher", scope: {} });
  return { id: r.user.id as string, token: await loginTok(email) };
};
const mkCourse = (ownerId: string, title: string) => {
  const c = createCourse(courses, ownerId, { title, region: "us" });
  publishCourse(courses, c, [{ title: "L1", durationSec: 60, packageUri: "mem://pkg" }]);
  return c;
};

describe("IN-4 «Сюжетные миры» — story-arc templates, no religious epics", () => {
  it("catalog lists the five whitelisted worlds (Panchatantra, Akbar-Birbal, Tenali Rama, science, geography); unauth → 401", async () => {
    expect((await get("/storyworlds")).status).toBe(401);
    const t = await mkTeacher("sw-l@b.c");
    const r = await get("/storyworlds", t.token);
    expect(r.status).toBe(200);
    const { worlds } = await r.json();
    expect(worlds.map((w: any) => w.id)).toEqual(STORYWORLDS.map((w) => w.id));
    expect(worlds).toHaveLength(5);
    // every world carries a usable arc skeleton for Studio scaffolding
    for (const w of worlds) expect(w.beats.length).toBeGreaterThanOrEqual(3);
  });

  it("owner attaches an arc + blurb; the course page carries it; clearing works", async () => {
    const t = await mkTeacher("sw-o@b.c");
    const c = mkCourse(t.id, "Fractions through fables");
    const r = await put(`/courses/${c.id}/story`, { worldId: "panchatantra", storyBlurb: "Jackals and fractions on the riverbank." }, t.token);
    expect(r.status).toBe(200);
    const { story } = await r.json();
    expect(story.worldId).toBe("panchatantra");
    expect(story.blurb).toContain("riverbank");
    // surfaced on the course itself
    const cg = await (await get(`/courses/${c.id}`, t.token)).json();
    expect(cg.course.storyWorld).toBe("panchatantra");
    expect(cg.course.storyBlurb).toContain("riverbank");
    const r2 = await put(`/courses/${c.id}/story`, { worldId: null }, t.token);
    expect((await r2.json()).story.worldId).toBeNull();
  });

  it("negatives: 404 unknown course, 403 not-owner, 400 unknown world id, 400 blurb with banned epic/deity terms", async () => {
    const a = await mkTeacher("sw-a@b.c"), b = await mkTeacher("sw-b@b.c");
    const c = mkCourse(a.id, "Owned course");
    expect((await put(`/courses/nope/story`, { worldId: "panchatantra" }, a.token)).status).toBe(404);
    expect((await put(`/courses/${c.id}/story`, { worldId: "panchatantra" }, b.token)).status).toBe(403);
    expect((await put(`/courses/${c.id}/story`, { worldId: "mahabharata-epic" }, a.token)).status).toBe(400);
    // banned free-text terms — each queue-9 named figure plus generic sacred words
    for (const term of ["kali", "ravana", "hanuman", "arjuna", "mahabharata", "ramayana", "temple", "goddess"]) {
      const r = await put(`/courses/${c.id}/story`, { worldId: "panchatantra", storyBlurb: `a tale of ${term}` }, a.token);
      expect(r.status).toBe(400);
      expect((await r.json()).error).toBe("BANNED_STORY");
    }
    // muse #108/#117 🟡: transliterations + devanagari spellings — same ban, one pass
    for (const term of ["shiv", "krishn", "ganesh", "devi", "bhagwan", "mandir", "काली", "रावण", "कृष्ण", "महाभारत", "रामायण", "देवी", "मंदिर", "पूजा"]) {
      const r = await put(`/courses/${c.id}/story`, { worldId: "panchatantra", storyBlurb: `a tale of ${term}` }, a.token);
      expect(r.status, `expected BANNED_STORY for "${term}"`).toBe(400);
      expect((await r.json()).error).toBe("BANNED_STORY");
    }
    // devanagari false-positive bar: benign Hindi text and name-substrings pass
    for (const safe of ["कबूतर की कहानी", "नागरिक की दिनचर्या", "दर्शन और उसकी गाड़ी"]) {
      expect(bannedStoryText(safe), `false positive on "${safe}"`).toBeNull();
    }
    // "Pooja" the girl's name stays legal (translit puja is not banned as a name)
    expect(bannedStoryText("Pooja draws a map")).toBeNull();
    // the world pick itself stays clean — no banned content in shipped templates
    for (const w of STORYWORLDS) {
      expect(bannedStoryText(w.name + " " + w.blurb + " " + w.setting + " " + w.cast.join(" ") + " " + w.beats.join(" "))).toBeNull();
    }
    // Keep the shipped world templates location-neutral.
    const sci = STORYWORLDS.find((w) => w.id === "science-bharat")!;
    expect(sci.blurb + sci.setting + sci.beats.join(" ")).not.toMatch(/india|indian|isro/i);
    const geo = STORYWORLDS.find((w) => w.id === "bharat-geo")!;
    const geoText = geo.blurb + geo.setting + geo.cast.join(" ") + geo.beats.join(" ");
    expect(geoText).not.toMatch(/india|indian|ganga|thar|western ghats/i);
    expect(geo.rules?.some((r) => /природные объекты/i.test(r))).toBe(true);
    // course untouched by the failed write
    expect((await (await get(`/courses/${c.id}`, a.token)).json()).course.storyWorld).toBeUndefined();
  });
});
