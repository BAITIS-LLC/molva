import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { makeJournal } from "../src/journal";
import { decideRollback, decideUpdate } from "../src/update";
import { classServerClient, type DeviceConfig } from "../src/client";
import { createHash, createPublicKey, generateKeyPairSync, sign, verify } from "node:crypto";

const b = (v: string, sig = true) => ({ id: "b", version: v, packageUri: "usb://x", manifest: { t: 1 }, keyId: "k", signature: sig ? "ok" : "bad" });
const okV = () => true;
const badV = () => false;
const byKey = (pair: { pub: string; priv: string }) => (pkg: { packageUri: string; manifest: Record<string, unknown> }, keyId: string, signature: string) =>
  verify(null, Buffer.from(JSON.stringify(pkg)), pair.pub, Buffer.from(signature, "hex"));

describe("S-3 PC app", () => {
  it("journal: append-only, union merge by id, pending flush", () => {
    const j = makeJournal();
    const e = { id: "e1", studentId: "u", courseId: "c", lessonId: "l", kind: "quiz_pass", at: 1 };
    expect(j.record(e)).toBe(true);
    expect(j.record(e)).toBe(false); // same id — not duplicated
    expect(j.size()).toBe(1);
    expect(j.pending().length).toBe(1);
    j.markSent(["e1"]);
    expect(j.pending().length).toBe(0);
  });
  it("updates: signed latest installs; unsigned/tampered rejected; rollback only to signed (negative: forged latest)", async () => {
    expect((await decideUpdate("v1", b("v2"), [], okV)).action).toBe("install");
    expect((await decideUpdate("v2", b("v2"), [], okV)).action).toBe("keep");
    expect((await decideUpdate("v1", b("v2"), [], badV)).action).toBe("reject"); // forged latest refused
    expect((await decideRollback(b("v1"), [b("v1")], okV)).action).toBe("rollback");
    expect((await decideRollback(b("v9"), [b("v1")], okV)).action).toBe("reject"); // unknown version
    expect((await decideRollback(b("v1"), [b("v1")], badV)).action).toBe("reject"); // unsigned rollback refused
  });
  it("server URL policy: only https off-loopback (negative: http://LAN refused); response sig must match pinned key", async () => {
    const { checkServerUrl } = await import("../src/client");
    expect(checkServerUrl("http://192.168.1.10:8780")).toBeNull(); // rogue/HTTP LAN refused
    expect(checkServerUrl("http://localhost:8780")).toBe("http://localhost:8780");
    expect(checkServerUrl("https://srv.school.in")).toBe("https://srv.school.in");
    expect(checkServerUrl("not a url")).toBeNull();
    // response signed by a DIFFERENT server key ⇒ BAD_SERVER_SIGNATURE
    const { generateKeyPairSync, sign } = await import("node:crypto");
    const srv = generateKeyPairSync("ed25519"), rogue = generateKeyPairSync("ed25519");
    const pubB64 = srv.publicKey.export({ type: "spki", format: "der" }).toString("base64");
    const fp = "fp1";
    const body = JSON.stringify({ ok: 1 });
    const { createHash } = await import("node:crypto");
    const hex = createHash("sha256").update(body).digest("hex");
    const verifyFn = (pk: string, s2: string, sig: string) =>
      verify(null, Buffer.from(s2), createPublicKey({ key: Buffer.from(pk, "base64"), format: "der", type: "spki" }), Buffer.from(sig, "hex"));
    // fake server signs method|path|nonce|fp|sha256(body) using the request nonce
    const fake = async (url: string, init?: { method?: string; headers?: Record<string, string>; body?: string }) => {
      const nonce = init?.headers?.["x-request-nonce"] ?? "";
      if (url.endsWith("/classserver/challenge")) {
        const cn = JSON.parse(init?.body ?? "{}").nonce as string;
        return { status: 200, headers: new Map(), json: async () => ({ fingerprint: fp, signature: sign(null, Buffer.from(`challenge|${cn}`), srv.privateKey).toString("hex") }) } as never;
      }
      const pth = new URL(url).pathname;
      const sig = sign(null, Buffer.from(`${init?.method}|${pth}|${nonce}|${fp}|${hex}`), srv.privateKey).toString("hex");
      return { status: 200, headers: new Map([["x-server-fingerprint", fp], ["x-server-signature", sig]]), json: async () => ({ ok: 1 }) } as never;
    };
    const { classServerClient } = await import("../src/client");
    const cfg2: DeviceConfig = { serverUrl: "https://s", deviceId: "d", token: "t", pubkeyFingerprint: "p", serverFingerprint: fp, serverPubkeyB64: pubB64 };
    const ok = await classServerClient("https://s", fake, verifyFn).push(cfg2, []);
    expect(ok.status).toBe(200);
    // rogue server: challenge signed by wrong key ⇒ 451 and the token NEVER leaves the device
    const rogueCalls: { url: string; headers: Record<string, string> }[] = [];
    const fakeRogue = async (url: string, init?: { method?: string; headers?: Record<string, string>; body?: string }) => {
      rogueCalls.push({ url, headers: init?.headers ?? {} });
      const cn = JSON.parse(init?.body ?? "{}").nonce as string;
      if (url.endsWith("/classserver/challenge"))
        return { status: 200, headers: new Map(), json: async () => ({ fingerprint: fp, signature: sign(null, Buffer.from(`challenge|${cn}`), rogue.privateKey).toString("hex") }) } as never;
      const pth = new URL(url).pathname;
      const nonce = init?.headers?.["x-request-nonce"] ?? "";
      const sig = sign(null, Buffer.from(`${init?.method}|${pth}|${nonce}|${fp}|${hex}`), rogue.privateKey).toString("hex");
      return { status: 200, headers: new Map([["x-server-fingerprint", fp], ["x-server-signature", sig]]), json: async () => ({ ok: 1 }) } as never;
    };
    const bad = await classServerClient("https://s", fakeRogue, verifyFn).push(cfg2, []);
    expect(bad.status).toBe(451); // rogue server rejected at challenge
    expect(rogueCalls.length).toBe(1); // only the challenge call — token never sent
    expect(rogueCalls[0]!.headers["x-device-token"]).toBeUndefined();
  });
  it("real Ed25519 verify round-trip: valid sig true, tampered false", () => {
    const { publicKey, privateKey } = generateKeyPairSync("ed25519");
    const pub = publicKey.export({ type: "spki", format: "pem" }) as string;
    const priv = privateKey.export({ type: "pkcs8", format: "pem" }) as string;
    const pkg = { packageUri: "usb://p", manifest: { n: 1 } };
    const sig = sign(null, Buffer.from(JSON.stringify(pkg)), priv).toString("hex");
    expect(byKey({ pub, priv })(pkg, "k", sig)).toBe(true);
    expect(byKey({ pub, priv })({ ...pkg, manifest: { n: 2 } }, "k", sig)).toBe(false); // tampered manifest
  });
  it("client: pair POST body + device-token headers on authed calls (negative: no silent fallback)", async () => {
    const calls: { url: string; headers: Record<string, string>; body?: string }[] = [];
    const fake = async (url: string, init?: { method?: string; headers?: Record<string, string>; body?: string }) => {
      calls.push({ url, headers: init?.headers ?? {}, body: init?.body });
      return { status: 201, headers: { get: () => null }, json: async () => ({ deviceId: "d1", token: "tok" }) };
    };
    const c = classServerClient("http://localhost:8780", fake); // loopback dev — verifyFn not required
    const r = await c.pair("ABCD1234", "pc", "fp");
    expect(r.status).toBe(201);
    expect(calls[0].url).toBe("http://localhost:8780/classserver/pair");
    expect(calls[0].headers["x-request-nonce"]).toMatch(/^[0-9a-f]{32}$/); // every request carries a nonce
    const cfg: DeviceConfig = { serverUrl: "https://srv.local", deviceId: "d1", token: "tok", pubkeyFingerprint: "fp", serverFingerprint: "sfp", serverPubkeyB64: "pk" };
    await c.push(cfg, [{ id: "e" }]);
    // loopback + no verifyFn → allowed; calls: pair, push (token-bearing)
    expect(calls[1].headers["x-device-token"]).toBe("tok");
    expect(calls[1].headers["x-request-nonce"]).toBeTruthy();
    await c.latest(cfg);
    expect(calls[2].headers["x-device-token"]).toBe("tok");
  });
  it("client without verifyFn on a remote https host → 451 SERVER_UNVERIFIABLE, credentials never sent (negative)", async () => {
    const calls: { url: string; headers: Record<string, string> }[] = [];
    const fake = async (url: string, init?: { headers?: Record<string, string> }) => {
      calls.push({ url, headers: init?.headers ?? {} });
      return { status: 200, headers: { get: () => null }, json: async () => ({}) };
    };
    const c = classServerClient("https://rogue.example", fake); // NO verifyFn
    const cfg: DeviceConfig = { serverUrl: "https://rogue.example", deviceId: "d1", token: "tok", pubkeyFingerprint: "fp", serverFingerprint: "sfp", serverPubkeyB64: "pk" };
    for (const r of [await c.pair("ABCD1234", "pc", "fp"), await c.push(cfg, []), await c.pull(cfg), await c.latest(cfg)]) {
      expect(r.status).toBe(451);
      expect((r.body as { error?: string }).error).toBe("SERVER_UNVERIFIABLE");
    }
    expect(calls).toHaveLength(0); // not even a discovery request — credentials never left the device
  });
  it("composition: packaged app never stubs verification (muse #81)", () => {
    // regression guard: main.ts must not contain `() => true` verify stubs
    const src = readFileSync(new URL("../src/main.ts", import.meta.url), "utf8");
    expect(src).not.toMatch(/,\s*\(\)\s*=>\s*true/); // a stub verifyFn passed as an argument
    expect(src).toContain("verifyFn");
    expect(src).toContain("await decideUpdate");
    const jsrc = readFileSync(new URL("../src/journal.ts", import.meta.url), "utf8");
    expect(jsrc).toContain("localStorage"); // journal persisted — offline work survives restarts
  });
  it("composition: trust anchors live in Rust, not in invoke params (claude/muse #101)", () => {
    // 🔴 the WebView can pass NO trust-bearing parameters: no allowed_origin /
    // cert_pin on http_request, and NO command that writes the saved config —
    // pairing is a single Rust-side ceremony (`pair`), not JS calls + JS save.
    const src = readFileSync(new URL("../src/main.ts", import.meta.url), "utf8");
    expect(src).not.toContain("allowedOrigin");
    expect(src).not.toContain("certPin");
    expect(src).not.toContain("save_device_config");
    expect(src).toContain('"pair"'); // the Rust command — never JS client pair + save
    expect(src).toContain("expectedCertShort"); // 🟡 teacher-read fingerprint goes to Rust
    // and the invoke call to http_request must not carry origin/pin keys at all
    const call = src.match(/"http_request"[\s\S]*?\)/);
    expect(call?.[0]).toBeTruthy();
    expect(call![0]).not.toMatch(/allowedOrigin|certPin/);
    const cliSrc = readFileSync(new URL("../src/client.ts", import.meta.url), "utf8");
    expect(cliSrc).not.toContain("checkAllowedOrigin"); // origin check is Rust's job now
  });
});
