import { describe, it, expect } from "vitest";
import { generateKeyPairSync } from "node:crypto";
import { normalizeKeyPem, serverIdentity } from "../src/classerver";

describe("normalizeKeyPem (flattened secrets)", () => {
  const kp = generateKeyPairSync("ed25519");
  const pem = kp.privateKey.export({ type: "pkcs8", format: "pem" }) as string;
  const der = (kp.privateKey.export({ type: "pkcs8", format: "der" }) as Buffer).toString("base64");
  const want = serverIdentity(pem).fingerprint;
  it.each([
    ["proper PEM", pem],
    ["newlines → spaces", pem.replace(/\n/g, " ")],
    ["literal \\n", pem.replace(/\n/g, "\\n")],
    ["no newlines at all", pem.replace(/\n/g, "")],
    ["base64 body only", der],
  ])("%s", (_n, v) => { expect(serverIdentity(v).fingerprint).toBe(want); });
});
