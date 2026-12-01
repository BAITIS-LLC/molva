import { checkServerUrl, classServerClient, type DeviceConfig, type FetchLike } from "./client";
import { localJournal, makeJournal } from "./journal";
import { decideUpdate } from "./update";

/**
 * muse #81 🔴: the packaged app wires the REAL verification path, not stubs.
 * - verifyFn: async Tauri invoke → Rust ed25519 (a Promise is NOT a boolean —
 *   the old `invoke(...) as unknown as boolean` made every check pass).
 * - transport: Rust `http_request` (reqwest) — a self-signed LAN cert can't
 *   pass a WebView TLS check; trust comes from the signed responses, not CA.
 * - journal: persisted to localStorage; loaded events stay pending.
 * - update: latest → decideUpdate against the bundled publisher keyring.
 */
declare const __TAURI__: { core?: { invoke<T>(cmd: string, args?: object): Promise<T> } } | undefined;
const invoke = <T>(cmd: string, args?: object) => {
  const t = (globalThis as { __TAURI__?: typeof __TAURI__ }).__TAURI__;
  if (!t?.core?.invoke) return Promise.reject(new Error("not tauri"));
  return t.core.invoke<T>(cmd, args);
};

const el = (id: string) => document.getElementById(id)!;
const isTauri = () => !!(globalThis as { __TAURI__?: { core?: unknown } }).__TAURI__?.core;

/** 🔴 claude #96 + claude/muse #101: TLS cert pinning + origin bound — decided
 *  ENTIRELY in Rust. The WebView passes only url/method/headers/body; the
 *  paired origin and cert pin come from the on-disk config inside Rust, so an
 *  injected script has no parameters to lie about. The device token is
 *  injected by Rust from the keystore — JS never holds it. */
const rustFetch: FetchLike = async (url, init = {}) => {
  const r = await invoke<{ status: number; headers: [string, string][]; body: string; certFingerprint?: string | null }>(
    "http_request",
    { url, method: init.method ?? "GET", headers: init.headers ?? {}, body: init.body ?? null },
  );
  const h = new Map(r.headers.map(([k, v]) => [k.toLowerCase(), v]));
  return { status: r.status, headers: { get: (n) => h.get(n.toLowerCase()) ?? null }, json: async () => JSON.parse(r.body || "{}") };
};
const fetchFn: FetchLike = isTauri() ? rustFetch : (fetch as unknown as FetchLike);

/** Async on purpose (VerifyFn) — never a casted Promise. */
const verifyFn = async (pub: string, signed: string, sig: string) =>
  invoke<boolean>("verify_manifest", { pubkeyB64: pub, signed, signatureHex: sig }).catch(() => false);

const loadCfg = async (): Promise<DeviceConfig | null> =>
  invoke<DeviceConfig | null>("load_device_config").catch(() => null);
// NOTE: no config-write invoke exists — claude/muse #101: config is written
// ONLY inside the Rust `pair` command after its verified ceremony.

/** Same canonicalization the server uses to sign bundles (sorted object keys). */
const canon = (v: unknown): string =>
  JSON.stringify(v, (_k, x) => (x && typeof x === "object" && !Array.isArray(x)
    ? Object.fromEntries(Object.entries(x).sort(([a], [b]) => a.localeCompare(b))) : x));

async function main() {
  const out = el("out");
  const log = (s: string) => { out.textContent += `${s}\n`; };
  const cfg = await loadCfg();
  const cli = (base: string) => classServerClient(base, fetchFn, verifyFn); // one honest client — real verifyFn everywhere
  if (cfg && !cfg.serverCertFingerprint) {
    // muse #101: pre-pinning installs must RE-PAIR — never a silent TOFU re-pin
    // on first contact. Show the pairing screen again instead of the console.
    el("paired").setAttribute("style", "display:none");
    el("pairing").setAttribute("style", "display:block");
    log("⚠ this pairing predates TLS pinning — re-pair with a fresh code (the device will refuse requests until then)");
  } else if (cfg) {
    el("paired").setAttribute("style", "display:block");
    el("pairing").setAttribute("style", "display:none");
    log(`paired: ${cfg.deviceId} @ ${cfg.serverUrl}`);
    log(`server fingerprint: ${cfg.serverFingerprint}`); // full fp — teacher can re-verify TOFU at any time
    log(`device fingerprint: ${cfg.pubkeyFingerprint}`);
  }
  const pairedCfg = cfg && cfg.serverCertFingerprint ? cfg : null;
  el("pairBtn").onclick = async () => {
    const serverUrl = (el("serverUrl") as HTMLInputElement).value.replace(/\/$/, "");
    const code = (el("code") as HTMLInputElement).value.trim().toUpperCase();
    const expectedCertShort = ((el("certShort") as HTMLInputElement).value.trim() || null) as string | null;
    if (!checkServerUrl(serverUrl)) { log("refused: only https:// (or loopback for dev)"); return; }
    // claude/muse #101 🔴: the WHOLE ceremony runs inside Rust — identity fetch,
    // teacher-verified short cert fingerprint check (🟡, shown on the class
    // screen next to the code), pair POST, config write. JS injects nothing.
    try {
      const r = await invoke<{ deviceId: string; serverFingerprint: string; certShort: string }>(
        "pair",
        { serverUrl, code, name: "student-pc", expectedCertShort },
      );
      log(`server fingerprint: ${r.serverFingerprint}`);
      log(`paired → ${r.deviceId}; TLS cert ${r.certShort} pinned`);
      location.reload();
    } catch (e) { log(`pair failed: ${e instanceof Error ? e.message : String(e)}`); }
  };
  const store = localJournal();
  const journal = makeJournal(store.load, store.save); // persisted — offline work survives restarts (muse #81 🟠)
  el("pushBtn").onclick = async () => {
    if (!pairedCfg) return;
    const pending = journal.pending();
    if (!pending.length) { log("journal empty — nothing to push"); return; }
    try {
      const r = await cli(pairedCfg.serverUrl).push(pairedCfg, pending); // real verifyFn — token never leaves Rust
      if (r.status === 200) { journal.markSent(pending.map((e) => e.id)); log(`pushed ${pending.length} → journal ${r.body.journalSize}`); }
      else log(`push failed ${r.status} — kept for next sync`);
    } catch (e) { log(`push refused: ${e instanceof Error ? e.message : String(e)}`); }
  };
  el("latestBtn").onclick = async () => {
    if (!pairedCfg) return;
    let r: Awaited<ReturnType<ReturnType<typeof cli>["latest"]>>;
    try {
      r = await cli(pairedCfg.serverUrl).latest(pairedCfg); // signed response verified against the pinned key
    } catch (e) { log(`latest refused: ${e instanceof Error ? e.message : String(e)}`); return; }
    if (r.status !== 200) { log(`latest: ${r.status} ${JSON.stringify(r.body)}`); return; }
    // muse #81 🟠: actually decide — verify the bundle against the PUBLISHER
    // keyring (not the server key), then install/rollback only signed versions
    const pubKeys = await fetch("publisher-keys.json").then((x) => x.json()).catch(() => ({})) as Record<string, string>;
    const verifyPkg = (pkg: { packageUri: string; manifest: Record<string, unknown> }, keyId: string, sig: string) => {
      const key = pubKeys[keyId];
      return key ? verifyFn(key, canon(pkg), sig) : Promise.resolve(false);
    };
    const latest = r.body.latest as import("./client").LatestBundle;
    const installed = localStorage.getItem("saitory.bundle.version");
    const dec = await decideUpdate(installed, latest, [], (p, k, s) => verifyPkg(p, k, s));
    log(`update decision: ${dec.action} → ${dec.version}`);
    if (dec.action === "install" || dec.action === "rollback") localStorage.setItem("saitory.bundle.version", dec.version);
  };
}
main();
