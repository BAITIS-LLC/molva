// S-3: student PC app (Tauri). Device Ed25519 key lives in the OS keystore
// (keyring → DPAPI on Windows, Keychain on macOS — shared school PCs can't
// read another user's credential); file fallback is owner-only 0600.
// muse #81: the device TOKEN lives in the same keystore (not plaintext json);
// verify_manifest accepts SPKI DER (44B) or raw 32B keys; a corrupt stored key
// regenerates instead of panicking.
// claude #96 post-review 🔴: danger_accept_invalid_certs WITHOUT a pin let a
// LAN MITM relay the challenge to the real server and read the token — the
// TLS cert is now pinned by SHA-256 fingerprint captured at pairing (TOFU,
// same trust model as the pinned Ed25519 key); http_request also refuses any
// URL outside the paired server origin (🟠).
// claude/muse #101 🔴: those anchors must NOT be decided by the WebView — an
// injected script could invoke http_request with its own allowed_origin /
// empty pin, or rewrite the saved config via save_device_config. Now Rust is
// the authority: http_request reads the paired origin + cert pin from the
// on-disk config itself (no such params exist), the whole pairing ceremony
// lives in the `pair` command (Rust makes the requests, checks the
// fingerprint, writes the config), and no generic config-save command is
// exposed at all. A config without a cert pin (paired before pinning existed)
// must RE-PAIR — http_request refuses it instead of silently re-pinning on
// first contact.
use ed25519_dalek::{Signature, Signer, SigningKey, VerifyingKey};
use rustls::client::danger::{HandshakeSignatureValid, ServerCertVerified, ServerCertVerifier};
use rustls::pki_types::{CertificateDer, ServerName, UnixTime};
use rustls::{ClientConfig, DigitallySignedStruct, SignatureScheme};
use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};
use std::fs;
use std::path::PathBuf;
use std::sync::{Arc, Mutex};
use tauri::Manager;

#[derive(Serialize, Deserialize, Clone)]
struct DeviceConfig {
    server_url: String,
    device_id: String,
    #[serde(default)]
    token: String, // kept in the OS keystore; device.json no longer carries it
    pubkey_fingerprint: String,
    server_fingerprint: String,
    server_pubkey_b64: String,
    /// TLS cert fingerprint pinned at pairing (TOFU); "" on installs paired
    /// before this field existed → first call re-pins (same window as pairing)
    #[serde(default)]
    server_cert_fingerprint: String,
}

fn data_dir(app: &tauri::AppHandle) -> PathBuf {
    app.path().app_data_dir().expect("app_data_dir")
}
fn cfg_path(app: &tauri::AppHandle) -> PathBuf { data_dir(app).join("device.json") }

/// OS keystore first; owner-only file as fallback (never world-readable).
fn signing_key(app: &tauri::AppHandle) -> SigningKey {
    let entry = keyring::Entry::new("io.saitory.pc", "device-signing-key");
    if let Ok(bytes_b64) = entry.as_ref().map(|e| e.get_password()) {
        use base64::Engine;
        if let Ok(b) = base64::engine::general_purpose::STANDARD.decode(bytes_b64) {
            if b.len() >= 32 {
                let mut k = [0u8; 32];
                k.copy_from_slice(&b[..32]);
                return SigningKey::from_bytes(&k);
            } // short/corrupt keystore entry → regenerate below, never panic (muse #81 🟡)
        }
    }
    let path = data_dir(app).join("device.key");
    if let Ok(b) = fs::read(&path) {
        if b.len() >= 32 {
            let mut k = [0u8; 32];
            k.copy_from_slice(&b[..32]);
            return SigningKey::from_bytes(&k);
        } // same rule: regenerate, not crash
    }
    let k = SigningKey::generate(&mut rand::rngs::OsRng);
    fs::create_dir_all(data_dir(app)).ok();
    fs::write(&path, k.to_bytes()).expect("write device.key");
    #[cfg(unix)]
    {
        use std::os::unix::fs::PermissionsExt;
        fs::set_permissions(&path, fs::Permissions::from_mode(0o600)).ok();
    }
    if let Ok(e) = entry {
        use base64::Engine;
        let _ = e.set_password(&base64::engine::general_purpose::STANDARD.encode(k.to_bytes()));
    }
    k
}

fn token_entry() -> Result<keyring::Entry, keyring::Error> {
    keyring::Entry::new("io.saitory.pc", "device-token")
}

/// Config IO is private — claude/muse #101 🔴: no invoke command writes
/// DeviceConfig. Only `pair` persists it, after its own verified ceremony, so
/// the WebView can neither plant a foreign origin/pin nor overwrite the saved
/// trust anchors.
fn read_cfg(app: &tauri::AppHandle) -> Option<DeviceConfig> {
    fs::read_to_string(cfg_path(app)).ok().and_then(|s| serde_json::from_str(&s).ok())
}
fn write_cfg(app: &tauri::AppHandle, cfg: &DeviceConfig) {
    // muse #81 🟡: token into the OS keystore (0600 is unix-only; Windows ACLs
    // don't apply) — device.json keeps only non-secret pairing metadata
    if let Ok(e) = token_entry() {
        let _ = e.set_password(&cfg.token);
    }
    let mut scrubbed = cfg.clone();
    scrubbed.token = String::new();
    fs::create_dir_all(data_dir(app)).ok();
    fs::write(cfg_path(app), serde_json::to_string(&scrubbed).unwrap()).expect("write device.json");
    #[cfg(unix)]
    {
        use std::os::unix::fs::PermissionsExt;
        fs::set_permissions(cfg_path(app), fs::Permissions::from_mode(0o600)).ok();
    }
}

#[tauri::command]
fn device_keypair(app: tauri::AppHandle) -> serde_json::Value {
    let k = signing_key(&app);
    let pk = k.verifying_key().to_bytes();
    serde_json::json!({
        "pubkey_b64": base64::Engine::encode(&base64::engine::general_purpose::STANDARD, pk),
        "fingerprint": hex::encode(Sha256::digest(pk)),
    })
}

/// Read-only config for the UI — secrets never leave Rust: the token field is
/// always scrubbed (Rust injects it into requests itself), so an injected
/// WebView script can't lift the credential out of the returned config.
#[tauri::command]
fn load_device_config(app: tauri::AppHandle) -> Option<DeviceConfig> {
    let mut cfg = read_cfg(&app)?;
    cfg.token = String::new();
    Some(cfg)
}

/// Ed25519 verify — `signed` is the exact payload string; the pubkey is the
/// PINNED server key (stored at pairing), never a key from the wire.
/// muse #81 🔴: the wire gives SPKI DER (44 bytes) — take its last 32 raw bytes;
/// a 32-byte input is already raw. Anything else fails closed.
fn pubkey_bytes(b64: &str) -> Option<[u8; 32]> {
    use base64::Engine;
    let pk = base64::engine::general_purpose::STANDARD.decode(b64).ok()?;
    match pk.len() {
        32 => <[u8; 32]>::try_from(pk.as_slice()).ok(),
        44 => <[u8; 32]>::try_from(&pk[12..]).ok(), // SPKI DER prefix is 12 bytes for Ed25519
        _ => None,
    }
}

#[tauri::command]
fn verify_manifest(pubkey_b64: String, signed: String, signature_hex: String) -> bool {
    let Some(raw) = pubkey_bytes(&pubkey_b64) else { return false };
    let Ok(vk) = VerifyingKey::from_bytes(&raw) else { return false };
    let Ok(sigb) = hex::decode(signature_hex) else { return false };
    let Ok(sig) = Signature::from_slice(&sigb) else { return false };
    vk.verify_strict(signed.as_bytes(), &sig).is_ok()
}

/// 🔴 claude #96 post-review: TLS cert pinning. The class server uses a
/// self-signed LAN cert, so CA validation can't run — instead we pin the
/// server's cert by SHA-256 fingerprint captured at pairing (TOFU, the same
/// trust model as the pinned Ed25519 signing key the teacher confirms).
/// `pin` empty → first contact: any cert is accepted but its fingerprint is
/// reported back (the caller stores it). `pin` set → only the pinned cert
/// handshakes; a MITM cert never reaches the request stage, so a relayed
/// challenge can no longer read the token.
#[derive(Debug)]
struct PinVerifier {
    pin: Option<[u8; 32]>,
    seen: Arc<Mutex<Option<String>>>, // fingerprint observed this handshake, returned to the caller
}
impl ServerCertVerifier for PinVerifier {
    fn verify_server_cert(
        &self,
        end_entity: &CertificateDer<'_>,
        _intermediates: &[CertificateDer<'_>],
        _server_name: &ServerName<'_>,
        _ocsp_response: &[u8],
        _now: UnixTime,
    ) -> Result<ServerCertVerified, rustls::Error> {
        let fp = Sha256::digest(end_entity.as_ref());
        *self.seen.lock().unwrap() = Some(hex::encode(fp));
        match &self.pin {
            Some(p) if fp.as_slice() != p.as_slice() => Err(rustls::Error::InvalidCertificate(
                rustls::CertificateError::Other(rustls::OtherError(Arc::new(std::io::Error::new(
                    std::io::ErrorKind::PermissionDenied,
                    "tls fingerprint mismatch — not the paired server cert",
                )))),
            )),
            _ => Ok(ServerCertVerified::assertion()),
        }
    }
    // Signature verification still runs against the peer's own cert — a MITM
    // can't borrow the pinned cert without its private key.
    fn verify_tls12_signature(
        &self,
        message: &[u8],
        cert: &CertificateDer<'_>,
        dss: &DigitallySignedStruct,
    ) -> Result<HandshakeSignatureValid, rustls::Error> {
        rustls::crypto::verify_tls12_signature(
            message,
            cert,
            dss,
            &rustls::crypto::ring::default_provider().signature_verification_algorithms,
        )
    }
    fn verify_tls13_signature(
        &self,
        message: &[u8],
        cert: &CertificateDer<'_>,
        dss: &DigitallySignedStruct,
    ) -> Result<HandshakeSignatureValid, rustls::Error> {
        rustls::crypto::verify_tls13_signature(
            message,
            cert,
            dss,
            &rustls::crypto::ring::default_provider().signature_verification_algorithms,
        )
    }
    fn supported_verify_schemes(&self) -> Vec<SignatureScheme> {
        rustls::crypto::ring::default_provider()
            .signature_verification_algorithms
            .supported_schemes()
    }
}

/// 🟠 claude #96: http_request is the app's only network transport — it must
/// not become a general-purpose proxy. Every URL must sit on the paired
/// server origin (scheme+host+port); anything else is refused before connect.
fn same_origin(url: &str, allowed_origin: &str) -> bool {
    let (Ok(a), Ok(b)) = (reqwest::Url::parse(url), reqwest::Url::parse(allowed_origin)) else {
        return false;
    };
    (a.scheme(), a.host_str(), a.port_or_known_default())
        == (b.scheme(), b.host_str(), b.port_or_known_default())
}

fn pinned_client(pin_hex: Option<&str>, seen: Arc<Mutex<Option<String>>>) -> Result<reqwest::Client, String> {
    let pin = match pin_hex.filter(|p| !p.is_empty()) {
        Some(p) => Some(
            <[u8; 32]>::try_from(hex::decode(p).map_err(|e| e.to_string())?.as_slice())
                .map_err(|_| "bad pin".to_string())?,
        ),
        None => None,
    };
    let tls = ClientConfig::builder_with_provider(rustls::crypto::ring::default_provider().into())
        .with_safe_default_protocol_versions()
        .map_err(|e| e.to_string())?
        .dangerous()
        .with_custom_certificate_verifier(Arc::new(PinVerifier { pin, seen }))
        .with_no_client_auth();
    reqwest::Client::builder()
        .use_preconfigured_tls(tls)
        .build()
        .map_err(|e| e.to_string())
}

/// https:// required off-loopback (dev may use plain http to loopback) —
/// mirrors checkServerUrl in the WebView for the pairing entry point.
fn check_server_url(url: &str) -> Option<String> {
    let u = reqwest::Url::parse(url).ok()?;
    match u.scheme() {
        "https" => Some(u.origin().ascii_serialization()),
        "http" if matches!(u.host_str()?, "localhost" | "127.0.0.1" | "::1") => {
            Some(u.origin().ascii_serialization())
        }
        _ => None,
    }
}

/// Short fingerprint the teacher reads off the class-server screen — first 16
/// hex chars of the cert sha256, uppercase.
fn short_fp(fp_hex: &str) -> String {
    fp_hex.chars().filter(|c| c.is_ascii_hexdigit()).take(16).collect::<String>().to_uppercase()
}
fn short_matches(expected: &str, observed_fp_hex: &str) -> bool {
    let e = short_fp(expected);
    e.is_empty() || e == short_fp(observed_fp_hex) // empty input = teacher skips the check
}

/// Request gate — decided ENTIRELY from the saved config (claude/muse #101 🔴):
/// the WebView passes only a URL; origin and pin come from device.json, never
/// from invoke args. No config ⇒ only `pair` may talk. Config without a cert
/// pin (pre-pinning installs) ⇒ re-pair required, not a silent TOFU re-pin.
fn authorize(url: &str, cfg: Option<&DeviceConfig>) -> Result<(), String> {
    let cfg = cfg.ok_or("NOT_PAIRED")?;
    if cfg.server_cert_fingerprint.is_empty() {
        return Err("REPAIR_REQUIRED".into());
    }
    if !same_origin(url, &cfg.server_url) {
        return Err("URL_NOT_ALLOWED".into()); // 🟠 not a proxy: paired origin only
    }
    Ok(())
}

/// reqwest transport for the WebView (muse #81 🟠): a school class server uses
/// a self-signed LAN cert — the WebView's TLS check rejects it before our
/// pinning runs. Identity at TLS is proven by the pairing-pinned cert
/// fingerprint (see PinVerifier); content is proven by Ed25519 signatures.
/// claude/muse #101 🔴: origin + pin are read from the saved config INSIDE
/// Rust — no trust-bearing params from JS. The device token is injected here
/// from the keystore (a caller-supplied x-device-token is dropped) so the
/// WebView never holds the credential.
#[tauri::command]
async fn http_request(
    app: tauri::AppHandle,
    url: String,
    method: Option<String>,
    headers: Option<std::collections::HashMap<String, String>>,
    body: Option<String>,
) -> Result<serde_json::Value, String> {
    let cfg = read_cfg(&app);
    authorize(&url, cfg.as_ref())?;
    let cfg = cfg.unwrap();
    let seen = Arc::new(Mutex::new(None::<String>));
    let client = pinned_client(Some(cfg.server_cert_fingerprint.as_str()), seen.clone())?;
    let m = method.unwrap_or_else(|| "GET".into());
    let mut rb = client.request(m.parse().unwrap_or(reqwest::Method::GET), &url);
    for (k, v) in headers.unwrap_or_default() {
        if k.eq_ignore_ascii_case("x-device-token") {
            continue; // the credential is ours — caller's value is dropped
        }
        rb = rb.header(k, v);
    }
    if let Ok(e) = token_entry() {
        if let Ok(tok) = e.get_password() {
            if !tok.is_empty() {
                rb = rb.header("x-device-token", tok);
            }
        }
    }
    if let Some(b) = body {
        rb = rb.body(b);
    }
    let resp = rb.send().await.map_err(|e| e.to_string())?;
    let status = resp.status().as_u16();
    let hs: Vec<(String, String)> = resp
        .headers()
        .iter()
        .map(|(k, v)| (k.as_str().to_string(), v.to_str().unwrap_or("").to_string()))
        .collect();
    let body = resp.text().await.map_err(|e| e.to_string())?;
    Ok(serde_json::json!({
        "status": status,
        "headers": hs,
        "body": body,
        "certFingerprint": *seen.lock().unwrap(), // observed this request — diagnostics only
    }))
}

/// The whole pairing ceremony lives in Rust (claude/muse #101 🔴): identity →
/// optional teacher-verified short cert fingerprint → pair → persist config.
/// The WebView supplies only the server URL, the one-time code, and the short
/// fingerprint it read off the class-server screen (🟡 TOFU hardening); it can
/// inject nothing else. `expected_cert_short` empty → teacher skipped the
/// check (TOFU still pins whatever cert answered).
#[tauri::command]
async fn pair(
    app: tauri::AppHandle,
    server_url: String,
    code: String,
    name: Option<String>,
    expected_cert_short: Option<String>,
) -> Result<serde_json::Value, String> {
    let base = check_server_url(&server_url).ok_or("BAD_SERVER_URL")?;
    let seen = Arc::new(Mutex::new(None::<String>));
    let client = pinned_client(None, seen.clone())?; // TOFU — the pin IS what we capture here
    let get_json = |resp: reqwest::Response| async move {
        let t = resp.text().await.map_err(|e| e.to_string())?;
        serde_json::from_str::<serde_json::Value>(&t).map_err(|e| e.to_string())
    };
    // 1. identity — a URL that answers something else is not a class server
    let ident = client
        .get(format!("{base}/classserver/identity"))
        .send()
        .await
        .map_err(|e| e.to_string())?;
    if !ident.status().is_success() {
        return Err("NO_IDENTITY".into());
    }
    let ib = get_json(ident).await?;
    let server_fp = ib["fingerprint"].as_str().ok_or("NO_IDENTITY")?.to_string();
    let pubkey_b64 = ib["pubkeyDerB64"].as_str().ok_or("NO_IDENTITY")?.to_string();
    // 2. teacher-verified short fingerprint of the observed TLS cert (🟡)
    let cert_fp = seen.lock().unwrap().clone().unwrap_or_default();
    if let Some(exp) = expected_cert_short.as_deref() {
        if !short_matches(exp, &cert_fp) {
            return Err("CERT_SHORT_MISMATCH".into()); // refuse BEFORE saving anything
        }
    }
    // 3. pair — our own pubkey fingerprint, derived inside Rust
    let pk = signing_key(&app).verifying_key().to_bytes();
    let pk_fp = hex::encode(Sha256::digest(pk));
    let pr = client
        .post(format!("{base}/classserver/pair"))
        .header("content-type", "application/json")
        .body(
            serde_json::json!({
                "code": code,
                "name": name.unwrap_or_else(|| "student-pc".into()),
                "pubkeyFingerprint": pk_fp,
            })
            .to_string(),
        )
        .send()
        .await
        .map_err(|e| e.to_string())?;
    if pr.status().as_u16() != 201 {
        return Err(format!("PAIR_FAILED:{}", pr.status().as_u16()));
    }
    let pb = get_json(pr).await?;
    if pb["serverFingerprint"].as_str() != Some(server_fp.as_str()) {
        return Err("FINGERPRINT_CHANGED".into()); // identity swapped mid-pair — refuse
    }
    // 4. persist — token to keystore, rest to device.json (this is the ONLY
    //    code path that writes the trust anchors)
    let cfg = DeviceConfig {
        server_url: base,
        device_id: pb["deviceId"].as_str().unwrap_or("").to_string(),
        token: pb["token"].as_str().unwrap_or("").to_string(),
        pubkey_fingerprint: pk_fp,
        server_fingerprint: server_fp,
        server_pubkey_b64: pubkey_b64,
        server_cert_fingerprint: cert_fp.clone(),
    };
    write_cfg(&app, &cfg);
    Ok(serde_json::json!({
        "deviceId": cfg.device_id,
        "serverFingerprint": cfg.server_fingerprint,
        "certShort": short_fp(&cert_fp),
    }))
}

fn main() {
    tauri::Builder::default()
        .invoke_handler(tauri::generate_handler![
            device_keypair,
            load_device_config,
            verify_manifest,
            http_request,
            pair // claude/muse #101 🔴: save_device_config deleted — no JS-writable config path exists
        ])
        .run(tauri::generate_context!())
        .expect("saitory-pc");
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn same_origin_accepts_paired_server_only() {
        assert!(same_origin("https://192.168.1.5:8443/classserver/sync/pull", "https://192.168.1.5:8443"));
        assert!(!same_origin("https://evil.example/steal", "https://192.168.1.5:8443")); // 🟠 other host refused
        assert!(!same_origin("https://192.168.1.5:9443/x", "https://192.168.1.5:8443")); // other port refused
        assert!(!same_origin("http://192.168.1.5:8443/x", "https://192.168.1.5:8443")); // scheme downgrade refused
        assert!(!same_origin("not a url", "https://192.168.1.5:8443"));
        assert!(!same_origin("https://192.168.1.5:8443/x", "garbage"));
    }

    #[test]
    fn pin_verifier_rejects_unpinned_cert_and_reports_seen() {
        let seen = Arc::new(Mutex::new(None::<String>));
        let v = PinVerifier { pin: Some([7u8; 32]), seen: seen.clone() };
        let cert = CertificateDer::from(vec![1u8, 2, 3, 4]); // sha256 != pin
        let name = ServerName::try_from("server.local").unwrap();
        assert!(v.verify_server_cert(&cert, &[], &name, &[], UnixTime::now()).is_err());
        assert!(seen.lock().unwrap().is_some()); // the observed fingerprint is still reported for diagnostics
        let open = PinVerifier { pin: None, seen: seen.clone() };
        assert!(open.verify_server_cert(&cert, &[], &name, &[], UnixTime::now()).is_ok()); // TOFU: accept + record
    }

    fn cfg_with_pin() -> DeviceConfig {
        DeviceConfig {
            server_url: "https://192.168.1.5:8443".into(),
            device_id: "d".into(),
            token: String::new(),
            pubkey_fingerprint: "p".into(),
            server_fingerprint: "s".into(),
            server_pubkey_b64: "k".into(),
            server_cert_fingerprint: "aa".repeat(32),
        }
    }

    /// claude/muse #101 🔴: a foreign URL is refused from the SAVED config —
    /// there are no allowed_origin/cert_pin params a script could lie about.
    #[test]
    fn authorize_refuses_foreign_url_without_js_params() {
        let cfg = cfg_with_pin();
        assert_eq!(authorize("https://evil.example/steal", Some(&cfg)).unwrap_err(), "URL_NOT_ALLOWED");
        assert!(authorize("https://192.168.1.5:8443/classserver/sync/pull", Some(&cfg)).is_ok());
        // no paired config at all ⇒ nothing but `pair` may run
        assert_eq!(authorize("https://192.168.1.5:8443/x", None).unwrap_err(), "NOT_PAIRED");
        // pre-pinning install ⇒ re-pair, never a silent re-pin on first contact
        let legacy = DeviceConfig { server_cert_fingerprint: String::new(), ..cfg_with_pin() };
        assert_eq!(authorize("https://192.168.1.5:8443/x", Some(&legacy)).unwrap_err(), "REPAIR_REQUIRED");
    }

    #[test]
    fn short_fp_verifies_teacher_read_code() {
        let fp = "a1b2c3d4e5f60708090a".to_string() + &"b".repeat(44);
        assert_eq!(short_fp(&fp), "A1B2C3D4E5F60708");
        assert!(short_matches("A1B2-C3D4-E5F6-0708", &fp)); // teacher's dashes normalize away
        assert!(short_matches("a1b2c3d4e5f60708", &fp));
        assert!(!short_matches("FFFFC3D4E5F60708", &fp)); // MITM cert → refuse before saving
        assert!(short_matches("", &fp)); // empty = teacher skipped the check
    }

    #[test]
    fn check_server_url_policy() {
        assert_eq!(check_server_url("https://192.168.1.5:8443/"), Some("https://192.168.1.5:8443".into()));
        assert_eq!(check_server_url("http://localhost:8780"), Some("http://localhost:8780".into()));
        assert!(check_server_url("http://192.168.1.5:8780").is_none()); // plain http off-loopback refused
        assert!(check_server_url("not a url").is_none());
    }
}
