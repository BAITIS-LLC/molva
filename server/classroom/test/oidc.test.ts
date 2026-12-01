import { afterAll, beforeAll, describe, expect, it } from "vitest";
import crypto from "node:crypto";
import { createServer, type Server } from "node:http";
import { makeApi } from "../src/api";
import { memStore } from "../src/store";
import { memCourseStore } from "../src/courses";
import { memProgressStore } from "../src/progress";
import { clearJwksCache } from "../src/oidc";
import { register } from "../src/auth";

let srv: Server, jwks: Server, port: number, jwksPort: number, emailUserId = "";
const ISSUER = "https://issuer.test", AUD = "test-client";
const { privateKey, publicKey } = crypto.generateKeyPairSync("rsa", { modulusLength: 2048 });
const rsaJwk = { ...publicKey.export({ format: "jwk" }), kid: "k1", alg: "RS256", use: "sig" };
// an Ed25519 key masquerading in the JWKS — alg↔kty must reject it
const okp = crypto.generateKeyPairSync("ed25519");
const okpJwk = { ...okp.publicKey.export({ format: "jwk" }), kid: "k-okp", alg: "EdDSA", use: "sig" };
let jwksDoc: { keys: object[] } = { keys: [rsaJwk] };

const users = memStore();
const b64 = (o: object) => Buffer.from(JSON.stringify(o)).toString("base64url");
function mint(claims: Record<string, unknown>, kid = "k1") {
  const h = b64({ alg: "RS256", kid, typ: "JWT" }), p = b64(claims);
  const s = crypto.sign("RSA-SHA256", Buffer.from(`${h}.${p}`), privateKey).toString("base64url");
  return `${h}.${p}.${s}`;
}
const valid = (over: Record<string, unknown> = {}) =>
  mint({ iss: ISSUER, aud: AUD, sub: "sub-1", email: "oidc@t.c", name: "Oidc User", iat: Date.now() / 1000 - 10, exp: Date.now() / 1000 + 300, ...over });
const post = (path: string, b: object, token?: string, cookie?: string) =>
  fetch(`http://localhost:${port}${path}`, { method: "POST", headers: { "content-type": "application/json", ...(token ? { authorization: `Bearer ${token}` } : {}), ...(cookie ? { cookie } : {}) }, body: JSON.stringify(b) });
const start = async (provider = "test") => {
  const r = await post("/auth/oidc/start", { provider });
  const { nonce } = (await r.json()) as { nonce: string };
  const cookie = (r.headers.get("set-cookie") ?? "").split(";")[0]!; // "saitory_oidc=<nonce>"
  return { nonce, cookie };
};
const login = async (claims: Record<string, unknown>, extra: Record<string, unknown> = {}) => {
  const { nonce, cookie } = await start();
  return post("/auth/oidc", { provider: "test", region: "us", idToken: mint({ ...claims, nonce }), nonce, birthYear: 1990, ...extra }, undefined, cookie);
};

beforeAll(async () => {
  jwks = createServer((_q, r) => { r.writeHead(200, { "content-type": "application/json" }); r.end(JSON.stringify(jwksDoc)); }).listen(0);
  await new Promise((r) => jwks.once("listening", r));
  jwksPort = (jwks.address() as { port: number }).port;
  process.env.OIDC_TEST_ISSUER = ISSUER;
  process.env.OIDC_TEST_JWKS = `http://localhost:${jwksPort}/jwks.json`;
  process.env.OIDC_TEST_AUD = AUD;
  emailUserId = register(users, { region: "us", email: "collide@t.c", displayName: "C", password: "pw123456", birthYear: 1990 }).id;
  srv = makeApi(users, memCourseStore(), memProgressStore()).listen(0);
  await new Promise((r) => srv.once("listening", r));
  port = (srv.address() as { port: number }).port;
});
afterAll(() => {
  srv?.close(); jwks?.close(); clearJwksCache();
  delete process.env.OIDC_TEST_ISSUER; delete process.env.OIDC_TEST_JWKS; delete process.env.OIDC_TEST_AUD;
});

describe("OIDC id_token verification", () => {
  it("full flow: start → nonce → verified token → session token works", async () => {
    const r = await login({ iss: ISSUER, aud: AUD, sub: "sub-1", email: "oidc@t.c", name: "Oidc User", iat: Date.now() / 1000 - 10, exp: Date.now() / 1000 + 300 });
    expect(r.status).toBe(200);
    const body = (await r.json()) as { token: string; user: { email: string } };
    expect(body.token.length).toBeGreaterThan(20);
    expect(body.user.email).toBe("oidc@t.c");
    // session is real: an authed route accepts it
    const me = await fetch(`http://localhost:${port}/me`, { headers: { authorization: `Bearer ${body.token}` } });
    expect(me.status).toBe(200);
  });

  it("🔴 no/unknown/reused/provider-mismatched nonce → 401; stub path still gated", async () => {
    const good = await login({ iss: ISSUER, aud: AUD, sub: "s2", email: "s2@t.c", iat: Date.now() / 1000, exp: Date.now() / 1000 + 300 });
    expect(good.status).toBe(200);
    expect((await post("/auth/oidc", { provider: "test", region: "us", idToken: valid() })).status).toBe(401); // NONCE_REQUIRED
    expect((await post("/auth/oidc", { provider: "test", region: "us", idToken: valid({ nonce: "zzz" }), nonce: "zzz" })).status).toBe(401); // NONCE_INVALID
    // replay: mint once, burn the nonce — second use of the SAME server nonce → 401
    const { nonce, cookie } = await start();
    const token = mint({ iss: ISSUER, aud: AUD, sub: "s3", iat: Date.now() / 1000, exp: Date.now() / 1000 + 300, nonce });
    expect((await post("/auth/oidc", { provider: "test", region: "us", idToken: token, nonce, birthYear: 1990 }, undefined, cookie)).status).toBe(200);
    // D-2 🔴 state cookie binds nonce to the browser: no cookie / foreign cookie → STATE_MISMATCH
    const s4 = await start();
    const t4 = mint({ iss: ISSUER, aud: AUD, sub: "s4", iat: Date.now() / 1000, exp: Date.now() / 1000 + 300, nonce: s4.nonce });
    const noCookie = await post("/auth/oidc", { provider: "test", region: "us", idToken: t4, nonce: s4.nonce });
    expect(((await noCookie.json()) as { error: string }).error).toBe("STATE_MISMATCH");
    const badCookie = await post("/auth/oidc", { provider: "test", region: "us", idToken: t4, nonce: s4.nonce }, undefined, "saitory_oidc=forged");
    expect(((await badCookie.json()) as { error: string }).error).toBe("STATE_MISMATCH");
    expect(((await (await post("/auth/oidc", { provider: "test", region: "us", idToken: token, nonce })).json()) as { error: string }).error).toBe("NONCE_INVALID");
    expect((await post("/auth/oidc", { provider: "google", region: "us", email: "x@t.c", sub: "s" })).status).toBe(501); // stub stays gated
  });

  it("🔴 identity is (provider,sub): same e-mail ≠ same account; two no-email subs ≠ one user", async () => {
    // collide@t.c is a PASSWORD account — an OIDC token with the same e-mail
    // and no email_verified must NOT land in it
    const r = await login({ iss: ISSUER, aud: AUD, sub: "attacker-sub", email: "collide@t.c", iat: Date.now() / 1000, exp: Date.now() / 1000 + 300 });
    expect(r.status).toBe(200);
    const body = (await r.json()) as { token: string };
    const me = (await (await fetch(`http://localhost:${port}/me`, { headers: { authorization: `Bearer ${body.token}` } })).json()) as { user: { id: string } };
    expect(me.user.id).not.toBe(emailUserId);
    // Apple-style hidden e-mail: two different subs → two different users
    const h1 = await login({ iss: ISSUER, aud: AUD, sub: "hidden-1", iat: Date.now() / 1000, exp: Date.now() / 1000 + 300 });
    const h2 = await login({ iss: ISSUER, aud: AUD, sub: "hidden-2", iat: Date.now() / 1000, exp: Date.now() / 1000 + 300 });
    const t1 = ((await h1.json()) as { token: string }).token, t2 = ((await h2.json()) as { token: string }).token;
    const u1 = ((await (await fetch(`http://localhost:${port}/me`, { headers: { authorization: `Bearer ${t1}` } })).json()) as { user: { id: string } }).user.id;
    const u2 = ((await (await fetch(`http://localhost:${port}/me`, { headers: { authorization: `Bearer ${t2}` } })).json()) as { user: { id: string } }).user.id;
    expect(u1).not.toBe(u2);
    // owner-confirmed link: email_verified + correct password → binds to the e-mail account
    const link = await login({ iss: ISSUER, aud: AUD, sub: "link-sub", email: "collide@t.c", email_verified: true, iat: Date.now() / 1000, exp: Date.now() / 1000 + 300 }, { linkPassword: "pw123456" });
    expect(link.status).toBe(200);
    const lt = ((await link.json()) as { token: string }).token;
    const lu = ((await (await fetch(`http://localhost:${port}/me`, { headers: { authorization: `Bearer ${lt}` } })).json()) as { user: { id: string } }).user.id;
    expect(lu).toBe(emailUserId);
    // wrong password → LINK_DENIED, never a fresh account
    const denied = await login({ iss: ISSUER, aud: AUD, sub: "link-sub-2", email: "collide@t.c", email_verified: true, iat: Date.now() / 1000, exp: Date.now() / 1000 + 300 }, { linkPassword: "nope" });
    expect(((await denied.json()) as { error: string }).error).toBe("LINK_DENIED");
  });

  it("🔴 tampered/wrong-aud/iss/expired/not-yet-valid → 401; RS256 token + OKP key → 401", async () => {
    const t = valid({ nonce: "x" });
    const tampered = t.slice(0, -4) + (t.endsWith("AAAA") ? "BBBB" : "AAAA");
    const n = await start();
    expect((await post("/auth/oidc", { provider: "test", region: "us", idToken: tampered, nonce: n })).status).toBe(401);
    const badAud = await login({ iss: ISSUER, aud: "other", sub: "s9", iat: Date.now() / 1000, exp: Date.now() / 1000 + 300 });
    expect(((await badAud.json()) as { error: string }).error).toBe("BAD_AUDIENCE");
    const badIss = await login({ iss: "https://evil.test", aud: AUD, sub: "s9", iat: Date.now() / 1000, exp: Date.now() / 1000 + 300 });
    expect(((await badIss.json()) as { error: string }).error).toBe("BAD_ISSUER");
    const expired = await login({ iss: ISSUER, aud: AUD, sub: "s9", iat: Date.now() / 1000 - 600, exp: Date.now() / 1000 - 60 });
    expect(((await expired.json()) as { error: string }).error).toBe("TOKEN_EXPIRED");
    const future = await login({ iss: ISSUER, aud: AUD, sub: "s9", iat: Date.now() / 1000 + 600, nbf: Date.now() / 1000 + 600, exp: Date.now() / 1000 + 900 });
    expect(((await future.json()) as { error: string }).error).toBe("TOKEN_NOT_YET_VALID");
    // alg↔kty: token says RS256 but the JWKS holds only an OKP key → reject
    jwksDoc = { keys: [okpJwk] }; clearJwksCache();
    const badKty = await login({ iss: ISSUER, aud: AUD, sub: "s9", iat: Date.now() / 1000, exp: Date.now() / 1000 + 300 });
    expect(badKty.status).toBe(401);
    jwksDoc = { keys: [rsaJwk] }; clearJwksCache();
  });
});
