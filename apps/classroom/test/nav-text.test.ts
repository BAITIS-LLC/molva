/** Every header label passed through useNavText() has a Russian line: МОЛВА has no English screens. */
import { describe, expect, it } from "vitest";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { NAV_RU } from "../src/navText";

const dir = join(__dirname, "../src");
const used = new Set<string>();
for (const f of readdirSync(dir).filter((x) => /\.tsx?$/.test(x))) {
  const src = readFileSync(join(dir, f), "utf8");
  if (!src.includes("useNavText")) continue;
  for (const m of src.matchAll(/\bn\("((?:[^"\\]|\\.)*)"/g)) used.add(m[1]!);
}

describe("navText", () => {
  it("finds the labels", () => expect(used.size).toBeGreaterThan(10));
  for (const label of used) it(`«${label}» has Russian`, () => expect(NAV_RU).toHaveProperty([label]));
});
