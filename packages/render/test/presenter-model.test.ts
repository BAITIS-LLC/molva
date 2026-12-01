import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const VRM = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../../assets/presenter/animebase_v4_neutral.vrm");
/** SHA-256 of the GLB BIN chunk. The meta edit must not change this. */
const BIN_SHA256 = "21a4d70b48c650e3e155625fde7a9fae69fdc1604a92a6bad698995eeba712aa";

describe("animebase presenter", () => {
  it("is Stan Lauck's model and the mesh bytes are unchanged", () => {
    const buf = readFileSync(VRM);
    const jsonLen = buf.readUInt32LE(12);
    const json = JSON.parse(buf.subarray(20, 20 + jsonLen).toString("utf8").trimEnd());
    const meta = json.extensions.VRMC_vrm.meta;
    expect(meta.authors).toEqual(["Stan Lauck"]);
    expect(meta.modification).toBe("allowModification");
    expect(meta.commercialUsage).toBe("corporation");
    const binAt = 20 + jsonLen;
    const binLen = buf.readUInt32LE(binAt);
    const bin = buf.subarray(binAt + 8, binAt + 8 + binLen);
    expect(createHash("sha256").update(bin).digest("hex")).toBe(BIN_SHA256);
  });
});
