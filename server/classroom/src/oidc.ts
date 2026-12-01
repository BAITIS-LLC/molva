import crypto from "node:crypto";

/**
 * Real OIDC id_token verification (DEBT lessons#13 — was stub-only).
 * Provider config comes from env: OIDC_<PROVIDER>_ISSUER, OIDC_<PROVIDER>_JWKS,
 * OIDC_<PROVIDER>_AUD (client id). No config ⇒ the route stays 501 — never
 * silently falls back to trusting the body.
 */

export interface OidcProviderCfg { issuer: string; jwksUri: string; audience: string }

export function providerCfgFromEnv(provider: string): OidcProviderCfg | undefined {
  if (!/^[a-z0-9_-]+$/i.test(provider)) return undefined;
  const p = provider.toUpperCase().replace(/-/g, "_");
  const issuer = process.env[`OIDC_${p}_ISSUER`], jwksUri = process.env[`OIDC_${p}_JWKS`], audience = process.env[`OIDC_${p}_AUD`];
  return issuer && jwksUri && audience ? { issuer, jwksUri, audience } : undefined;
}

// ---------- JWKS (cached) ----------
const jwksCache = new Map<string, { at: number; keys: crypto.JsonWebKey[] }>();
const jwksReloadedAt = new Map<string, number>(); // rate-limit forced reloads
const JWKS_TTL_MS = 10 * 60_000;
const JWKS_RELOAD_MIN_MS = 30_000;
const JWKS_FETCH_TIMEOUT_MS = 5_000;

async function fetchJwks(uri: string, forceReload = false): Promise<crypto.JsonWebKey[]> {
  const hit = jwksCache.get(uri);
  if (hit && !forceReload && Date.now() - hit.at < JWKS_TTL_MS) return hit.keys;
  if (forceReload) {
    const last = jwksReloadedAt.get(uri) ?? 0;
    if (Date.now() - last < JWKS_RELOAD_MIN_MS && hit) return hit.keys; // one reload per window max
    jwksReloadedAt.set(uri, Date.now());
  }
  const r = await fetch(uri, { signal: AbortSignal.timeout(JWKS_FETCH_TIMEOUT_MS) });
  if (!r.ok) throw new Error("JWKS_FETCH_FAILED");
  const doc = (await r.json()) as { keys?: crypto.JsonWebKey[] };
  const keys = doc.keys ?? [];
  jwksCache.set(uri, { at: Date.now(), keys });
  return keys;
}

/** test hook — a fresh server shouldn't reuse another issuer's cache */
export function clearJwksCache() { jwksCache.clear(); jwksReloadedAt.clear(); }

// ---------- JWT ----------
const b64u = (s: string) => Buffer.from(s.replace(/-/g, "+").replace(/_/g, "/"), "base64");

export interface OidcClaims { sub: string; email?: string; emailVerified?: boolean; name?: string; nonce?: string }

/** Verify an id_token: signature (RS256/EdDSA) + iss/aud/exp + optional nonce. Throws coded errors. */
export async function verifyIdToken(cfg: OidcProviderCfg, idToken: string, expectedNonce?: string): Promise<OidcClaims> {
  const parts = idToken.split(".");
  if (parts.length !== 3) throw new Error("INVALID_TOKEN");
  let header: { alg?: string; kid?: string }, claims: Record<string, unknown>;
  try {
    header = JSON.parse(b64u(parts[0]!).toString("utf8"));
    claims = JSON.parse(b64u(parts[1]!).toString("utf8"));
  } catch { throw new Error("INVALID_TOKEN"); }

  const alg = header.alg === "EdDSA" ? null : header.alg === "RS256" ? "RSA-SHA256" : "__unsupported__";
  if (alg === "__unsupported__") throw new Error("INVALID_TOKEN");
  const wantKty = header.alg === "EdDSA" ? "OKP" : "RSA";
  const keyFits = (k: crypto.JsonWebKey) =>
    k.kty === wantKty && (k.use === undefined || k.use === "sig") &&
    (k.kid === header.kid || (jwksKeyCount === 1 && !header.kid));
  let jwksKeyCount = 0;
  let keys = await fetchJwks(cfg.jwksUri);
  jwksKeyCount = keys.length;
  let jwk = keys.find(keyFits);
  if (!jwk) {
    // unknown kid → provider may have rotated: one forced reload (rate-limited), then give up
    keys = await fetchJwks(cfg.jwksUri, true);
    jwksKeyCount = keys.length;
    jwk = keys.find(keyFits);
  }
  if (!jwk) throw new Error("INVALID_TOKEN");
  const ok = crypto.verify(alg, Buffer.from(`${parts[0]}.${parts[1]}`), crypto.createPublicKey({ key: jwk, format: "jwk" }), b64u(parts[2]!));
  if (!ok) throw new Error("INVALID_TOKEN");

  if (claims.iss !== cfg.issuer) throw new Error("BAD_ISSUER");
  const aud = Array.isArray(claims.aud) ? claims.aud : [claims.aud];
  if (!aud.includes(cfg.audience)) throw new Error("BAD_AUDIENCE");
  const now = Date.now();
  if (typeof claims.exp !== "number" || claims.exp * 1000 < now) throw new Error("TOKEN_EXPIRED");
  if (typeof claims.nbf === "number" && claims.nbf * 1000 > now + 60_000) throw new Error("TOKEN_NOT_YET_VALID");
  if (typeof claims.iat === "number" && claims.iat * 1000 > now + 60_000) throw new Error("TOKEN_NOT_YET_VALID");
  if (expectedNonce !== undefined && claims.nonce !== expectedNonce) throw new Error("BAD_NONCE");
  if (typeof claims.sub !== "string" || !claims.sub) throw new Error("INVALID_TOKEN");
  return { sub: claims.sub,
    ...(typeof claims.email === "string" ? { email: claims.email } : {}),
    ...(claims.email_verified === true ? { emailVerified: true } : {}),
    ...(typeof claims.name === "string" ? { name: claims.name } : {}) };
}
