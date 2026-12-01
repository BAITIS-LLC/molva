import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Server } from "node:http";
import { makeStores, apiFor } from "../src/boot";
import { serverIdentity } from "../src/classerver";
import { register } from "../src/auth";

const stores = makeStores();
let srv: Server;
let port = 0;
const req = (method: string, path: string, body?: unknown, token?: string) =>
  fetch(`http://127.0.0.1:${port}${path}`, {
    method,
    headers: { "content-type": "application/json", ...(token ? { authorization: `Bearer ${token}` } : {}) },
    ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
  });
const json = async (r: Response) => r.json() as Promise<Record<string, any>>;
let token = "";

beforeAll(async () => {
  process.env.RATE_LIMIT_PER_MIN = "5000";
  const teacher = register(stores.store, { region: "in", email: "pres@example.com", displayName: "Presenter", password: "password123", birthYear: 1984, roles: ["teacher"] });
  stores.store.putRole({ userId: teacher.id, kind: "teacher", scope: {} });
  srv = apiFor(stores, {}, serverIdentity()).listen(0, "127.0.0.1");
  await new Promise((r) => srv.once("listening", r));
  port = (srv.address() as { port: number }).port;
  token = (await json(await req("POST", "/auth/login", { region: "in", email: "pres@example.com", password: "password123" }))).token;
});
afterAll(() => srv?.close());

const look = { outfit: "sari", hairStyle: "bun", bindi: false, sariColor: "#1d4ed8", borderColor: "#e8b84b", blouseColor: "#2a5c45" };

describe("presenter profile", () => {
  it("saves a profile, attaches it to a course, and lets a lesson override the placement", async () => {
    expect((await req("POST", "/presenters", { name: "Nila", look })).status).toBe(401);
    const created = await json(await req("POST", "/presenters", { name: "Nila", look }, token));
    expect(created.presenter.look.sariColor).toBe("#1d4ed8");
    expect(created.presenter.placement.layout).toBe("corner");
    const course = (await json(await req("POST", "/courses", { title: "Optics", region: "in" }, token))).course;
    const linked = await json(await req("PUT", `/courses/${course.id}/presenter`, {
      profileId: created.presenter.id,
      placement: { layout: "side-right" },
    }, token));
    expect(linked.presenter.placement.layout).toBe("side-right");
    const published = await json(await req("POST", `/courses/${course.id}/publish`, {
      lessons: [{ title: "Sky", durationSec: 480, packageUri: "pkg://sky" }],
    }, token));
    const lessonId = published.course.lessons[0].id as string;
    const over = await json(await req("PUT", `/courses/${course.id}/lessons/${lessonId}/presenter`, {
      beatOverrides: [{ beat: "Hook", placement: { layout: "custom", rect: { x: 10, y: 12, w: 18, h: 24 } } }],
    }, token));
    expect(over.presenter.beatOverrides[0].placement.rect.x).toBe(10);
    const again = await json(await req("GET", "/presenters", undefined, token));
    expect(again.presenters).toHaveLength(1);
  });
});

describe("presenter profile: the whole look", () => {
  const full = {
    ...look,
    appearance: { skin: "#f4cbb2", hair: "#2b1d1c", eyes: "#2563eb", outfit: "#1d4ed8", accessory: "#e8b84b" },
    slots: { "Body_00_SKIN": "#f4cbb2", "Hair_001_HAIR": "#2b1d1c" },
  };

  it("keeps the palette and the expert colours, and updates one profile instead of making another", async () => {
    const created = await json(await req("POST", "/presenters", { name: "Asha", look: full }, token));
    expect(created.presenter.look).toEqual(full);
    const id = created.presenter.id;
    const before = (await json(await req("GET", "/presenters", undefined, token))).presenters.length;
    const changed = { ...full, appearance: { ...full.appearance, hair: "#7c2d12" }, slots: { ...full.slots, "Hair_001_HAIR": "#7c2d12" } };
    const updated = await json(await req("PUT", `/presenters/${id}`, { name: "Asha v2", look: changed, voiceId: "kokoro:af_heart" }, token));
    expect(updated.presenter).toMatchObject({ id, name: "Asha v2", voiceId: "kokoro:af_heart", look: changed });
    expect((await json(await req("GET", "/presenters", undefined, token))).presenters).toHaveLength(before);
    // null clears the voice; leaving it out keeps it
    expect((await json(await req("PUT", `/presenters/${id}`, { name: "Asha v3" }, token))).presenter.voiceId).toBe("kokoro:af_heart");
    expect((await json(await req("PUT", `/presenters/${id}`, { voiceId: null }, token))).presenter.voiceId).toBeUndefined();
  });

  it("refuses a malformed look instead of saving part of it", async () => {
    const bad = [
      { ...full, appearance: { ...full.appearance, skin: "red" } },
      { ...full, appearance: { skin: "#ffffff" } },
      { ...full, slots: { "Body": "javascript:alert(1)" } },
      { ...full, slots: Object.fromEntries(Array.from({ length: 81 }, (_, i) => [`m${i}`, "#000000"])) },
      { ...full, slots: ["#000000"] },
    ];
    for (const lookBad of bad) expect((await req("POST", "/presenters", { name: "x", look: lookBad }, token)).status).toBe(400);
    // a profile saved before the palette existed is still valid
    expect((await req("POST", "/presenters", { name: "old shape", look }, token)).status).toBe(201);
    // and no look at all still gets the default
    expect((await json(await req("POST", "/presenters", { name: "default" }, token))).presenter.look.outfit).toBe("sari");
  });
});
