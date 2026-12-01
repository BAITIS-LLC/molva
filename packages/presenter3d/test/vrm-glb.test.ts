import { describe, expect, it } from "vitest";
import { exportCharacterGlbBytes, patchGlbHumanoid } from "../src/index";

function gltfOf(glb: Uint8Array): { extensionsUsed?: string[]; extensions?: { VRMC_vrm?: { humanoid?: { humanBones?: Record<string, { node: number }> } } } } {
  const view = new DataView(glb.buffer, glb.byteOffset, glb.byteLength);
  const len = view.getUint32(12, true);
  return JSON.parse(new TextDecoder().decode(glb.subarray(20, 20 + len)));
}

describe("VRM humanoid glb", () => {
  it("records humanoid bones inside a glTF exported from the scene", () => {
    const glb = exportCharacterGlbBytes(null, { name: "Presenter" });
    const patched = patchGlbHumanoid(glb, { hips: "SaitoryVrmCharacterRoot", missing: "nope" });
    const doc = gltfOf(patched);
    expect(doc.extensionsUsed).toContain("VRMC_vrm");
    expect(doc.extensions?.VRMC_vrm?.humanoid?.humanBones?.hips).toEqual({ node: 0 });
    const meta = (doc.extensions?.VRMC_vrm as { meta?: { authors?: string[]; modification?: string; commercialUsage?: string } }).meta;
    expect(meta?.authors).toEqual(["Stan Lauck"]);
    expect(meta?.modification).toBe("allowModification");
    expect(meta?.commercialUsage).toBe("corporation");
    expect(doc.extensions?.VRMC_vrm?.humanoid?.humanBones?.missing).toBeUndefined();
    const view = new DataView(patched.buffer, patched.byteOffset, patched.byteLength);
    expect(view.getUint32(0, true)).toBe(0x46546c67);
    expect(view.getUint32(8, true)).toBe(patched.byteLength);
  });
});
