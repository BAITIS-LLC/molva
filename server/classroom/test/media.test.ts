import { afterAll, beforeAll, describe, expect, it } from "vitest";
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { makeApi } from "../src/api";
import { memStore } from "../src/store";
import { createCourse, enroll, memCourseStore, publishCourse } from "../src/courses";
import { memProgressStore } from "../src/progress";
import { memPackageStore } from "../src/teacher";
import { awsSigV4Headers, checkMediaSig, mediaObjectStorage, signedMediaPath, sniffVideo } from "../src/media";

// V-9d «Видео урока»: owner-only upload, magic-byte check, signed URLs, Range.
const dir = fs.mkdtempSync(path.join(os.tmpdir(), "media-test-"));
process.env.MEDIA_DIR = dir;
const WEBM = Buffer.concat([Buffer.from([0x1a, 0x45, 0xdf, 0xa3]), Buffer.alloc(4096, 7)]); // synthetic EBML header + filler
const MP4 = Buffer.concat([Buffer.from("\0\0\0\x18ftypisom", "latin1"), Buffer.alloc(4096, 9)]); // synthetic mp4 ftyp header + filler

describe("media helpers", () => {
  it("sniffs webm/mp4 by magic bytes, nothing else", () => {
    expect(sniffVideo(WEBM)).toBe("video/webm");
    expect(sniffVideo(Buffer.from("\0\0\0\x18ftypisom", "latin1"))).toBe("video/mp4");
    expect(sniffVideo(Buffer.from("<html>hello</html>"))).toBeNull();
  });
  it("signed path verifies; tampered / expired does not", () => {
    const p = new URL("http://x" + signedMediaPath("L1", "U1", 1000));
    expect(checkMediaSig("L1", p.searchParams, 1000)).toBe(true);
    expect(checkMediaSig("L2", p.searchParams, 1000)).toBe(false);
    const q = new URLSearchParams(p.searchParams); q.set("u", "U2");
    expect(checkMediaSig("L1", q, 1000)).toBe(false);
    expect(checkMediaSig("L1", p.searchParams, 1000 + 3 * 3600_000)).toBe(false);
  });
});

describe("lesson video API", () => {
  const store = memStore(), cs = memCourseStore(), ps = memProgressStore(), pk = memPackageStore();
  let srv: ReturnType<ReturnType<typeof makeApi>["listen"]>, base = "", tTok = "", sTok = "", oTok = "", cid = "", lid = "";
  const call = async (m: string, p: string, body?: BodyInit | null, t?: string, h: Record<string, string> = {}) =>
    fetch(base + p, { method: m, headers: { ...(t ? { authorization: `Bearer ${t}` } : {}), ...h }, body: body ?? null });
  const login = async (email: string) => {
    await call("POST", "/auth/register", JSON.stringify({ region: "in", email, displayName: email, password: "secret-pw1", birthYear: 1990 }), undefined, { "content-type": "application/json" });
    return ((await (await call("POST", "/auth/login", JSON.stringify({ region: "in", email, password: "secret-pw1" }), undefined, { "content-type": "application/json" })).json()) as any).token as string;
  };
  beforeAll(async () => {
    process.env.RATE_LIMIT_PER_MIN = "5000";
    srv = makeApi(store, cs, ps, pk).listen(0);
    await new Promise((r) => setTimeout(r, 50));
    base = `http://127.0.0.1:${(srv.address() as { port: number }).port}`;
    tTok = await login("owner@x.io"); sTok = await login("kid@x.io"); oTok = await login("other@x.io");
    const c = createCourse(cs, store.userByEmail("in", "owner@x.io")!.id, { title: "Orbits", region: "in" });
    publishCourse(cs, c, [{ title: "L1", durationSec: 60, packageUri: "pkg://1" }]);
    cid = c.id; lid = c.lessons[0]!.id;
    enroll(cs, store.userByEmail("in", "kid@x.io")!.id, c.id, "in");
  });
  afterAll(() => srv?.close());

  it("🔴 only the course owner uploads; non-video and empty bodies rejected", async () => {
    expect((await call("POST", `/courses/${cid}/lessons/${lid}/video`, WEBM, oTok)).status).toBe(403);
    expect((await call("POST", `/courses/${cid}/lessons/${lid}/video`, WEBM, sTok)).status).toBe(403);
    expect((await call("POST", `/courses/${cid}/lessons/${lid}/video`, Buffer.from("<script>x</script>"), tTok)).status).toBe(400);
    expect((await call("POST", `/courses/${cid}/lessons/nope/video`, WEBM, tTok)).status).toBe(404);
    const ok = await call("POST", `/courses/${cid}/lessons/${lid}/video`, WEBM, tTok);
    expect(ok.status).toBe(201);
    expect(((await ok.json()) as any).video).toMatchObject({ bytes: WEBM.length, mime: "video/webm" });
    expect(fs.readdirSync(dir).filter((f) => f.endsWith(".webm"))).toHaveLength(1); // content-addressed, no temp leftovers
    expect(fs.readdirSync(dir).filter((f) => f.startsWith(".up-"))).toHaveLength(0);
  });

  it("enrolled student gets a signed URL in /play; it streams with Range; no sig → 403", async () => {
    const play = (await (await call("GET", `/courses/${cid}/lessons/${lid}/play`, null, sTok)).json()) as any;
    const url = play.manifest.videoUrl as string;
    expect(url).toMatch(/^\/media\/.+sig=/);
    const full = await call("GET", url);
    expect(full.status).toBe(200);
    expect(full.headers.get("content-type")).toBe("video/webm");
    expect(Buffer.from(await full.arrayBuffer()).equals(WEBM)).toBe(true);
    const part = await call("GET", url, null, undefined, { range: "bytes=0-3" });
    expect(part.status).toBe(206);
    expect(part.headers.get("content-range")).toBe(`bytes 0-3/${WEBM.length}`);
    expect([...Buffer.from(await part.arrayBuffer())]).toEqual([0x1a, 0x45, 0xdf, 0xa3]);
    expect((await call("GET", `/media/${lid}`)).status).toBe(403);
    expect((await call("GET", url.replace(/sig=[^&]+/, "sig=AAAA"))).status).toBe(403);
  });

  it("owner lists and deletes; after delete /play has no video", async () => {
    const v = (await (await call("GET", `/courses/${cid}/videos`, null, tTok)).json()) as any;
    expect(v.videos).toHaveLength(1);
    expect((await call("GET", `/courses/${cid}/videos`, null, sTok)).status).toBe(403);
    expect((await call("DELETE", `/courses/${cid}/lessons/${lid}/video`, null, tTok)).status).toBe(200);
    const play = (await (await call("GET", `/courses/${cid}/lessons/${lid}/play`, null, sTok)).json()) as any;
    expect(play.manifest.videoUrl).toBeUndefined();
    expect(fs.readdirSync(dir).filter((f) => f.endsWith(".webm"))).toHaveLength(0);
  });

  it("forLesson returns the LATEST package (re-upload replaces)", () => {
    pk.put({ id: "a", courseId: cid, lessonId: lid, uploadedBy: "x", uploadedAt: 1, packageUri: "p", manifest: {}, keyId: "", signature: "" });
    pk.put({ id: "b", courseId: cid, lessonId: lid, uploadedBy: "x", uploadedAt: 2, packageUri: "p", manifest: {}, keyId: "", signature: "" });
    expect(pk.forLesson(lid)!.id).toBe("b");
  });
});

describe("cloud object storage (S3 SigV4 & Replit sidecar) + local read-through cache", () => {
  it("computes deterministic AWS Signature V4 headers", () => {
    const h = awsSigV4Headers({
      method: "PUT",
      url: new URL("https://s3.us-east-1.amazonaws.com/saitory-media/abc123.webm"),
      region: "us-east-1",
      accessKeyId: "AKIAIOSFODNN7EXAMPLE",
      secretAccessKey: "wJalrXUtnFEMI/K7MDENG/bPxRfiCYEXAMPLEKEY",
      payloadHash: "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef",
      now: new Date("2026-05-01T12:34:56.000Z"),
    });
    expect(h["x-amz-date"]).toBe("20260501T123456Z");
    expect(h["x-amz-content-sha256"]).toBe("0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef");
    expect(h.authorization).toMatch(
      /^AWS4-HMAC-SHA256 Credential=AKIAIOSFODNN7EXAMPLE\/20260501\/us-east-1\/s3\/aws4_request, SignedHeaders=host;x-amz-content-sha256;x-amz-date, Signature=[0-9a-f]{64}$/,
    );
  });

  it("uploads to S3-compatible storage, restores on local cache miss after container wipe, serves 206 Range, and deletes", async () => {
    const s3Objects = new Map<string, { body: Buffer; auth: string; sha256: string; mime: string }>();
    let getHits = 0;
    const s3Mock = http.createServer(async (req, res) => {
      const u = new URL(req.url ?? "/", `http://${req.headers.host}`);
      const auth = String(req.headers.authorization ?? "");
      if (!auth.startsWith("AWS4-HMAC-SHA256 Credential=test-ak/")) {
        res.writeHead(403).end("bad sigv4");
        return;
      }
      if (req.method === "PUT") {
        const chunks: Buffer[] = [];
        for await (const c of req) chunks.push(c as Buffer);
        const body = Buffer.concat(chunks);
        s3Objects.set(u.pathname, {
          body,
          auth,
          sha256: String(req.headers["x-amz-content-sha256"] ?? ""),
          mime: String(req.headers["content-type"] ?? ""),
        });
        res.writeHead(200).end();
        return;
      }
      if (req.method === "GET") {
        getHits++;
        const obj = s3Objects.get(u.pathname);
        if (!obj) { res.writeHead(404).end(); return; }
        res.writeHead(200, { "content-type": obj.mime, "content-length": obj.body.length });
        res.end(obj.body);
        return;
      }
      if (req.method === "DELETE") {
        s3Objects.delete(u.pathname);
        res.writeHead(204).end();
        return;
      }
      res.writeHead(405).end();
    });
    await new Promise<void>((r) => s3Mock.listen(0, "127.0.0.1", () => r()));
    const s3Port = (s3Mock.address() as { port: number }).port;

    const s3CacheDir = fs.mkdtempSync(path.join(os.tmpdir(), "media-s3-cache-"));
    process.env.MEDIA_DIR = s3CacheDir;
    process.env.MEDIA_S3_BUCKET = "lessons-media";
    process.env.MEDIA_S3_ENDPOINT = `http://127.0.0.1:${s3Port}`;
    process.env.MEDIA_S3_REGION = "auto";
    process.env.MEDIA_S3_ACCESS_KEY_ID = "test-ak";
    process.env.MEDIA_S3_SECRET_ACCESS_KEY = "test-sk";

    const store = memStore(), cs = memCourseStore(), ps = memProgressStore(), pk = memPackageStore();
    const srv = makeApi(store, cs, ps, pk).listen(0);
    await new Promise((r) => setTimeout(r, 30));
    const base = `http://127.0.0.1:${(srv.address() as { port: number }).port}`;
    const call = (m: string, p: string, body?: BodyInit | null, t?: string, h: Record<string, string> = {}) =>
      fetch(base + p, { method: m, headers: { ...(t ? { authorization: `Bearer ${t}` } : {}), ...h }, body: body ?? null });
    const login = async (email: string) => {
      await call("POST", "/auth/register", JSON.stringify({ region: "in", email, displayName: email, password: "secret-pw1", birthYear: 1990 }), undefined, { "content-type": "application/json" });
      return ((await (await call("POST", "/auth/login", JSON.stringify({ region: "in", email, password: "secret-pw1" }), undefined, { "content-type": "application/json" })).json()) as any).token as string;
    };

    try {
      expect(mediaObjectStorage()?.kind).toBe("s3");
      const tTok = await login("s3-owner@x.io");
      const sTok = await login("s3-kid@x.io");
      const c = createCourse(cs, store.userByEmail("in", "s3-owner@x.io")!.id, { title: "S3 Course", region: "in" });
      publishCourse(cs, c, [{ title: "L1", durationSec: 60, packageUri: "pkg://1" }]);
      const cid = c.id, lid = c.lessons[0]!.id;
      enroll(cs, store.userByEmail("in", "s3-kid@x.io")!.id, cid, "in");

      const up = await call("POST", `/courses/${cid}/lessons/${lid}/video`, new Uint8Array(WEBM), tTok);
      expect(up.status).toBe(201);
      expect(s3Objects.size).toBe(1);
      const [s3Key, stored] = [...s3Objects.entries()][0]!;
      expect(s3Key).toMatch(/^\/lessons-media\/[0-9a-f]{64}\.webm$/);
      expect(stored.body.equals(WEBM)).toBe(true);
      expect(stored.mime).toBe("video/webm");

      // Local cache hit: serves 206 without calling S3 GET
      const play = (await (await call("GET", `/courses/${cid}/lessons/${lid}/play`, null, sTok)).json()) as any;
      const videoUrl = play.manifest.videoUrl as string;
      const hit = await call("GET", videoUrl, null, undefined, { range: "bytes=0-3" });
      expect(hit.status).toBe(206);
      expect(getHits).toBe(0);

      // Simulate container redeploy wiping local MEDIA_DIR
      for (const f of fs.readdirSync(s3CacheDir)) fs.rmSync(path.join(s3CacheDir, f), { force: true });
      expect(fs.readdirSync(s3CacheDir)).toHaveLength(0);

      // Cache miss: restores from S3 on demand and serves 206 Partial Content
      const missRange = await call("GET", videoUrl, null, undefined, { range: "bytes=0-7" });
      expect(missRange.status).toBe(206);
      expect(missRange.headers.get("content-range")).toBe(`bytes 0-7/${WEBM.length}`);
      expect(Buffer.from(await missRange.arrayBuffer()).equals(WEBM.subarray(0, 8))).toBe(true);
      expect(getHits).toBe(1);
      expect(fs.readdirSync(s3CacheDir).filter((f) => f.endsWith(".webm"))).toHaveLength(1);

      // Subsequent Range request uses restored local file without another S3 GET
      const cachedAgain = await call("GET", videoUrl, null, undefined, { range: "bytes=8-15" });
      expect(cachedAgain.status).toBe(206);
      expect(getHits).toBe(1);

      // Delete removes from both local cache and S3 bucket
      const del = await call("DELETE", `/courses/${cid}/lessons/${lid}/video`, null, tTok);
      expect(del.status).toBe(200);
      expect(s3Objects.size).toBe(0);
      expect(fs.readdirSync(s3CacheDir).filter((f) => f.endsWith(".webm"))).toHaveLength(0);
    } finally {
      delete process.env.MEDIA_S3_BUCKET;
      delete process.env.MEDIA_S3_ENDPOINT;
      delete process.env.MEDIA_S3_REGION;
      delete process.env.MEDIA_S3_ACCESS_KEY_ID;
      delete process.env.MEDIA_S3_SECRET_ACCESS_KEY;
      process.env.MEDIA_DIR = dir;
      srv.close();
      s3Mock.close();
      fs.rmSync(s3CacheDir, { recursive: true, force: true });
    }
  });

  it("uploads to Replit Object Storage sidecar, restores on local cache miss after redeploy, serves 206 Range, and deletes", async () => {
    const gcsObjects = new Map<string, { body: Buffer; mime: string }>();
    let credentialCalls = 0;
    let gcsGetCalls = 0;
    const replitMock = http.createServer(async (req, res) => {
      const u = new URL(req.url ?? "/", `http://${req.headers.host}`);
      if (req.method === "GET" && u.pathname === "/credential") {
        credentialCalls++;
        res.writeHead(200, { "content-type": "application/json" });
        res.end(JSON.stringify({ access_token: "replit-sidecar-token", expires_in: 3600, token_type: "Bearer" }));
        return;
      }
      if (req.method === "GET" && u.pathname === "/object-storage/default-bucket") {
        res.writeHead(200, { "content-type": "application/json" });
        res.end(JSON.stringify({ bucketId: "replit-default-bucket" }));
        return;
      }
      if (req.headers.authorization !== "Bearer replit-sidecar-token") {
        res.writeHead(401).end("unauthorized");
        return;
      }
      const upMatch = /^\/upload\/storage\/v1\/b\/([^/]+)\/o$/.exec(u.pathname);
      if (req.method === "POST" && upMatch && u.searchParams.get("uploadType") === "media") {
        const key = `${upMatch[1]}/${u.searchParams.get("name")}`;
        const chunks: Buffer[] = [];
        for await (const c of req) chunks.push(c as Buffer);
        gcsObjects.set(key, { body: Buffer.concat(chunks), mime: String(req.headers["content-type"] ?? "") });
        res.writeHead(200, { "content-type": "application/json" }).end("{}");
        return;
      }
      const objMatch = /^\/storage\/v1\/b\/([^/]+)\/o\/(.+)$/.exec(u.pathname);
      if (objMatch) {
        const key = `${decodeURIComponent(objMatch[1]!)}/${decodeURIComponent(objMatch[2]!)}`;
        if (req.method === "GET" && u.searchParams.get("alt") === "media") {
          gcsGetCalls++;
          const obj = gcsObjects.get(key);
          if (!obj) { res.writeHead(404).end(); return; }
          res.writeHead(200, { "content-type": obj.mime, "content-length": obj.body.length });
          res.end(obj.body);
          return;
        }
        if (req.method === "DELETE") {
          gcsObjects.delete(key);
          res.writeHead(204).end();
          return;
        }
      }
      res.writeHead(404).end();
    });
    await new Promise<void>((r) => replitMock.listen(0, "127.0.0.1", () => r()));
    const replitPort = (replitMock.address() as { port: number }).port;

    const replitCacheDir = fs.mkdtempSync(path.join(os.tmpdir(), "media-replit-cache-"));
    process.env.MEDIA_DIR = replitCacheDir;
    process.env.MEDIA_STORAGE_BACKEND = "replit";
    process.env.REPLIT_SIDECAR_ENDPOINT = `http://127.0.0.1:${replitPort}`;

    const store = memStore(), cs = memCourseStore(), ps = memProgressStore(), pk = memPackageStore();
    const srv = makeApi(store, cs, ps, pk).listen(0);
    await new Promise((r) => setTimeout(r, 30));
    const base = `http://127.0.0.1:${(srv.address() as { port: number }).port}`;
    const call = (m: string, p: string, body?: BodyInit | null, t?: string, h: Record<string, string> = {}) =>
      fetch(base + p, { method: m, headers: { ...(t ? { authorization: `Bearer ${t}` } : {}), ...h }, body: body ?? null });
    const login = async (email: string) => {
      await call("POST", "/auth/register", JSON.stringify({ region: "in", email, displayName: email, password: "secret-pw1", birthYear: 1990 }), undefined, { "content-type": "application/json" });
      return ((await (await call("POST", "/auth/login", JSON.stringify({ region: "in", email, password: "secret-pw1" }), undefined, { "content-type": "application/json" })).json()) as any).token as string;
    };

    try {
      expect(mediaObjectStorage()?.kind).toBe("replit");
      const tTok = await login("replit-owner@x.io");
      const sTok = await login("replit-kid@x.io");
      const c = createCourse(cs, store.userByEmail("in", "replit-owner@x.io")!.id, { title: "Replit Course", region: "in" });
      publishCourse(cs, c, [{ title: "L1", durationSec: 60, packageUri: "pkg://1" }]);
      const cid = c.id, lid = c.lessons[0]!.id;
      enroll(cs, store.userByEmail("in", "replit-kid@x.io")!.id, cid, "in");

      const up = await call("POST", `/courses/${cid}/lessons/${lid}/video`, new Uint8Array(MP4), tTok);
      expect(up.status).toBe(201);
      expect(credentialCalls).toBe(1);
      expect(gcsObjects.size).toBe(1);
      const [gcsKey, stored] = [...gcsObjects.entries()][0]!;
      expect(gcsKey).toMatch(/^replit-default-bucket\/[0-9a-f]{64}\.mp4$/);
      expect(stored.body.equals(MP4)).toBe(true);
      expect(stored.mime).toBe("video/mp4");

      // Simulate Replit container redeploy wiping local MEDIA_DIR
      for (const f of fs.readdirSync(replitCacheDir)) fs.rmSync(path.join(replitCacheDir, f), { force: true });
      expect(fs.readdirSync(replitCacheDir)).toHaveLength(0);

      // Student requests Range bytes=4-7 ("ftyp") after container redeploy
      const play = (await (await call("GET", `/courses/${cid}/lessons/${lid}/play`, null, sTok)).json()) as any;
      const videoUrl = play.manifest.videoUrl as string;
      const part = await call("GET", videoUrl, null, undefined, { range: "bytes=4-7" });
      expect(part.status).toBe(206);
      expect(part.headers.get("content-type")).toBe("video/mp4");
      expect(part.headers.get("content-range")).toBe(`bytes 4-7/${MP4.length}`);
      expect(Buffer.from(await part.arrayBuffer()).toString("latin1")).toBe("ftyp");
      expect(gcsGetCalls).toBe(1);
      expect(credentialCalls).toBe(1); // sidecar token stayed cached!
      expect(fs.readdirSync(replitCacheDir).filter((f) => f.endsWith(".mp4"))).toHaveLength(1);

      // Delete removes from both local cache and Replit Object Storage
      const del = await call("DELETE", `/courses/${cid}/lessons/${lid}/video`, null, tTok);
      expect(del.status).toBe(200);
      expect(gcsObjects.size).toBe(0);
      expect(fs.readdirSync(replitCacheDir).filter((f) => f.endsWith(".mp4"))).toHaveLength(0);
    } finally {
      delete process.env.MEDIA_STORAGE_BACKEND;
      delete process.env.REPLIT_SIDECAR_ENDPOINT;
      delete process.env.REPLIT_OBJECT_STORAGE_BUCKET;
      process.env.MEDIA_DIR = dir;
      srv.close();
      replitMock.close();
      fs.rmSync(replitCacheDir, { recursive: true, force: true });
    }
  });
});
