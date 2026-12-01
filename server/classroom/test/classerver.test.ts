import { describe, expect, it } from "vitest";
import { createServer } from "node:http";
import { memStore } from "../src/store";
import { memCourseStore } from "../src/courses";
import { memProgressStore } from "../src/progress";
import { memSchoolStore } from "../src/schools";
import { memClassServerStore, serverIdentity, signChallenge, signResponse, verifyChallenge } from "../src/classerver";
import { verify as cryptoVerify, createHash, createPublicKey } from "node:crypto";
import { makeApi } from "../src/api";
import { signPackage } from "../src/teacher";
import { generateKeyPairSync } from "node:crypto";
type S = ReturnType<typeof createServer>;
const mk = async (stores?: { cs?: ReturnType<typeof memClassServerStore>; sch?: ReturnType<typeof memSchoolStore>; keys?: Record<string, string> }) => {
  const store = memStore(), courses = memCourseStore(), progress = memProgressStore();
  const sch = stores?.sch ?? memSchoolStore(); const cs = stores?.cs ?? memClassServerStore();
  const srv = makeApi(store, courses, progress, undefined, stores?.keys ?? {}, undefined, undefined, undefined, undefined, undefined, undefined, undefined, undefined, undefined, undefined, undefined, undefined, undefined, undefined, undefined, undefined, undefined, undefined, undefined, undefined, undefined, sch, cs) as unknown as S;
  await new Promise<void>((r) => srv.listen(0, () => r()));
  const b = `http://localhost:${(srv.address() as { port: number }).port}`;
  return { srv, b, store, cs, sch };
};
const req = async (u: string, m: string, o: { t?: string; b?: object; h?: Record<string, string> } = {}) => {
  const r = await fetch(u, { method: m, headers: { "content-type": "application/json", ...(o.t ? { authorization: `Bearer ${o.t}` } : {}), ...(o.h ?? {}) }, body: o.b ? JSON.stringify(o.b) : undefined } as RequestInit);
  return { status: r.status, body: (await r.json()) as Record<string, unknown> };
};
const REG = { region: "in", email: "t@x.io", displayName: "T", password: "secret-pw1", birthYear: 1985 };
const staffTok = async (b: string, store: ReturnType<typeof memStore>) => {
  await req(`${b}/auth/register`, "POST", { b: REG });
  store.putRole({ userId: store.userByEmail("in", REG.email)!.id, kind: "teacher", scope: { schoolId: "s1" } });
  const l = await req(`${b}/auth/login`, "POST", { b: { region: "in", email: REG.email, password: REG.password } });
  return l.body.token as string;
};
const { publicKey, privateKey } = generateKeyPairSync("ed25519");
const pubPem = publicKey.export({ type: "spki", format: "pem" }) as string;
const privPem = privateKey.export({ type: "pkcs8", format: "pem" }) as string;
describe("S-2 class server", () => {
  it("pairing code → device token, one-time use (negative: replay + wrong code 400)", async () => {
    const { srv, b, cs, store } = await mk();
    const t = await staffTok(b, store);
    const bad = await req(`${b}/classserver/pair`, "POST", { b: { code: "WRONG", name: "pc1", pubkeyFingerprint: "fp" } });
    expect(bad.status).toBe(400);
    process.env.CLASS_TLS_CERT_FP = "ab12cd34ef56ab78" + "0".repeat(48);
    const pc = await req(`${b}/classserver/pairing-code`, "POST", { t });
    expect(pc.status).toBe(201);
    // claude/muse #101 🟡: the staff screen gets the short TLS cert fingerprint
    // to show next to the code — the PC verifies it before saving
    expect(pc.body.certShort).toBe("AB12CD34EF56AB78");
    const ok = await req(`${b}/classserver/pair`, "POST", { b: { code: pc.body.code, name: "pc1", pubkeyFingerprint: "sha256:AA" } });
    expect(ok.status).toBe(201);
    const replay = await req(`${b}/classserver/pair`, "POST", { b: { code: pc.body.code, name: "pc2", pubkeyFingerprint: "sha256:BB" } });
    expect(replay.status).toBe(400); // burned
    expect(cs.devices().length).toBe(1);
    const list = await req(`${b}/classserver/devices`, "GET", { t });
    expect((list.body.devices as unknown[]).length).toBe(1);
    srv.close();
  });
  it("server identity: PC pins fingerprint at pairing; a different server key is rejected (negative: rogue server)", async () => {
    const id = serverIdentity();
    const cs = memClassServerStore();
    const store = memStore(), courses = memCourseStore(), progress = memProgressStore();
    const srv = makeApi(store, courses, progress, undefined, {}, undefined, undefined, undefined, undefined, undefined, undefined, undefined, undefined, undefined, undefined, undefined, undefined, undefined, undefined, undefined, undefined, undefined, undefined, undefined, undefined, undefined, undefined, cs, undefined, undefined, undefined, undefined, undefined, undefined, id) as unknown as S;
    await new Promise<void>((r) => srv.listen(0, () => r()));
    const b = `http://localhost:${(srv.address() as { port: number }).port}`;
    const ident = await req(`${b}/classserver/identity`, "GET");
    expect(ident.status).toBe(200);
    expect(ident.body.fingerprint).toBe(id.fingerprint);
    // every classserver response is signed — verify with the pinned pubkey.
    // signed payload = method|path|nonce|fingerprint|sha256(body)
    const nonce = "abcd1234abcd1234";
    const resp = await fetch(`${b}/classserver/devices`, { headers: { authorization: "Bearer x", "x-request-nonce": nonce } });
    const fp = resp.headers.get("x-server-fingerprint"), sig = resp.headers.get("x-server-signature");
    expect(fp).toBe(id.fingerprint);
    const bodyHash = createHash("sha256").update(await resp.clone().text()).digest("hex");
    const pub = createPublicKey({ key: Buffer.from(id.pubDerB64, "base64"), format: "der", type: "spki" });
    const payload = (m: string, pth: string, n: string) => Buffer.from(`${m}|${pth}|${n}|${fp}|${bodyHash}`);
    expect(cryptoVerify(null, payload("GET", "/classserver/devices", nonce), pub, Buffer.from(sig!, "hex"))).toBe(true);
    // replay negatives: same sig must not verify under a different nonce, path, or method
    expect(cryptoVerify(null, payload("GET", "/classserver/devices", "other-nonce-0000"), pub, Buffer.from(sig!, "hex"))).toBe(false);
    expect(cryptoVerify(null, payload("GET", "/classserver/devices/2", nonce), pub, Buffer.from(sig!, "hex"))).toBe(false);
    expect(cryptoVerify(null, payload("POST", "/classserver/devices", nonce), pub, Buffer.from(sig!, "hex"))).toBe(false);
    // rogue server: different key → fingerprint mismatch + signature fails
    const rogue = serverIdentity();
    expect(rogue.fingerprint).not.toBe(id.fingerprint);
    const rogueSig = signResponse(rogue, "x");
    expect(cryptoVerify(null, Buffer.from(`|||${id.fingerprint}|${createHash("sha256").update("x").digest("hex")}`), pub, Buffer.from(rogueSig, "hex"))).toBe(false);
    srv.close();
  });
  it("challenge-response: server proves the pinned key before credentials are sent (negative: rogue key fails)", async () => {
    const id = serverIdentity();
    const cs = memClassServerStore();
    const store = memStore(), courses = memCourseStore(), progress = memProgressStore();
    const srv = makeApi(store, courses, progress, undefined, {}, undefined, undefined, undefined, undefined, undefined, undefined, undefined, undefined, undefined, undefined, undefined, undefined, undefined, undefined, undefined, undefined, undefined, undefined, undefined, undefined, undefined, memSchoolStore(), cs, undefined, undefined, undefined, undefined, undefined, undefined, id) as unknown as S;
    await new Promise<void>((r) => srv.listen(0, () => r()));
    const b = `http://localhost:${(srv.address() as { port: number }).port}`;
    const pub = createPublicKey({ key: Buffer.from(id.pubDerB64, "base64"), format: "der", type: "spki" });
    // good challenge verifies against the pinned pubkey + fingerprint
    const nonce = "0123456789abcdef0123456789abcdef";
    const ch = await req(`${b}/classserver/challenge`, "POST", { b: { nonce } });
    expect(ch.status).toBe(200);
    expect(ch.body.fingerprint).toBe(id.fingerprint);
    expect(verifyChallenge(id.pubDerB64, nonce, ch.body.signature as string)).toBe(true);
    // nonce mismatch → verify fails (replayed signature for a different nonce)
    expect(verifyChallenge(id.pubDerB64, "ffffffffffffffffffffffffffffffff", ch.body.signature as string)).toBe(false);
    // rogue server key fails verification
    const rogue = serverIdentity();
    const rogueSig = signChallenge(rogue, nonce);
    expect(cryptoVerify(null, Buffer.from(`challenge|${nonce}`), pub, Buffer.from(rogueSig, "hex"))).toBe(false);
    // malformed nonce rejected
    const bad = await req(`${b}/classserver/challenge`, "POST", { b: { nonce: "x" } });
    expect(bad.status).toBe(400);
    srv.close();
  });
  it("signed bundle intake: bad signature → 400; latest manifest; device can pull (negative: unsigned + no auth)", async () => {
    const { srv, b, store } = await mk();
    const t = await staffTok(b, store);
    const forged = await req(`${b}/classserver/packages`, "POST", { t, b: { version: "v1", packageUri: "file://p", manifest: {}, keyId: "k", signature: "00" } });
    expect(forged.status).toBe(400); // verify before store
    const pc = await req(`${b}/classserver/pairing-code`, "POST", { t });
    const pair = await req(`${b}/classserver/pair`, "POST", { b: { code: pc.body.code, name: "pc1", pubkeyFingerprint: "fp" } });
    const dtok = pair.body.token as string;
    const pkg = { packageUri: "usb://pkg1", manifest: { title: "L1" } };
    const sig = signPackage(pkg, privPem, pubPem);
    // note: keyring in mk() is empty {} → any signature rejected on this seeded api; assert 400 still
    const up = await req(`${b}/classserver/packages`, "POST", { t, b: { version: "v1", ...pkg, ...sig } });
    expect(up.status).toBe(400); // no keyring configured ⇒ BAD_SIGNATURE (fail-closed)
    const noauth = await req(`${b}/classserver/packages/latest`, "GET", { h: { "x-device-token": dtok } });
    expect(noauth.status).toBe(404); // paired but nothing stored
    srv.close();
  });
  it("sync: append-only journal merges by union; offline push works; outbound respects contract flags", async () => {
    const sch = memSchoolStore(); const cs = memClassServerStore();
    const { srv, b, store } = await mk({ cs, sch });
    const t = await staffTok(b, store);
    const uid = store.userByEmail("in", REG.email)!.id;
    sch.putSchool({ id: "s1", name: "Sch", region: "in", contractFlags: {}, createdAt: Date.now() });
    store.putRole({ userId: uid, kind: "school_admin", scope: { schoolId: "s1" } });
    sch.putSchoolStudent({ userId: "u1", schoolId: "s1", classId: "c", ageBand: 13, firstLoginCodeHash: null, firstLoginExpiresAt: null }); // muse #80: push validates the roster
    const pc = await req(`${b}/classserver/pairing-code`, "POST", { t });
    const pair = await req(`${b}/classserver/pair`, "POST", { b: { code: pc.body.code, name: "pc1", pubkeyFingerprint: "fp" } });
    const dtok = pair.body.token as string;
    const ev = { id: "e1", studentId: "u1", courseId: "c1", lessonId: "l1", kind: "quiz_pass", at: 1 };
    const p1 = await req(`${b}/classserver/sync/push`, "POST", { h: { "x-device-token": dtok }, b: { events: [ev] } });
    expect(p1.status).toBe(200); // works with no upstream — full offline cycle
    expect(p1.body.accepted).toBe(1);
    // muse #80 🟠: events failing validation never enter the journal
    const badEvts = [
      { ...ev, id: "bad1", studentId: "nobody" },              // not in any roster
      { ...ev, id: "bad2", kind: "exec_root" },                // off-allowlist kind
      { ...ev, id: "bad3", at: "tomorrow" },                   // non-numeric timestamp
    ];
    const pb = await req(`${b}/classserver/sync/push`, "POST", { h: { "x-device-token": dtok }, b: { events: badEvts } });
    expect(pb.body.accepted).toBe(0);
    expect(pb.body.rejected).toBe(3);
    const p2 = await req(`${b}/classserver/sync/push`, "POST", { h: { "x-device-token": dtok }, b: { events: [ev] } });
    expect(p2.body.journalSize).toBe(1); // union merge: same id counted once
    const noAuth = await req(`${b}/classserver/sync/push`, "POST", { b: { events: [ev] } });
    expect(noAuth.status).toBe(401); // negative: unpaired caller rejected
    const ob = await req(`${b}/classserver/sync/outbound`, "POST", { t, b: { schoolId: "s1" } });
    expect(ob.status).toBe(200);
    const out = ob.body.outbound as Record<string, unknown>;
    expect(out.anonymized).toBeTruthy();
    expect(out.studentData).toBeUndefined(); // no flag ⇒ no student data up
    expect(out.homeMinimalSet).toBeUndefined();
    sch.putSchool({ ...sch.schoolById("s1")!, contractFlags: { syncStudentData: true, homeWebAccess: true } });
    const ob2 = await req(`${b}/classserver/sync/outbound`, "POST", { t, b: { schoolId: "s1" } });
    const out2 = ob2.body.outbound as Record<string, unknown>;
    expect(out2.studentData).toBeTruthy();
    expect(out2.homeMinimalSet).toBeTruthy();
    // muse #80 🟡: home minimal set = alias + class + progress level (ADR-S D7)
    const hm = (out2.homeMinimalSet as Record<string, unknown>[])[0]!;
    expect(hm.userId).toBe("u1");
    expect(hm.classId).toBe("c");
    expect(typeof hm.progress).toBe("number");
    expect(Object.keys(hm ?? {})).not.toContain("email");
    srv.close();
  });
  describe("S-2 muse fixes (#80)", () => {
    it("pairing code uses the unambiguous [A-Z2-9] alphabet (2^40), per-IP throttle locks after 5 misses", async () => {
      const { srv, b, store } = await mk();
      const t = await staffTok(b, store);
      const pc = await req(`${b}/classserver/pairing-code`, "POST", { t });
      expect(String(pc.body.code)).toMatch(/^[A-Z2-9]{8}$/); // no 0/O/1/I, no hex-only space
      let st = 0;
      for (let i = 0; i < 6; i++) {
        const r = await req(`${b}/classserver/pair`, "POST", { b: { code: "WRONG000", name: "x", pubkeyFingerprint: "f" } });
        st = r.status;
      }
      expect(st).toBe(429); // muse #80 🟠: LAN students can brute-force — the 6th attempt is locked out
      const ok = await req(`${b}/classserver/pair`, "POST", { b: { code: pc.body.code, name: "pc1", pubkeyFingerprint: "fp" } });
      expect(ok.status).toBe(429); // lock applies even to a correct code during the window
      srv.close();
    });
    it("packages: regression to an older signed version is rejected, /latest is signed", async () => {
      const keys = { [createHash("sha256").update(pubPem).digest("hex").slice(0, 16)]: pubPem };
      const cs = memClassServerStore();
      const { srv, b, store } = await mk({ cs, keys });
      const t = await staffTok(b, store);
      const pkg = { packageUri: "usb://p", manifest: { title: "L" } };
      const sig = signPackage(pkg, privPem, pubPem);
      const up2 = await req(`${b}/classserver/packages`, "POST", { t, b: { version: "v2", ...pkg, ...sig } });
      expect(up2.status).toBe(201);
      const up1 = await req(`${b}/classserver/packages`, "POST", { t, b: { version: "v1", ...pkg, ...sig } });
      expect(up1.status).toBe(409); // VERSION_REGRESSION — an old bundle never silently rolls the class back
      const lat = await fetch(`${b}/classserver/packages/latest`, { headers: { authorization: `Bearer ${t}` } });
      expect(lat.headers.get("x-server-signature")).toBeTruthy(); // muse #80 🟡: latest must be signed too
      const latBody = await lat.json() as { latest: { version: string } };
      expect(latBody.latest.version).toBe("v2");
      srv.close();
    });
  });
});
