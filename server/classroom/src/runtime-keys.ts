import { createCipheriv, createDecipheriv, createHash, generateKeyPairSync, randomBytes } from "node:crypto";
import type { Q } from "./pg";

/** Runtime-generated secrets never leave the server. The DB holds ciphertext
 * only; the already configured SESSION_SECRET protects it across restarts. */
export async function loadRuntimeKey(q: Q, purpose: string, secret: string): Promise<string> {
  if (secret.length < 16) throw new Error("SESSION_SECRET must contain at least 16 characters");
  const key = createHash("sha256").update(`molva-runtime-v1:${secret}`).digest();
  let rows = (await q.query("select encrypted_key from molva_runtime_keys where purpose=$1", [purpose])).rows;
  if (!rows.length) {
    const pair = generateKeyPairSync("ed25519");
    const pem = pair.privateKey.export({ type: "pkcs8", format: "pem" }).toString();
    const iv = randomBytes(12);
    const cipher = createCipheriv("aes-256-gcm", key, iv);
    cipher.setAAD(Buffer.from(purpose));
    const encrypted = Buffer.concat([cipher.update(pem, "utf8"), cipher.final()]);
    const envelope = [iv, cipher.getAuthTag(), encrypted].map((b) => b.toString("base64")).join(".");
    await q.query("insert into molva_runtime_keys(purpose,encrypted_key) values($1,$2) on conflict(purpose) do nothing", [purpose, envelope]);
    rows = (await q.query("select encrypted_key from molva_runtime_keys where purpose=$1", [purpose])).rows;
  }
  const parts = String(rows[0]?.encrypted_key ?? "").split(".");
  if (parts.length !== 3) throw new Error("Invalid persisted signing key");
  const [iv, tag, encrypted] = parts.map((s) => Buffer.from(s, "base64"));
  const decipher = createDecipheriv("aes-256-gcm", key, iv!);
  decipher.setAAD(Buffer.from(purpose));
  decipher.setAuthTag(tag!);
  return Buffer.concat([decipher.update(encrypted!), decipher.final()]).toString("utf8");
}
