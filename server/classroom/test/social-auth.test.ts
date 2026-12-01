import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Server } from "node:http";
import { createHash } from "node:crypto";
import { apiFor, makeStores } from "../src/boot";
import { serverIdentity } from "../src/classerver";
import { listSocial, publicOrigin, socialConfig, SocialFlows, stubOn } from "../src/social-auth";

const KEYS = {
  PUBLIC_URL: "https://molva.example",
  SOCIAL_VK_CLIENT_ID: "vk-app", SOCIAL_YANDEX_CLIENT_ID: "ya-app", SOCIAL_YANDEX_CLIENT_SECRET: "ya-secret",
  SOCIAL_MAILRU_CLIENT_ID: "mr-app", SOCIAL_MAILRU_CLIENT_SECRET: "mr-secret",
  SOCIAL_ONLYGAMES_CLIENT_ID: "og-app", SOCIAL_ONLYGAMES_CLIENT_SECRET: "og-secret",
  SOCIAL_ONLYGAMES_AUTHORIZE_URL: "https://og.example/oauth/authorize", SOCIAL_ONLYGAMES_TOKEN_URL: "https://og.example/oauth/token", SOCIAL_ONLYGAMES_USERINFO_URL: "https://og.example/oauth/userinfo",
};
type Sent = { url: string; method: string; headers: Record<string, string>; body: URLSearchParams };
/** A provider that answers the token and user-info calls, and remembers what it was asked. */
function provider(answers: Record<string, unknown>) {
  const sent: Sent[] = [];
  const fetch = async (url: string, init: { method?: string; headers?: Record<string, string>; body?: string } = {}) => {
    sent.push({ url, method: init.method ?? "GET", headers: init.headers ?? {}, body: new URLSearchParams(init.body ?? "") });
    const hit = Object.keys(answers).find((k) => url.startsWith(k));
    return { ok: !!hit, status: hit ? 200 : 500, json: async () => (hit ? answers[hit] : {}) };
  };
  return { fetch, sent };
}

describe("which sign-in services are offered", () => {
  it("only the ones whose keys are set", () => {
    expect(listSocial({})).toEqual([]);
    // with VK ID set up, Mail.ru sign-in is offered through it
    expect(listSocial({ SOCIAL_VK_CLIENT_ID: "x" }).map((p) => p.id)).toEqual(["vk", "mailru"]);
    // Yandex exchanges the code with a secret; without it it is not offered
    expect(listSocial({ SOCIAL_YANDEX_CLIENT_ID: "x" })).toEqual([]);
    // OnlyGames needs its three addresses, and they must be https
    expect(socialConfig("onlygames", { ...KEYS, SOCIAL_ONLYGAMES_TOKEN_URL: "http://og.example/token" })).toBeNull();
    expect(listSocial(KEYS)).toEqual([{ id: "vk", label: "VK ID" }, { id: "yandex", label: "Яндекс ID" }, { id: "mailru", label: "Mail.ru" }, { id: "onlygames", label: "OnlyGames" }]);
  });
  it("offers the stand-in page only when asked, and never in production", () => {
    expect(listSocial({ SOCIAL_STUB: "1" })).toHaveLength(4);
    expect(stubOn({ SOCIAL_STUB: "1", NODE_ENV: "production" })).toBe(false);
    expect(listSocial({ SOCIAL_STUB: "1", NODE_ENV: "production" })).toEqual([]);
  });
  it("sends the browser back to PUBLIC_URL, not to an address from the request", () => {
    expect(publicOrigin({ PUBLIC_URL: "https://molva.example/" }, "https://evil.example")).toBe("https://molva.example");
    expect(publicOrigin({ NODE_ENV: "production" }, "http://localhost:5190")).toBeNull();
    expect(publicOrigin({}, "http://localhost:5190")).toBe("http://localhost:5190");
    expect(publicOrigin({}, "https://evil.example")).toBeNull();
    expect(publicOrigin({ PUBLIC_URL: "https://molva.example/path" }, undefined)).toBeNull();
  });
});

describe("the exchange with each service", () => {
  const begin = async (flows: SocialFlows, id: "vk" | "yandex" | "mailru" | "onlygames") => {
    const s = await flows.start(id, "ru", undefined) as { state: string; authorizeUrl: string };
    return { state: s.state, url: new URL(s.authorizeUrl) };
  };
  const VK = { "https://id.vk.ru/oauth2/auth": { access_token: "T", user_id: 77 }, "https://id.vk.ru/oauth2/user_info": { user: { user_id: "77", first_name: "Вера", last_name: "Лис", email: "vera@example.org" } } };
  it("VK ID: id.vk.ru, PKCE, device_id from the callback, user_info by POST", async () => {
    const vk = provider(VK);
    const flows = new SocialFlows(KEYS, vk.fetch);
    const { state, url } = await begin(flows, "vk");
    expect(url.origin + url.pathname).toBe("https://id.vk.ru/authorize");
    expect(Object.fromEntries(url.searchParams)).toMatchObject({ response_type: "code", client_id: "vk-app", redirect_uri: "https://molva.example/api/auth/social/callback", state, code_challenge_method: "S256", scope: "vkid.personal_info email" });
    // VK ID wants a state of at least 32 characters from [A-Za-z0-9_-]
    expect(state).toMatch(/^[\w-]{32,}$/);
    expect(url.searchParams.has("provider")).toBe(false);
    const out = await flows.callback(new URLSearchParams({ state, code: "C", device_id: "D" }), state) as { redirect: string };
    expect(out.redirect).toMatch(/^https:\/\/molva\.example\/#\/social\?handoff=[\w-]{20,}$/);
    const token = vk.sent[0]!;
    expect(Object.fromEntries(token.body)).toMatchObject({ grant_type: "authorization_code", code: "C", client_id: "vk-app", device_id: "D", state, redirect_uri: "https://molva.example/api/auth/social/callback" });
    expect(token.body.has("service_token")).toBe(false);
    // the verifier sent to the token endpoint is the one whose hash went to the authorize page
    expect(createHash("sha256").update(token.body.get("code_verifier")!).digest("base64url")).toBe(url.searchParams.get("code_challenge"));
    expect(Object.fromEntries(vk.sent[1]!.body)).toEqual({ access_token: "T", client_id: "vk-app" });
    expect(flows.handoff(out.redirect.split("handoff=")[1]!)).toMatchObject({ provider: "vk", button: "vk", region: "ru", profile: { sub: "77", name: "Вера Лис", email: "vera@example.org" } });
  });
  it("VK ID: a server-side app sends its service key, and the callback may come as one `payload`", async () => {
    const vk = provider(VK);
    const flows = new SocialFlows({ ...KEYS, SOCIAL_VK_SERVICE_TOKEN: "svc" }, vk.fetch);
    const { state } = await begin(flows, "vk");
    const out = await flows.callback(new URLSearchParams({ payload: JSON.stringify({ code: "C", state, device_id: "D", type: "code_v2" }) }), state);
    expect(out).toHaveProperty("redirect");
    expect(Object.fromEntries(vk.sent[0]!.body)).toMatchObject({ code: "C", device_id: "D", service_token: "svc" });
  });
  it("Yandex ID: secret in the body, OAuth header on login.yandex.ru", async () => {
    const ya = provider({ "https://oauth.yandex.ru/token": { access_token: "T" }, "https://login.yandex.ru/info": { id: "1001", default_email: "v@yandex.ru", real_name: "Вера Лис", login: "v" } });
    const flows = new SocialFlows(KEYS, ya.fetch);
    const { state, url } = await begin(flows, "yandex");
    expect(url.origin + url.pathname).toBe("https://oauth.yandex.ru/authorize");
    expect(url.searchParams.get("scope")).toBe("login:email login:info");
    const out = await flows.callback(new URLSearchParams({ state, code: "C" }), state) as { redirect: string };
    expect(Object.fromEntries(ya.sent[0]!.body)).toMatchObject({ grant_type: "authorization_code", code: "C", client_id: "ya-app", client_secret: "ya-secret" });
    expect(ya.sent[1]).toMatchObject({ url: "https://login.yandex.ru/info?format=json", method: "GET", headers: { authorization: "OAuth T" } });
    expect(flows.handoff(out.redirect.split("handoff=")[1]!)?.profile).toEqual({ sub: "1001", email: "v@yandex.ru", name: "Вера Лис" });
  });
  it("Mail.ru with its own app: addresses from the discovery document, PKCE, Basic auth, OpenID userinfo", async () => {
    const mr = provider({
      "https://account.mail.ru/.well-known/openid-configuration": { authorization_endpoint: "https://o2.mail.ru/login", token_endpoint: "https://o2.mail.ru/api/v1/oidc/token/issue", userinfo_endpoint: "https://o2.mail.ru/api/v1/oidc/userinfo" },
      "https://o2.mail.ru/api/v1/oidc/token/issue": { access_token: "T" },
      "https://o2.mail.ru/api/v1/oidc/userinfo": { sub: "55", email: "v@mail.ru", given_name: "Вера", family_name: "Лис" },
    });
    const flows = new SocialFlows(KEYS, mr.fetch);
    const { state, url } = await begin(flows, "mailru");
    expect(url.origin + url.pathname).toBe("https://o2.mail.ru/login");
    expect(url.searchParams.get("scope")).toBe("openid email profile");
    expect(url.searchParams.get("code_challenge_method")).toBe("S256");
    const out = await flows.callback(new URLSearchParams({ state, code: "C" }), state) as { redirect: string };
    const token = mr.sent.find((x) => x.url.endsWith("/token/issue"))!;
    expect(token.headers.authorization).toBe(`Basic ${Buffer.from("mr-app:mr-secret").toString("base64")}`);
    expect(Object.fromEntries(token.body)).toMatchObject({ grant_type: "authorization_code", code: "C", redirect_uri: "https://molva.example/api/auth/social/callback" });
    expect(token.body.get("code_verifier")).toBeTruthy();
    expect(mr.sent.at(-1)).toMatchObject({ url: "https://o2.mail.ru/api/v1/oidc/userinfo", method: "POST", headers: { authorization: "Bearer T" } });
    expect(flows.handoff(out.redirect.split("handoff=")[1]!)).toMatchObject({ provider: "mailru", profile: { sub: "55", email: "v@mail.ru", name: "Вера Лис" } });
    // the document is read once an hour, not on every sign-in
    await begin(flows, "mailru");
    expect(mr.sent.filter((x) => x.url.includes("openid-configuration"))).toHaveLength(1);
  });
  it("Mail.ru: a discovery document that fails, or points outside mail.ru, leaves the documented addresses", async () => {
    const down = new SocialFlows(KEYS, provider({}).fetch);
    expect((await begin(down, "mailru")).url.origin + (await begin(down, "mailru")).url.pathname).toBe("https://oauth.mail.ru/login");
    const hijacked = new SocialFlows(KEYS, provider({ "https://account.mail.ru/.well-known/openid-configuration": { authorization_endpoint: "https://evil.example/login", token_endpoint: "https://evil.example/token", userinfo_endpoint: "https://evil.example/userinfo" } }).fetch);
    expect((await begin(hijacked, "mailru")).url.hostname).toBe("oauth.mail.ru");
  });
  it("Mail.ru without its own app goes through VK ID, and the account is a VK ID account", async () => {
    const env = { ...KEYS, SOCIAL_MAILRU_CLIENT_ID: "", SOCIAL_MAILRU_CLIENT_SECRET: "" };
    expect(listSocial(env).map((p) => p.id)).toContain("mailru");
    expect(listSocial({ ...env, SOCIAL_VK_CLIENT_ID: "" }).map((p) => p.id)).not.toContain("mailru");
    const vk = provider(VK);
    const flows = new SocialFlows(env, vk.fetch);
    const { state, url } = await begin(flows, "mailru");
    expect(url.origin + url.pathname).toBe("https://id.vk.ru/authorize");
    expect(url.searchParams.get("provider")).toBe("mail_ru");
    const out = await flows.callback(new URLSearchParams({ state, code: "C", device_id: "D" }), state) as { redirect: string };
    expect(flows.handoff(out.redirect.split("handoff=")[1]!)).toMatchObject({ provider: "vk", button: "mailru", profile: { sub: "77" } });
  });
  it("OnlyGames: the deployment's own addresses, bearer token, OpenID-style fields", async () => {
    const og = provider({ "https://og.example/oauth/token": { access_token: "T" }, "https://og.example/oauth/userinfo": { sub: "og-9", preferred_username: "vera_plays" } });
    const flows = new SocialFlows(KEYS, og.fetch);
    const { state, url } = await begin(flows, "onlygames");
    expect(url.origin + url.pathname).toBe("https://og.example/oauth/authorize");
    expect(url.searchParams.get("scope")).toBe("openid profile email");
    const out = await flows.callback(new URLSearchParams({ state, code: "C" }), state) as { redirect: string };
    expect(og.sent[1]).toMatchObject({ url: "https://og.example/oauth/userinfo", headers: { authorization: "Bearer T" } });
    expect(flows.handoff(out.redirect.split("handoff=")[1]!)?.profile).toEqual({ sub: "og-9", email: "", name: "vera_plays" });
  });
});

describe("what the flow refuses", () => {
  const good = () => provider({ "https://oauth.yandex.ru/token": { access_token: "T" }, "https://login.yandex.ru/info": { id: "1", real_name: "A" } });
  it("a callback from another browser, a second use of the state, and a late one", async () => {
    let now = 1_000_000;
    const flows = new SocialFlows(KEYS, good().fetch, () => now);
    const a = await flows.start("yandex", "ru", undefined) as { state: string };
    // the cookie of the browser that started is missing or different: login CSRF
    expect(await flows.callback(new URLSearchParams({ state: a.state, code: "C" }), undefined)).toMatchObject({ error: "STATE_MISMATCH" });
    // and that attempt burned the state
    expect(await flows.callback(new URLSearchParams({ state: a.state, code: "C" }), a.state)).toMatchObject({ error: "STATE_INVALID", origin: null });
    const b = await flows.start("yandex", "ru", undefined) as { state: string };
    expect(await flows.callback(new URLSearchParams({ state: b.state, code: "C" }), b.state)).toHaveProperty("redirect");
    expect(await flows.callback(new URLSearchParams({ state: b.state, code: "C" }), b.state)).toMatchObject({ error: "STATE_INVALID" });
    const c = await flows.start("yandex", "ru", undefined) as { state: string };
    now += 11 * 60_000;
    expect(await flows.callback(new URLSearchParams({ state: c.state, code: "C" }), c.state)).toMatchObject({ error: "STATE_INVALID" });
  });
  it("a refusal at the provider, a provider that fails, and a profile with no user id", async () => {
    const flows = new SocialFlows(KEYS, provider({}).fetch);
    const a = await flows.start("yandex", "ru", undefined) as { state: string };
    expect(await flows.callback(new URLSearchParams({ state: a.state, error: "access_denied" }), a.state)).toEqual({ error: "DENIED", origin: "https://molva.example" });
    const b = await flows.start("yandex", "ru", undefined) as { state: string };
    expect(await flows.callback(new URLSearchParams({ state: b.state, code: "C" }), b.state)).toMatchObject({ error: "PROVIDER_FAILED" });
    const anon = new SocialFlows(KEYS, provider({ "https://oauth.yandex.ru/token": { access_token: "T" }, "https://login.yandex.ru/info": { login: "nobody" } }).fetch);
    const c = await anon.start("yandex", "ru", undefined) as { state: string };
    expect(await anon.callback(new URLSearchParams({ state: c.state, code: "C" }), c.state)).toMatchObject({ error: "NO_USER_ID" });
  });
  it("a handoff after its two minutes, and a start with nowhere to come back to", async () => {
    let now = 1_000_000;
    const flows = new SocialFlows(KEYS, good().fetch, () => now);
    const a = await flows.start("yandex", "ru", undefined) as { state: string };
    const out = await flows.callback(new URLSearchParams({ state: a.state, code: "C" }), a.state) as { redirect: string };
    const code = out.redirect.split("handoff=")[1]!;
    expect(flows.handoff(code)).toBeTruthy();
    now += 3 * 60_000;
    expect(flows.handoff(code)).toBeUndefined();
    expect(await new SocialFlows({ ...KEYS, PUBLIC_URL: "", NODE_ENV: "production" }, good().fetch).start("yandex", "ru", "https://evil.example")).toEqual({ error: "PUBLIC_URL_NOT_SET" });
    expect(await new SocialFlows({ PUBLIC_URL: "https://molva.example" }, good().fetch).start("yandex", "ru", undefined)).toEqual({ error: "PROVIDER_NOT_CONFIGURED" });
  });
});

describe("sign-in through the API (stand-in provider)", () => {
  let srv: Server, base = "";
  const stores = makeStores();
  const saved = { stub: process.env.SOCIAL_STUB, url: process.env.PUBLIC_URL, region: process.env.REGION };
  beforeAll(async () => {
    process.env.SOCIAL_STUB = "1"; process.env.PUBLIC_URL = "https://molva.example"; delete process.env.REGION;
    const api = apiFor(stores, {}, serverIdentity());
    srv = await new Promise<Server>((resolve) => { const s = api.listen(0, "127.0.0.1", () => resolve(s)); });
    const addr = srv.address();
    base = `http://127.0.0.1:${typeof addr === "object" && addr ? addr.port : 0}`;
  });
  afterAll(async () => {
    for (const [k, v] of [["SOCIAL_STUB", saved.stub], ["PUBLIC_URL", saved.url], ["REGION", saved.region]] as const) { if (v === undefined) delete process.env[k]; else process.env[k] = v; }
    await new Promise((r) => srv.close(r));
  });
  const post = async (path: string, body: unknown) => { const r = await fetch(base + path, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) }); return { status: r.status, body: (await r.json()) as any, cookie: (r.headers.get("set-cookie") ?? "").split(";")[0]! }; };
  /** start → the stand-in page → callback; returns the handoff the app would receive */
  const signIn = async (provider: string, withCookie = true) => {
    const started = await post("/auth/social/start", { provider, region: "ru" });
    const state = new URL(started.body.authorizeUrl).searchParams.get("state")!;
    const r = await fetch(`${base}/auth/social/callback?${new URLSearchParams({ state, code: `stub-${provider}` })}`, { redirect: "manual", headers: withCookie ? { cookie: started.cookie } : {} });
    return { status: r.status, location: r.headers.get("location") ?? "", started };
  };

  it("lists the services, and shows a stand-in page that says what it is", async () => {
    expect((await (await fetch(`${base}/auth/social/providers`)).json() as any).providers.map((p: any) => p.id)).toEqual(["vk", "yandex", "mailru", "onlygames"]);
    expect((await post("/auth/social/start", { provider: "facebook", region: "ru" })).body.error).toBe("BAD_PROVIDER");
    const started = await post("/auth/social/start", { provider: "vk", region: "ru" });
    expect(started.cookie).toMatch(/^saitory_social=[\w-]{20,}$/);
    expect(started.body.authorizeUrl).toMatch(/^https:\/\/molva\.example\/api\/auth\/social\/stub\?/);
    const page = await fetch(`${base}/auth/social/stub?${new URL(started.body.authorizeUrl).searchParams}`);
    expect(page.headers.get("content-type")).toContain("text/html");
    expect(await page.text()).toContain("учебная заглушка");
    expect((await fetch(`${base}/auth/social/stub?provider=vk&state=nope`)).status).toBe(404);
  });
  it("asks a new person for the year of birth, makes an adult's account, and signs them in the next time without asking", async () => {
    const first = await signIn("yandex");
    expect(first.status).toBe(302);
    const handoff = new URL(first.location.replace("/#/", "/")).searchParams.get("handoff")!;
    expect((await post("/auth/social/finish", { handoff })).body).toEqual({ needs: "birthYear", name: "Демо Яндекс ID", provider: "yandex" });
    expect((await post("/auth/social/finish", { handoff, birthYear: 1800 })).body.error).toBe("BAD_BIRTH_YEAR");
    const done = await post("/auth/social/finish", { handoff, birthYear: 1999 });
    expect(done.status).toBe(200);
    expect(done.body.user).toMatchObject({ displayName: "Демо Яндекс ID", regionCode: "ru", createdVia: "yandex" });
    const me = await (await fetch(`${base}/me`, { headers: { authorization: `Bearer ${done.body.token}` } })).json() as any;
    expect(me.user.id).toBe(done.body.user.id);
    // the handoff worked once
    expect((await post("/auth/social/finish", { handoff, birthYear: 1999 })).body.error).toBe("HANDOFF_INVALID");
    const again = await signIn("yandex");
    const back = await post("/auth/social/finish", { handoff: new URL(again.location.replace("/#/", "/")).searchParams.get("handoff") });
    expect(back.body.user.id).toBe(done.body.user.id);
  });
  it("does not open an account for someone under 18, and does not let them answer twice", async () => {
    const r = await signIn("vk");
    const handoff = new URL(r.location.replace("/#/", "/")).searchParams.get("handoff")!;
    const year = new Date().getUTCFullYear() - 15;
    expect((await post("/auth/social/finish", { handoff, birthYear: year })).body.error).toBe("AGE_RESTRICTED");
    expect((await post("/auth/social/finish", { handoff, birthYear: 1990 })).body.error).toBe("HANDOFF_INVALID");
  });
  it("refuses a callback that does not come from the browser that started", async () => {
    const r = await signIn("mailru", false);
    expect(r.status).toBe(302);
    expect(r.location).toBe("https://molva.example/#/social?error=STATE_MISMATCH");
  });
  it("keeps the provider's e-mail from opening somebody's e-mail account", async () => {
    // an e-mail account with the address the stand-in OnlyGames profile carries
    const reg = await post("/auth/register", { region: "ru", email: "onlygames.demo@example.org", displayName: "Owner", password: "owner-pass-123", birthYear: 1985 });
    expect(reg.status).toBeLessThan(300);
    const r = await signIn("onlygames");
    const done = await post("/auth/social/finish", { handoff: new URL(r.location.replace("/#/", "/")).searchParams.get("handoff"), birthYear: 1992 });
    expect(done.body.user.id).not.toBe(reg.body.user.id);
    expect(done.body.user.createdVia).toBe("onlygames");
  });
});
