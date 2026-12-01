import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createHash, generateKeyPairSync } from "node:crypto";
import { mkdtempSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { Server } from "node:http";
import { apiFor, makeStores } from "../src/boot";
import { issueSession, register } from "../src/auth";
import { serverIdentity } from "../src/classerver";
import { signPackage } from "../src/teacher";
import { ASSET_IMAGE_MAX_BYTES, checkAssetSig, isAssetId, signedAssetPath, sniffAsset } from "../src/lesson-assets";
import { hydrateLessonAssets, PgWriter, wireLessonAssets, type Q } from "../src/pg";
import { memAssetStore } from "../src/lesson-assets";

const PNG = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.from("a tiny picture of a lamp")]);
const JPG = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.from("jfif bytes for the test")]);
const WEBM = Buffer.concat([Buffer.from([0x1a, 0x45, 0xdf, 0xa3]), Buffer.from("matroska clip bytes for the test")]);
const sha = (b: Buffer) => createHash("sha256").update(b).digest("hex");

describe("what counts as a picture or a clip", () => {
  it("is decided by the bytes, not by the name", () => {
    expect(sniffAsset(PNG)).toBe("image/png");
    expect(sniffAsset(JPG)).toBe("image/jpeg");
    expect(sniffAsset(Buffer.from("RIFF\0\0\0\0WEBPVP8 "))).toBe("image/webp");
    expect(sniffAsset(Buffer.from("GIF89a..........."))).toBe("image/gif");
    expect(sniffAsset(WEBM)).toBe("video/webm");
    expect(sniffAsset(Buffer.concat([Buffer.from([0, 0, 0, 24]), Buffer.from("ftypisom....")]))).toBe("video/mp4");
    // no SVG (it can carry script), no HTML, no QuickTime, no executables
    expect(sniffAsset(Buffer.from('<svg xmlns="http://www.w3.org/2000/svg">'))).toBeNull();
    expect(sniffAsset(Buffer.from("<!doctype html><script>"))).toBeNull();
    expect(sniffAsset(Buffer.concat([Buffer.from([0, 0, 0, 20]), Buffer.from("ftypqt  ....")]))).toBeNull();
    expect(sniffAsset(Buffer.from("MZ\x90\0\x03\0\0\0\x04\0\0\0\xff\xff\0\0", "latin1"))).toBeNull();
    expect(isAssetId(sha(PNG))).toBe(true);
    expect(isAssetId("../../etc/passwd")).toBe(false);
  });

  it("a signed address is for one file of one lesson, and expires", () => {
    const url = signedAssetPath("l1", sha(PNG), "u1", 1_000_000);
    const q = new URLSearchParams(url.split("?")[1]);
    expect(url.startsWith(`/lesson-asset/l1/${sha(PNG)}?`)).toBe(true);
    expect(checkAssetSig("l1", sha(PNG), q, 1_000_001)).toBe(true);
    expect(checkAssetSig("l2", sha(PNG), q, 1_000_001)).toBe(false);
    expect(checkAssetSig("l1", sha(JPG), q, 1_000_001)).toBe(false);
    expect(checkAssetSig("l1", sha(PNG), q, 1_000_000 + 3 * 3600_000)).toBe(false);
  });
});

describe("lesson pictures and clips (HTTP)", () => {
  let srv: Server, baseUrl = "", courseId = "", lessonId = "";
  const dir = mkdtempSync(join(tmpdir(), "lesson-assets-"));
  const stores = makeStores();
  const tok: Record<string, string> = {};
  const keys = generateKeyPairSync("ed25519");
  const pem = keys.publicKey.export({ type: "spki", format: "pem" }).toString();
  const priv = keys.privateKey.export({ type: "pkcs8", format: "pem" }).toString();
  const call = async (who: string, method: string, path: string, body?: unknown) => {
    const r = await fetch(`${baseUrl}${path}`, { method, headers: { "content-type": "application/json", authorization: `Bearer ${tok[who]}` }, ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
    return { status: r.status, body: (await r.json()) as any };
  };
  const upload = async (who: string, bytes: Buffer, name = "lamp.png", lesson = lessonId) => {
    const r = await fetch(`${baseUrl}/courses/${courseId}/lessons/${lesson}/assets`, { method: "POST", headers: { authorization: `Bearer ${tok[who]}`, "content-type": "application/octet-stream", "x-asset-name": encodeURIComponent(name) }, body: new Uint8Array(bytes) });
    return { status: r.status, body: (await r.json()) as any };
  };

  beforeAll(async () => {
    process.env.MEDIA_DIR = dir;
    for (const name of ["teacher", "other", "learner"]) {
      const u = register(stores.store, { region: "in", email: `${name}@example.com`, displayName: name, password: "pw-123456", birthYear: 1990 });
      tok[name] = issueSession(stores.store, u, "in", stores.schools).token;
      if (name !== "learner") stores.store.putRole({ userId: u.id, kind: "teacher", scope: {} });
    }
    const api = apiFor(stores, {}, serverIdentity());
    srv = await new Promise<Server>((resolve) => { const s = api.listen(0, "127.0.0.1", () => resolve(s)); });
    const addr = srv.address();
    baseUrl = `http://127.0.0.1:${typeof addr === "object" && addr ? addr.port : 0}`;
    courseId = (await call("teacher", "POST", "/courses", { title: "3D props" })).body.course.id;
    lessonId = (await call("teacher", "POST", `/courses/${courseId}/lessons`, { title: "A street lamp", durationSec: 400, packageUri: "pkg://studio/lamp" })).body.lesson.id;
    await call("learner", "POST", `/courses/${courseId}/enroll`, {});
  });
  afterAll(async () => { await new Promise<void>((resolve) => srv.close(() => resolve())); rmSync(dir, { recursive: true, force: true }); delete process.env.MEDIA_DIR; });

  it("the owner uploads a picture; it is stored once under its hash", async () => {
    const up = await upload("teacher", PNG, "уличный фонарь.png");
    expect(up.status).toBe(201);
    expect(up.body.asset).toEqual({ id: sha(PNG), mime: "image/png", bytes: PNG.length, name: "уличный фонарь.png" });
    // the same bytes again: the same asset, no second copy
    const again = await upload("teacher", PNG, "renamed.png");
    expect(again.status).toBe(200);
    expect(again.body.asset.id).toBe(sha(PNG));
    expect(stores.lessonAssets.ofLesson(lessonId)).toHaveLength(1);
    expect(readdirSync(dir).filter((f) => f.startsWith("asset-"))).toEqual([`asset-${sha(PNG)}.png`]);
    expect((await upload("teacher", WEBM, "turntable.webm")).body.asset.mime).toBe("video/webm");
  });

  it("refuses what is not a picture or a clip, what is too large, and anyone but the owner", async () => {
    expect((await upload("teacher", Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>'), "x.png")).body.error).toBe("NOT_AN_IMAGE_OR_CLIP");
    expect((await upload("teacher", Buffer.from("just some text, long enough to sniff"), "x.png")).body.error).toBe("NOT_AN_IMAGE_OR_CLIP");
    expect((await upload("teacher", Buffer.alloc(0))).body.error).toBe("NOT_AN_IMAGE_OR_CLIP");
    const big = Buffer.concat([PNG, Buffer.alloc(ASSET_IMAGE_MAX_BYTES)]);
    expect((await upload("teacher", big)).status).toBe(413);
    expect((await upload("other", JPG)).status).toBe(403);
    expect((await upload("learner", JPG)).status).toBe(403);
    expect((await upload("teacher", JPG, "x.jpg", "no-such-lesson")).status).toBe(404);
    // nothing of the refused uploads is left on disk
    expect(readdirSync(dir).filter((f) => f.startsWith(".up-"))).toEqual([]);
    expect(stores.lessonAssets.ofLesson(lessonId)).toHaveLength(2);
  });

  it("the player gets a signed address for a slide's picture; a missing file leaves a text slide", async () => {
    await call("teacher", "POST", "/me/signing-keys", { publicKey: pem });
    const pkg = { packageUri: "pkg://studio/lamp", manifest: { title: "A street lamp", screens: [
      { atSec: 0, kind: "image", text: "The finished lamp", asset: sha(PNG) },
      { atSec: 8, kind: "demo", text: "", asset: sha(WEBM) },
      { atSec: 16, kind: "image", text: "A reference that was never uploaded", asset: sha(JPG) },
      { atSec: 24, kind: "text", text: "Recap", asset: "not-a-hash" },
      { atSec: 30, kind: "image", text: "" },
    ] } };
    expect((await call("teacher", "POST", `/courses/${courseId}/packages`, { lessonId, ...pkg, ...signPackage(pkg, priv, pem) })).status).toBe(201);
    const play = (await call("learner", "GET", `/courses/${courseId}/lessons/${lessonId}/play`)).body;
    expect(play.screens.map((s: any) => [s.atSec, s.kind, s.text, s.mime ?? null, !!s.url])).toEqual([
      [0, "image", "The finished lamp", "image/png", true],
      [8, "demo", "", "video/webm", true],
      [16, "image", "A reference that was never uploaded", null, false],
      [24, "text", "Recap", null, false],
    ]);
    expect(JSON.stringify(play.screens)).not.toContain(sha(PNG).slice(0, 12) + '"asset');

    const pic = await fetch(baseUrl + play.screens[0].url);
    expect(pic.status).toBe(200);
    expect(pic.headers.get("content-type")).toBe("image/png");
    expect(Buffer.from(await pic.arrayBuffer()).equals(PNG)).toBe(true);
    // a clip can be seeked
    const part = await fetch(baseUrl + play.screens[1].url, { headers: { range: "bytes=0-3" } });
    expect(part.status).toBe(206);
    expect(Buffer.from(await part.arrayBuffer()).equals(WEBM.subarray(0, 4))).toBe(true);
    // the address cannot be edited to reach another file, and works without a session only while signed
    expect((await fetch(baseUrl + play.screens[0].url.replace(sha(PNG), sha(WEBM)))).status).toBe(403);
    expect((await fetch(baseUrl + play.screens[0].url.replace(/sig=[^&]+/, "sig=AAAA"))).status).toBe(403);
    expect((await fetch(`${baseUrl}/lesson-asset/${lessonId}/${sha(PNG)}`)).status).toBe(403);
  });
});

describe("lesson assets survive a restart", () => {
  it("writes one row per lesson and file, and reads it back", async () => {
    const calls: { sql: string; params: unknown[] }[] = [];
    const rec = { id: sha(PNG), lessonId: "l", courseId: "c", file: `asset-${sha(PNG)}.png`, mime: "image/png" as const, bytes: 9, name: "a.png", uploadedBy: "u", uploadedAt: 1 };
    const q: Q = { async query(sql: string, params: unknown[] = []) { calls.push({ sql, params }); return { rows: sql.startsWith("select") ? [{ doc: JSON.stringify(rec) }] : [] }; } };
    const st = memAssetStore(), writer = new PgWriter(q);
    wireLessonAssets(writer, st);
    st.put(rec);
    await writer.drain();
    expect(calls[0]!.sql).toContain("insert into lesson_assets");
    expect(calls[0]!.params.slice(0, 2)).toEqual([`l|${sha(PNG)}`, "l"]);
    const st2 = memAssetStore();
    await hydrateLessonAssets(q, st2);
    expect(st2.get("l", sha(PNG))).toEqual(rec);
  });
});
