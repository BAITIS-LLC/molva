/**
 * S-3: PC-app LAN client for the class server (S-2 /classserver API).
 * Trust model (claude #80/#81 🔴): the PC pins the server fingerprint at
 * pairing (TOFU — the teacher compares it with the fingerprint on the server
 * screen). Before any request carrying credentials, the PC challenges the
 * server (random nonce → signature) so a rogue server never sees the token.
 * Every response is signed over `method|path|nonce|fingerprint|sha256(body)`
 * and MUST verify against the pinned key; non-HTTPS hosts are refused except
 * loopback (dev).
 */
export interface DeviceConfig { serverUrl: string; deviceId: string; /** always "" over the invoke boundary — claude/muse #101: Rust injects the credential itself, JS never holds it */ token: string; pubkeyFingerprint: string; serverFingerprint: string; serverPubkeyB64: string; /** TLS cert fingerprint pinned at pairing (TOFU); absent on pre-pin installs → RE-PAIR required (Rust refuses, no silent re-pin) */ serverCertFingerprint?: string }
export interface LatestBundle { id: string; version: string; packageUri: string; manifest: Record<string, unknown>; keyId: string; signature: string }

export interface FetchLike { (url: string, init?: { method?: string; headers?: Record<string, string>; body?: string }): Promise<{ status: number; headers: { get(n: string): string | null }; json(): Promise<unknown> }> }
/** muse #81 🔴: verify may be async (Tauri invoke) — callers MUST await it.
 *  A Promise cast to boolean is always truthy, which is exactly the bug that
 *  silently disabled verification in the packaged app. */
export type VerifyFn = (pubkeyDerB64: string, signed: string, signatureHex: string) => boolean | Promise<boolean>;

/** Only https:// is allowed off-loopback — a rogue HTTP host gets no traffic. */
export function checkServerUrl(url: string): string | null {
  let u: URL;
  try { u = new URL(url); } catch { return null; }
  if (u.protocol === "https:") return u.origin;
  if (u.protocol === "http:" && ["localhost", "127.0.0.1", "::1"].includes(u.hostname)) return u.origin;
  return null; // plain http:// to a LAN host = refused
}

const isLoop = (u: URL) => ["localhost", "127.0.0.1", "::1"].includes(u.hostname);
const newNonce = () => [...crypto.getRandomValues(new Uint8Array(16))].map((x) => x.toString(16).padStart(2, "0")).join("");
const sha256Hex = async (s: string) => [...new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s)))].map((x) => x.toString(16).padStart(2, "0")).join("");

export function classServerClient(base: string, fetchFn: FetchLike = fetch as unknown as FetchLike, verifyFn?: VerifyFn) {
  /** Fail closed: without a verify function only loopback (dev) may proceed —
   *  a remote address gets SERVER_UNVERIFIABLE before any credential leaves. */
  const loop = isLoop(new URL(base));
  /** Every request carries a fresh nonce the server must fold into its signature. */
  const j = async (method: string, path: string, init?: { headers?: Record<string, string>; body?: string }) => {
    const nonce = newNonce();
    const headers = { ...(init?.headers ?? {}), "x-request-nonce": nonce };
    const r = await fetchFn(`${base}${path}`, { method, ...init, headers });
    const text = JSON.stringify(await r.json());
    // real sha256 over the canonical body — matches the server's signed payload
    return { status: r.status, headers: r.headers, body: JSON.parse(text) as Record<string, unknown>, bodyHash: await sha256Hex(text), nonce, method, path };
  };
  /** Verify a signed response: pinned fingerprint + sig over method|path|nonce|fp|sha256(body). */
  const checkSig = async (cfg: DeviceConfig, r: { headers: { get(n: string): string | null }; bodyHash: string; nonce: string; method: string; path: string }) => {
    if (!verifyFn) return loop; // no verifier ⇒ only loopback is trusted
    const fp = r.headers.get("x-server-fingerprint"), sig = r.headers.get("x-server-signature");
    if (fp !== cfg.serverFingerprint || !sig) return false; // wrong key ⇒ rogue or MITM
    return await verifyFn(cfg.serverPubkeyB64, `${r.method}|${r.path}|${r.nonce}|${fp}|${r.bodyHash}`, sig);
  };
  /** Prove the server holds the pinned key before we send it credentials. Returns false ⇒ 451. */
  const verifyServer = async (cfg: DeviceConfig): Promise<"ok" | "bad" | "noVerify"> => {
    if (!verifyFn) return loop ? "ok" : "noVerify";
    const nonce = newNonce();
    const r = await j("POST", "/classserver/challenge", { headers: { "content-type": "application/json" }, body: JSON.stringify({ nonce }) });
    const b = r.body as { fingerprint?: string; signature?: string };
    if (r.status !== 200 || b.fingerprint !== cfg.serverFingerprint || !b.signature) return "bad";
    return (await verifyFn(cfg.serverPubkeyB64, `challenge|${nonce}`, b.signature)) ? "ok" : "bad";
  };
  const bad: { status: number; body: Record<string, unknown> } = { status: 451, body: { error: "BAD_SERVER_SIGNATURE" } };
  const unverifiable: { status: number; body: Record<string, unknown> } = { status: 451, body: { error: "SERVER_UNVERIFIABLE" } };
  const gate = (v: "ok" | "bad" | "noVerify") => (v === "noVerify" ? unverifiable : bad);
  return {
    pair: async (code: string, name: string, pubkeyFingerprint: string) => {
      // pairing establishes the pin (TOFU); the code is one-time and teacher-confirmed, so no prior challenge is possible —
      // but without any verifier the code still never leaves for a remote host
      if (!verifyFn && !loop) return unverifiable;
      return j("POST", "/classserver/pair", { headers: { "content-type": "application/json" }, body: JSON.stringify({ code, name, pubkeyFingerprint }) });
    },
    identity: () => j("GET", "/classserver/identity"),
    latest: async (cfg: DeviceConfig) => {
      const v = await verifyServer(cfg);
      if (v !== "ok") return gate(v); // challenge BEFORE the token leaves the device
      const r = await j("GET", "/classserver/packages/latest", { headers: { "x-device-token": cfg.token } });
      return r.status === 200 && !(await checkSig(cfg, r)) ? { ...r, ...bad } : r;
    },
    push: async (cfg: DeviceConfig, events: object[]) => {
      const v = await verifyServer(cfg);
      if (v !== "ok") return gate(v);
      const r = await j("POST", "/classserver/sync/push", { headers: { "content-type": "application/json", "x-device-token": cfg.token }, body: JSON.stringify({ events }) });
      return !(await checkSig(cfg, r)) ? { ...r, ...bad } : r;
    },
    pull: async (cfg: DeviceConfig) => {
      const v = await verifyServer(cfg);
      if (v !== "ok") return gate(v);
      const r = await j("GET", "/classserver/sync/pull", { headers: { "x-device-token": cfg.token } });
      return !(await checkSig(cfg, r)) ? { ...r, ...bad } : r;
    },
  };
}
export { isLoop };
