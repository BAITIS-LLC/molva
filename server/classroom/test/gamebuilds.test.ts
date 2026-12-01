import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import zlib from "node:zlib";
import { describe, expect, it } from "vitest";
import { buildView, checkGameBuild, checkPlay, gameFile, GAME_HEADERS, playPath } from "../src/gamebuilds";
import { fileSource, readZipEntries, writeZip } from "../src/zipfile";

const z = (files: Record<string, string | Buffer>) => writeZip(Object.entries(files).map(([name, s]) => ({ name, data: Buffer.isBuffer(s) ? s : Buffer.from(s) })));
const page = (body: string) => `<!doctype html><html><head><title>t</title></head><body>${body}</body></html>`;

describe("game build check", () => {
  it("accepts a plain HTML5 game and a Unity WebGL export with compressed files", () => {
    expect(checkGameBuild("game.html", Buffer.from(page("<canvas></canvas>")))).toMatchObject({ ok: true, kind: "html", engine: "html5" });
    const unity = checkGameBuild("u.zip", z({
      "MyGame/index.html": page('<script src="Build/g.loader.js"></script>'), "MyGame/Build/g.loader.js": "createUnityInstance()",
      "MyGame/Build/g.wasm.br": "x", "MyGame/Build/g.data.br": "x", "MyGame/TemplateData/style.css": "",
    }));
    expect(unity).toMatchObject({ ok: true, engine: "unity", root: "MyGame/", entry: "MyGame/index.html", files: 5 });
  });
  it("names the engine; refuses native builds, no index and threaded Godot", () => {
    const godot = checkGameBuild("g.zip", z({ "index.html": page("<script>const GODOT_THREADS_ENABLED = true;</script>"), "index.pck": "x", "index.wasm": "x" }));
    expect(godot).toMatchObject({ ok: false, engine: "godot" });
    expect(godot.errors.map((e) => e.code)).toEqual(["THREADS"]);
    expect(checkGameBuild("g.zip", z({ "index.html": page("<script>const GODOT_THREADS_ENABLED = false;</script>"), "index.pck": "x" })).ok).toBe(true);
    const win = checkGameBuild("w.zip", z({ "Game.exe": "MZ", "UnityPlayer.dll": "x", "Game_Data/x": "x" }));
    expect(win.errors.map((e) => e.code)).toEqual(expect.arrayContaining(["NATIVE", "NO_INDEX"]));
    expect(checkGameBuild("x.rar", Buffer.from("x")).errors[0]!.code).toBe("TYPE");
    expect(checkGameBuild("../a.zip", z({ "index.html": "x", "../up.js": "x" })).errors.map((e) => e.code)).toContain("BAD_PATH");
  });
  it("warns about what the frame closes: network, other sites, storage, workers", () => {
    const r = checkGameBuild("n.zip", z({ "index.html": page('<script src="https://cdn.example.org/lib.js"></script>'), "a.js": "new WebSocket('wss://x'); localStorage.x = 1; new Worker('w.js');" }));
    expect(r.ok).toBe(true);
    expect(r.warnings.map((w) => w.code).sort()).toEqual(["EXTERNAL", "NETWORK", "STORAGE", "WORKER"]);
  });
  it("reads an archive from disk piece by piece, as the server does", () => {
    const fp = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "gb-")), "b.zip");
    fs.writeFileSync(fp, z({ "index.html": page("hi"), "a.js": "1" }));
    const fd = fs.openSync(fp, "r");
    try { expect(checkGameBuild("b.zip", fileSource(fd))).toMatchObject({ ok: true, files: 2 }); } finally { fs.closeSync(fd); }
  });
});

describe("playing a build", () => {
  it("signed paths expire and are bound to the build", () => {
    const sha = "a".repeat(64), p = playPath("p1", sha, 1000);
    const [, , id, s16, exp, sig] = p.split("/");
    expect([id, s16]).toEqual(["p1", "a".repeat(16)]);
    expect(checkPlay("p1", s16!, Number(exp), sig!, 1000)).toBe(true);
    expect(checkPlay("p1", "b".repeat(16), Number(exp), sig!, 1000)).toBe(false);
    expect(checkPlay("p2", s16!, Number(exp), sig!, 1000)).toBe(false);
    expect(checkPlay("p1", s16!, Number(exp), sig!, Number(exp) + 1)).toBe(false);
  });
  it("serves files under the build root; compressed Unity files go with their encoding", () => {
    const wasm = zlib.brotliCompressSync(Buffer.from("wasm"));
    const buf = z({ "G/index.html": page("hi"), "G/Build/g.wasm.br": wasm, "G/Build/g.data.gz": "x", "G/a.js": "1" });
    const check = checkGameBuild("g.zip", buf), entries = readZipEntries(buf) as never;
    expect(gameFile(check, buf, entries, "")!.data.toString()).toContain("hi");
    expect(gameFile(check, buf, entries, "Build/g.wasm.br")).toMatchObject({ type: "application/wasm", encoding: "br" });
    expect(gameFile(check, buf, entries, "Build/g.data.gz")).toMatchObject({ type: "application/octet-stream", encoding: "gzip" });
    expect(gameFile(check, buf, entries, "a.js")!.type).toContain("javascript");
    expect(gameFile(check, buf, entries, "../G/a.js")).toBeNull();
    expect(gameFile(check, buf, entries, "missing.js")).toBeNull();
  });
  it("runs sandboxed without same-origin rights", () => {
    expect(GAME_HEADERS["content-security-policy"]).toMatch(/^sandbox allow-scripts allow-pointer-lock;/);
    expect(GAME_HEADERS["content-security-policy"]).not.toContain("allow-same-origin");
  });
  it("viewers learn only the engine; the author sees the details", () => {
    const b = { name: "g.zip", bytes: 10, sha256: "a".repeat(64), file: "game-x.zip", check: checkGameBuild("g.html", Buffer.from(page("x"))), at: 1 };
    expect(buildView(b, false)).toEqual({ engine: "html5" });
    expect(buildView(b, true)).toMatchObject({ name: "g.zip", bytes: 10, warnings: [] });
    expect(buildView(null, true)).toBeNull();
  });
});
