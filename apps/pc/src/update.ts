/**
 * S-3: bundle update policy — install/rollback ONLY to Ed25519-signed
 * versions (ADR-S: `bundles/{version}/` + signed latest manifest).
 * `verify` is injected (Tauri Rust side via ed25519-dalek; tests via node:crypto).
 */
import type { LatestBundle } from "./client";

export interface UpdateDecision { action: "install" | "rollback" | "keep" | "reject"; version: string }
/** verify may be async (Tauri invoke) — muse #81: same Promise≠boolean rule. */
type PkgVerify = (pkg: { packageUri: string; manifest: Record<string, unknown> }, keyId: string, signature: string) => boolean | Promise<boolean>;

export async function decideUpdate(
  currentVersion: string | null,
  latest: LatestBundle | undefined,
  signedVersions: LatestBundle[], // local verified copies for rollback
  verify: PkgVerify,
): Promise<UpdateDecision> {
  if (!latest) return { action: "keep", version: currentVersion ?? "" };
  const ok = await verify({ packageUri: latest.packageUri, manifest: latest.manifest }, latest.keyId, latest.signature);
  if (!ok) return { action: "reject", version: latest.version }; // unsigned/tampered latest is never installed
  if (latest.version !== currentVersion) return { action: "install", version: latest.version };
  return { action: "keep", version: latest.version };
}

export async function decideRollback(target: LatestBundle | undefined, signedVersions: LatestBundle[],
  verify: PkgVerify): Promise<UpdateDecision> {
  const t = target && signedVersions.find((b) => b.version === target.version);
  if (!t || !(await verify({ packageUri: t.packageUri, manifest: t.manifest }, t.keyId, t.signature)))
    return { action: "reject", version: target?.version ?? "" }; // rollback to unsigned/unknown — refused
  return { action: "rollback", version: t.version };
}
