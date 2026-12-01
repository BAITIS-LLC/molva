/**
 * Sign-in with an account the person already has: VK ID, Yandex ID, Mail.ru, OnlyGames.
 *
 * These are OAuth 2.0 authorization-code providers, not OpenID Connect ones: there is
 * no signed id_token to verify in the browser, so the server runs the whole exchange.
 *
 *   1. POST /auth/social/start      → the provider's authorize URL (state + PKCE made here)
 *   2. the person signs in at the provider, which sends the browser to
 *      GET  /auth/social/callback   → code exchanged, profile read, a one-time handoff made;
 *                                     the browser goes back to the app at /#/social?handoff=…
 *   3. POST /auth/social/finish     → a session. A new account needs the year of birth
 *                                     first: self-registration is for adults, and a
 *                                     provider's birthday is not relied on.
 *
 * What protects the flow:
 *  - `state` is random, single-use, expires in ten minutes, and is also set as an
 *    HttpOnly cookie in the browser that started: a callback from any other browser
 *    is refused (login CSRF).
 *  - PKCE (S256) wherever the provider supports it.
 *  - The account key is (provider, provider's user id). An e-mail from a provider never
 *    signs anyone into an existing e-mail account.
 *  - The handoff is random, single-use, two minutes, and travels in the URL fragment,
 *    which browsers do not send to servers.
 *  - Where the browser is sent back to is PUBLIC_URL, never a value from the request
 *    (outside production the request's own Origin is accepted, for local work).
 *
 * A provider is offered only when its keys are set:
 *   VK ID      SOCIAL_VK_CLIENT_ID (+ SOCIAL_VK_SERVICE_TOKEN: VK asks a server-side app for
 *              its service key on the exchange, and for the server's IP in the app settings)
 *   Yandex ID  SOCIAL_YANDEX_CLIENT_ID + _SECRET
 *   Mail.ru    SOCIAL_MAILRU_CLIENT_ID + _SECRET for an OAuth Mail app that already exists.
 *              Without them, Mail.ru sign-in goes through VK ID (authorize?provider=mail_ru),
 *              which is where Mail.ru's own documentation sends new integrations; the
 *              account is then a VK ID account.
 *   OnlyGames  SOCIAL_ONLYGAMES_CLIENT_ID + _SECRET + _AUTHORIZE_URL + _TOKEN_URL + _USERINFO_URL.
 *              Its account system (OnlyID) gives the addresses and an SDK to partners; there
 *              is no public documentation, so nothing about it is built in here.
 * SOCIAL_STUB=1 (never in production) offers all four against a stand-in consent page,
 * so the flow can be tried without keys.
 *
 * Endpoints as documented in November 2026: id.vk.ru (VK ID moved from id.vk.com),
 * oauth.yandex.ru + login.yandex.ru, and Mail.ru's discovery document at account.mail.ru.
 */
import crypto from "node:crypto";

export type SocialId = "vk" | "yandex" | "mailru" | "onlygames";
export const SOCIAL_IDS: readonly SocialId[] = ["vk", "yandex", "mailru", "onlygames"];
export const SOCIAL_LABELS: Record<SocialId, string> = { vk: "VK ID", yandex: "Яндекс ID", mailru: "Mail.ru", onlygames: "OnlyGames" };
export const isSocialId = (v: unknown): v is SocialId => typeof v === "string" && (SOCIAL_IDS as readonly string[]).includes(v);

export interface SocialProfile { sub: string; email: string; name: string }
type Env = Record<string, string | undefined>;
type Fetch = (url: string, init?: { method?: string; headers?: Record<string, string>; body?: string }) => Promise<{ ok: boolean; status: number; json(): Promise<unknown> }>;

interface Config { clientId: string; clientSecret: string; authorizeUrl: string; tokenUrl: string; userInfoUrl: string; scope: string }
const str = (v: unknown) => (typeof v === "string" ? v : typeof v === "number" ? String(v) : "");
const httpsUrl = (v: string | undefined) => { try { return v && new URL(v).protocol === "https:" ? v : ""; } catch { return ""; } };

export const stubOn = (env: Env) => env.SOCIAL_STUB === "1" && env.NODE_ENV !== "production";

/** The provider's endpoints and this deployment's keys; null when the provider is not set up. */
export function socialConfig(id: SocialId, env: Env): Config | null {
  const up = id.toUpperCase();
  const clientId = env[`SOCIAL_${up}_CLIENT_ID`] ?? "", clientSecret = env[`SOCIAL_${up}_CLIENT_SECRET`] ?? "";
  if (!clientId) return null;
  if (id === "vk") return { clientId, clientSecret: env.SOCIAL_VK_SERVICE_TOKEN ?? "", authorizeUrl: "https://id.vk.ru/authorize", tokenUrl: "https://id.vk.ru/oauth2/auth", userInfoUrl: "https://id.vk.ru/oauth2/user_info", scope: "vkid.personal_info email" };
  if (!clientSecret) return null;
  if (id === "yandex") return { clientId, clientSecret, authorizeUrl: "https://oauth.yandex.ru/authorize", tokenUrl: "https://oauth.yandex.ru/token", userInfoUrl: "https://login.yandex.ru/info?format=json", scope: "login:email login:info" };
  // Mail.ru: what its documentation shows; the live addresses are read from its discovery document
  if (id === "mailru") return { clientId, clientSecret, authorizeUrl: "https://oauth.mail.ru/login", tokenUrl: "https://oauth.mail.ru/token", userInfoUrl: "https://oauth.mail.ru/api/v1/oidc/userinfo", scope: "openid email profile" };
  // OnlyGames: its endpoints come from the deployment, as the service gives them to the league
  const authorizeUrl = httpsUrl(env.SOCIAL_ONLYGAMES_AUTHORIZE_URL), tokenUrl = httpsUrl(env.SOCIAL_ONLYGAMES_TOKEN_URL), userInfoUrl = httpsUrl(env.SOCIAL_ONLYGAMES_USERINFO_URL);
  if (!authorizeUrl || !tokenUrl || !userInfoUrl) return null;
  return { clientId, clientSecret, authorizeUrl, tokenUrl, userInfoUrl, scope: env.SOCIAL_ONLYGAMES_SCOPE ?? "openid profile email" };
}

/** Mail.ru without an OAuth Mail app of its own goes through VK ID, as Mail.ru's documentation says for new sign-ins. */
const mailViaVk = (env: Env) => !socialConfig("mailru", env) && !!socialConfig("vk", env);
/** Who runs the exchange for a button: the provider itself, or VK ID standing in for Mail.ru. */
const exchangeOf = (id: SocialId, env: Env): SocialId => (id === "mailru" && mailViaVk(env) ? "vk" : id);

export function listSocial(env: Env): { id: SocialId; label: string }[] {
  return SOCIAL_IDS.filter((id) => stubOn(env) || socialConfig(exchangeOf(id, env), env)).map((id) => ({ id, label: SOCIAL_LABELS[id] }));
}

const MAILRU_DISCOVERY = "https://account.mail.ru/.well-known/openid-configuration";
const mailHost = (v: unknown) => { try { const u = new URL(String(v)); return u.protocol === "https:" && /(^|\.)mail\.ru$/.test(u.hostname) ? u.toString() : ""; } catch { return ""; } };

/** Where the app lives, as the browser sees it. */
export function publicOrigin(env: Env, requestOrigin: string | undefined): string | null {
  const fixed = (env.PUBLIC_URL ?? "").replace(/\/+$/, "");
  if (fixed) return /^https?:\/\/[^/]+$/.test(fixed) ? fixed : null;
  if (env.NODE_ENV === "production") return null; // never from the request in production
  return requestOrigin && /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(requestOrigin) ? requestOrigin : null;
}
/** The API as the browser reaches it: under /api on the app's origin unless told otherwise. */
export const apiBase = (env: Env, origin: string) => (env.SOCIAL_API_BASE ?? `${origin}/api`).replace(/\/+$/, "");

/** `provider` is who runs the exchange and whose user id keys the account; `button` is what the person pressed. */
interface Pending { provider: SocialId; button: SocialId; region: string; verifier: string; origin: string; cfg: Config | null; expiresAt: number }
export type Handoff =
  | { kind: "profile"; provider: SocialId; button: SocialId; profile: SocialProfile; region: string; expiresAt: number };

const PENDING_MS = 10 * 60_000, HANDOFF_MS = 2 * 60_000, MAX_OPEN = 5000;
const random = () => crypto.randomBytes(32).toString("base64url");
const challengeOf = (verifier: string) => crypto.createHash("sha256").update(verifier).digest("base64url");

/**
 * The flows in progress. They live in this process: a deployment with several API
 * instances needs sticky routing for /auth/social/*, or this map in shared storage.
 */
export class SocialFlows {
  private pending = new Map<string, Pending>();
  private handoffs = new Map<string, Handoff>();
  private mailru: { cfg: Config; at: number } | null = null;
  constructor(private env: Env, private fetch: Fetch, private now: () => number = Date.now) {}

  private sweep() {
    const t = this.now();
    for (const [k, v] of this.pending) if (v.expiresAt < t) this.pending.delete(k);
    for (const [k, v] of this.handoffs) if (v.expiresAt < t) this.handoffs.delete(k);
  }

  /** Mail.ru asks clients to read its addresses from the discovery document rather than keep them in code. */
  private async mailruConfig(base: Config): Promise<Config> {
    if (this.mailru && this.now() - this.mailru.at < 3600_000) return this.mailru.cfg;
    let cfg = base;
    try {
      const r = await this.fetch(MAILRU_DISCOVERY, { headers: { accept: "application/json" } });
      const d = (r.ok ? await r.json() : {}) as Record<string, unknown>;
      // only Mail.ru's own https hosts are taken from the document
      const a = mailHost(d.authorization_endpoint), t = mailHost(d.token_endpoint), u = mailHost(d.userinfo_endpoint);
      if (a && t && u) cfg = { ...base, authorizeUrl: a, tokenUrl: t, userInfoUrl: u };
    } catch { /* the documented addresses stay */ }
    this.mailru = { cfg, at: this.now() };
    return cfg;
  }

  /** Step 1: the URL to send the browser to, and the state to bind to it with a cookie. */
  async start(button: SocialId, region: string, requestOrigin: string | undefined): Promise<{ state: string; authorizeUrl: string } | { error: string }> {
    this.sweep();
    const provider = stubOn(this.env) ? button : exchangeOf(button, this.env);
    const origin = publicOrigin(this.env, requestOrigin);
    if (!origin) return { error: "PUBLIC_URL_NOT_SET" };
    if (this.pending.size >= MAX_OPEN) return { error: "TOO_MANY_FLOWS" };
    const state = random(), verifier = random();
    const redirectUri = `${apiBase(this.env, origin)}/auth/social/callback`;
    let authorizeUrl: string, cfg: Config | null = null;
    if (stubOn(this.env)) {
      authorizeUrl = `${apiBase(this.env, origin)}/auth/social/stub?${new URLSearchParams({ provider, state })}`;
    } else {
      cfg = socialConfig(provider, this.env);
      if (!cfg) return { error: "PROVIDER_NOT_CONFIGURED" };
      if (provider === "mailru") cfg = await this.mailruConfig(cfg);
      // PKCE (S256) everywhere: VK ID and Mail.ru require it, Yandex and OpenID providers accept it
      const q = new URLSearchParams({ response_type: "code", client_id: cfg.clientId, redirect_uri: redirectUri, scope: cfg.scope, state, code_challenge: challengeOf(verifier), code_challenge_method: "S256" });
      if (button === "mailru" && provider === "vk") q.set("provider", "mail_ru");
      authorizeUrl = `${cfg.authorizeUrl}?${q}`;
    }
    this.pending.set(state, { provider, button, region, verifier, origin, cfg, expiresAt: this.now() + PENDING_MS });
    return { state, authorizeUrl };
  }

  /** The stand-in consent page of SOCIAL_STUB: which flow it belongs to, or null. */
  stubFlow(state: string): { provider: SocialId } | null {
    const p = this.pending.get(state);
    return stubOn(this.env) && p && p.expiresAt >= this.now() ? { provider: p.provider } : null;
  }

  /**
   * Step 2: the provider sent the browser back. Burn the state, exchange the code, read the
   * profile, and make the handoff the app will finish with.
   */
  async callback(query: URLSearchParams, cookieState: string | undefined): Promise<{ redirect: string } | { error: string; origin: string | null }> {
    this.sweep();
    // VK ID documents both plain parameters and one `payload` parameter holding them as JSON
    const q = new URLSearchParams(query);
    try {
      const payload = JSON.parse(query.get("payload") ?? "null") as Record<string, unknown> | null;
      if (payload && typeof payload === "object") for (const k of ["code", "state", "device_id"]) if (!q.get(k) && typeof payload[k] === "string") q.set(k, payload[k] as string);
    } catch { /* not JSON: the plain parameters decide */ }
    const state = q.get("state") ?? "";
    const p = this.pending.get(state);
    if (!p) return { error: "STATE_INVALID", origin: null };
    this.pending.delete(state); // single use, whatever happens next
    if (!cookieState || cookieState !== state) return { error: "STATE_MISMATCH", origin: p.origin };
    const code = q.get("code") ?? "";
    if (q.get("error") || !code) return { error: "DENIED", origin: p.origin };
    let profile: SocialProfile;
    try {
      profile = stubOn(this.env) ? stubProfile(p.provider, code) : await this.readProfile(p, code, q);
    } catch (e) { return { error: (e as Error).message === "NO_USER_ID" ? "NO_USER_ID" : "PROVIDER_FAILED", origin: p.origin }; }
    const handoff = random();
    this.handoffs.set(handoff, { kind: "profile", provider: p.provider, button: p.button, profile, region: p.region, expiresAt: this.now() + HANDOFF_MS });
    return { redirect: `${p.origin}/#/social?handoff=${handoff}` };
  }

  /** Step 3 reads the handoff; it is burned by `consume` only once a session was issued. */
  handoff(code: string): Handoff | undefined { this.sweep(); return this.handoffs.get(code); }
  consume(code: string): void { this.handoffs.delete(code); }

  private async readProfile(p: Pending, code: string, q: URLSearchParams): Promise<SocialProfile> {
    const cfg = p.cfg ?? socialConfig(p.provider, this.env);
    if (!cfg) throw new Error("PROVIDER_NOT_CONFIGURED");
    const redirectUri = `${apiBase(this.env, p.origin)}/auth/social/callback`;
    const form = (o: Record<string, string>) => ({ method: "POST", headers: { "content-type": "application/x-www-form-urlencoded", accept: "application/json" }, body: new URLSearchParams(o).toString() });
    const post = async (url: string, o: Record<string, string>, headers: Record<string, string> = {}) => {
      const init = form(o);
      const r = await this.fetch(url, { ...init, headers: { ...init.headers, ...headers } });
      const body = (await r.json().catch(() => ({}))) as Record<string, unknown>;
      if (!r.ok || body.error) throw new Error("PROVIDER_FAILED");
      return body;
    };
    const get = async (url: string, headers: Record<string, string>) => {
      const r = await this.fetch(url, { headers: { accept: "application/json", ...headers } });
      const body = (await r.json().catch(() => ({}))) as Record<string, unknown>;
      if (!r.ok) throw new Error("PROVIDER_FAILED");
      return body;
    };
    const named = (first: unknown, last: unknown, fallback: unknown) => [str(first), str(last)].filter(Boolean).join(" ").trim() || str(fallback);
    const done = (sub: string, email: unknown, name: string): SocialProfile => {
      if (!sub) throw new Error("NO_USER_ID");
      return { sub, email: str(email).slice(0, 200), name: (name || SOCIAL_LABELS[p.provider]).slice(0, 80) };
    };

    if (p.provider === "vk") {
      // VK ID returns device_id with the code and wants it back, with the state, on the exchange;
      // a server-side app also sends its service key
      const tok = await post(cfg.tokenUrl, { grant_type: "authorization_code", code, code_verifier: p.verifier, client_id: cfg.clientId, device_id: q.get("device_id") ?? "", redirect_uri: redirectUri, state: q.get("state") ?? "", ...(cfg.clientSecret ? { service_token: cfg.clientSecret } : {}) });
      const info = await post(cfg.userInfoUrl, { access_token: str(tok.access_token), client_id: cfg.clientId });
      const u = (info.user ?? {}) as Record<string, unknown>;
      return done(str(u.user_id) || str(tok.user_id), u.email, named(u.first_name, u.last_name, ""));
    }
    if (p.provider === "yandex") {
      const tok = await post(cfg.tokenUrl, { grant_type: "authorization_code", code, client_id: cfg.clientId, client_secret: cfg.clientSecret, code_verifier: p.verifier });
      const u = await get(cfg.userInfoUrl, { authorization: `OAuth ${str(tok.access_token)}` });
      return done(str(u.id), u.default_email, str(u.real_name) || named(u.first_name, u.last_name, u.display_name ?? u.login));
    }
    if (p.provider === "mailru") {
      const basic = Buffer.from(`${cfg.clientId}:${cfg.clientSecret}`).toString("base64");
      const tok = await post(cfg.tokenUrl, { grant_type: "authorization_code", code, code_verifier: p.verifier, redirect_uri: redirectUri }, { authorization: `Basic ${basic}` });
      // OpenID Connect userinfo, asked by POST as Mail.ru's documentation shows
      const r = await this.fetch(cfg.userInfoUrl, { method: "POST", headers: { accept: "application/json", authorization: `Bearer ${str(tok.access_token)}` } });
      const u = (await r.json().catch(() => ({}))) as Record<string, unknown>;
      if (!r.ok) throw new Error("PROVIDER_FAILED");
      return done(str(u.sub), u.email, str(u.name) || named(u.given_name, u.family_name, u.nickname));
    }
    // OnlyGames, as a standard OAuth 2.0 / OpenID Connect provider: bearer token, OIDC-style fields
    const tok = await post(cfg.tokenUrl, { grant_type: "authorization_code", code, redirect_uri: redirectUri, client_id: cfg.clientId, client_secret: cfg.clientSecret, code_verifier: p.verifier });
    const u = await get(cfg.userInfoUrl, { authorization: `Bearer ${str(tok.access_token)}` });
    return done(str(u.sub) || str(u.id), u.email, str(u.name) || named(u.given_name, u.family_name, u.preferred_username ?? u.nickname ?? u.login));
  }
}

/** SOCIAL_STUB: one stand-in person for each provider. */
function stubProfile(provider: SocialId, code: string): SocialProfile {
  if (code !== `stub-${provider}`) throw new Error("PROVIDER_FAILED");
  return { sub: `demo-${provider}`, email: `${provider}.demo@example.org`, name: `Демо ${SOCIAL_LABELS[provider]}` };
}

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
/** The stand-in consent page: says plainly that it is not the real provider. */
export function stubPage(provider: SocialId, state: string, callbackUrl: string): string {
  const label = esc(SOCIAL_LABELS[provider]);
  return `<!doctype html><html lang="ru"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Демо-вход: ${label}</title>
<style>body{margin:0;min-height:100vh;display:grid;place-items:center;background:#17181D;color:#F5F5F7;font:16px/1.5 system-ui,sans-serif}main{max-width:420px;margin:16px;padding:28px;border:1px solid #343742;border-radius:16px;background:#20222A}h1{margin:0 0 8px;font-size:22px}p{color:#B9BBC6;margin:0 0 18px}button{font:inherit;font-weight:700;padding:12px 20px;border:0;border-radius:10px;background:#FF8347;color:#17181D;cursor:pointer;width:100%}a{color:#FFA070;display:block;text-align:center;margin-top:14px}</style></head>
<body><main><h1>Демо-вход: ${label}</h1>
<p>Это учебная заглушка, а не страница ${label}. Настоящий вход включается, когда в настройках сервера заданы ключи приложения этого сервиса.</p>
<form method="get" action="${esc(callbackUrl)}"><input type="hidden" name="state" value="${esc(state)}"><input type="hidden" name="code" value="stub-${provider}">
<button type="submit" data-testid="stub-continue">Продолжить как «Демо ${label}»</button></form>
<a href="${esc(callbackUrl)}?${esc(new URLSearchParams({ state, error: "access_denied" }).toString())}">Отмена</a></main></body></html>`;
}
