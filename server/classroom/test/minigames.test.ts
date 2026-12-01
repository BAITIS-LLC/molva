import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Server } from "node:http";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { click, MISSES_PER_REGION, newPuzzle, qualityOf, setImageEditModel, type SpotAttempt } from "../src/minigames";
import { makeStores, apiFor } from "../src/boot";
import { register, issueSession } from "../src/auth";
import { createCourse, enroll, publishCourse } from "../src/courses";
import { serverIdentity } from "../src/classerver";

// magic bytes are what the server checks; pixels do not matter here
const png = (seed: number) => `data:image/png;base64,${Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.from([seed, 1, 2, 3])]).toString("base64")}`;
const regions = [
  { x: 0.1, y: 0.1, w: 0.1, h: 0.1, edit: "Point light removed", explanation: "Without the key light the shadow points the wrong way." },
  { x: 0.6, y: 0.5, w: 0.2, h: 0.2, edit: "Cube material changed", explanation: "Metallic=1 makes a plastic prop look like chrome." },
];

describe("spot-the-difference: click logic", () => {
  const p = { ...newPuzzle({ courseId: "c", lessonId: null, authorUserId: "t", title: "T", mode: "compare" }), regions: regions.map((r, i) => ({ ...r, id: `r${i}`, aiEdited: false })) };
  const start: SpotAttempt = { puzzleId: p.id, userId: "s", startedAt: 0, found: [], misses: 0, lastClickAt: 0, finishedAt: null, quality: null };

  it("hits inside a region (with a small tolerance), misses elsewhere, too-fast clicks are refused", () => {
    const hit = click(p, start, 0.15, 0.15, 10_000);
    expect("hit" in hit && hit.hit && hit.region!.id).toBe("r0");
    const edge = click(p, start, 0.205, 0.15, 10_000); // just outside, within tolerance
    expect("hit" in edge && edge.hit).toBe(true);
    const miss = click(p, start, 0.4, 0.9, 10_000);
    expect("hit" in miss && !miss.hit && miss.attempt.misses).toBe(1);
    const fast = click(p, { ...start, lastClickAt: 9_900 }, 0.15, 0.15, 10_000);
    expect(fast).toEqual({ error: "TOO_FAST" });
  });

  it("clicking everywhere ends the game on the misclick budget", () => {
    let a: SpotAttempt = start;
    for (let i = 0; i < regions.length * MISSES_PER_REGION; i++) {
      const out = click(p, a, 0.45, 0.05, 10_000 + i * 1000);
      if ("error" in out) throw new Error(out.error);
      a = out.attempt;
    }
    expect(a.finishedAt).not.toBeNull();
    expect(a.quality).toBe(qualityOf(0, 2, 6));
  });
});

describe("spot-the-difference API", () => {
  const stores = makeStores();
  const mediaDir = mkdtempSync(join(tmpdir(), "spot-"));
  const savedMedia = process.env.MEDIA_DIR;
  let server: Server;
  let base = "";
  let teacherTok = "", studentTok = "", outsiderTok = "", courseId = "", puzzleId = "";

  beforeAll(async () => {
    process.env.MEDIA_DIR = mediaDir;
    const mk = (email: string, name: string) => register(stores.store, { region: "in", email, displayName: name, password: "pw-123456", birthYear: 1995 });
    const teacher = mk("spot-t@example.com", "Teacher"), student = mk("spot-s@example.com", "Asha"), outsider = mk("spot-o@example.com", "Outsider");
    stores.store.putRole({ userId: teacher.id, kind: "teacher", scope: {} });
    const c = createCourse(stores.courses, teacher.id, { title: "Unreal Lighting", region: "in" });
    publishCourse(stores.courses, c, [{ title: "Lights", durationSec: 60, packageUri: "pkg://x/1" }]);
    courseId = c.id;
    enroll(stores.courses, student.id, courseId, "in");
    const tok = (u: typeof teacher) => issueSession(stores.store, u, "in", stores.schools).token;
    teacherTok = tok(teacher); studentTok = tok(student); outsiderTok = tok(outsider);
    server = apiFor(stores, {}, serverIdentity()).listen(0, "127.0.0.1");
    await new Promise<void>((r) => server.once("listening", () => r()));
    const a = server.address();
    base = `http://127.0.0.1:${typeof a === "object" && a ? a.port : 0}`;
  });
  afterAll(async () => {
    await new Promise<void>((r) => server.close(() => r()));
    setImageEditModel(null);
    if (savedMedia === undefined) delete process.env.MEDIA_DIR; else process.env.MEDIA_DIR = savedMedia;
    rmSync(mediaDir, { recursive: true, force: true });
  });

  const call = async (method: string, path: string, token?: string, body?: unknown) => {
    const r = await fetch(`${base}${path}`, {
      method, headers: { "content-type": "application/json", ...(token ? { authorization: `Bearer ${token}` } : {}) },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
    return { status: r.status, body: await r.json().catch(() => null) as any };
  };

  it("teacher builds a puzzle: original, edited copy, regions with explanations, publish", async () => {
    expect((await call("POST", "/minigames/spot", studentTok, { courseId, title: "x" })).status).toBe(403);
    const created = await call("POST", "/minigames/spot", teacherTok, { courseId, title: "Lighting mistakes", mode: "compare" });
    expect(created.status).toBe(201);
    puzzleId = created.body.puzzle.id;
    expect((await call("POST", `/minigames/spot/${puzzleId}/publish`, teacherTok, {})).body.error).toBe("IMAGES_REQUIRED");
    expect((await call("POST", `/minigames/spot/${puzzleId}/image`, teacherTok, { which: "original", dataUrl: "data:image/png;base64,AAAA", width: 640, height: 360 })).body.error).toBe("NOT_AN_IMAGE");
    expect((await call("POST", `/minigames/spot/${puzzleId}/image`, teacherTok, { which: "original", dataUrl: png(1), width: 640, height: 360 })).status).toBe(200);
    expect((await call("POST", `/minigames/spot/${puzzleId}/image`, teacherTok, { which: "modified", dataUrl: png(2), width: 320, height: 180 })).body.error).toBe("SIZE_MISMATCH");
    expect((await call("POST", `/minigames/spot/${puzzleId}/image`, teacherTok, { which: "modified", dataUrl: png(2), width: 640, height: 360 })).status).toBe(200);
    expect((await call("POST", `/minigames/spot/${puzzleId}/regions`, teacherTok, { regions: [{ ...regions[0], explanation: "" }] })).body.error).toBe("REGION_TEXT");
    expect((await call("POST", `/minigames/spot/${puzzleId}/regions`, teacherTok, { regions })).status).toBe(200);
    const pub = await call("POST", `/minigames/spot/${puzzleId}/publish`, teacherTok, {});
    expect(pub.body.puzzle.status).toBe("published");
  });

  it("AI editing is optional: 501 without a model; with one, the result is labelled AI-edited", async () => {
    const draft = (await call("POST", "/minigames/spot", teacherTok, { courseId, title: "AI draft" })).body.puzzle;
    await call("POST", `/minigames/spot/${draft.id}/image`, teacherTok, { which: "original", dataUrl: png(3), width: 640, height: 360 });
    const ask = { regions: [{ x: 0.1, y: 0.1, w: 0.2, h: 0.2, instruction: "remove the lamp" }] };
    expect((await call("POST", `/minigames/spot/${draft.id}/ai-edit`, teacherTok, ask)).status).toBe(501);
    let seen = "";
    setImageEditModel({ edit: async ({ image, regions: rs }) => { seen = rs[0]!.instruction; return { image: Buffer.concat([image, Buffer.from([9])]), mime: "image/png" }; } });
    const r = await call("POST", `/minigames/spot/${draft.id}/ai-edit`, teacherTok, ask);
    expect(r.status).toBe(200);
    expect(seen).toBe("remove the lamp");
    expect(r.body.puzzle.modified.aiEdited).toBe(true);
  });

  it("student plays: no answers before finding them, server-checked clicks, result feeds the missions rating", async () => {
    expect((await call("GET", `/minigames/spot/${puzzleId}`, outsiderTok)).status).toBe(404); // not enrolled
    const list = await call("GET", `/courses/${courseId}/minigames`, studentTok);
    expect(list.body.puzzles).toHaveLength(1); // drafts are hidden
    const seen = JSON.stringify(list.body);
    expect(seen).not.toContain("Point light removed");
    expect(seen).not.toContain("0.6");
    expect(list.body.puzzles[0]).toMatchObject({ total: 2, found: [], aiEdited: false });

    // images are served via signed URLs; a tampered signature is refused
    const url: string = list.body.puzzles[0].modified.url;
    expect((await fetch(`${base}${url}`)).status).toBe(200);
    expect((await fetch(`${base}${url.replace(/sig=[^&]+/, "sig=bad")}`)).status).toBe(403);

    expect((await call("POST", `/minigames/spot/${puzzleId}/click`, studentTok, { x: 0.1, y: 0.1 })).body.error).toBe("NOT_STARTED");
    await call("POST", `/minigames/spot/${puzzleId}/start`, studentTok, {});
    const first = await call("POST", `/minigames/spot/${puzzleId}/click`, studentTok, { x: 0.15, y: 0.12 });
    expect(first.body).toMatchObject({ hit: true, region: { edit: "Point light removed" } });
    expect(first.body.puzzle.found).toHaveLength(1);
    await new Promise((r) => setTimeout(r, 300));
    await call("POST", `/minigames/spot/${puzzleId}/click`, studentTok, { x: 0.95, y: 0.05 }); // miss
    await new Promise((r) => setTimeout(r, 300));
    const last = await call("POST", `/minigames/spot/${puzzleId}/click`, studentTok, { x: 0.7, y: 0.6 });
    expect(last.body.puzzle).toMatchObject({ finished: true, quality: qualityOf(2, 2, 1) });
    const ratings = await call("GET", `/ratings/${courseId}/me`, studentTok);
    expect(ratings.body.missions.missionsCounted).toBe(1);
  });

  it("a new original screenshot clears the old changed picture and answers", async () => {
    const d = (await call("POST", "/minigames/spot", teacherTok, { courseId, title: "Replace" })).body.puzzle;
    await call("POST", `/minigames/spot/${d.id}/image`, teacherTok, { which: "original", dataUrl: png(5), width: 640, height: 360 });
    await call("POST", `/minigames/spot/${d.id}/image`, teacherTok, { which: "modified", dataUrl: png(6), width: 640, height: 360 });
    await call("POST", `/minigames/spot/${d.id}/regions`, teacherTok, { regions });
    const r = await call("POST", `/minigames/spot/${d.id}/image`, teacherTok, { which: "original", dataUrl: png(7), width: 640, height: 360 });
    expect(r.body.puzzle).toMatchObject({ modified: null, regions: [] });
    expect((await call("POST", `/minigames/spot/${d.id}/publish`, teacherTok, {})).body.error).toBe("IMAGES_REQUIRED");
  });

  it("a published puzzle is read-only", async () => {
    expect((await call("POST", `/minigames/spot/${puzzleId}/regions`, teacherTok, { regions })).status).toBe(409);
  });
});
