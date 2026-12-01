import { describe, expect, it } from "vitest";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import {
  AvatarSvg,
  DEFAULT_SPEC,
  applyCosmetic,
  specToJson,
  unlockedCosmetics,
  type AvatarSpec,
} from "../src/index";

describe("cosmetics", () => {
  it("unlocks grow with progress; nothing is purchasable (unlockAt only)", () => {
    expect(unlockedCosmetics(0).every((c) => c.unlockAt === 0)).toBe(true);
    expect(unlockedCosmetics(0).length).toBeLessThan(unlockedCosmetics(10).length);
    expect(unlockedCosmetics(10)).toHaveLength(11);
  });

  it("locked items cannot be applied", () => {
    const mohawk = unlockedCosmetics(10).find((c) => c.value === "mohawk")!;
    expect(applyCosmetic(DEFAULT_SPEC, mohawk, 0)).toBeNull();
    const s = applyCosmetic(DEFAULT_SPEC, mohawk, 5);
    expect(s?.hairStyle).toBe("mohawk");
    expect(s?.name).toBe(DEFAULT_SPEC.name); // other fields preserved
  });
});

describe("spec", () => {
  it("serializes to stable JSON", () => {
    const spec: AvatarSpec = { ...DEFAULT_SPEC, name: "Ada" };
    expect(specToJson(spec)).toBe(JSON.stringify(spec));
    expect(JSON.parse(specToJson(spec))).toEqual(spec);
  });
});

describe("AvatarSvg", () => {
  it("renders hair styles and accessories into the markup", () => {
    const bald = renderToStaticMarkup(<AvatarSvg spec={{ ...DEFAULT_SPEC, hairStyle: "none" }} />);
    expect(bald).toContain("Avatar of Learner");
    expect(bald).toContain(DEFAULT_SPEC.skin);
    const glasses = renderToStaticMarkup(
      <AvatarSvg spec={{ ...DEFAULT_SPEC, accessory: "glasses" }} />,
    );
    // glasses add two rim circles at eye positions
    expect((glasses.match(/r=\{?["']?4\.5/g) ?? glasses.match(/r="4\.5"/g) ?? []).length).toBeGreaterThanOrEqual(2);
    const cap = renderToStaticMarkup(<AvatarSvg spec={{ ...DEFAULT_SPEC, accessory: "cap" }} />);
    expect(cap).toContain(DEFAULT_SPEC.palette);
  });
});
