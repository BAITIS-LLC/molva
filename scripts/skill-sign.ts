/**
 * Offline signing for skill cards — runs on the school's issuing station, the
 * author's laptop or an examiner's device. Private keys never leave this
 * machine; videos never leave it either (only their SHA-256 is signed).
 *
 *   npx tsx scripts/skill-sign.ts keygen   --out ./keys/me
 *       → me.private.pem (keep secret) + me.public.pem (register: POST /me/signing-keys,
 *         or for a school station: add to CERT_TRUSTED_KEYS_JSON as issuer "school:<id>")
 *
 *   npx tsx scripts/skill-sign.ts delegate --key ./keys/author --author <authorUserId>
 *         --examiner <examinerUserId> (--skill <skillDefId> | --course <courseId>) --days 365
 *       → delegation JSON (the author certifies an examiner)
 *
 *   npx tsx scripts/skill-sign.ts attest   --key ./keys/me --tier school_verified|examiner|author
 *         --issuer school:<id>|user:<userId> --skill <skillDefId> --subject <learnerUserId>
 *         --value <number> --env "<environment>" [--video ./defence.mp4] [--delegation ./delegation.json]
 *       → attestation JSON — upload with POST /skills/<skillDefId>/attestations {attestation}
 */
import { createHash, generateKeyPairSync } from "node:crypto";
import { createReadStream, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
import { signExternally, type Delegation, type DelegationBody, type SkillAttestationBody, type SkillTier } from "../server/classroom/src/skill-cards";

const args = process.argv.slice(2);
const cmd = args[0];
const opt = (name: string): string | undefined => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 ? args[i + 1] : undefined;
};
const need = (name: string): string => {
  const v = opt(name);
  if (!v) { console.error(`missing --${name}`); process.exit(2); }
  return v;
};
const loadKey = (base: string) => ({ privateKey: readFileSync(`${base}.private.pem`, "utf8"), publicKey: readFileSync(`${base}.public.pem`, "utf8") });
const sha256File = (file: string) => new Promise<string>((resolve, reject) => {
  const h = createHash("sha256");
  createReadStream(file).on("data", (d) => h.update(d)).on("end", () => resolve(h.digest("hex"))).on("error", reject);
});

async function main() {
  if (cmd === "keygen") {
    const out = need("out");
    mkdirSync(dirname(out), { recursive: true });
    const { privateKey, publicKey } = generateKeyPairSync("ed25519", {
      publicKeyEncoding: { format: "pem", type: "spki" }, privateKeyEncoding: { format: "pem", type: "pkcs8" },
    });
    writeFileSync(`${out}.private.pem`, privateKey, { mode: 0o600 });
    writeFileSync(`${out}.public.pem`, publicKey);
    console.log(`wrote ${out}.private.pem (keep it on this device) and ${out}.public.pem (register it)`);
    return;
  }
  if (cmd === "delegate") {
    const key = loadKey(need("key"));
    const days = Number(opt("days") ?? 365);
    const now = Date.now();
    const skill = opt("skill"), course = opt("course");
    if (!skill && !course) { console.error("need --skill or --course"); process.exit(2); }
    const body: DelegationBody = {
      type: "ExaminerDelegation", v: 1, authorUserId: need("author"), examinerUserId: need("examiner"),
      scope: skill ? { skillDefId: skill } : { courseId: course! }, validFrom: now, validUntil: now + days * 86_400_000,
    };
    console.log(JSON.stringify(signExternally(body, key.privateKey, key.publicKey), null, 2));
    return;
  }
  if (cmd === "attest") {
    const key = loadKey(need("key"));
    const tier = need("tier") as SkillTier;
    if (!["school_verified", "examiner", "author"].includes(tier)) { console.error("--tier must be school_verified, examiner or author"); process.exit(2); }
    const video = opt("video");
    const delegationFile = opt("delegation");
    const value = opt("value");
    const body: SkillAttestationBody = {
      type: "SkillAttestation", v: 1, tier, skillDefId: need("skill"), subjectUserId: need("subject"), issuer: need("issuer"),
      value: value === undefined ? null : Number(value), environment: need("env"), at: Date.now(),
      ...(opt("hardware") ? { hardwareClass: opt("hardware")! } : {}),
      ...(video ? { videoSha256: await sha256File(video) } : {}),
      ...(delegationFile ? { delegation: JSON.parse(readFileSync(delegationFile, "utf8")) as Delegation } : {}),
      ...(opt("note") ? { note: opt("note")!.slice(0, 500) } : {}),
    };
    console.log(JSON.stringify(signExternally(body, key.privateKey, key.publicKey), null, 2));
    return;
  }
  console.error("usage: skill-sign.ts keygen|delegate|attest — see the header of this file");
  process.exit(2);
}
main().catch((e) => { console.error(e instanceof Error ? e.message : e); process.exit(1); });
